/**
 * Every default assumption used by the engine lives here.
 *
 * The public /methodology page renders this file directly, so the numbers a
 * candidate sees on that page can never drift from the numbers the code uses.
 *
 * Principle (spec 1.3 / 13): defaults are deliberately conservative. If in doubt,
 * a default should make an offer look slightly worse, not better. Never tune
 * these to make offers look more attractive.
 *
 * Items marked `reviewStatus: 'pending_product_owner'` are starting points that
 * the product owner must sanity-check from desk experience before launch
 * (spec 17, open question 3).
 */

export type ReviewStatus = 'pending_product_owner' | 'reviewed';

export interface Assumption<T> {
  value: T;
  label: string;
  rationale: string;
  source: string;
  /** How to display the value on the methodology page. */
  format: 'percent' | 'multiple' | 'years' | 'days' | 'months' | 'number' | 'text' | 'currency';
  reviewStatus: ReviewStatus;
}

export type Stage = 'seed' | 'series_a' | 'series_b' | 'series_c' | 'later';

export interface RoundDefault {
  name: string;
  /** New investors' share of post-money, 0..1 */
  dilution: number;
  /** This round's post-money divided by previous post-money */
  stepUp: number;
}

export interface StageDefault {
  rounds: RoundDefault[];
  investorOwnershipToday: number;
}

const PO_REVIEW = 'pending_product_owner' as const;

export const ASSUMPTIONS_AS_OF = '2026-12-02';

export const stageDefaults: Assumption<Record<Stage, StageDefault>> = {
  label: 'Future funding rounds and investor ownership by stage',
  value: {
    seed: {
      rounds: [
        { name: 'Series A', dilution: 0.2, stepUp: 3 },
        { name: 'Series B', dilution: 0.18, stepUp: 2.5 },
        { name: 'Series C', dilution: 0.15, stepUp: 2 },
      ],
      investorOwnershipToday: 0.25,
    },
    series_a: {
      rounds: [
        { name: 'Series B', dilution: 0.18, stepUp: 2.5 },
        { name: 'Series C', dilution: 0.15, stepUp: 2 },
        { name: 'Series D', dilution: 0.12, stepUp: 1.75 },
      ],
      investorOwnershipToday: 0.4,
    },
    series_b: {
      rounds: [
        { name: 'Series C', dilution: 0.15, stepUp: 2 },
        { name: 'Series D', dilution: 0.12, stepUp: 1.75 },
      ],
      investorOwnershipToday: 0.55,
    },
    series_c: {
      rounds: [
        { name: 'Series D', dilution: 0.12, stepUp: 1.75 },
        { name: 'Pre-IPO', dilution: 0.08, stepUp: 1.5 },
      ],
      investorOwnershipToday: 0.65,
    },
    // "later" is not in the spec's table. We reuse the Series C path: it is the
    // closest match and keeps the same conservative shape.
    later: {
      rounds: [
        { name: 'Series D', dilution: 0.12, stepUp: 1.75 },
        { name: 'Pre-IPO', dilution: 0.08, stepUp: 1.5 },
      ],
      investorOwnershipToday: 0.65,
    },
  },
  rationale:
    'Typical US venture rounds sell 10–25% of the company. We assume every modelled round happens before an exit, which dilutes you more than if the company exits early.',
  source: 'Storm2 desk starting points, informed by public venture dilution surveys. To be reviewed against desk experience.',
  format: 'text',
  reviewStatus: PO_REVIEW,
};

export const optionPoolRefresh: Assumption<number> = {
  value: 0.03,
  label: 'Option pool top-up per future round',
  rationale:
    'Investors usually ask the company to enlarge the employee option pool before they invest. That top-up dilutes existing holders, including you.',
  source: 'Common venture term-sheet practice.',
  format: 'percent',
  reviewStatus: PO_REVIEW,
};

export const scenarioDefaults: Assumption<{
  bear: { prefStackMultiple: number; probability: number; years: number };
  base: { postMoneyMultiple: number; probability: number; years: number };
  bull: { postMoneyMultiple: number; probability: number; years: number };
}> = {
  label: 'Exit scenarios (value, probability, years to exit)',
  value: {
    bear: { prefStackMultiple: 0.75, probability: 0.5, years: 5 },
    base: { postMoneyMultiple: 3, probability: 0.35, years: 6 },
    bull: { postMoneyMultiple: 10, probability: 0.15, years: 7 },
  },
  rationale:
    'Most start-ups do not reach a large exit. The bear case sells the company for less than investors are owed (0.75× the preference stack), which is a realistic outcome, not a worst case. Half of the probability sits there on purpose.',
  source: 'Conservative product defaults. Not a forecast for any company.',
  format: 'text',
  reviewStatus: PO_REVIEW,
};

export const discountRate: Assumption<number> = {
  value: 0.12,
  label: 'Discount rate (per year)',
  rationale:
    'Money you might get in several years is worth less than money you get next year, partly because of risk and partly because you could invest it. 12% is in the range of long-run equity returns plus a little for illiquidity.',
  source: 'Product default. Editable between 0% and 30%.',
  format: 'percent',
  reviewStatus: PO_REVIEW,
};

export const discountRateBounds = { min: 0, max: 0.3 };

export const exitTaxRate: Assumption<number> = {
  value: 0.25,
  label: 'Tax on equity proceeds at exit (rough)',
  rationale:
    'A single flat rate so you can see an after-tax figure. Your real rate depends on option type, holding period, state and income. This is not tax advice.',
  source: 'Flat simplification (spec 3.2). Full tax modelling is out of scope for v1.',
  format: 'percent',
  reviewStatus: PO_REVIEW,
};

