# Embeddable Widget & Lead-Capture Platform

FlyRank Backend Internship — Capstone. Lets a customer define a widget, hand
visitors one `<script>` tag, and safely catch whatever the public internet
sends back: validated, spam-filtered, enriched, and dashboarded.

Stack: **Node.js + Express**, **PostgreSQL** (Docker), zero paid services.

## Architecture

```
Widget Owner (authenticated, JWT)
  -> Widget Management API  ->  widgets table (tenant-isolated)
  -> returns embed snippet: <script src=".../widget.js?id=..."></script>

Customer Website (any origin)
  <script src="widget.js?id=123">
  -> GET /widgets/:id/config   (public · Cache-Control: max-age=60 · CORS: *)
  -> renders a minimal form in the page
  -> POST /api/submissions      (public · CORS: * · preflight handled)

Website Visitor submission pipeline
  POST /api/submissions
    |  zod validation            -- bad payload?      -> 400, never 500
    |  honeypot check            -- bot filled it?     -> 200 (silently dropped, not stored)
    |  per-IP + per-widget limit -- flood?              -> 429, service stays up
    |  geo enrichment: provider A --(fails)--> provider B --(fails)--> store anyway, no geo
    |  INSERT INTO submissions
    |  confirmation email        -- fails?              -> logged, submission still 201

Widget Owner (authenticated)
  -> GET /api/dashboard/stats  <- aggregated over submissions (tenant-scoped)
```

Three request paths, kept structurally separate in the code
(`src/routes/widgets.js`, `src/routes/widgetDelivery.js`,
`src/routes/submissions.js`, `src/routes/dashboard.js`) so each one's
trust boundary is obvious: the admin API trusts a JWT, the delivery/
submission endpoints trust nothing.

## Run it — clean machine, one command

```bash
git clone <your-repo-url>
cd flyrank-capstone-widgetplatform
cp .env.example .env          # defaults work as-is for local dev
docker compose up -d          # starts Postgres on :5432
npm install
npm run migrate               # applies migrations/001_init.sql
npm run seed                  # creates 2 demo tenants + widgets (see output for IDs)
npm start                     # API on http://localhost:3000
```

In a second terminal, serve the cross-origin test page:

```bash
npm run test-site             # serves test-site/ on http://localhost:5500
```

Open `test-site/index.html`, swap `WIDGET_ID` for a real id printed by
`npm run seed` (or created via the API), reload — the widget renders and
submits cross-origin to the API on a different port.

Run the deterministic unit test suite (no DB required):

```bash
npm test
```

Demo login (created by `npm run seed`): `tenant-a@example.com` /
`demo-password-123`.

## API reference

All bodies are JSON. Authenticated routes need `Authorization: Bearer <token>`.

### Auth
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | none | `{ email, password }` -> `{ tenant, token }` |
| POST | `/api/auth/login` | none | `{ email, password }` -> `{ token }` |

### Widget management (tenant-isolated)
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/widgets` | bearer | create; returns widget incl. `embedSnippet` |
| GET | `/api/widgets` | bearer | list your widgets |
| GET | `/api/widgets/:id` | bearer | 404 if it's not yours |
| PATCH | `/api/widgets/:id` | bearer | partial update |
| DELETE | `/api/widgets/:id` | bearer | 204 on success |

### Public widget delivery
| Method | Path | Auth | Cache |
|---|---|---|---|
| GET | `/widgets/:id/config` | none | `max-age=60` |
| GET | `/widget.js` | none | `max-age=31536000, immutable` |

### Public submission
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/submissions` | none | `{ widgetId, formData }`; CORS `*`; rate limited; honeypot-checked |

### Owner dashboard (tenant-isolated)
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/dashboard/submissions` | bearer | `?widgetId=&limit=&offset=` |
| GET | `/api/dashboard/stats` | bearer | totals, per-day, per-widget, per-country |

## Design notes

- **Tenant isolation** is enforced at the query level, not the app level:
  every widget/submission query filters `WHERE tenant_id = $1` where
  `$1` comes only from the verified JWT (`src/middleware/auth.js`), never
  from the request body or URL. A widget belonging to another tenant
  returns the same 404 as one that doesn't exist — no information leak
  about what exists.
- **Primary keys are generated in the app** (`uuid` v4) rather than via a
  Postgres `DEFAULT`, so the schema has no extension dependency and behaves
  identically on any managed Postgres.
- **Rate limiting** is in-memory (`express-rate-limit` for per-IP,
  a small custom sliding window for per-widget) — fine for a single
  instance/demo; swap for a Redis-backed limiter before running more than
  one server process.
- **Geo enrichment** defaults to `GEO_MODE=mock` so the fallback chain is
  deterministic for grading (toggle `MOCK_PROVIDER_A_DOWN` /
  `MOCK_PROVIDER_B_DOWN`). Set `GEO_MODE=real` to hit the actual free
  APIs (ip-api.com, then ipapi.co) during manual development.
- **Email side effect** defaults to logging to the console
  (`EMAIL_MODE=console`) — zero setup. Set `FAIL_EMAIL=true` to prove it
  can throw without failing the submission.

## Limitations (honest)

- Rate limiting is per-process, in-memory — resets on restart and doesn't
  coordinate across multiple instances.
- The widget UI rendered by `widget.js` is intentionally minimal (a div +
  form) — the grade lives in the backend, not the CSS, per the brief.
- Geo enrichment only ships one widget type's worth of manual testing
  against the real free APIs; automated tests run against the mock
  providers for determinism, as directed by the brief.
- No production CDN/hosting is set up — this runs locally per the brief's
  $0 constraint. `WIDGET_BUNDLE_VERSION` in `.env` is the hook for a real
  release pipeline to bump on each deploy.

## Repo layout

```
src/
  index.js              # app entrypoint, wires up all 3 request paths
  db.js                 # pg Pool
  middleware/            auth.js, rateLimit.js, errorHandler.js
  routes/                 auth.js, widgets.js, widgetDelivery.js,
                           submissions.js, dashboard.js
  services/               geoEnrichment.js, emailNotify.js, spamCheck.js
  public/widget.js        the versioned client-side bundle
migrations/001_init.sql   schema
scripts/                  migrate.js, seed.js, serve-test-site.js
test-site/index.html      the "customer site" (different origin)
test/*.test.js             deterministic unit tests (no DB required)
```
