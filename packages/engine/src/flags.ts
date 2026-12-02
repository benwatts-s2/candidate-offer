/**
 * Educational flags (spec 6.10). Rule-based, not calculations. Copy lives in
 * content/flags.json (human-reviewed); the engine only decides which apply.
 */
import type { Offer } from '@offer/schema';
import { extendedExerciseWindowDays, largePrefStackThreshold } from '../../../config/assumptions.ts';
import type { Analysis } from './analyse.ts';

export type FlagId =
  | 'short_exercise_window'
  | 'exercise_window_assumed'
  | 'extended_exercise_window'
  | 'dollar_basis_unknown'
  | 'iso_100k_limit'
  | 'amt_exposure'
  | 'election_83b'
  | 'qsbs'
  | 'strike_vs_prices'
  | 'missing_share_count'
  | 'missing_fd'
  | 'fd_estimated'
  | 'no_acceleration'
  | 'large_pref_stack'
  | 'equity_type_unknown'
  | 'vesting_assumed'
  | 'rsu_illiquid'
  | 'strike_unknown'
  | 'pref_stack_estimated';

export type FlagTone = 'critical' | 'warning' | 'info' | 'positive';

export interface Flag {
  id: FlagId;
  tone: FlagTone;
}

const TONE: Record<FlagId, FlagTone> = {
  short_exercise_window: 'warning',
  exercise_window_assumed: 'warning',
  extended_exercise_window: 'positive',
  dollar_basis_unknown: 'warning',
  iso_100k_limit: 'info',
  amt_exposure: 'info',
  election_83b: 'info',
  qsbs: 'info',
  strike_vs_prices: 'info',
  missing_share_count: 'critical',
  missing_fd: 'critical',
  fd_estimated: 'warning',
  no_acceleration: 'info',
  large_pref_stack: 'warning',
  equity_type_unknown: 'warning',
  vesting_assumed: 'info',
  rsu_illiquid: 'info',
  strike_unknown: 'warning',
  pref_stack_estimated: 'warning',
};

const ORDER: FlagTone[] = ['critical', 'warning', 'positive', 'info'];

export function computeFlags(offer: Offer, a: Omit<Analysis, 'flags'>): Flag[] {
  const ids = new Set<FlagId>();
  const eq = a.equity;
  const hasEquity =
    (offer.shares_granted ?? 0) > 0 || (offer.equity_stated_usd ?? 0) > 0 || (offer.ownership_pct_stated ?? 0) > 0;

  if (a.missing.includes('fully_diluted_shares')) ids.add('missing_fd');
  if (a.estimateReasons.includes('fully_diluted_shares_estimated')) ids.add('fd_estimated');
  if (a.missing.includes('share_count') || (offer.equity_type && offer.equity_type !== 'unknown' && !hasEquity)) {
    ids.add('missing_share_count');
  }
  if (a.prefStackNowEstimated) ids.add('pref_stack_estimated');

  if (eq) {
    const isOption = eq.kind !== 'rsu';
    if (isOption) {
      if (eq.exerciseWindowAssumed) ids.add('exercise_window_assumed');
      if (eq.exerciseWindowDays <= 90) ids.add('short_exercise_window');
      else if (eq.exerciseWindowDays >= extendedExerciseWindowDays.value) ids.add('extended_exercise_window');
      if (offer.strike_price_usd == null) ids.add('strike_unknown');
      if (eq.pricePreferred !== undefined && eq.strike > 0 && eq.strike < eq.pricePreferred) ids.add('strike_vs_prices');
    } else {
      ids.add('rsu_illiquid');
    }
    if (eq.kind === 'iso') {
      ids.add('amt_exposure');
      // ISO $100k rule: options first exercisable in any year with grant-date
      // fair value above $100k are treated as NSOs. Approximate fair value with
      // the 409A (strike is usually set at the 409A).
      const fmv = eq.price409a ?? eq.strike;
      if ((eq.shares * fmv) / Math.max(1, eq.vestingYears) > 100_000) ids.add('iso_100k_limit');
    }
    if (eq.conversion?.basisAssumed) ids.add('dollar_basis_unknown');
    if (eq.kindAssumed) ids.add('equity_type_unknown');
    if (eq.vestingAssumed) ids.add('vesting_assumed');
    if (!offer.acceleration_terms || !offer.acceleration_terms.trim()) ids.add('no_acceleration');
    if (offer.early_exercise_allowed) ids.add('election_83b');
    ids.add('qsbs');
  } else if (hasEquity && offer.equity_stated_usd && (offer.equity_conversion_basis ?? 'unknown') !== 'preferred' && offer.equity_conversion_basis !== '409a') {
    ids.add('dollar_basis_unknown');
  }

  if (a.scenarios && a.dilution) {
    const baseExit = a.scenarios.base.exitValue;
    if (baseExit > 0 && a.dilution.prefStackExit > largePrefStackThreshold.value * baseExit) ids.add('large_pref_stack');
  }

  return Array.from(ids)
    .map((id) => ({ id, tone: TONE[id] }))
    .sort((x, y) => ORDER.indexOf(x.tone) - ORDER.indexOf(y.tone));
}
