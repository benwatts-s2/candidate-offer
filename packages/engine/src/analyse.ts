/**
 * Full analysis pipeline: offer + company layers + candidate assumptions →
 * everything the candidate screens need. Pure and deterministic, so the same
 * inputs give the same numbers in the browser and in the share-snapshot
 * edge function.
 */
import type { CandidateAssumptions, CompanyLayers, Offer, Round, ScenarioKey, Stage } from '@offer/schema';
import {
  defaultExerciseWindowDays,
  defaultLeaveMonth,
  defaultVesting,
  discountRate as discountRateDefault,
  exitTaxRate as exitTaxRateDefault,
  optionPoolRefresh,
  ordinaryTaxRate as ordinaryTaxRateDefault,
  scenarioDefaults,
  stageDefaults,
} from '../../../config/assumptions.ts';
import { type ResolvedCompany, resolveCompany } from './company.ts';
import {
  type DilutionResult,
  type LeaveCostResult,
  type OptionKind,
  type ProceedsResult,
  type SharesMethod,
  cashYears,
  conversionPrice,
  leaveCost,
  preferredPrice,
  proceeds,
  pvSeries,
  resolveShares,
  simulateRounds,
  vestedFraction,
} from './core.ts';
import { type Flag, computeFlags } from './flags.ts';

export const SCENARIO_KEYS: ScenarioKey[] = ['bear', 'base', 'bull'];

export interface AnalysisInput {
  offer: Offer;
  company: CompanyLayers;
  assumptions?: CandidateAssumptions;
}

export interface ScenarioResult {
  key: ScenarioKey;
  exitValue: number;
  exitValueIsDefault: boolean;
  /** Exit value as a multiple of today's post-money. */
  multipleOfPostMoney: number;
  probability: number;
  years: number;
  fullVest: ProceedsResult;
  atLeave: ProceedsResult;
}

export interface EffectiveAssumptions {
  rounds: Round[];
  roundsAreDefault: boolean;
  scenarios: Record<ScenarioKey, { exitValueUsd?: number; probability: number; years: number }>;
  discountRate: number;
  exitTaxRate: number;
  ordinaryTaxRate: number;
  leaveMonth: number;
}

export type MissingInput =
  | 'fully_diluted_shares'
  | 'share_count'
  | 'post_money_valuation_usd'
  | 'stage';

export interface EquityResult {
  kind: OptionKind;
  kindAssumed: boolean;
  shares: number;
  sharesMethod: SharesMethod;
  ownershipNow: number;
  pricePreferred: number | undefined;
  price409a: number | undefined;
  strike: number;
  paperValue: number | undefined;
  fairValue409a: number | undefined;
  exerciseCost: number;
  conversion?: {
    statedUsd: number;
    usedBasis: 'preferred' | '409a';
    basisAssumed: boolean;
    valueAtPreferred: number | undefined;
    valueAt409a: number | undefined;
  };
  vestingYears: number;
  cliffMonths: number;
  vestingAssumed: boolean;
  exerciseWindowDays: number;
  exerciseWindowAssumed: boolean;
}

export interface Analysis {
  stage: Stage | undefined;
  company: ResolvedCompany;
  assumptions: EffectiveAssumptions;
  /** True if any value the equity maths depends on is an estimate or default. */
  isEstimate: boolean;
  estimateReasons: string[];
  missing: MissingInput[];
  postMoneyNow: number | undefined;
  prefStackNow: number | undefined;
  prefStackNowEstimated: boolean;
  investorOwnershipNow: number | undefined;
  equity: EquityResult | null;
  dilution: DilutionResult | null;
  scenarios: Record<ScenarioKey, ScenarioResult> | null;
  expectedPvFullVest: number | null;
  expectedPvAtLeave: number | null;
  probabilitySum: number;
  leave: LeaveCostResult | null;
  cash: { year1: number; byYear: number[]; pv4: number; base: number; bonus: number; signOn: number };
  flags: Flag[];
}

