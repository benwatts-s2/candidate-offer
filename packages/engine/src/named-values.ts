/**
 * Builds the dictionary of named values (spec 7.2) from engine output. This is
 * the only route by which numbers reach generated text.
 */
import type { NamedValues } from '@offer/schema';
import type { Analysis } from './analyse.ts';
import type { ComparisonResult } from './compare.ts';

export function buildNamedValues(
  a: Analysis,
  extras: { companyName?: string; recruiterName?: string; comparison?: ComparisonResult | null } = {},
): NamedValues {
  const v: NamedValues = {};
  const put = (key: string, value: number | string | null | undefined, format: NamedValues[string]['format'], description: string) => {
    if (value === null || value === undefined) return;
    if (typeof value === 'number' && !Number.isFinite(value)) return;
    v[key] = { value, format, description };
  };

  put('company_name', extras.companyName ?? a.company.company_name.value, 'text', 'Name of the hiring company');
  put('recruiter_name', extras.recruiterName, 'text', 'First name of the recruiter who sent the link');
  put('base_salary', a.cash.base || null, 'currency', 'Annual base salary');
  put('bonus', a.cash.bonus || null, 'currency', 'Annual target bonus');
  put('sign_on', a.cash.signOn || null, 'currency', 'One-off sign-on bonus');
  put('year1_cash', a.cash.year1, 'currency', 'Total cash in year one (base + bonus + sign-on)');
  put('cash_pv_4y', a.cash.pv4, 'currency', 'Present value of four years of cash pay');
  put('discount_rate', a.assumptions.discountRate, 'percent', 'Annual discount rate used for present values');
  put('exit_tax_rate', a.assumptions.exitTaxRate, 'percent', 'Rough flat tax rate on equity proceeds at exit');

  const eq = a.equity;
  if (eq) {
    put('shares', eq.shares, 'count', 'Number of shares or options granted');
    put('ownership_now', eq.ownershipNow, 'percent_precise', 'Candidate ownership of the company today, fully diluted');
    put('paper_value', eq.paperValue, 'currency', 'Headline paper value at the investors\' (preferred) price; not what they would receive');
    put('fair_value_409a', eq.fairValue409a, 'currency', 'Value of the grant at the 409A fair-market price');
    put('preferred_price', eq.pricePreferred, 'currency', 'Preferred (investor) price per share');
    put('price_409a', eq.price409a, 'currency', '409A fair-market price per share');
    if (eq.kind !== 'rsu') {
      put('strike_price', eq.strike, 'currency', 'Strike price per share: what the candidate pays to buy each share');
      put('exercise_cost', eq.exerciseCost, 'currency', 'Total cost to buy all granted shares at the strike price');
      put('exercise_window_days', eq.exerciseWindowDays, 'days', 'Time allowed to exercise vested options after leaving');
    }
    put('vesting_years', eq.vestingYears, 'years', 'Vesting period');
    put('cliff_months', eq.cliffMonths, 'months', 'Vesting cliff');
    if (eq.conversion) {
      put('equity_stated_usd', eq.conversion.statedUsd, 'currency', 'Dollar value of equity stated in the offer');
      put('conversion_value_409a', eq.conversion.valueAt409a, 'currency', 'Same grant valued at the 409A price');
    }
  }

  const d = a.dilution;
  if (d) {
    put('ownership_exit', d.ownershipExit, 'percent_precise', 'Candidate ownership at exit after modelled future rounds');
    put('dilution_retention', d.retention, 'percent', 'Share of today\'s ownership the candidate keeps after future rounds');
    put('pref_stack_exit', d.prefStackExit, 'currency_compact', 'Amount investors are owed before common shareholders at exit');
    put('rounds_modelled', d.rounds.length, 'count', 'Number of future funding rounds modelled');
  }
  put('post_money_now', a.postMoneyNow, 'currency_compact', 'Company valuation today (post-money)');

  if (a.scenarios) {
    for (const k of ['bear', 'base', 'bull'] as const) {
      const s = a.scenarios[k];
      put(`${k}_exit_value`, s.exitValue, 'currency_compact', `${k} case: company exit value`);
      put(`${k}_exit_multiple`, s.multipleOfPostMoney, 'multiple', `${k} case: exit value as a multiple of today's valuation`);
      put(`${k}_probability`, s.probability, 'percent', `${k} case: assumed probability`);
      put(`${k}_years`, s.years, 'years', `${k} case: years until exit`);
      put(`${k}_gross`, s.fullVest.gross, 'currency', `${k} case: candidate gross proceeds before exercise cost and tax, full vest`);
      put(`${k}_net_after_tax`, s.fullVest.netAfterTax, 'currency', `${k} case: proceeds after exercise cost and rough tax, full vest`);
      put(`${k}_present_value`, s.fullVest.presentValue, 'currency', `${k} case: present value of after-tax proceeds, full vest`);
      put(`${k}_net_at_leave`, s.atLeave.netAfterTax, 'currency', `${k} case: after-tax proceeds if the candidate leaves at the chosen month`);
    }
  }
  put('expected_pv', a.expectedPvFullVest, 'currency', 'Probability-weighted present value of equity, full vest. Expected value, not a forecast');
  put('expected_pv_at_leave', a.expectedPvAtLeave, 'currency', 'Probability-weighted present value of equity if leaving at the chosen month');

  const l = a.leave;
  if (l) {
    put('leave_month', a.assumptions.leaveMonth, 'months', 'Month the candidate might leave (slider)');
    put('leave_vested_shares', l.vestedShares, 'count', 'Vested shares at the leave month');
    put('leave_unvested_shares', l.unvestedShares, 'count', 'Unvested shares forfeited at the leave month');
    if (eq?.kind !== 'rsu') {
      put('leave_cash_to_exercise', l.cashToExercise, 'currency', 'Cash needed to buy vested options at the strike price');
      put('leave_tax_now', l.taxNow, 'currency', 'Income tax due on exercise (NSOs only)');
      put('leave_cash_needed', l.cashNeeded, 'currency', 'Total cash needed to keep vested options after leaving');
      put('leave_spread', l.spread, 'currency', 'Difference between 409A value and strike for vested options');
      put('leave_deadline_days', l.deadlineDays, 'days', 'Deadline to exercise after leaving');
    }
  }

  const c = extras.comparison;
  if (c) {
    put('comparison_label', c.label, 'text', 'Name of the comparison offer');
    put('comparison_pv_4y', c.otherPv4, 'currency', 'Present value of the comparison offer over four years');
    if (c.gap > 0) put('comparison_gap', c.gap, 'currency', 'How much more the comparison pays over four years, in present value');
    else put('comparison_cash_advantage', -c.gap, 'currency', 'How much more this offer\'s cash pays than the comparison over four years, in present value');
    const be = c.breakEven;
    if (be?.kind === 'found') {
      put('breakeven_exit_value', be.exitValue, 'currency_compact', 'Exit value the company needs for this offer to match the comparison');
      put('breakeven_exit_multiple', be.multipleOfPostMoney, 'multiple', 'Break-even exit as a multiple of today\'s valuation');
      put('breakeven_years', be.years, 'years', 'Years to exit used for the break-even');
    }
  }
  return v;
}

/** Qualitative facts (no numbers) that help Claude choose wording. */
export function buildFacts(a: Analysis, comparison?: ComparisonResult | null): Record<string, string | boolean> {
  const f: Record<string, string | boolean> = {
    equity_kind: a.equity?.kind ?? 'unknown',
    outputs_are_estimates: a.isEstimate,
    missing_inputs: a.missing.join(', ') || 'none',
    flags: a.flags.map((x) => x.id).join(', ') || 'none',
  };
  if (a.scenarios) {
    for (const k of ['bear', 'base', 'bull'] as const) {
      f[`${k}_investors_convert`] = a.scenarios[k].fullVest.investorsConvert;
      f[`${k}_pays_nothing`] = a.scenarios[k].fullVest.netAfterTax <= 0;
    }
  }
  if (a.leave) f.leave_before_cliff = a.leave.vestedFraction === 0;
  if (comparison) {
    f.comparison_kind = comparison.kind;
    f.comparison_breakeven = comparison.breakEven?.kind ?? 'unavailable';
    f.comparison_cash_alone_matches = comparison.gap <= 0;
  }
  return f;
}
