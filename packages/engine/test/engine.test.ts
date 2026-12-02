import { describe, expect, it } from 'vitest';
import { OfferSchema, type Offer } from '@offer/schema';
import {
  analyse,
  anonymisePlacements,
  buildFacts,
  buildNamedValues,
  buildSnapshot,
  canonicalJson,
  companyValues,
  compareBigTech,
  compareCash,
  compareStartup,
  computeIssues,
  defaultRefresher,
  defaultRoundsFor,
  diffOffers,
  equityByYear,
  flagInfo,
  percentile,
  percentiles,
  quarterOf,
  resolveCompany,
  resolveExplanations,
  resolveNegotiation,
  roundTo,
  runComparison,
  summariseBenchmarks,
  fallbackMessage,
  effectiveAssumptions,
  defaultExitValue,
  annualBonus,
  preferredPrice,
  pvSeries,
} from '../src/index.ts';

const offer = (o: Partial<Offer> = {}): Offer =>
  OfferSchema.parse({
    base_salary_usd: 200_000,
    bonus_target_usd: 20_000,
    sign_on_usd: 10_000,
    equity_type: 'iso',
    shares_granted: 40_000,
    strike_price_usd: 1.2,
    vesting_years: 4,
    cliff_months: 12,
    exercise_window_post_termination_days: 90,
    ...o,
  });

const company = {
  recruiter: {
    company_name: 'Acme',
    stage: 'series_b' as const,
    fully_diluted_shares: 20_000_000,
    post_money_valuation_usd: 200_000_000,
    total_raised_usd: 50_000_000,
    latest_409a_per_share: 3,
  },
};

describe('resolveCompany', () => {
  it('applies precedence candidate > company > offer_letter > recruiter', () => {
    const r = resolveCompany({
      recruiter: { fully_diluted_shares: 1, latest_409a_per_share: 1, post_money_valuation_usd: 1, total_raised_usd: 1 },
      offer_letter: { fully_diluted_shares: 2, latest_409a_per_share: 2, post_money_valuation_usd: 2 },
      company: { fully_diluted_shares: 3, latest_409a_per_share: 3 },
      candidate: { fully_diluted_shares: 4 },
    });
    expect(r.fully_diluted_shares).toEqual({ value: 4, source: 'candidate' });
    expect(r.latest_409a_per_share).toEqual({ value: 3, source: 'company' });
    expect(r.post_money_valuation_usd).toEqual({ value: 2, source: 'offer_letter' });
    expect(r.total_raised_usd).toEqual({ value: 1, source: 'recruiter' });
    expect(r.runway_months.value).toBeUndefined();
  });
  it('defaults investor ownership by stage', () => {
    const r = resolveCompany({ recruiter: { stage: 'seed' } });
    expect(r.investor_ownership_pct).toEqual({ value: 0.25, source: 'default' });
    expect(companyValues(r)).toEqual({ stage: 'seed', investor_ownership_pct: 0.25 });
  });
});