export function defaultRoundsFor(stage: Stage | undefined): Round[] {
  const s = stageDefaults.value[stage ?? 'series_a'];
  return s.rounds.map((r) => ({ ...r, poolRefresh: optionPoolRefresh.value }));
}

export function effectiveAssumptions(stage: Stage | undefined, a: CandidateAssumptions = {}): EffectiveAssumptions {
  const sd = scenarioDefaults.value;
  return {
    rounds: a.rounds ?? defaultRoundsFor(stage),
    roundsAreDefault: !a.rounds,
    scenarios: {
      bear: { probability: sd.bear.probability, years: sd.bear.years, ...a.scenarios?.bear },
      base: { probability: sd.base.probability, years: sd.base.years, ...a.scenarios?.base },
      bull: { probability: sd.bull.probability, years: sd.bull.years, ...a.scenarios?.bull },
    },
    discountRate: a.discountRate ?? discountRateDefault.value,
    exitTaxRate: a.exitTaxRate ?? exitTaxRateDefault.value,
    ordinaryTaxRate: a.ordinaryTaxRate ?? ordinaryTaxRateDefault.value,
    leaveMonth: a.leaveMonth ?? defaultLeaveMonth.value,
  };
}

export function defaultExitValue(key: ScenarioKey, postMoney: number, prefStackExit: number): number {
  const sd = scenarioDefaults.value;
  if (key === 'bear') return sd.bear.prefStackMultiple * prefStackExit;
  if (key === 'base') return sd.base.postMoneyMultiple * postMoney;
  return sd.bull.postMoneyMultiple * postMoney;
}

function equityKind(offer: Offer): { kind: OptionKind; assumed: boolean } {
  switch (offer.equity_type) {
    case 'iso':
    case 'nso':
    case 'rsu':
      return { kind: offer.equity_type, assumed: false };
    case 'mix':
      // Conservative: model mixed grants with NSO tax treatment.
      return { kind: 'nso', assumed: true };
    default:
      return { kind: offer.strike_price_usd != null && offer.strike_price_usd > 0 ? 'nso' : 'rsu', assumed: true };
  }
}

export function annualBonus(offer: Offer): number {
  if (offer.bonus_target_usd != null) return offer.bonus_target_usd;
  if (offer.bonus_target_pct != null && offer.base_salary_usd != null) return offer.bonus_target_pct * offer.base_salary_usd;
  return 0;
}

