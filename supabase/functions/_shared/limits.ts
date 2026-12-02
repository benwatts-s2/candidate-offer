/** Per-case daily limits (spec 7.5). */
import { HttpError } from './http.ts';
import { admin } from './supabase.ts';

export const DAILY_LIMITS = { extractions: 10, generations: 30 };

export async function checkLimit(caseId: string, kind: 'extractions' | 'generations') {
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await admin().from('usage').select('extractions, generations').eq('case_id', caseId).eq('date', today).maybeSingle();
  const used = data?.[kind] ?? 0;
  if (used >= DAILY_LIMITS[kind]) {
    throw new HttpError(429, 'daily_limit', 'You have reached today\'s limit. You can still use the manual form and everything else.');
  }
}

export async function recordUsage(caseId: string, kind: 'extractions' | 'generations', tokens: number) {
  await admin().rpc('bump_usage', {
    p_case_id: caseId,
    p_extractions: kind === 'extractions' ? 1 : 0,
    p_generations: kind === 'generations' ? 1 : 0,
    p_tokens: tokens,
  });
}