describe('analyse', () => {
  it('uses stage defaults with a 3% pool refresh', () => {
    const r = defaultRoundsFor('series_a');
    expect(r.map((x) => x.name)).toEqual(['Series B', 'Series C', 'Series D']);
    expect(r.every((x) => x.poolRefresh === 0.03)).toBe(true);
    expect(defaultRoundsFor(undefined)).toEqual(r);
  });

  it('computes default scenarios: bear below the stack, base 3×, bull 10×', () => {
    const a = analyse({ offer: offer(), company });
    expect(a.scenarios!.base.exitValue).toBe(600e6);
    expect(a.scenarios!.bull.exitValue).toBe(2000e6);
    expect(a.scenarios!.bear.exitValue).toBeCloseTo(0.75 * a.dilution!.prefStackExit, 4);
    expect(a.scenarios!.bear.fullVest.investorsConvert).toBe(false);
    expect(a.scenarios!.bear.fullVest.netAfterTax).toBe(0);
    expect(a.probabilitySum).toBeCloseTo(1, 12);
    expect(a.expectedPvFullVest).toBeGreaterThan(0);
    expect(a.expectedPvAtLeave!).toBeLessThan(a.expectedPvFullVest!);
    expect(a.isEstimate).toBe(true); // investor ownership defaulted by stage
    expect(a.estimateReasons).toContain('investor_ownership_default');
  });

  it('respects candidate overrides of exit values and normalises probabilities', () => {
    const a = analyse({
      offer: offer(),
      company,
      assumptions: { scenarios: { base: { exitValueUsd: 1e9, probability: 1, years: 6 } } },
    });
    expect(a.scenarios!.base.exitValue).toBe(1e9);
    expect(a.scenarios!.base.exitValueIsDefault).toBe(false);
    expect(a.probabilitySum).toBeCloseTo(1.65, 12);
  });

  it('flags missing FD and blocks equity maths', () => {
    const a = analyse({ offer: offer(), company: { recruiter: { ...company.recruiter, fully_diluted_shares: undefined } } });
    expect(a.missing).toContain('fully_diluted_shares');
    expect(a.equity).toBeNull();
    expect(a.flags.map((f) => f.id)).toContain('missing_fd');
    expect(a.flags[0].tone).toBe('critical');
  });

  it('marks FD typed by the candidate as an estimate', () => {
    const a = analyse({
      offer: offer(),
      company: { ...company, candidate: { fully_diluted_shares: 25_000_000 } },
    });
    expect(a.isEstimate).toBe(true);
    expect(a.flags.map((f) => f.id)).toContain('fd_estimated');
  });

  it('estimates the preference stack conservatively when total raised is unknown', () => {
    const a = analyse({
      offer: offer(),
      company: { recruiter: { ...company.recruiter, total_raised_usd: undefined, investor_ownership_pct: 0.5 } },
    });
    expect(a.prefStackNow).toBe(100e6);
    expect(a.prefStackNowEstimated).toBe(true);
    expect(a.flags.map((f) => f.id)).toContain('pref_stack_estimated');
  });

  it('derives post-money from preferred price × FD', () => {
    const a = analyse({
      offer: offer(),
      company: { recruiter: { ...company.recruiter, post_money_valuation_usd: undefined, preferred_price_per_share: 10 } },
    });
    expect(a.postMoneyNow).toBe(200e6);
    expect(preferredPrice({ postMoneyUsd: 100, fullyDilutedShares: 10 })).toBe(10);
    expect(preferredPrice({})).toBeUndefined();
  });

  it('converts ownership-% equity to shares', () => {
    const a = analyse({ offer: offer({ shares_granted: null, ownership_pct_stated: 0.001 }), company });
    expect(a.equity!.shares).toBe(20_000);
    expect(a.equity!.sharesMethod).toBe('ownership_pct');
  });

  it('handles RSUs: no strike, no exercise cost, illiquid flag', () => {
    const a = analyse({ offer: offer({ equity_type: 'rsu', strike_price_usd: null }), company });
    expect(a.equity!.exerciseCost).toBe(0);
    expect(a.leave!.cashNeeded).toBe(0);
    expect(a.flags.map((f) => f.id)).toContain('rsu_illiquid');
    expect(a.flags.map((f) => f.id)).not.toContain('short_exercise_window');
  });

  it('treats mixed and unknown equity types cautiously', () => {
    expect(analyse({ offer: offer({ equity_type: 'mix' }), company }).equity!.kind).toBe('nso');
    const u = analyse({ offer: offer({ equity_type: 'unknown' }), company });
    expect(u.equity!.kind).toBe('nso');
    expect(u.flags.map((f) => f.id)).toContain('equity_type_unknown');
    expect(analyse({ offer: offer({ equity_type: null, strike_price_usd: null }), company }).equity!.kind).toBe('rsu');
  });

  it('floors net proceeds at zero when options are under water', () => {
    const a = analyse({ offer: offer({ strike_price_usd: 1000 }), company });
    expect(a.scenarios!.base.fullVest.underwater).toBe(true);
    expect(a.scenarios!.base.fullVest.netAfterTax).toBe(0);
  });

  it('raises educational flags', () => {
    const ids = analyse({
      offer: offer({ early_exercise_allowed: true, exercise_window_post_termination_days: null, vesting_years: null, shares_granted: 400_000 }),
      company: { recruiter: { ...company.recruiter, preferred_price_per_share: 10 } },
    }).flags.map((f) => f.id);
    for (const id of ['election_83b', 'exercise_window_assumed', 'short_exercise_window', 'vesting_assumed', 'iso_100k_limit', 'amt_exposure', 'strike_vs_prices', 'no_acceleration', 'qsbs']) {
      expect(ids).toContain(id);
    }
    const big = analyse({ offer: offer(), company: { recruiter: { ...company.recruiter, total_raised_usd: 250e6 } } });
    expect(big.flags.map((f) => f.id)).toContain('large_pref_stack');
    const ext = analyse({ offer: offer({ exercise_window_post_termination_days: 3650, acceleration_terms: 'Double trigger' }), company }).flags.map((f) => f.id);
    expect(ext).toContain('extended_exercise_window');
    expect(ext).not.toContain('no_acceleration');
  });

  it('flags a dollar grant with unknown basis even when it cannot be converted', () => {
    const a = analyse({
      offer: offer({ shares_granted: null, equity_stated_usd: 150_000, equity_conversion_basis: null }),
      company: { recruiter: { stage: 'series_a' } },
    });
    expect(a.equity).toBeNull();
    expect(a.flags.map((f) => f.id)).toContain('dollar_basis_unknown');
    expect(a.flags.map((f) => f.id)).toContain('missing_share_count');
  });

  it('computes bonus from a percentage', () => {
    expect(annualBonus(offer({ bonus_target_usd: null, bonus_target_pct: 0.1 }))).toBe(20_000);
    expect(annualBonus(offer({ bonus_target_usd: null }))).toBe(0);
  });

  it('spreads expected equity over vesting years for the chart', () => {
    const a = analyse({ offer: offer(), company });
    const by = equityByYear(a);
    expect(by[0]).toBeCloseTo(a.expectedPvFullVest! / 4, 6);
    expect(by.reduce((s, x) => s + x, 0)).toBeCloseTo(a.expectedPvFullVest!, 6);
    const none = analyse({ offer: offer(), company: { recruiter: { stage: 'seed' } } });
    expect(equityByYear(none)).toEqual([0, 0, 0, 0]);
  });

  it('exposes defaults helpers', () => {
    expect(effectiveAssumptions('seed').discountRate).toBe(0.12);
    expect(defaultExitValue('bull', 10, 0)).toBe(100);
    expect(pvSeries([112], 0.12)).toBeCloseTo(100, 9);
  });
});

