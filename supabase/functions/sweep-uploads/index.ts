/**
 * sweep-uploads: safety net that deletes any upload older than one hour
 * (spec 7.1). Run every 15 minutes from Supabase cron; see docs/DEPLOY.md.
 * Protected by a shared secret header, not a user token.
 */
import { HttpError, json, serve } from '../_shared/http.ts';
import { admin, UPLOAD_BUCKET } from '../_shared/supabase.ts';

const MAX_AGE_MS = 60 * 60 * 1000;

serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) throw new HttpError(401, 'unauthorised');
  const db = admin();
  const cutoff = Date.now() - MAX_AGE_MS;
  let removed = 0;

  // Top level holds one folder per case.
  const { data: folders } = await db.storage.from(UPLOAD_BUCKET).list('', { limit: 1000 });
  for (const folder of folders ?? []) {
    const { data: files } = await db.storage.from(UPLOAD_BUCKET).list(folder.name, { limit: 1000 });
    const old = (files ?? []).filter((f) => {
      const t = Date.parse(f.created_at ?? f.updated_at ?? '');
      return Number.isNaN(t) || t < cutoff;
    });
    if (old.length) {
      await db.storage.from(UPLOAD_BUCKET).remove(old.map((f) => `${folder.name}/${f.name}`));
      removed += old.length;
    }
  }
  return json({ ok: true, removed });
});