export function analyse(input: AnalysisInput): Analysis {
  const { offer } = input;
  const company = resolveCompany(input.company);
  const stage = company.stage.value as Stage | undefined;
  const assumptions = effectiveAssumptions(stage, input.assumptions);
  const estimateReasons: string[] = [];
  const missing: MissingInput[] = [];
  if (!stage) missing.push('stage');

  // Cash (liquid)
  const base = offer.base_salary_usd ?? 0;
  const bonus = annualBonus(offer);
  const signOn = offer.sign_on_usd ?? 0;
  const byYear = cashYears(base, bonus, signOn);
  const cash = { year1: byYear[0], byYear, pv4: pvSeries(byYear, assumptions.discountRate), base, bonus, signOn };

  // Company facts
  const fd = company.fully_diluted_shares.value;
  if (fd === undefined) missing.push('fully_diluted_shares');
  else if (company.fully_diluted_shares.source === 'candidate') estimateReasons.push('fully_diluted_shares_estimated');

  const pricePref = preferredPrice({
    preferredPricePerShare: company.preferred_price_per_share.value,
    postMoneyUsd: company.post_money_valuation_usd.value,
    fullyDilutedShares: fd,
  });
  const price409a = company.latest_409a_per_share.value;
  const postMoneyNow =
    company.post_money_valuation_usd.value ?? (pricePref !== undefined && fd ? pricePref * fd : undefined);
  if (postMoneyNow === undefined) missing.push('post_money_valuation_usd');

  const investorOwnershipNow = company.investor_ownership_pct.value;
  if (company.investor_ownership_pct.source === 'default') estimateReasons.push('investor_ownership_default');

  let prefStackNow = company.total_raised_usd.value;
  let prefStackNowEstimated = false;
  if (prefStackNow === undefined && postMoneyNow !== undefined && investorOwnershipNow !== undefined) {
    prefStackNow = investorOwnershipNow * postMoneyNow;
    prefStackNowEstimated = true;
    estimateReasons.push('pref_stack_estimated');
  }

  // Equity
  const { kind, assumed: kindAssumed } = equityKind(offer);
  const conv = conversionPrice(offer.equity_conversion_basis, pricePref, price409a);
  const { shares, method } = resolveShares({
    sharesGranted: offer.shares_granted,
    equityStatedUsd: offer.equity_stated_usd,
    ownershipPctStated: offer.ownership_pct_stated,
    conversionPrice: conv.price,
    fullyDilutedShares: fd,
  });
  const hasEquityTerms =
    (offer.shares_granted ?? 0) > 0 || (offer.equity_stated_usd ?? 0) > 0 || (offer.ownership_pct_stated ?? 0) > 0;
  if (hasEquityTerms && shares === undefined) missing.push('share_count');

  const vestingYears = offer.vesting_years ?? defaultVesting.value.years;
  const cliffMonths = offer.cliff_months ?? defaultVesting.value.cliffMonths;
  const vestingAssumed = offer.vesting_years == null || offer.cliff_months == null;
  const exerciseWindowDays = offer.exercise_window_post_termination_days ?? defaultExerciseWindowDays.value;
  const exerciseWindowAssumed = offer.exercise_window_post_termination_days == null;

  let equity: EquityResult | null = null;
  if (shares !== undefined && fd) {
    const strike = kind === 'rsu' ? 0 : offer.strike_price_usd ?? 0;
    if (kind !== 'rsu' && offer.strike_price_usd == null) estimateReasons.push('strike_unknown');
    if (method === 'dollar_conversion' && conv.assumed) estimateReasons.push('dollar_basis_assumed');
    equity = {
      kind,
      kindAssumed,
      shares,
      sharesMethod: method,
      ownershipNow: shares / fd,
      pricePreferred: pricePref,
      price409a,
      strike,
      paperValue: pricePref !== undefined ? shares * pricePref : undefined,
      fairValue409a: price409a !== undefined ? shares * price409a : undefined,
      exerciseCost: shares * strike,
      conversion:
        method === 'dollar_conversion' && offer.equity_stated_usd != null
          ? {
              statedUsd: offer.equity_stated_usd,
              usedBasis: conv.usedBasis,
              basisAssumed: conv.assumed,
              valueAtPreferred: pricePref !== undefined ? shares * pricePref : undefined,
              valueAt409a: price409a !== undefined ? shares * price409a : undefined,
            }
          : undefined,
      vestingYears,
      cliffMonths,
      vestingAssumed,
      exerciseWindowDays,
      exerciseWindowAssumed,
    };
  }

  // Dilution and scenarios
  let dilution: DilutionResult | null = null;
  let scenarios: Record<ScenarioKey, ScenarioResult> | null = null;
  let expectedPvFullVest: number | null = null;
  let expectedPvAtLeave: number | null = null;
  const probabilitySum = SCENARIO_KEYS.reduce((s, k) => s + assumptions.scenarios[k].probability, 0);

  if (equity && postMoneyNow !== undefined && investorOwnershipNow !== undefined && prefStackNow !== undefined) {
    dilution = simulateRounds({
      ownershipNow: equity.ownershipNow,
      investorOwnershipNow,
      postMoneyNow,
      prefStackNow,
      rounds: assumptions.rounds,
    });
    const fullMonths = vestingYears * 12;
    const vfFull = vestedFraction(fullMonths, vestingYears, cliffMonths);
    const vfLeave = vestedFraction(assumptions.leaveMonth, vestingYears, cliffMonths);
    const res = {} as Record<ScenarioKey, ScenarioResult>;
    for (const key of SCENARIO_KEYS) {
      const s = assumptions.scenarios[key];
      const exitValue = s.exitValueUsd ?? defaultExitValue(key, postMoneyNow, dilution.prefStackExit);
      const common = {
        exitValue,
        ownershipExit: dilution.ownershipExit,
        investorOwnershipExit: dilution.investorOwnershipExit,
        prefStackExit: dilution.prefStackExit,
        exerciseCost: equity.exerciseCost,
        exitTaxRate: assumptions.exitTaxRate,
        discountRate: assumptions.discountRate,
        years: s.years,
      };
      res[key] = {
        key,
        exitValue,
        exitValueIsDefault: s.exitValueUsd === undefined,
        multipleOfPostMoney: postMoneyNow > 0 ? exitValue / postMoneyNow : 0,
        probability: s.probability,
        years: s.years,
        fullVest: proceeds({ ...common, vestedFraction: vfFull }),
        atLeave: proceeds({ ...common, vestedFraction: vfLeave }),
      };
    }
    scenarios = res;
    // Probability-weighted, normalised so the weights sum to 1 even if the
    // candidate's sliders don't. The UI warns when they don't.
    const norm = probabilitySum > 0 ? probabilitySum : 1;
    expectedPvFullVest = SCENARIO_KEYS.reduce((s, k) => s + (res[k].probability / norm) * res[k].fullVest.presentValue, 0);
    expectedPvAtLeave = SCENARIO_KEYS.reduce((s, k) => s + (res[k].probability / norm) * res[k].atLeave.presentValue, 0);
  }

  const leave = equity
    ? leaveCost({
        shares: equity.shares,
        strikePrice: equity.strike,
        price409a,
        kind: equity.kind,
        leaveMonth: assumptions.leaveMonth,
        vestingYears,
        cliffMonths,
        ordinaryTaxRate: assumptions.ordinaryTaxRate,
        exerciseWindowDays,
      })
    : null;

  const isEstimate = estimateReasons.length > 0;
  const partial: Omit<Analysis, 'flags'> = {
    stage,
    company,
    assumptions,
    isEstimate,
    estimateReasons,
    missing,
    postMoneyNow,
    prefStackNow,
    prefStackNowEstimated,
    investorOwnershipNow,
    equity,
    dilution,
    scenarios,
    expectedPvFullVest,
    expectedPvAtLeave,
    probabilitySum,
    leave,
    cash,
  };
  return { ...partial, flags: computeFlags(offer, partial) };
}

