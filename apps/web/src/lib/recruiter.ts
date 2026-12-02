/** Recruiter data access. All calls run as the logged-in recruiter under RLS. */
import type { SnapshotPayload } from '@offer/engine';
import type { CaseStatus, Outcome, RecruiterCompany } from '@offer/schema';
import { CANDIDATE_LINK_DAYS, supabase } from './supabase.ts';
import { newToken, sha256Hex } from './tokens.ts';

export interface CaseRecord {
  id: string;
  recruiter_id: string;
  candidate_label: string | null;
  role_title: string | null;
  level: string | null;
  location: string | null;
  company: RecruiterCompany;
  company_sources: Record<string, string>;
  status: CaseStatus;
  token_expires_at: string | null;
  revoked_at: string | null;
  candidate_deleted_at: string | null;
  offer_received_at: string | null;
  outcome: Outcome;
  outcome_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompanyRequestRecord {
  id: string;
  case_id: string;
  expires_at: string;
  revoked_at: string | null;
  submitted_at: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

const db = () => {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
};

const CASE_COLUMNS =
  'id, recruiter_id, candidate_label, role_title, level, location, company, company_sources, status, token_expires_at, revoked_at, candidate_deleted_at, offer_received_at, outcome, outcome_at, created_at, updated_at';

export async function listCases(): Promise<(CaseRecord & { company_info_requests: Pick<CompanyRequestRecord, 'submitted_at' | 'revoked_at' | 'expires_at'>[] })[]> {
  const { data, error } = await db()
    .from('cases')
    .select(`${CASE_COLUMNS}, company_info_requests(submitted_at, revoked_at, expires_at)`)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data as never;
}

export async function getCase(id: string): Promise<CaseRecord> {
  const { data, error } = await db().from('cases').select(CASE_COLUMNS).eq('id', id).single();
  if (error) throw error;
  return data as CaseRecord;
}

function sourcesFor(company: RecruiterCompany, existing: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(company)) {
    if (k === 'notes' || v === undefined || v === null || v === '') continue;
    // Keep `company` as the source only if the recruiter didn't change the value.
    out[k] = existing[k] ?? 'recruiter';
  }
  return out;
}

export async function createCase(input: {
  candidate_label: string | null;
  role_title: string | null;
  level: string | null;
  location: string | null;
  company: RecruiterCompany;
}): Promise<{ record: CaseRecord; token: string }> {
  const token = newToken();
  const { data: user } = await db().auth.getUser();
  const { data, error } = await db()
    .from('cases')
    .insert({
      ...input,
      recruiter_id: user.user!.id,
      company_sources: sourcesFor(input.company),
      token_hash: await sha256Hex(token),
      token_expires_at: new Date(Date.now() + CANDIDATE_LINK_DAYS * 86_400_000).toISOString(),
    })
    .select(CASE_COLUMNS)
    .single();
  if (error) throw error;
  return { record: data as CaseRecord, token };
}

export async function updateCase(
  id: string,
  patch: Partial<Pick<CaseRecord, 'candidate_label' | 'role_title' | 'level' | 'location' | 'offer_received_at' | 'outcome' | 'outcome_at'>> & { company?: RecruiterCompany },
  previous?: CaseRecord,
) {
  const body: Record<string, unknown> = { ...patch };
  if (patch.company) {
    const prevSources = previous?.company_sources ?? {};
    const keep: Record<string, string> = {};
    for (const [k, v] of Object.entries(prevSources)) {
      if (v === 'company' && JSON.stringify(previous?.company[k as keyof RecruiterCompany]) === JSON.stringify(patch.company[k as keyof RecruiterCompany])) keep[k] = 'company';
    }
    body.company_sources = sourcesFor(patch.company, keep);
  }
  const { error } = await db().from('cases').update(body).eq('id', id);
  if (error) throw error;
}

/** New candidate link. The old one stops working immediately. */
export async function regenerateLink(id: string): Promise<string> {
  const token = newToken();
  const { error } = await db()
    .from('cases')
    .update({ token_hash: await sha256Hex(token), revoked_at: null, token_expires_at: new Date(Date.now() + CANDIDATE_LINK_DAYS * 86_400_000).toISOString() })
    .eq('id', id);
  if (error) throw error;
  return token;
}

export async function revokeLink(id: string) {
  const { error } = await db().from('cases').update({ revoked_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export async function deleteCase(id: string) {
  const { error } = await db().from('cases').delete().eq('id', id);
  if (error) throw error;
}

export async function listCompanyRequests(caseId: string): Promise<CompanyRequestRecord[]> {
  const { data, error } = await db().from('company_info_requests').select('*').eq('case_id', caseId).order('created_at', { ascending: false });
  if (error) throw error;
  return data as CompanyRequestRecord[];
}

export async function createCompanyRequest(caseId: string): Promise<string> {
  const token = newToken();
  // Only one open request at a time: revoke any unsubmitted ones.
  await db().from('company_info_requests').update({ revoked_at: new Date().toISOString() }).eq('case_id', caseId).is('submitted_at', null).is('revoked_at', null);
  const { error } = await db().from('company_info_requests').insert({ case_id: caseId, token_hash: await sha256Hex(token) });
  if (error) throw error;
  await db().from('events').insert({ case_id: caseId, type: 'company_request_sent', meta: {} });
  return token;
}

export async function revokeCompanyRequest(id: string) {
  const { error } = await db().from('company_info_requests').update({ revoked_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export async function latestSnapshot(caseId: string): Promise<{ payload: SnapshotPayload; shared_at: string } | null> {
  const { data, error } = await db().from('shared_snapshots').select('payload, shared_at').eq('case_id', caseId).order('shared_at', { ascending: false }).limit(1);
  if (error) throw error;
  return (data?.[0] as never) ?? null;
}

export async function caseEvents(caseId: string): Promise<{ type: string; created_at: string }[]> {
  const { data, error } = await db().from('events').select('type, created_at').eq('case_id', caseId).order('created_at', { ascending: true }).limit(500);
  if (error) throw error;
  return data ?? [];
}

export async function me(): Promise<{ id: string; name: string; photo_url: string | null; is_admin: boolean } | null> {
  const { data: u } = await db().auth.getUser();
  if (!u.user) return null;
  const { data } = await db().from('recruiters').select('id, name, photo_url, is_admin').eq('id', u.user.id).maybeSingle();
  return data;
}

export async function updateMe(patch: { name?: string; photo_url?: string | null }) {
  const { data: u } = await db().auth.getUser();
  const { error } = await db().from('recruiters').update(patch).eq('id', u.user!.id);
  if (error) throw error;
}

export async function outcomeMetrics() {
  const { data, error } = await db().rpc('outcome_metrics');
  if (error) throw error;
  return (data?.[0] ?? null) as { tool_cases: number; decided: number; accepted: number; acceptance_rate: number | null; median_days_to_accept: number | null } | null;
}

export async function baselines() {
  const { data, error } = await db().from('baseline_metrics').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return data as { id: string; label: string; acceptance_rate: number; median_days_to_accept: number; period: string; created_at: string }[];
}

export async function addBaseline(b: { label: string; acceptance_rate: number; median_days_to_accept: number; period: string }) {
  const { data: u } = await db().auth.getUser();
  const { error } = await db().from('baseline_metrics').insert({ ...b, entered_by: u.user!.id });
  if (error) throw error;
}
