/**
 * Offer version diff (spec 6.9): changed fields plus engine deltas.
 */
import type { CandidateAssumptions, CompanyLayers, Offer, OfferField } from '@offer/schema';
import { OFFER_FIELDS } from '@offer/schema';
import { type Analysis, analyse, netPvAtExit } from './analyse.ts';
import { breakEven } from './core.ts';

export interface FieldChange {
  field: OfferField;
  from: Offer[OfferField];
  to: Offer[OfferField];
}

export interface Delta {
  from: number | null;
  to: number | null;
  change: number | null;
}

export interface OfferDiff {
  changes: FieldChange[];
  year1Cash: Delta;
  cashPv4: Delta;
  expectedEquityPv: Delta;
  leaveCost: Delta;
  breakEvenExit: Delta;
  a: Analysis;
  b: Analysis;
}

const delta = (from: number | null | undefined, to: number | null | undefined): Delta => ({
  from: from ?? null,
  to: to ?? null,
  change: from != null && to != null ? to - from : null,
});

/** Break-even exit for this offer against a reference PV (e.g. the best comparison). */
function breakEvenAgainst(a: Analysis, referencePv: number | undefined): number | null {
  if (referencePv === undefined || !a.scenarios || a.postMoneyNow === undefined) return null;
  const years = a.scenarios.base.years;
  const r = breakEven({ gap: referencePv - a.cash.pv4, postMoney: a.postMoneyNow, years, netPvAt: (E) => netPvAtExit(a, E, years) });
  return r.kind === 'found' ? r.exitValue : r.kind === 'cash_alone_matches' ? 0 : null;
}

export function diffOffers(
  offerA: Offer,
  offerB: Offer,
  company: CompanyLayers,
  assumptions: CandidateAssumptions = {},
  /** 4-year PV of the comparison offer the break-even is measured against. */
  referencePv?: number,
): OfferDiff {
  const changes: FieldChange[] = [];
  for (const f of OFFER_FIELDS) {
    if (JSON.stringify(offerA[f]) !== JSON.stringify(offerB[f])) changes.push({ field: f, from: offerA[f], to: offerB[f] });
  }
  const a = analyse({ offer: offerA, company, assumptions });
  const b = analyse({ offer: offerB, company, assumptions });
  return {
    changes,
    year1Cash: delta(a.cash.year1, b.cash.year1),
    cashPv4: delta(a.cash.pv4, b.cash.pv4),
    expectedEquityPv: delta(a.expectedPvFullVest, b.expectedPvFullVest),
    leaveCost: delta(a.leave?.cashNeeded, b.leave?.cashNeeded),
    breakEvenExit: delta(breakEvenAgainst(a, referencePv), breakEvenAgainst(b, referencePv)),
    a,
    b,
  };
}
