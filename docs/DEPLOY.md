# Deploying Offer Decoder

You need the [Supabase CLI](https://supabase.com/docs/guides/cli), a Supabase project, an Anthropic API key and static hosting for the web app (Netlify, Cloudflare Pages, Vercel or similar).

## 1. Database

```bash
supabase link --project-ref YOUR-PROJECT-REF
```

```bash
supabase db push
```

```bash
psql "$SUPABASE_DB_URL" -f supabase/seed.sql
```

`seed.sql` loads the big-tech levels table. It's generated from `content/bigtech-levels.json` by `node scripts/generate-seed.mjs`. **Those ranges are placeholders and must be checked against current public data before launch.**

Add recruiters (SQL editor). Only these emails can sign in:

```sql
insert into recruiter_allowlist (email, is_admin) values
  ('ben@example.com', true),
  ('colleague@example.com', false);
```

## 2. Edge functions

```bash
supabase secrets set ANTHROPIC_API_KEY=sk-ant-... CRON_SECRET=$(openssl rand -hex 32) APP_ORIGIN=https://your-domain.example
```

Optional: `CLAUDE_MODEL` (default `claude-sonnet-5-5`, per spec 7).

```bash
npm run functions:sync
```

```bash
supabase functions deploy
```

`functions:sync` copies `packages/engine`, `packages/schema`, `config` and `content` into `supabase/functions/_shared/vendor`, so the functions run exactly the code the browser runs. Run it before every deploy (CI type-checks the result).

All functions use `verify_jwt = false` (see `supabase/config.toml`) because candidates and company contacts authenticate with link tokens, not Supabase accounts.

## 3. Upload sweeper (safety net)

`extract-offer` deletes each upload in a `finally` block. `sweep-uploads` deletes anything older than one hour. Schedule it every 15 minutes with `pg_cron` and `pg_net` (enable both under Database → Extensions). Store the secret in Vault rather than inline:

```sql
select vault.create_secret('YOUR-CRON-SECRET', 'cron_secret');
select cron.schedule('sweep-uploads', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/sweep-uploads',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb);
$$);
```

## 4. Auth

In the Supabase dashboard → Authentication:

* Enable email (magic link). Turn off other providers.
* Site URL: `https://your-domain.example`; redirect URL `https://your-domain.example/app`.

The `on_auth_user_created` trigger rejects any sign-up whose email isn't in `recruiter_allowlist`.

## 5. Web app

Set the build environment:

```
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_ANON_KEY=...
VITE_CANDIDATE_LINK_DAYS=60
```

Build with `npm run build` and publish `apps/web/dist` as a single-page app (all paths fall back to `index.html`). `apps/web/public/_headers` sets `Referrer-Policy: no-referrer`, `noindex` on candidate/company pages, and a strict CSP for Netlify/Cloudflare Pages. On other hosts, set the same headers.

## 6. Anthropic data retention

Configure the Anthropic organisation for the strictest retention setting available to it, and record which one in `docs/SECURITY.md`. Zero data retention requires an arrangement with Anthropic.

## 7. Smoke test

1. Sign in at `/app`, create a case, copy the link.
2. Open it in a private window, add an offer, view scenarios.
3. Check in the recruiter view that you see only status, no numbers.
4. Share, check the recruiter sees the snapshot, then delete from the candidate side and check the link stops working.
5. Run `eval/run-extraction-eval.mjs` against the 10 sample letters (see `eval/README.md`).
