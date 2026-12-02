/**
 * Candidate token validation and case loading. Every candidate request goes
 * through `requireCase`, which scopes all later queries to one case.
 */
import {
  CandidateStateSchema,
  type CandidateState,
  type CompanyContext,
  type CompanyLayers,
  type CompanySources,
  type OfferVersion,
  OfferSchema,
} from '@offer/schema';
import { HttpError } from './http.ts';
import { admin } from './supabase.ts';
import { readToken, sha256Hex } from './tokens.ts';

export interface CaseRow {
  id: string;
  recruiter_id: string;
  role_title: string | null;
  level: string | null;
  location: string | null;
  company: Record<string, unknown>;
  company_sources: Record<string, string>;
  status: string;
  token_expires_at: string | null;
  revoked_at: string | null;
  candidate_deleted_at: string | null;
}

export async function requireCase(req: Request): Promise<CaseRow> {
  const token = readToken(req, 'x-case-token');
  const hash = await sha256Hex(token);
  const { data, error } = await admin()
    .from('cases')
    .select('id, recruiter_id, role_title, level, location, company, company_sources, status, token_expires_at, revoked_at, candidate_deleted_at')
    .eq('token_hash', hash)
    .maybeSingle();
  if (error) throw new HttpError(500, 'lookup_failed');
  if (!data) throw new HttpError(401, 'invalid_link', 'This link is not valid.');
  if (data.revoked_at || data.candidate_deleted_at) throw new HttpError(401, 'link_revoked', 'This link has been turned off.');
  if (data.token_expires_at && new Date(data.token_expires_at) < new Date()) {
    throw new HttpError(401, 'link_expired', 'This link has expired. Ask your recruiter for a new one.');
  }
  return data as CaseRow;
}

/** Split the case's company jsonb into recruiter and company layers. Recruiter notes are dropped. */
export function companyLayersFromCase(c: CaseRow): { recruiter: CompanyContext; company: CompanyContext; sources: CompanySources } {
  const recruiter: Record<string, unknown> = {};
  const company: Record<string, unknown> = {};
  const sources: Record<string, string> = {};
  for (const [k, v] of Object.entries(c.company ?? {})) {
    if (k === 'notes' || v === null || v === undefined) continue;
    const src = c.company_sources?.[k] === 'company' ? 'company' : 'recruiter';
    (src === 'company' ? company : recruiter)[k] = v;
    sources[k] = src;
  }
  return { recruiter: recruiter as CompanyContext, company: company as CompanyContext, sources: sources as CompanySources };
}

export async function loadState(caseId: string): Promise<CandidateState> {
  const { data } = await admin()
    .from('candidate_state')
    .select('company_overrides, assumptions, comparisons')
    .eq('case_id', caseId)
    .maybeSingle();
  const parsed = CandidateStateSchema.safeParse(data ?? {});
  return parsed.success ? parsed.data : CandidateStateSchema.parse({});
}

export async function loadVersions(caseId: string): Promise<OfferVersion[]> {
  const { data, error } = await admin()
    .from('offer_versions')
    .select('id, version, label, offer, field_confidence, source_snippets, company_facts, created_at')
    .eq('case_id', caseId)
    .order('version', { ascending: true });
  if (error) throw new HttpError(500, 'load_failed');
  return (data ?? []).map((v) => ({ ...v, offer: OfferSchema.parse(v.offer ?? {}) })) as OfferVersion[];
}

/** Everything the engine needs for the case's active (latest) offer version. */
export async function loadEngineInputs(c: CaseRow) {
  const [state, versions] = await Promise.all([loadState(c.id), loadVersions(c.id)]);
  const latest = versions.at(-1) ?? null;
  const split = companyLayersFromCase(c);
  const layers: CompanyLayers = {
    candidate: state.company_overrides,
    company: split.company,
    offer_letter: latest?.company_facts ?? {},
    recruiter: split.recruiter,
  };
  return { state, versions, latest, layers };
}

export async function recruiterName(recruiterId: string): Promise<{ name: string; photo_url: string | null }> {
  const { data } = await admin().from('recruiters').select('name, photo_url').eq('id', recruiterId).maybeSingle();
  return { name: data?.name ?? 'your recruiter', photo_url: data?.photo_url ?? null };
}

export async function logEvent(caseId: string | null, type: string, meta: Record<string, unknown> = {}) {
  await admin().from('events').insert({ case_id: caseId, type, meta });
}
