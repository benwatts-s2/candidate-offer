/**
 * Comparisons (spec 6.5): big tech, competing start-up, cash alternative.
 */
import type { BigTechComparison, CandidateAssumptions, CashComparison, StartupComparison } from '@offer/schema';
import { bigTechRefresherFraction, bigTechStockGrowth } from '../../../config/assumptions.ts';
import { type Analysis, analyse, equityByYear, netPvAtExit } from './analyse.ts';
import { type BigTechYear, type BreakEvenResult, bigTechYears, breakEven, cashYears, pvSeries } from './core.ts';

export interface YearBar {
  year: number;
  liquid: number;
  illiquid: number;
}

export interface ComparisonResult {
  kind: 'bigtech' | 'startup' | 'manual_cash';
  label: string;
  /** The other offer, by year. */
  other: YearBar[];
  /** This offer, by year. */
  ours: YearBar[];
  otherPv4: number;
  oursCashPv4: number;
  /** Value the start-up's equity must make up in present-value terms. */
  gap: number;
  breakEven: BreakEvenResult | null;
  bigTechYears?: BigTechYear[];
  competing?: Analysis;
}

export function defaultRefresher(initialGrantValue: number): number {
  return (initialGrantValue / 4) * bigTechRefresherFraction.value;
}

function ourBars(a: Analysis): YearBar[] {
  const eq = equityByYear(a);
  return a.cash.byYear.map((c, i) => ({ year: i + 1, liquid: c, illiquid: eq[i] }));
}

function breakEvenFor(a: Analysis, gap: number): BreakEvenResult | null {
  if (!a.scenarios || a.postMoneyNow === undefined) {
    return gap <= 0 ? { kind: 'cash_alone_matches', gap } : null;
  }
  const years = a.scenarios.base.years;
  return breakEven({ gap, postMoney: a.postMoneyNow, years, netPvAt: (E) => netPvAtExit(a, E, years) });
}

export function compareBigTech(a: Analysis, c: BigTechComparison): ComparisonResult {
  const years = bigTechYears({
    base: c.base,
    bonus: c.bonus,
    signOn: c.signOn,
    initialGrantValue: c.initialGrantValue,
    vestSchedule: c.vestSchedule,
    refresherAnnual: c.refresherAnnual ?? defaultRefresher(c.initialGrantValue),
    stockGrowth: c.stockGrowth ?? bigTechStockGrowth.value,
  });
  const dr = a.assumptions.discountRate;
  const otherPv4 = pvSeries(years.map((y) => y.total), dr);
  const gap = otherPv4 - a.cash.pv4;
  return {
    kind: 'bigtech',
    label: c.label,
    // Big-tech RSUs at a public company are effectively liquid on vest.
    other: years.map((y) => ({ year: y.year, liquid: y.total, illiquid: 0 })),
    ours: ourBars(a),
    otherPv4,
    oursCashPv4: a.cash.pv4,
    gap,
    breakEven: breakEvenFor(a, gap),
    bigTechYears: years,
  };
}

export function compareCash(a: Analysis, c: CashComparison): ComparisonResult {
  const byYear = cashYears(c.base, c.bonus, c.signOn);
  const otherPv4 = pvSeries(byYear, a.assumptions.discountRate);
  const gap = otherPv4 - a.cash.pv4;
  return {
    kind: 'manual_cash',
    label: c.label,
    other: byYear.map((v, i) => ({ year: i + 1, liquid: v, illiquid: 0 })),
    ours: ourBars(a),
    otherPv4,
    oursCashPv4: a.cash.pv4,
    gap,
    breakEven: breakEvenFor(a, gap),
  };
}

/**
 * Competing start-up: run the identical engine on the other offer, using the
 * candidate's own rates (discount, tax, leave month) but the other company's
 * stage defaults for rounds.
 */
export function compareStartup(a: Analysis, c: StartupComparison, candidateAssumptions: CandidateAssumptions = {}): ComparisonResult {
  const competing = analyse({
    offer: c.offer,
    company: { candidate: c.company },
    assumptions: {
      discountRate: candidateAssumptions.discountRate,
      exitTaxRate: candidateAssumptions.exitTaxRate,
      ordinaryTaxRate: candidateAssumptions.ordinaryTaxRate,
      leaveMonth: candidateAssumptions.leaveMonth,
    },
  });
  const otherEquity = equityByYear(competing);
  const otherPv4 = competing.cash.pv4 + (competing.expectedPvFullVest ?? 0);
  // Gap: what our equity must be worth (PV) to match their cash + expected equity PV.
  const gap = otherPv4 - a.cash.pv4;
  return {
    kind: 'startup',
    label: c.label,
    other: competing.cash.byYear.map((v, i) => ({ year: i + 1, liquid: v, illiquid: otherEquity[i] })),
    ours: ourBars(a),
    otherPv4,
    oursCashPv4: a.cash.pv4,
    gap,
    breakEven: breakEvenFor(a, gap),
    competing,
  };
}
