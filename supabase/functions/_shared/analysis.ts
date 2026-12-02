/**
 * Runs the deterministic engine server-side on the stored candidate state,
 * exactly as the browser does, and builds the named-value dictionary.
 */
import {
  analyse,
  buildFacts,
  buildNamedValues,
  computeIssues,
  runComparison,
  summariseBenchmarks,
  type BenchmarkSummary,
} from '@offer/engine';
import { type CaseRow, loadEngineInputs, recruiterName } from './case.ts';
import { HttpError } from './http.ts';
import { admin } from './supabase.ts';

export async function benchmarkFor(roleFamily: string | undefined, level: string | null, location: string | null): Promise<BenchmarkSummary | null> {
  if (!roleFamily || !level || !location) return null;
  const { data } = await admin()
    .from('benchmarks')
    .select('base_usd, bonus_usd, equity_pct, period')
    .ilike('role_family', roleFamily)
    .ilike('level', level)
    .ilike('location', location)
    .limit(5000);
  return summariseBenchmarks(
    (data ?? []).map((r) => ({
      base_usd: Number(r.base_usd),
      bonus_usd: r.bonus_usd == null ? null : Number(r.bonus_usd),
      equity_pct: r.equity_pct == null ? null : Number(r.equity_pct),
      period: r.period as string,
    })),
  );
}

export async function analyseCase(c: CaseRow, comparisonId: string | null) {
  const { state, latest, layers } = await loadEngineInputs(c);
  if (!latest) throw new HttpError(409, 'no_offer', 'Add your offer first.');
  const a = analyse({ offer: latest.offer, company: layers, assumptions: state.assumptions });
  const comparisons = state.comparisons.map((x) => ({ id: x.id, result: runComparison(a, x, state.assumptions) }));
  const chosen = (comparisonId ? comparisons.find((x) => x.id === comparisonId) : comparisons[0])?.result ?? null;
  const recruiter = await recruiterName(c.recruiter_id);
  const values = buildNamedValues(a, { comparison: chosen, recruiterName: recruiter.name.split(' ')[0] });
  const facts = buildFacts(a, chosen);
  const benchmark = await benchmarkFor(state.assumptions.roleFamily, latest.offer.level ?? c.level, latest.offer.location ?? c.location);
  const largestGap = comparisons.length ? Math.max(...comparisons.map((x) => x.result.gap)) : null;
  const issues = computeIssues(latest.offer, a, { benchmark, largestGap });
  return { a, values, facts, issues, latest, state };
}
