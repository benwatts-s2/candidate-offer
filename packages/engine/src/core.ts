/**
 * Core equity maths (spec 6.1–6.4, 6.6). Pure functions, no I/O.
 * Every number shown to a candidate comes from here, never from an LLM.
 */
import type { ConversionBasis } from '@offer/schema';

// ---------------------------------------------------------------------------
// 6.4 Discounting

export function pv(amount: number, years: number, discountRate: number): number {
  return amount / Math.pow(1 + discountRate, years);
}

// ---------------------------------------------------------------------------
// 6.1 / 6.6 Ownership and shares

export interface PriceInputs {
  preferredPricePerShare?: number;
  postMoneyUsd?: number;
  fullyDilutedShares?: number;
}

export function preferredPrice(p: PriceInputs): number | undefined {
  if (p.preferredPricePerShare && p.preferredPricePerShare > 0) return p.preferredPricePerShare;
  if (p.postMoneyUsd && p.fullyDilutedShares && p.fullyDilutedShares > 0) return p.postMoneyUsd / p.fullyDilutedShares;
  return undefined;
}

/** 6.6: which price converts dollar-denominated equity into shares. */
export function conversionPrice(
  basis: ConversionBasis | null | undefined,
  pricePref: number | undefined,
  price409a: number | undefined,
): { price: number | undefined; usedBasis: 'preferred' | '409a'; assumed: boolean } {
  if (basis === '409a') return { price: price409a, usedBasis: '409a', assumed: false };
  // preferred, unknown, stated_other (we can't know "other"), or missing: assume
  // preferred, the less generous reading.
  return { price: pricePref, usedBasis: 'preferred', assumed: basis !== 'preferred' };
}

export interface SharesInputs {
  sharesGranted?: number | null;
  equityStatedUsd?: number | null;
  ownershipPctStated?: number | null;
  conversionPrice?: number;
  fullyDilutedShares?: number;
}

export type SharesMethod = 'granted' | 'dollar_conversion' | 'ownership_pct' | 'unknown';

export function resolveShares(i: SharesInputs): { shares: number | undefined; method: SharesMethod } {
  if (i.sharesGranted != null && i.sharesGranted > 0) return { shares: i.sharesGranted, method: 'granted' };
  if (i.equityStatedUsd != null && i.equityStatedUsd > 0 && i.conversionPrice && i.conversionPrice > 0) {
    return { shares: i.equityStatedUsd / i.conversionPrice, method: 'dollar_conversion' };
  }
  if (i.ownershipPctStated != null && i.ownershipPctStated > 0 && i.fullyDilutedShares) {
    return { shares: i.ownershipPctStated * i.fullyDilutedShares, method: 'ownership_pct' };
  }
  return { shares: undefined, method: 'unknown' };
}

// ---------------------------------------------------------------------------
// 6.2 Future rounds, dilution and the growing preference stack

export interface RoundInput {
  name: string;
  dilution: number;
  poolRefresh: number;
  stepUp: number;
}

export interface RoundRow {
  name: string;
  postMoney: number;
  raise: number;
  ownership: number;
  investorOwnership: number;
  prefStack: number;
}

export interface DilutionResult {
  rounds: RoundRow[];
  ownershipExit: number;
  investorOwnershipExit: number;
  prefStackExit: number;
  postMoneyExit: number;
  /** ownership_exit / ownership_now */
  retention: number;
}

export function simulateRounds(args: {
  ownershipNow: number;
  investorOwnershipNow: number;
  postMoneyNow: number;
  prefStackNow: number;
  rounds: RoundInput[];
}): DilutionResult {
  let o = args.ownershipNow;
  let pInv = args.investorOwnershipNow;
  let post = args.postMoneyNow;
  let pref = args.prefStackNow;
  const rows: RoundRow[] = [];
  for (const r of args.rounds) {
    post = post * r.stepUp;
    const raise = r.dilution * post;
    o = o * (1 - r.poolRefresh) * (1 - r.dilution);
    pInv = pInv * (1 - r.poolRefresh) * (1 - r.dilution) + r.dilution;
    pref = pref + raise;
    rows.push({ name: r.name, postMoney: post, raise, ownership: o, investorOwnership: pInv, prefStack: pref });
  }
  return {
    rounds: rows,
    ownershipExit: o,
    investorOwnershipExit: pInv,
    prefStackExit: pref,
    postMoneyExit: post,
    retention: args.ownershipNow > 0 ? o / args.ownershipNow : 0,
  };
}