describe('comparisons', () => {
  const a = analyse({ offer: offer(), company });

  it('big tech defaults the refresher to 25% of annual initial grant', () => {
    expect(defaultRefresher(400_000)).toBe(25_000);
    const c = compareBigTech(a, { id: 'b', kind: 'bigtech', label: 'BT', base: 0, bonus: 0, signOn: 0, initialGrantValue: 400_000, vestSchedule: [0.05, 0.15, 0.4, 0.4] });
    expect(c.bigTechYears!.map((y) => y.initialVest)).toEqual([20_000, 60_000, 160_000, 160_000]);
    expect(c.other.every((y) => y.illiquid === 0)).toBe(true);
  });

  it('cash comparison reports "cash alone matches" when ours pays more', () => {
    const c = compareCash(a, { id: 'c', kind: 'manual_cash', label: 'Stay', base: 100_000, bonus: 0, signOn: 0 });
    expect(c.gap).toBeLessThan(0);
    expect(c.breakEven!.kind).toBe('cash_alone_matches');
    expect(runComparison(a, { id: 'c', kind: 'manual_cash', label: 'Stay', base: 1, bonus: 0, signOn: 0 }).kind).toBe('manual_cash');
  });

  it('competing start-up runs through the same engine', () => {
    const c = compareStartup(a, {
      id: 's',
      kind: 'startup',
      label: 'Other',
      offer: offer({ base_salary_usd: 240_000 }),
      company: { ...company.recruiter, stage: 'series_b' },
    });
    expect(c.competing!.equity!.ownershipNow).toBeCloseTo(0.002, 12);
    expect(c.otherPv4).toBeCloseTo(c.competing!.cash.pv4 + c.competing!.expectedPvFullVest!, 6);
    expect(c.breakEven!.kind).toBe('found');
  });

  it('break-even is null without scenarios and a positive gap', () => {
    const none = analyse({ offer: offer(), company: { recruiter: { stage: 'seed' } } });
    const c = compareCash(none, { id: 'c', kind: 'manual_cash', label: 'x', base: 500_000, bonus: 0, signOn: 0 });
    expect(c.breakEven).toBeNull();
    const c2 = compareCash(none, { id: 'c', kind: 'manual_cash', label: 'x', base: 0, bonus: 0, signOn: 0 });
    expect(c2.breakEven!.kind).toBe('cash_alone_matches');
  });
});

