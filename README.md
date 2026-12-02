# Offer Decoder

Helps candidates understand a start-up job offer, especially the equity. A recruiter creates a case and sends a private link. The candidate uploads their offer letter (or fills in a form) and gets a plain-English breakdown, bear/base/bull equity scenarios, what leaving early would cost, comparisons with big-tech, start-up and cash offers, and a list of questions to ask. Candidate data is private by default, and this is enforced in the database.

Built from `PRODUCT_SPEC.md` (v1, revision 2).

## Try it in 30 seconds (no backend needed)

```bash
npm install
```

```bash
npm run dev
```

Open <http://localhost:5173/demo/welcome>. The demo runs the full candidate flow with a fictional company. Data stays in your browser. Uploads aren't sent anywhere, and explanations use the reviewed fallback copy instead of Claude.

## What's where

```
apps/web             React + Vite + TS + Tailwind, React Router, TanStack Query, Recharts
packages/engine      Deterministic equity engine (pure TS, no I/O) + tests
packages/schema      Zod schemas, placeholder validator, API contracts
config/assumptions.ts  Every default, with rationale and source (renders /methodology)
content/             Glossary, flag copy, fallback templates, big-tech levels (human-reviewed)
supabase/migrations  Schema, RLS, privileges, service functions
supabase/functions   Edge functions (Deno): case-access, company-access, extract-offer,
                     explain-results, generate-negotiation, share-snapshot, delete-case, sweep-uploads
supabase/tests       RLS tests that run against a throwaway local Postgres
eval/                Extraction accuracy harness (M4)
docs/                DEPLOY.md, SECURITY.md, DECISIONS.md
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Web app on :5173 |
| `npm test` | Engine + schema tests, including all 16 spec fixtures |
| `npm run test:coverage` | Same, enforcing 100% function coverage on the engine |
| `npm run test:db` | Migrations + 51 RLS/privilege assertions on a local Postgres (needs `initdb`/`pg_ctl`; no Docker) |
| `npm run functions:check` | Syncs shared code into the functions and type-checks them with Deno |
| `npm run lint` / `npm run typecheck` / `npm run build` | The usual |

CI (`.github/workflows/ci.yml`) runs all of these.

## How the numbers stay honest

* **Every number comes from `packages/engine`.** The same code runs in the browser (instant slider feedback) and in edge functions (share snapshots, explanations).
* **Claude can't write numbers.** It gets a dictionary of named values with descriptions only, and writes `{{key}}` placeholders. Code rejects any text with a digit, a number word, a currency or % sign, or an unknown key, retries once, then uses a hand-written template. Code substitutes the real values. See `packages/schema/src/placeholders.ts`.
* **Extraction is the only Claude call that outputs numbers**, and the candidate confirms every field before it's used.
* **Defaults are conservative**, and `/methodology` is generated from `config/assumptions.ts`, so it can't drift from the code.

## Setting up the real backend

See [docs/DEPLOY.md](docs/DEPLOY.md). In short: create a Supabase project, push the migrations, set the `ANTHROPIC_API_KEY` and `CRON_SECRET` secrets, deploy the functions, add recruiter emails to `recruiter_allowlist`, and set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` for the web app.

## Before launch

The spec's open questions and `[ASSUMPTION]` items are still open: placement-data approval, client confidentiality terms, default assumptions review, baseline metrics, sample letters, tax scope, domain and allowlist. They're tracked in [docs/DECISIONS.md](docs/DECISIONS.md), along with the places where the build interprets or departs from the spec.
