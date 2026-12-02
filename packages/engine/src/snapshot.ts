/**
 * Share snapshot (spec 8.10, M7). Deterministic, so the preview the candidate
 * sees and the payload stored on confirm are byte-identical: the server hashes
 * the canonical JSON and the confirm call must present the same hash.
 */
import type { CandidateAssumptions, Comparison, CompanyLayers, Offer } from '@offer/schema';
import { type Analysis, analyse } from './analyse.ts';
import { compareBigTech, compareCash, compareStartup, type ComparisonResult } from './compare.ts';
import { computeIssues, type IssueId } from './issues.ts';

export const SNAPSHOT_DISCLAIMER = 'Informational estimates based on assumptions. Not financial, tax or legal advice.';

export interface SnapshotPayload {
  schema: 1;
  mode: 'summary' | 'summary_assumptions';
  disclaimer: string;
  company_name: string | null;
  role_title: string | null;
  offer_label: string;
  is_estimate: boolean;
  cash: { base: number; bonus: number; sign_on: number; year1: number; pv4: number };
  equity: {
    kind: string;
    shares: number;
    ownership_now: number;
    paper_value: number | null;
    fair_value_409a: number | null;
    strike: number;
    exercise_window_days: number;
  } | null;
  scenarios: {
    key: 'bear' | 'base' | 'bull';
    exit_value: number;
    probability: number;
    years: number;
    net_after_tax: number;
    present_value: number;
  }[] | null;
  expected_pv: number | null;
  leave: { month: number; cash_needed: number; vested_shares: number; deadline_days: number } | null;
  comparisons: {
    kind: string;
    label: string;
    other_pv4: number;
    gap: number;
    break_even_exit: number | null;
    break_even_multiple: number | null;
  }[];
  flags: string[];
  concerns: IssueId[];
  note: string;
  assumptions?: {
    rounds: { name: string; dilution: number; pool_refresh: number; step_up: number }[];
    scenario_inputs: Record<string, { exit_value: number; probability: number; years: number }>;
    discount_rate: number;
    exit_tax_rate: number;
    ordinary_tax_rate: number;
  };
}

export function runComparison(a: Analysis, c: Comparison, assumptions: CandidateAssumptions = {}): ComparisonResult {
  if (c.kind === 'bigtech') return compareBigTech(a, c);
  if (c.kind === 'startup') return compareStartup(a, c, assumptions);
  return compareCash(a, c);
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function buildSnapshot(args: {
  offer: Offer;
  offerLabel: string;
  company: CompanyLayers;
  assumptions: CandidateAssumptions;
  comparisons: Comparison[];
  mode: 'summary' | 'summary_assumptions';
  note: string;
  roleTitle: string | null;
}): SnapshotPayload {
  const a = analyse({ offer: args.offer, company: args.company, assumptions: args.assumptions });
  const comps = args.comparisons.map((c) => runComparison(a, c, args.assumptions));
  const largestGap = comps.length ? Math.max(...comps.map((c) => c.gap)) : null;
  const issues = computeIssues(args.offer, a, { largestGap });
  const eq = a.equity;
  const payload: SnapshotPayload = {
    schema: 1,
    mode: args.mode,
    disclaimer: SNAPSHOT_DISCLAIMER,
    company_name: a.company.company_name.value ?? null,
    role_title: args.offer.role_title ?? args.roleTitle,
    offer_label: args.offerLabel,
    is_estimate: a.isEstimate,
    cash: { base: r2(a.cash.base), bonus: r2(a.cash.bonus), sign_on: r2(a.cash.signOn), year1: r2(a.cash.year1), pv4: r2(a.cash.pv4) },
    equity: eq
      ? {
          kind: eq.kind,
          shares: r2(eq.shares),
          ownership_now: r6(eq.ownershipNow),
          paper_value: eq.paperValue != null ? r2(eq.paperValue) : null,
          fair_value_409a: eq.fairValue409a != null ? r2(eq.fairValue409a) : null,
          strike: eq.strike,
          exercise_window_days: eq.exerciseWindowDays,
        }
      : null,
    scenarios: a.scenarios
      ? (['bear', 'base', 'bull'] as const).map((k) => ({
          key: k,
          exit_value: r2(a.scenarios![k].exitValue),
          probability: a.scenarios![k].probability,
          years: a.scenarios![k].years,
          net_after_tax: r2(a.scenarios![k].fullVest.netAfterTax),
          present_value: r2(a.scenarios![k].fullVest.presentValue),
        }))
      : null,
    expected_pv: a.expectedPvFullVest != null ? r2(a.expectedPvFullVest) : null,
    leave: a.leave
      ? {
          month: a.assumptions.leaveMonth,
          cash_needed: r2(a.leave.cashNeeded),
          vested_shares: r2(a.leave.vestedShares),
          deadline_days: a.leave.deadlineDays,
        }
      : null,
    comparisons: comps.map((c) => ({
      kind: c.kind,
      label: c.label,
      other_pv4: r2(c.otherPv4),
      gap: r2(c.gap),
      break_even_exit: c.breakEven?.kind === 'found' ? r2(c.breakEven.exitValue) : null,
      break_even_multiple: c.breakEven?.kind === 'found' ? r2(c.breakEven.multipleOfPostMoney) : null,
    })),
    flags: a.flags.map((f) => f.id),
    concerns: issues.filter((i) => i.severity !== 'low').map((i) => i.id),
    note: args.note.trim(),
  };
  if (args.mode === 'summary_assumptions') {
    payload.assumptions = {
      rounds: a.assumptions.rounds.map((r) => ({ name: r.name, dilution: r.dilution, pool_refresh: r.poolRefresh, step_up: r.stepUp })),
      scenario_inputs: a.scenarios
        ? Object.fromEntries(
            (['bear', 'base', 'bull'] as const).map((k) => [
              k,
              { exit_value: r2(a.scenarios![k].exitValue), probability: a.scenarios![k].probability, years: a.scenarios![k].years },
            ]),
          )
        : {},
      discount_rate: a.assumptions.discountRate,
      exit_tax_rate: a.assumptions.exitTaxRate,
      ordinary_tax_rate: a.assumptions.ordinaryTaxRate,
    };
  }
  return payload;
}

/** Canonical JSON: keys sorted recursively, so hashing is stable. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}