// ---------------------------------------------------------------------------
// 6.3 Exit scenarios and the simplified pooled waterfall

export function vestedFraction(monthsEmployed: number, vestingYears: number, cliffMonths: number): number {
  if (monthsEmployed < cliffMonths) return 0;
  if (vestingYears <= 0) return 1;
  return Math.min(1, Math.max(0, monthsEmployed / (vestingYears * 12)));
}

export interface WaterfallInputs {
  exitValue: number;
  ownershipExit: number;
  investorOwnershipExit: number;
  prefStackExit: number;
}

export interface WaterfallResult {
  investorsConvert: boolean;
  /** Proceeds left for common holders after preferences (only when investors don't convert). */
  remaining: number;
  /** Candidate's gross proceeds on 100% of their shares. */
  gross: number;
}

/**
 * Pooled waterfall: all preferred is one class of non-participating 1×
 * preference. Investors convert to common if their pro-rata share of the exit
 * is at least what the preference would pay them.
 */
export function waterfall(i: WaterfallInputs): WaterfallResult {
  const E = Math.max(0, i.exitValue);
  const investorsConvert = i.investorOwnershipExit * E >= i.prefStackExit;
  if (investorsConvert) {
    return { investorsConvert, remaining: E, gross: i.ownershipExit * E };
  }
  const remaining = Math.max(0, E - i.prefStackExit);
  const commonShare = 1 - i.investorOwnershipExit;
  const gross = commonShare > 0 ? (i.ownershipExit / commonShare) * remaining : 0;
  return { investorsConvert, remaining, gross };
}

export interface ProceedsInputs extends WaterfallInputs {
  vestedFraction: number;
  /** Total cost to exercise all granted options (0 for RSUs). */
  exerciseCost: number;
  exitTaxRate: number;
  discountRate: number;
  years: number;
}

export interface ProceedsResult extends WaterfallResult {
  grossVested: number;
  netPretax: number;
  netAfterTax: number;
  presentValue: number;
  /** True if the options would be under water, so a rational holder doesn't exercise. */
  underwater: boolean;
}

/**
 * Proceeds for one exit value. Spec 6.3 formula, with one deliberate guard:
 * if the vested shares are worth less than it costs to exercise them, nobody
 * would exercise, so net proceeds are floored at zero rather than going
 * negative. (This also keeps net_after_tax non-decreasing in E for 6.5.)
 */
export function proceeds(i: ProceedsInputs): ProceedsResult {
  const w = waterfall(i);
  const grossVested = w.gross * i.vestedFraction;
  const rawNet = grossVested - i.exerciseCost * i.vestedFraction;
  const underwater = rawNet < 0;
  const netPretax = Math.max(0, rawNet);
  const netAfterTax = netPretax - Math.max(0, netPretax) * i.exitTaxRate;
  const presentValue = pv(netAfterTax, i.years, i.discountRate);
  return { ...w, grossVested, netPretax, netAfterTax, presentValue, underwater };
}

// ---------------------------------------------------------------------------
// 6.7 Leave-early cost

export type OptionKind = 'iso' | 'nso' | 'rsu';

export interface LeaveCostInputs {
  shares: number;
  strikePrice: number;
  price409a: number | undefined;
  kind: OptionKind;
  leaveMonth: number;
  vestingYears: number;
  cliffMonths: number;
  ordinaryTaxRate: number;
  exerciseWindowDays: number;
}

export interface LeaveCostResult {
  vestedFraction: number;
  vestedShares: number;
  unvestedShares: number;
  cashToExercise: number;
  spread: number;
  taxNow: number;
  cashNeeded: number;
  deadlineDays: number;
  amtFlag: boolean;
  /** True if the 409A was unknown, so the spread (and NSO tax) could not be computed. */
  spreadUnknown: boolean;
}