/**
 * Net present value of full-vest proceeds at exit value E in `years`.
 * Used by the break-even search. Non-decreasing in E.
 */
export function netPvAtExit(a: Analysis, exitValue: number, years: number): number {
  if (!a.equity || !a.dilution) return 0;
  return proceeds({
    exitValue,
    ownershipExit: a.dilution.ownershipExit,
    investorOwnershipExit: a.dilution.investorOwnershipExit,
    prefStackExit: a.dilution.prefStackExit,
    exerciseCost: a.equity.exerciseCost,
    exitTaxRate: a.assumptions.exitTaxRate,
    discountRate: a.assumptions.discountRate,
    years,
    vestedFraction: 1,
  }).presentValue;
}

/**
 * Expected value of equity attributed to each year 1..4 by vesting, for the
 * liquid-vs-illiquid chart. Illiquid: you can't spend it until an exit.
 */
export function equityByYear(a: Analysis, years = 4): number[] {
  if (!a.equity || a.expectedPvFullVest == null) return Array(years).fill(0);
  const { vestingYears, cliffMonths } = a.equity;
  const out: number[] = [];
  for (let n = 1; n <= years; n++) {
    const now = vestedFraction(n * 12, vestingYears, cliffMonths);
    const prev = vestedFraction((n - 1) * 12, vestingYears, cliffMonths);
    out.push(a.expectedPvFullVest * (now - prev));
  }
  return out;
}
