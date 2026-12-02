# Security and privacy model

## Who can see what

| Data | Candidate | Recruiter | Company contact |
|---|---|---|---|
| Case shell (role, company context they entered, status) | Company context only (no recruiter notes, no candidate label) | Own cases only (RLS) | Company name and role title only |
| `candidate_state`, `offer_versions` | Yes, via link token | **Never.** No table privileges, no RLS policies | Never |
| `shared_snapshots` | Creates and withdraws | Own cases, read-only | Never |
| Company submission | As "Provided by the company" values | Own cases | Writes only the six cap-table fields + notes |
| `events` | Writes (no offer values) | Own cases, read | Never |

Enforcement lives in `supabase/migrations/20261202000000_init.sql` and is tested by `supabase/tests/rls_test.sql` (51 assertions, including that recruiters and anon can't read candidate tables or call the service-only functions).

## Link tokens

* 256 random bits, base64url, generated in the recruiter's browser. Only the SHA-256 hash is stored.
* Carried in the URL **fragment** (`/c/welcome#token`), so it never reaches server logs, analytics or `Referer` headers. Sent to edge functions in an `x-case-token` header.
* Candidate links expire after 60 days (configurable), can be revoked or regenerated, and die when the candidate deletes their data.
* Company links expire after 14 days, are single-use (editable until submitted) and revocable. Creating a new request revokes any open one.
* Because only hashes are stored, the recruiter app keeps the raw link in that recruiter's browser (`localStorage`) so they can copy it again. On another device they regenerate, which kills the old link.

## Uploads

Private bucket `offer-uploads`, 10 MB limit, MIME allowlist (pdf, png, jpeg, heic, txt), signed upload URLs scoped to `case_id/uuid`. `extract-offer` checks the path belongs to the caller's case, and deletes the file in `finally`. `sweep-uploads` removes anything older than one hour. HEIC photos are converted to JPEG in the browser because Claude reads JPEG/PNG.

## Logging

Edge functions log error codes only, never request bodies, offer values or document text. Analytics events (`events` table) carry a type plus a small whitelisted `meta` (slider name, comparison kind, a count, a reason code), enforced by a strict Zod schema and a 512-byte DB check. No third-party trackers.

## Claude

* Server-side only; the key is an edge-function secret.
* Structured outputs constrain the response shape; Zod validates again; one retry; then fallback (manual form, or reviewed templates).
* Server-side refusal fallback (`fallbacks: "default"`) is enabled so a false-positive safety decline doesn't fail a candidate's request.
* Offer letters are wrapped as data and the prompt says to ignore instructions inside them.
* Per-case limits: 10 extractions and 30 generations per day; token usage logged per case in `usage`.
* **Retention:** use the strictest retention setting available to the organisation. *To fill in before launch: which setting is configured.*

## Headers

`Referrer-Policy: no-referrer` everywhere, `X-Robots-Tag: noindex` plus a runtime `<meta name="robots">` on candidate, company and demo pages, strict CSP (`script-src 'self'`, `connect-src` limited to Supabase), `frame-ancestors 'none'`. See `apps/web/public/_headers`.

## Delete my data

`delete-case` removes any stray uploads, then `delete_candidate_data()` hard-deletes `candidate_state`, `offer_versions` and `shared_snapshots`, nulls the token hash, and sets `revoked_at` and `candidate_deleted_at`. The recruiter keeps only the case shell and the event timeline, which holds no values.
