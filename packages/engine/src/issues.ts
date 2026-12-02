/**
 * Negotiation rules engine (spec 6.11 step 1). Produces candidate-specific
 * issues with severity. Claude (or the fallback templates) turns these into
 * questions and negotiation points; it never decides what the issues are.
 */
import type { Offer } from '@offer/schema';
import type { Analysis } from './analyse.ts';
import type { BenchmarkSummary } from './benchmarks.ts';

export type IssueSeverity = 'high' | 'medium' | 'low';
export type IssueKind = 'question' | 'negotiate' | 'both';

export type IssueId =
  | 'missing_fd'
  | 'missing_share_count'
  | 'missing_strike'
  | 'missing_409a'
  | 'missing_pref_stack'
  | 'missing_exercise_window'
  | 'missing_vesting'
  | 'dollar_basis_unknown'
  | 'dollar_conversion_preferred'
  | 'short_exercise_window'
  | 'large_leave_cost'
  | 'large_pref_stack'
  | 'base_below_market'
  | 'equity_below_market'
  | 'no_acceleration'
  | 'early_exercise'
  | 'refresh_policy'
  | 'big_gap_vs_comparison';

export interface Issue {
  id: IssueId;
  severity: IssueSeverity;
  kind: IssueKind;
}

const SEV: Record<IssueSeverity, number> = { high: 0, medium: 1, low: 2 };

export interface IssueContext {
  benchmark?: BenchmarkSummary | null;
  /** Largest PV gap vs any comparison, positive = other offer worth more in cash terms. */
  largestGap?: number | null;
}

export function computeIssues(offer: Offer, a: Analysis, ctx: IssueContext = {}): Issue[] {
  const out: Issue[] = [];
  const add = (id: IssueId, severity: IssueSeverity, kind: IssueKind) => out.push({ id, severity, kind });
  const flag = (id: string) => a.flags.some((f) => f.id === id);
  const eq = a.equity;
  const isOption = eq ? eq.kind !== 'rsu' : offer.equity_type !== 'rsu';

  if (a.missing.includes('fully_diluted_shares') || flag('fd_estimated')) add('missing_fd', 'high', 'question');
  if (flag('missing_share_count')) add('missing_share_count', 'high', 'question');
  if (isOption && offer.strike_price_usd == null && offer.equity_type !== 'rsu') add('missing_strike', 'medium', 'question');
  if (a.company.latest_409a_per_share.value === undefined && isOption) add('missing_409a', 'medium', 'question');
  if (a.prefStackNowEstimated) add('missing_pref_stack', 'medium', 'question');
  if (isOption && offer.exercise_window_post_termination_days == null) add('missing_exercise_window', 'medium', 'question');
  if (offer.vesting_years == null || offer.cliff_months == null) add('missing_vesting', 'low', 'question');

  if (flag('dollar_basis_unknown')) add('dollar_basis_unknown', 'high', 'question');
  else if (eq?.conversion && eq.conversion.usedBasis === 'preferred') add('dollar_conversion_preferred', 'low', 'question');

  if (eq && isOption && eq.exerciseWindowDays <= 90) add('short_exercise_window', 'high', 'negotiate');

  if (a.leave && a.cash.base > 0 && a.leave.cashNeeded > 0.25 * a.cash.base) add('large_leave_cost', 'medium', 'both');
  if (flag('large_pref_stack')) add('large_pref_stack', 'medium', 'question');

  const b = ctx.benchmark;
  if (b && a.cash.base > 0 && a.cash.base < b.base.p50) add('base_below_market', a.cash.base < b.base.p25 ? 'high' : 'medium', 'negotiate');
  if (b?.equityPct && eq && eq.ownershipNow < b.equityPct.p50) {
    add('equity_below_market', eq.ownershipNow < b.equityPct.p25 ? 'high' : 'medium', 'negotiate');
  }

  if (eq && flag('no_acceleration')) add('no_acceleration', 'low', 'question');
  if (eq && isOption && offer.early_exercise_allowed == null) add('early_exercise', 'low', 'question');
  if (eq) add('refresh_policy', 'low', 'question');
  if (ctx.largestGap != null && a.cash.pv4 > 0 && ctx.largestGap > 0.15 * a.cash.pv4) add('big_gap_vs_comparison', 'medium', 'negotiate');

  return out.sort((x, y) => SEV[x.severity] - SEV[y.severity]);
}