export const ordinaryTaxRate: Assumption<number> = {
  value: 0.35,
  label: 'Ordinary income tax rate (for exercising NSOs)',
  rationale:
    'When you exercise non-qualified options, the gap between the fair value and your strike price is usually taxed as income straight away. 35% approximates combined federal, state and city tax for a New York engineer.',
  source: 'Flat simplification. Not tax advice.',
  format: 'percent',
  reviewStatus: PO_REVIEW,
};

export const defaultExerciseWindowDays: Assumption<number> = {
  value: 90,
  label: 'Exercise window after leaving (if not stated)',
  rationale:
    '90 days is the most common window in US option plans, and the shortest typical one. We flag it whenever we had to assume it.',
  source: 'Common US option plan terms; ISO rules require exercise within 3 months of leaving to keep ISO status.',
  format: 'days',
  reviewStatus: 'reviewed',
};

export const defaultVesting: Assumption<{ years: number; cliffMonths: number }> = {
  value: { years: 4, cliffMonths: 12 },
  label: 'Vesting schedule (if not stated)',
  rationale: 'Four years with a one-year cliff is the standard US start-up schedule.',
  source: 'Common US practice.',
  format: 'text',
  reviewStatus: 'reviewed',
};

export const defaultLeaveMonth: Assumption<number> = {
  value: 24,
  label: 'Default "if you leave" month',
  rationale: 'Two years is a common tenure for engineers at start-ups and a useful point to check what leaving would cost.',
  source: 'Product default.',
  format: 'months',
  reviewStatus: 'reviewed',
};

export const bigTechRefresherFraction: Assumption<number> = {
  value: 0.25,
  label: 'Big-tech annual refresher (share of initial annual grant)',
  rationale:
    'Big-tech companies usually grant extra stock each year. We assume a refresher worth 25% of your initial grant\'s annual value, granted each anniversary and vesting evenly over four years.',
  source: 'Public compensation data; varies widely by company and performance.',
  format: 'percent',
  reviewStatus: PO_REVIEW,
};

export const bigTechStockGrowth: Assumption<number> = {
  value: 0,
  label: 'Big-tech stock growth per year',
  rationale: 'We assume the big-tech share price stays flat. You can change this, but growth makes the big-tech offer look better, so we start at zero.',
  source: 'Neutral default.',
  format: 'percent',
  reviewStatus: PO_REVIEW,
};

export const unknownDollarBasis: Assumption<string> = {
  value: 'preferred',
  label: 'Converting dollar-denominated equity when the price is not stated',
  rationale:
    'If an offer says "$150,000 of equity" without saying which share price was used, we assume the investors\' (preferred) price. That gives the smaller share count, so we never overstate what you were offered.',
  source: 'Conservative product rule (spec 6.6).',
  format: 'text',
  reviewStatus: 'reviewed',
};

export const unknownPrefStackRule: Assumption<string> = {
  value: 'investor_ownership_times_post_money',
  label: 'Preference stack when total raised is unknown',
  rationale:
    'If we do not know how much the company has raised, we estimate it as investor ownership × today\'s valuation. That usually overstates what investors are owed, which makes your payout look smaller, not bigger. It is marked as an estimate.',
  source: 'Conservative product rule.',
  format: 'text',
  reviewStatus: PO_REVIEW,
};

export const largePrefStackThreshold: Assumption<number> = {
  value: 0.5,
  label: 'Large preference stack warning threshold',
  rationale: 'We warn you when investors would be owed more than half of the base-case exit value before ordinary shareholders get anything.',
  source: 'Product rule (spec 6.10).',
  format: 'percent',
  reviewStatus: 'reviewed',
};

export const extendedExerciseWindowDays: Assumption<number> = {
  value: 365,
  label: 'Exercise window counted as "extended"',
  rationale: 'A window of a year or more gives you time to decide and raise cash, so we show it as a positive.',
  source: 'Product rule (spec 6.7).',
  format: 'days',
  reviewStatus: 'reviewed',
};

export const benchmarkMinSample: Assumption<number> = {
  value: 5,
  label: 'Minimum sample size before a benchmark is shown',
  rationale: 'With fewer than five data points a benchmark is unreliable and could identify individuals, so we show "Not enough data" instead.',
  source: 'Privacy and statistical rule (spec 6.5, 10).',
  format: 'number',
  reviewStatus: 'reviewed',
};

export const benchmarkRounding: Assumption<number> = {
  value: 5000,
  label: 'Benchmark salary rounding',
  rationale: 'Placement salaries are rounded to the nearest $5,000 on import so no individual offer can be reconstructed.',
  source: 'Anonymisation rule (spec 10).',
  format: 'currency',
  reviewStatus: 'reviewed',
};

/** Ordered list rendered by the methodology page. */
export const ALL_ASSUMPTIONS = {
  stageDefaults,
  optionPoolRefresh,
  scenarioDefaults,
  discountRate,
  exitTaxRate,
  ordinaryTaxRate,
  defaultExerciseWindowDays,
  defaultVesting,
  defaultLeaveMonth,
  bigTechRefresherFraction,
  bigTechStockGrowth,
  unknownDollarBasis,
  unknownPrefStackRule,
  largePrefStackThreshold,
  extendedExerciseWindowDays,
  benchmarkMinSample,
  benchmarkRounding,
} as const;