export function leaveCost(i: LeaveCostInputs): LeaveCostResult {
  const vf = vestedFraction(i.leaveMonth, i.vestingYears, i.cliffMonths);
  const vestedShares = i.shares * vf;
  const unvestedShares = i.shares - vestedShares;
  if (i.kind === 'rsu') {
    return {
      vestedFraction: vf,
      vestedShares,
      unvestedShares,
      cashToExercise: 0,
      spread: 0,
      taxNow: 0,
      cashNeeded: 0,
      deadlineDays: i.exerciseWindowDays,
      amtFlag: false,
      spreadUnknown: false,
    };
  }
  const cashToExercise = vestedShares * i.strikePrice;
  const spreadUnknown = i.price409a == null;
  const spread = vestedShares * Math.max(0, (i.price409a ?? i.strikePrice) - i.strikePrice);
  const taxNow = i.kind === 'nso' ? spread * i.ordinaryTaxRate : 0;
  return {
    vestedFraction: vf,
    vestedShares,
    unvestedShares,
    cashToExercise,
    spread,
    taxNow,
    cashNeeded: cashToExercise + taxNow,
    deadlineDays: i.exerciseWindowDays,
    amtFlag: i.kind === 'iso' && spread > 0,
    spreadUnknown,
  };
}

// ---------------------------------------------------------------------------
// 6.5 Big tech

export interface BigTechInputs {
  base: number;
  bonus: number;
  signOn: number;
  initialGrantValue: number;
  vestSchedule: number[];
  refresherAnnual: number;
  stockGrowth: number;
}

export interface BigTechYear {
  year: number;
  cash: number;
  initialVest: number;
  refreshVest: number;
  total: number;
}

export function bigTechYears(i: BigTechInputs, years = 4): BigTechYear[] {
  const out: BigTechYear[] = [];
  for (let n = 1; n <= years; n++) {
    const growth = Math.pow(1 + i.stockGrowth, n - 1);
    const initialVest = i.initialGrantValue * (i.vestSchedule[n - 1] ?? 0) * growth;
    // One refresher granted at each anniversary, each vesting evenly over 4 years.
    const refreshVest = ((i.refresherAnnual * Math.min(n - 1, 4)) / 4) * growth;
    const cash = i.base + i.bonus + (n === 1 ? i.signOn : 0);
    out.push({ year: n, cash, initialVest, refreshVest, total: cash + initialVest + refreshVest });
  }
  return out;
}

export function cashYears(base: number, bonus: number, signOn: number, years = 4): number[] {
  return Array.from({ length: years }, (_, k) => base + bonus + (k === 0 ? signOn : 0));
}

/** Σ pv(x_n, n) for n = 1..len */
export function pvSeries(values: number[], discountRate: number): number {
  return values.reduce((s, x, k) => s + pv(x, k + 1, discountRate), 0);
}

// ---------------------------------------------------------------------------
// 6.5 Break-even exit value

export type BreakEvenResult =
  | { kind: 'cash_alone_matches'; gap: number }
  | { kind: 'found'; gap: number; exitValue: number; multipleOfPostMoney: number; years: number }
  | { kind: 'not_reachable'; gap: number; searchedUpTo: number; years: number };

/**
 * Find E* such that pv(net_after_tax(E*, full vest), T) = gap, by bisection on
 * [0, 1000 × post-money]. `netPvAt` must be non-decreasing in E.
 */
export function breakEven(args: {
  gap: number;
  postMoney: number;
  years: number;
  netPvAt: (exitValue: number) => number;
  tolerance?: number;
}): BreakEvenResult {
  const { gap, postMoney, years, netPvAt } = args;
  if (gap <= 0) return { kind: 'cash_alone_matches', gap };
  let lo = 0;
  let hi = 1000 * postMoney;
  if (netPvAt(hi) < gap) return { kind: 'not_reachable', gap, searchedUpTo: hi, years };
  const tol = args.tolerance ?? 0.01;
  for (let iter = 0; iter < 200; iter++) {
    const mid = (lo + hi) / 2;
    const v = netPvAt(mid);
    if (Math.abs(v - gap) <= tol) {
      lo = hi = mid;
      break;
    }
    if (v < gap) lo = mid;
    else hi = mid;
    if (hi - lo < 1e-6) break;
  }
  const exitValue = (lo + hi) / 2;
  return { kind: 'found', gap, exitValue, multipleOfPostMoney: postMoney > 0 ? exitValue / postMoney : 0, years };
}
