/**
 * delete-case: "Delete my data" (spec 11.3). Hard-deletes candidate_state,
 * offer_versions and shared_snapshots, removes any stray uploads, and kills
 * the link. The recruiter keeps the case shell (status only, no offer data).
 */
import { logEvent, requireCase } from '../_shared/case.ts';
import { HttpError, json, readJson, serve } from '../_shared/http.ts';
import { admin, UPLOAD_BUCKET } from '../_shared/supabase.ts';

serve(async (req) => {
  const c = await requireCase(req);
  const body = (await readJson(req, 1_000)) as { confirm?: unknown };
  if (body.confirm !== 'DELETE') throw new HttpError(400, 'confirmation_required');
  const db = admin();

  const { data: files } = await db.storage.from(UPLOAD_BUCKET).list(c.id, { limit: 1000 });
  if (files?.length) await db.storage.from(UPLOAD_BUCKET).remove(files.map((f) => `${c.id}/${f.name}`));

  const { error } = await db.rpc('delete_candidate_data', { p_case_id: c.id });
  if (error) throw new HttpError(500, 'delete_failed');
  await logEvent(c.id, 'data_deleted');
  return json({ ok: true });
});