describe('issues', () => {
  it('produces severity-sorted issues', () => {
    const o = offer({ exercise_window_post_termination_days: null, strike_price_usd: null });
    const a = analyse({ offer: o, company: { recruiter: { ...company.recruiter, latest_409a_per_share: undefined, total_raised_usd: undefined } } });
    const issues = computeIssues(o, a, {
      benchmark: { n: 10, asOf: '2026-Q3', base: { p25: 210_000, p50: 230_000, p75: 250_000 }, totalCash: { p25: 0, p50: 0, p75: 0 }, equityPct: { p25: 0.003, p50: 0.004, p75: 0.005 } },
      largestGap: 1e9,
    });
    const ids = issues.map((i) => i.id);
    for (const id of ['missing_strike', 'missing_409a', 'missing_pref_stack', 'missing_exercise_window', 'short_exercise_window', 'base_below_market', 'equity_below_market', 'big_gap_vs_comparison', 'early_exercise', 'refresh_policy']) {
      expect(ids).toContain(id);
    }
    const sev = issues.map((i) => i.severity);
    expect([...sev].sort((x, y) => ['high', 'medium', 'low'].indexOf(x) - ['high', 'medium', 'low'].indexOf(y))).toEqual(sev);
  });

  it('asks about the dollar conversion basis', () => {
    const o = offer({ shares_granted: null, equity_stated_usd: 150_000, equity_conversion_basis: 'unknown' });
    const a = analyse({ offer: o, company: { recruiter: { ...company.recruiter, preferred_price_per_share: 10 } } });
    expect(computeIssues(o, a).map((i) => i.id)).toContain('dollar_basis_unknown');
    const o2 = offer({ shares_granted: null, equity_stated_usd: 150_000, equity_conversion_basis: 'preferred' });
    const a2 = analyse({ offer: o2, company: { recruiter: { ...company.recruiter, preferred_price_per_share: 10 } } });
    expect(computeIssues(o2, a2).map((i) => i.id)).toContain('dollar_conversion_preferred');
  });

  it('flags missing FD and large leave cost', () => {
    const o = offer({ equity_type: 'nso', shares_granted: 400_000, base_salary_usd: 100_000 });
    const a = analyse({ offer: o, company });
    expect(computeIssues(o, a).map((i) => i.id)).toContain('large_leave_cost');
    const a2 = analyse({ offer: o, company: { recruiter: { stage: 'seed' } } });
    expect(computeIssues(o, a2).map((i) => i.id)).toContain('missing_fd');
  });
});

