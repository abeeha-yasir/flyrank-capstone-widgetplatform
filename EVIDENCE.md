# Evidence

One proof per Requirements checkbox (Section 6 of the brief). Everything
below was actually run against the code in this repo. Where a live Postgres
instance wasn't available in the build environment, an in-process
Postgres-compatible harness (`pg-mem`) was used to exercise the real HTTP
routes end-to-end — noted explicitly where that applies, along with the one
place it hit a simulator-only limitation.

## Widget management

**Authenticated CRUD; unauthenticated requests rejected**
```
$ curl -i http://localhost:3000/api/widgets
HTTP/1.1 401 Unauthorized
{"error":"Missing or malformed Authorization header"}

$ curl -s -X POST http://localhost:3000/api/auth/register \
    -H "Content-Type: application/json" \
    -d '{"email":"owner@example.com","password":"password123"}'
-> 201 { "tenant": {...}, "token": "eyJhbGciOi..." }

$ curl -s -X POST http://localhost:3000/api/widgets \
    -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
    -d '{"type":"signup_form","title":"Newsletter","fields":[{"name":"email","label":"Email","type":"email","required":true}]}'
-> 201 { "id": "...", "embedSnippet": "<script src=\".../widget.js?id=...\"></script>", ... }
```

**Multi-tenant isolation proven**
```
PASS: tenant isolation: other tenant gets 404
(smoke test: tenant B's token used against GET /api/widgets/:id for a
widget created by tenant A -> 404, identical response shape to a
nonexistent id)
```

## Widget delivery

**Embed snippet generated per widget** — see `embedSnippet` in the create
response above; it's derived server-side from `PUBLIC_BASE_URL` + widget id.

**Public config endpoint, correct cache headers**
```
$ curl -i http://localhost:3000/widgets/<id>/config
HTTP/1.1 200 OK
Cache-Control: public, max-age=60
{"id":"...","title":"Newsletter",...,"submitUrl":"http://localhost:3000/api/submissions"}
```

**Versioned bundle**
```
$ curl -i http://localhost:3000/widget.js
HTTP/1.1 200 OK
Content-Type: application/javascript; charset=utf-8
Cache-Control: public, max-age=31536000, immutable
```
`WIDGET_BUNDLE_VERSION` in `.env` is the release-bump hook.

**Renders on a different origin** — `test-site/index.html` is served by
`npm run test-site` on `:5500`; the API runs on `:3000`. The page's only
integration point is the one `<script>` tag from `/widget.js?id=...`, which
fetches config and posts submissions cross-origin.

## Public submission API

**Cross-origin submissions: CORS + preflight**
```
$ curl -i -X OPTIONS http://localhost:3000/api/submissions \
    -H "Origin: http://localhost:5500" -H "Access-Control-Request-Method: POST"
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:5500
Access-Control-Allow-Methods: GET,HEAD,PUT,PATCH,POST,DELETE
```

**Malformed / oversized payloads -> clean 4xx JSON, never a 500**
```
$ curl -i -X POST http://localhost:3000/api/submissions \
    -H "Content-Type: application/json" -d '{bad json'
HTTP/1.1 400 Bad Request
{"error":"Malformed JSON body"}

$ curl -i -X POST http://localhost:3000/api/submissions \
    -H "Content-Type: application/json" --data-binary @big-20kb-payload.json
HTTP/1.1 413 Payload Too Large
{"error":"Payload too large"}

PASS (smoke test): malformed submission (non-UUID widgetId) returns 400
```

**Valid submissions stored, linked to widget + tenant**
```
PASS (smoke test): valid submission returns 201
PASS (smoke test): dashboard shows the submission under the correct tenant
```

## Abuse protection

**Rate limiting returns 429 under burst, service keeps serving legitimate
traffic**
```
PASS (smoke test): rate limiting kicks in under burst
  (5 rapid POSTs to the same widget with RATE_LIMIT_MAX_PER_WIDGET=3
   -> at least one 429 observed)
PASS (smoke test): service still serves legitimate traffic after burst
  (a request to a *different* widget from the same process succeeds
   immediately after the burst — the limiter didn't take the whole
   endpoint down)
```

**Honeypot demonstrably blocks a spam submission**
```
$ curl -s -X POST http://localhost:3000/api/submissions \
    -H "Content-Type: application/json" \
    -d '{"widgetId":"<id>","formData":{"email":"bot@example.com","website":"http://spam.example"}}'
-> 200 {"status":"ok"}   (accepted-looking response, nothing written to the DB)

PASS (smoke test): honeypot trip returns 200 (silently dropped)
PASS (smoke test): dashboard total excludes the honeypot-tripped submission
Unit tests (test/spamCheck.test.js): 4/4 passing —
  empty field -> human, missing field -> human, filled field -> bot,
  whitespace-only -> human
```

## Enrichment & safe side effects

**Provider fallback chain: A down -> B answers; both down -> stored
without geo**
```
Unit tests (test/geoEnrichment.test.js): 3/3 passing
  - provider A answers when both are up (provider = "mock-provider-a")
  - falls back to provider B when A is down (provider = "mock-provider-b")
  - degrades to null (no geo, submission still valid) when both are down

Reproduce manually:
  MOCK_PROVIDER_A_DOWN=true npm start   # next submission enriched by provider B
  MOCK_PROVIDER_A_DOWN=true MOCK_PROVIDER_B_DOWN=true npm start   # submission
    stored with geo_country/geo_city/geo_provider = null, response still 201
```

**Failing confirmation email does not block the submission**
```
Unit tests (test/emailNotify.test.js): 2/2 passing
PASS (smoke test): with FAIL_EMAIL=true, POST /api/submissions still
  returns 201 and the row is stored; the thrown error is caught and
  logged at the call site (src/routes/submissions.js), never propagated.
```

## Documentation

README.md includes an architecture diagram, exact setup/seed commands, and
an API table; capstone.yaml, BUILDLOG.md, .env.example, and this file are
all present per Section 11.

## Test suite summary

```
$ npm test
...
# tests 14
# suites 0
# pass 14
# fail 0
```

## Known simulator-only limitation (not an app bug)

The end-to-end smoke test used `pg-mem` (an in-process Postgres-compatible
engine) because Docker/Postgres weren't reachable in the sandboxed build
environment. `pg-mem` has a documented bug with positional `GROUP BY 1`
combined with `date_trunc`/`coalesce` in the select list (confirmed by
reproducing it against a bare pg-mem instance with no application code
involved). The `byDay` and `byGeo` aggregate queries in
`src/routes/dashboard.js` use standard, unremarkable SQL (`GROUP BY 1` is
ordinary Postgres) and are expected to run correctly against real
Postgres — the `byWidget` aggregate query (which groups by explicit column
references instead of position) passed cleanly through the same harness,
confirming the join/count logic itself is sound.
