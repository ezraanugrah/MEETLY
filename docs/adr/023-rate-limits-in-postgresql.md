# ADR 023 — Rate limits in PostgreSQL

- **Status:** accepted, implemented in Phase 2 (2026-12-04).
- **Context:** API §10 sets limits such as 10 sign-in attempts per 15 minutes per IP and per email. On Vercel every request may hit a different function instance, so an in-memory counter does nothing. Redis would be a new paid or third-party service.

## Decision

- Table `rate_limit_counters (key, window_start, count)`; one atomic `INSERT … ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count` per rule and request (fixed windows).
- Keys are `<rule>:<first 32 chars of base64url SHA-256 of the lower-cased subject>`: no raw IP or email is stored.
- Over the limit: `429 RATE_LIMITED`, `Retry-After` header and `retryAfterSeconds` (seconds left in the window).
- Old counters (more than a day) were deleted on about 1 % of calls until Phase 3. Since task 3.6 the cleanup job deletes them ([ADR 031](031-cleanup-and-openapi.md)).
- The client IP is the socket address locally and `X-Forwarded-For` on Vercel (`trustProxy`), which Vercel overwrites.

## Consequences

- One or two extra small writes on sign-in, registration, guest creation, password change and account deletion; none on other endpoints.
- Fixed windows allow up to twice the limit across a window boundary; acceptable for these limits.
- Many Indonesian mobile users share one public IP (carrier-grade NAT); the per-IP limits may need raising after the pilot. "300 per minute per account" for other endpoints and the progressive delay after failed logins are left for Phase 8.
