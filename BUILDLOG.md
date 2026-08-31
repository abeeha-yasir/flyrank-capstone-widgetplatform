# Build Log — AI usage

This capstone was built with AI assistance (Claude). In the spirit of the
brief's rule ("keep BUILDLOG.md honest: where AI helped, where it was
wrong, what you changed") — this is a real account of that process, not a
formality.

## Where AI helped

- **Scaffolding the whole project structure** — package.json, folder
  layout, migrations, Docker Compose — in one pass, following the
  architecture described in the brief (three separate request paths:
  owner, customer site, visitor).
- **Boilerplate that's easy to get right but tedious to write by hand**:
  zod schemas, Express route wiring, the CORS/rate-limit/error-handler
  middleware stack.
- **The fallback-chain and safe-side-effect patterns** (`geoEnrichment.js`,
  `emailNotify.js`) — these are simple in shape (try A, catch, try B, catch,
  degrade) but easy to get subtly wrong (e.g. accidentally letting a
  rejected promise bubble past the try/catch and take the whole request
  down). AI wrote the first draft; the try/catch boundaries were then
  checked by hand — the actual assertion that failure-must-not-fail holds
  is done by a live test (`FAIL_EMAIL=true` end-to-end run, see
  EVIDENCE.md), not just by reading the code.
- **Test suite** — unit tests for the honeypot check, the geo fallback
  chain, and payload validation were written by AI and then actually
  executed (`npm test`, 14/14 passing) rather than trusted on sight.

## Where AI was wrong / needed correction

- **First draft used `DEFAULT gen_random_uuid()` in Postgres for primary
  keys**, requiring the `pgcrypto` extension. While testing the full
  request flow against an in-memory Postgres-compatible engine (`pg-mem`,
  used because Docker wasn't available in the build sandbox), this
  surfaced a real design smell: relying on a DB-side extension for ID
  generation adds a deploy-environment dependency for no real benefit here.
  Switched to generating UUIDs application-side (`uuid` package) before
  insert. This is a case where a testing limitation exposed an actual
  improvement worth keeping.
- **The initial end-to-end smoke-test script had two of its own bugs**
  (not application bugs): it reused one widget ID across a rate-limit
  burst test and a later "does a failing email still let the submission
  succeed" test, so the second check was contaminated by the first test's
  rate-limit state and failed for the wrong reason. Fixed by using a fresh
  widget per test phase. This was caught by actually reading the failure
  output rather than assuming a red test meant the app was broken.
- **`pg-mem` itself has a genuine bug** with `GROUP BY 1` (positional
  group-by) combined with `date_trunc`/`coalesce` in the select list —
  confirmed by reproducing it in isolation with zero application code
  involved (see EVIDENCE.md). This is not something AI "got wrong" in the
  app code; it's a limitation of the offline testing harness, called out
  explicitly rather than glossed over or silently worked around by
  rewriting a perfectly standard SQL query.

## What was verified, not just generated

- `npm install` was actually run; dependency resolution was checked, not
  assumed.
- Every `.js` file was syntax-checked (`node --check`).
- The server was actually started and hit with `curl` for the routes that
  don't need a database (health check, CORS preflight, malformed JSON,
  oversized payload, missing auth, 404).
- The full request flow (register -> create widget -> tenant isolation ->
  public config -> submit -> honeypot -> rate limit -> geo fallback -> email
  failure -> dashboard) was run end-to-end against a Postgres-compatible
  in-memory database, not just read over.

## What a reviewer should ask about

Any 2–3 lines in `src/routes/submissions.js` (the hardened core of this
capstone) or `src/services/geoEnrichment.js` — those are the files where
getting the error-handling boundaries right actually mattered, per the
brief's own framing of what makes this capstone hard.
