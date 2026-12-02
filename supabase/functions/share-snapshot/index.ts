/**
 * share-snapshot (spec 8.10). The candidate previews exactly what will be
 * shared; confirm recomputes the payload server-side and stores it only if
 * its hash matches the preview, so "preview matches payload exactly" holds.
 */
import { buildSnapshot, canonicalJson } from '@offer/engine';
import { ShareRequestSchema } from '@offer/schema';
import { loadEngineInputs, logEvent, requireCase } from '../_shared/case.ts';
import { HttpError, json, readJson, serve } from '../_shared/http.ts';
import { admin } from '../_shared/supabase.ts';
import { sha256Hex } from '../_shared/tokens.ts';

serve(async (req) => {
  const c = await requireCase(req);
  const parsed = ShareRequestSchema.safeParse(await readJson(req, 10_000));
  if (!parsed.success) throw new HttpError(400, 'invalid_request');
  const body = parsed.data;
  const db = admin();

  if (body.action === 'withdraw') {
    await db.from('shared_snapshots').delete().eq('case_id', c.id);
    return json({ ok: true });
  }

  const { state, latest, layers } = await loadEngineInputs(c);
  if (!latest) throw new HttpError(409, 'no_offer', 'Add your offer first.');
  const payload = buildSnapshot({
    offer: latest.offer,
    offerLabel: latest.label,
    company: layers,
    assumptions: state.assumptions,
    comparisons: state.comparisons,
    mode: body.mode,
    note: body.note,
    roleTitle: c.role_title,
  });
  const canonical = canonicalJson(payload);
  const hash = await sha256Hex(canonical);

  if (body.action === 'preview') {
    await logEvent(c.id, 'share_clicked');
    return json({ payload, hash });
  }

  if (body.hash !== hash) {
    throw new HttpError(409, 'preview_stale', 'Your numbers changed since the preview. Please check the preview again.');
  }
  const { data, error } = await db
    .from('shared_snapshots')
    .insert({ case_id: c.id, payload: JSON.parse(canonical), payload_hash: hash })
    .select('shared_at')
    .single();
  if (error) throw new HttpError(500, 'share_failed');
  await db.rpc('advance_case_status', { p_case_id: c.id, p_status: 'shared' });
  await logEvent(c.id, 'share_completed', { kind: body.mode });
  return json({ ok: true, shared_at: data.shared_at, hash });
});