describe('diffOffers', () => {
  it('returns changed fields and engine deltas', () => {
    const a = offer();
    const b = offer({ base_salary_usd: 215_000, shares_granted: 50_000 });
    const d = diffOffers(a, b, company, {}, 1_200_000);
    expect(d.changes.map((c) => c.field)).toEqual(['base_salary_usd', 'shares_granted']);
    expect(d.year1Cash.change).toBe(15_000);
    expect(d.expectedEquityPv.change!).toBeGreaterThan(0);
    expect(d.leaveCost.change!).toBeGreaterThan(0);
    expect(d.breakEvenExit.change!).toBeLessThan(0);
    const d2 = diffOffers(a, b, company);
    expect(d2.breakEvenExit.change).toBeNull();
  });
});

describe('named values', () => {
  it('builds a dictionary of engine values with descriptions', () => {
    const a = analyse({ offer: offer(), company });
    const c = compareCash(a, { id: 'c', kind: 'manual_cash', label: 'Stay', base: 400_000, bonus: 0, signOn: 0 });
    const v = buildNamedValues(a, { comparison: c, recruiterName: 'Ben' });
    expect(v.ownership_now.value).toBeCloseTo(0.002, 12);
    expect(v.leave_cash_needed.format).toBe('currency');
    expect(v.comparison_gap).toBeDefined();
    expect(v.breakeven_exit_value).toBeDefined();
    expect(v.company_name.value).toBe('Acme');
    const c2 = compareCash(a, { id: 'c', kind: 'manual_cash', label: 'Stay', base: 1, bonus: 0, signOn: 0 });
    expect(buildNamedValues(a, { comparison: c2 }).comparison_cash_advantage).toBeDefined();
    const facts = buildFacts(a, c);
    expect(facts.bear_pays_nothing).toBe(true);
    expect(facts.comparison_kind).toBe('manual_cash');
  });
});

describe('copy resolution', () => {
  const a = analyse({ offer: offer(), company });
  const values = buildNamedValues(a);

  it('falls back block by block when generated text has digits', () => {
    const r = resolveExplanations(
      {
        blocks: {
          offer_summary: 'You get {{year1_cash}} in year 1.',
          scenario_bear: 'In the bear case you receive {{bear_net_after_tax}}.',
          scenario_base: '',
          scenario_bull: 'Bull {{nope}}',
          leave_early: 'Leaving costs {{leave_cash_needed}}.',
          comparison_takeaway: '',
        },
        flags: [{ id: 'qsbs', what_this_means: 'Ask a tax adviser.' }, { id: 'amt_exposure', what_this_means: 'Up to 28 percent.' }],
      },
      values,
      a.flags,
    );
    expect(r.blocks.offer_summary.origin).toBe('fallback');
    expect(r.blocks.scenario_bear.origin).toBe('generated');
    expect(r.blocks.scenario_bull.origin).toBe('fallback');
    expect(r.blocks.leave_early.origin).toBe('generated');
    expect(r.blocks.comparison_takeaway.origin).toBe('none');
    expect(r.flags.find((f) => f.id === 'qsbs')!.origin).toBe('generated');
    expect(r.flags.find((f) => f.id === 'amt_exposure')!.origin).toBe('fallback');
    expect(flagInfo('qsbs')!.glossary).toBe('qsbs');
  });

  it('uses fallbacks for negotiation when generated items fail', () => {
    const issues = computeIssues(offer(), a);
    const bad = resolveNegotiation(
      { questions: [{ question: 'Is the 90 day window negotiable?', why: 'x', issue_id: null }], negotiate: [], message_to_recruiter: 'Hi 123' },
      issues,
      values,
    );
    expect(bad.origin.questions).toBe('fallback');
    expect(bad.origin.message).toBe('fallback');
    const good = resolveNegotiation(
      {
        questions: [{ question: 'Could the exercise window be extended?', why: 'It protects you.', issue_id: 'short_exercise_window' }],
        negotiate: [{ ask: 'Ask for a longer window.', rationale: 'It costs them little.', issue_id: null }],
        message_to_recruiter: 'Hi {{recruiter_name}}, thanks.',
      },
      issues,
      { ...values, recruiter_name: { value: 'Ben', format: 'text', description: '' } },
    );
    expect(good.origin).toEqual({ questions: 'generated', negotiate: 'generated', message: 'generated' });
    const none = resolveNegotiation(null, issues, values);
    expect(none.questions.length).toBeGreaterThan(0);
    expect(fallbackMessage({}, [{ text: 'Q?' }])).toContain('- Q?');
  });
});

