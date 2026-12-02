/**
 * company-access: the company contact's one-time form (spec 6.8).
 * The company link can write only company fields and reads nothing about
 * the candidate: no offer, no analysis, no candidate label.
 */
import { CompanyAccessRequestSchema, type CompanyLoadResponse } from '@offer/schema';
import { logEvent, recruiterName } from '../_shared/case.ts';
import { HttpError, json, readJson, serve } from '../_shared/http.ts';
import { admin } from '../_shared/supabase.ts';
import { readToken, sha256Hex } from '../_shared/tokens.ts';

serve(async (req) => {
  const token = readToken(req, 'x-company-token');
  const db = admin();
  const { data: r } = await db
    .from('company_info_requests')
    .select('id, case_id, expires_at, revoked_at, submitted_at, payload')
    .eq('token_hash', await sha256Hex(token))
    .maybeSingle();
  if (!r) throw new HttpError(401, 'invalid_link', 'This link is not valid.');
  if (r.revoked_at) throw new HttpError(401, 'link_revoked', 'This link has been turned off.');
  if (new Date(r.expires_at) < new Date()) throw new HttpError(401, 'link_expired', 'This link has expired.');

  const parsed = CompanyAccessRequestSchema.safeParse(await readJson(req, 20_000));
  if (!parsed.success) throw new HttpError(400, 'invalid_request');
  const body = parsed.data;

  if (body.action === 'load') {
    // Only what the form needs to show context. Nothing about the candidate.
    const { data: c } = await db.from('cases').select('role_title, company, recruiter_id').eq('id', r.case_id).single();
    const res: CompanyLoadResponse = {
      company_name: (c?.company as Record<string, unknown> | null)?.company_name as string ?? null,
      role_title: c?.role_title ?? null,
      recruiter_name: (await recruiterName(c!.recruiter_id)).name,
      status: r.submitted_at ? 'submitted' : 'open',
      payload: r.submitted_at ? {} : r.payload,
    };
    return json(res);
  }

  if (r.submitted_at) throw new HttpError(409, 'already_submitted', 'These details have already been submitted. Thank you.');

  const { error } = await db.from('company_info_requests').update({ payload: body.payload }).eq('id', r.id).is('submitted_at', null);
  if (error) throw new HttpError(500, 'save_failed');

  if (body.action === 'submit') {
    const { error: mergeError } = await db.rpc('merge_company_submission', { p_request_id: r.id });
    if (mergeError) throw new HttpError(409, 'already_submitted');
    await logEvent(r.case_id, 'company_request_submitted');
  }
  return json({ ok: true, status: body.action === 'submit' ? 'submitted' : 'open' });
});