describe('snapshot', () => {
  const args = {
    offer: offer(),
    offerLabel: 'Original',
    company,
    assumptions: {},
    comparisons: [{ id: 'c', kind: 'manual_cash' as const, label: 'Stay', base: 300_000, bonus: 0, signOn: 0 }],
    note: ' hello ',
    roleTitle: 'Engineer',
  };
  it('is deterministic and hashable', () => {
    const s1 = buildSnapshot({ ...args, mode: 'summary' });
    const s2 = buildSnapshot({ ...args, mode: 'summary' });
    expect(canonicalJson(s1)).toBe(canonicalJson(s2));
    expect(s1.assumptions).toBeUndefined();
    expect(s1.note).toBe('hello');
    expect(s1.comparisons[0].kind).toBe('manual_cash');
  });
  it('includes assumptions only in summary_assumptions mode', () => {
    const s = buildSnapshot({ ...args, mode: 'summary_assumptions' });
    expect(s.assumptions!.rounds.length).toBeGreaterThan(0);
    expect(s.assumptions!.discount_rate).toBe(0.12);
  });
  it('canonicalJson sorts keys and drops undefined', () => {
    expect(canonicalJson({ b: 1, a: [{ d: undefined, c: null }] })).toBe('{"a":[{"c":null}],"b":1}');
  });
  it('contains no free text from the offer other than the note and labels', () => {
    const s = buildSnapshot({ ...args, offer: offer({ other_benefits_text: 'SECRET', vesting_schedule_text: 'SECRET' }), mode: 'summary' });
    expect(JSON.stringify(s)).not.toContain('SECRET');
  });
});

describe('benchmarks', () => {
  it('computes percentiles', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([], 0.5)).toBeNaN();
    expect(percentiles([10, 20, 30, 40, 50])).toEqual({ p25: 20, p50: 30, p75: 40 });
  });
  it('suppresses cells with n < 5', () => {
    const row = { base_usd: 200_000, bonus_usd: 10_000, equity_pct: 0.001, period: '2026-Q1' };
    expect(summariseBenchmarks([row, row, row, row])).toBeNull();
    const s = summariseBenchmarks([row, row, row, row, { ...row, period: '2026-Q2' }])!;
    expect(s.n).toBe(5);
    expect(s.asOf).toBe('2026-Q2');
    expect(s.totalCash.p50).toBe(210_000);
  });
  it('anonymises: rounds to $5k, buckets by quarter, suppresses small cells', () => {
    expect(roundTo(212_499)).toBe(210_000);
    expect(quarterOf('2026-05-14')).toEqual({ period: '2026-Q2', year: 2026 });
    expect(quarterOf('garbage')).toBeNull();
    const mk = (i: number, loc = 'New York') => ({ role_family: 'Software Engineering', level: 'Senior', location: loc, stage: 'series_b', base_usd: 201_234 + i, bonus_usd: 9_999, equity_pct: 0.00123456, date: '2026-02-01' });
    const r = anonymisePlacements([mk(1), mk(2), mk(3), mk(4), mk(5), mk(6, 'Austin'), { ...mk(7), base_usd: -1 }]);
    expect(r.rows.length).toBe(5);
    expect(r.rows[0]).toMatchObject({ base_usd: 200_000, bonus_usd: 10_000, period: '2026-Q1', equity_pct: 0.0012 });
    expect(r.suppressedCells).toEqual([{ role_family: 'Software Engineering', level: 'Senior', location: 'Austin', n: 1 }]);
    expect(r.droppedInvalid).toBe(1);
    expect(Object.keys(r.rows[0])).not.toContain('date');
  });
});
