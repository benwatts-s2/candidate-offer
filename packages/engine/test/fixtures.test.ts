/**
 * Engine test fixtures (spec 15). These must pass.
 */
import { describe, expect, it } from 'vitest';
import { type Offer, OfferSchema, resolveBlock, validatePlaceholderText } from '@offer/schema';
import {
  analyse,
  bigTechYears,
  breakEven,
  compareBigTech,
  conversionPrice,
  leaveCost,
  netPvAtExit,
  proceeds,
  pv,
  resolveShares,
  simulateRounds,
  vestedFraction,
} from '../src/index.ts';

// Shared base inputs
const N = 40_000;
const FD = 20_000_000;
const POST = 200_000_000;
const RAISED = 50_000_000;
const P_INV = 0.4;
const STRIKE = 1.2;
const P409A = 3.0;
const ROUNDS = [
  { name: 'R1', dilution: 0.2, stepUp: 2.5, poolRefresh: 0 },
  { name: 'R2', dilution: 0.15, stepUp: 2.5, poolRefresh: 0 },
];

const baseOffer: Offer = OfferSchema.parse({
  base_salary_usd: 200_000,
  equity_type: 'nso',
  shares_granted: N,
  strike_price_usd: STRIKE,
  vesting_years: 4,
  cliff_months: 12,
  exercise_window_post_termination_days: 90,
});
const company = {
  recruiter: {
    company_name: 'Fixture Co',
    stage: 'series_b' as const,
    fully_diluted_shares: FD,
    post_money_valuation_usd: POST,
    total_raised_usd: RAISED,
    investor_ownership_pct: P_INV,
    latest_409a_per_share: P409A,
  },
};
const assumptions = { rounds: ROUNDS, exitTaxRate: 0.25, discountRate: 0.12 };

function dil() {
  return simulateRounds({ ownershipNow: N / FD, investorOwnershipNow: P_INV, postMoneyNow: POST, prefStackNow: RAISED, rounds: ROUNDS });
}

function atExit(E: number, months = 48) {
  const d = dil();
  return proceeds({
    exitValue: E,
    ownershipExit: d.ownershipExit,
    investorOwnershipExit: d.investorOwnershipExit,
    prefStackExit: d.prefStackExit,
    vestedFraction: vestedFraction(months, 4, 12),
    exerciseCost: N * STRIKE,
    exitTaxRate: 0.25,
    discountRate: 0.12,
    years: 6,
  });
}

describe('spec 15 fixtures', () => {
  it('1. ownership_now 0.2%', () => {
    const a = analyse({ offer: baseOffer, company, assumptions });
    expect(a.equity!.ownershipNow).toBeCloseTo(0.002, 12);
  });

  it('2. dilution: retention 0.68, ownership_exit 0.136%', () => {
    const d = dil();
    expect(d.retention).toBeCloseTo(0.68, 12);
    expect(d.ownershipExit).toBeCloseTo(0.00136, 12);
  });

  it('3. rounds: post and raise per round', () => {
    const d = dil();
    expect(d.rounds[0].postMoney).toBeCloseTo(500e6, 2);
    expect(d.rounds[0].raise).toBeCloseTo(100e6, 2);
    expect(d.rounds[1].postMoney).toBeCloseTo(1250e6, 2);
    expect(d.rounds[1].raise).toBeCloseTo(187.5e6, 2);
  });

  it('4. pref_stack_exit $337.5M', () => {
    expect(dil().prefStackExit).toBeCloseTo(337.5e6, 2);
  });

  it('5. investor ownership 0.52 after round 1, 0.592 at exit', () => {
    const d = dil();
    expect(d.rounds[0].investorOwnership).toBeCloseTo(0.52, 12);
    expect(d.investorOwnershipExit).toBeCloseTo(0.592, 12);
  });

  it('6. E = $2,500M full vest: investors convert, gross $3.4M, net pre-tax $3.352M', () => {
    const r = atExit(2500e6);
    expect(r.investorsConvert).toBe(true);
    expect(r.gross).toBeCloseTo(3_400_000, 4);
    expect(r.netPretax).toBeCloseTo(3_352_000, 4);
  });

  it('7. E = $300M: below prefs, gross $0', () => {
    const r = atExit(300e6);
    expect(r.investorsConvert).toBe(false);
    expect(r.gross).toBe(0);
  });

  it('8. E = $500M: partial recovery, remaining $162.5M, gross $541,666.67', () => {
    const r = atExit(500e6);
    expect(r.investorsConvert).toBe(false);
    expect(r.remaining).toBeCloseTo(162.5e6, 2);
    expect(Math.abs(r.gross - 541_666.67)).toBeLessThanOrEqual(0.01);
  });

  it('9. leave at month 8: vested_fraction 0 (cliff)', () => {
    expect(vestedFraction(8, 4, 12)).toBe(0);
  });

  it('10. discounting: $100,000 at 12% for 6 years ≈ $50,663', () => {
    expect(Math.abs(pv(100_000, 6, 0.12) - 50_663)).toBeLessThanOrEqual(1);
  });

  const leaveBase = {
    shares: N,
    strikePrice: STRIKE,
    price409a: P409A,
    leaveMonth: 24,
    vestingYears: 4,
    cliffMonths: 12,
    ordinaryTaxRate: 0.35,
    exerciseWindowDays: 90,
  };

  it('11. leave cost (NSO) at month 24', () => {
    const r = leaveCost({ ...leaveBase, kind: 'nso' });
    expect(r.vestedShares).toBeCloseTo(20_000, 6);
    expect(r.cashToExercise).toBeCloseTo(24_000, 6);
    expect(r.spread).toBeCloseTo(36_000, 6);
    expect(r.taxNow).toBeCloseTo(12_600, 6);
    expect(r.cashNeeded).toBeCloseTo(36_600, 6);
  });

  it('12. leave cost (ISO): no tax now, AMT flag, cash needed $24,000', () => {
    const r = leaveCost({ ...leaveBase, kind: 'iso' });
    expect(r.taxNow).toBe(0);
    expect(r.amtFlag).toBe(true);
    expect(r.cashNeeded).toBeCloseTo(24_000, 6);
  });

  it('13. dollar equity: $150k at preferred $10 → 15,000 shares, $45k at 409A; flag only when basis unknown', () => {
    const c = conversionPrice('preferred', 10, P409A);
    const { shares } = resolveShares({ equityStatedUsd: 150_000, conversionPrice: c.price });
    expect(shares).toBeCloseTo(15_000, 9);
    expect(shares! * P409A).toBeCloseTo(45_000, 6);
    expect(c.assumed).toBe(false);

    const mk = (basis: 'preferred' | 'unknown') =>
      analyse({
        offer: OfferSchema.parse({ ...baseOffer, shares_granted: null, equity_stated_usd: 150_000, equity_conversion_basis: basis }),
        company: { recruiter: { ...company.recruiter, preferred_price_per_share: 10 } },
        assumptions,
      });
    const known = mk('preferred');
    expect(known.equity!.shares).toBeCloseTo(15_000, 9);
    expect(known.equity!.conversion!.valueAt409a).toBeCloseTo(45_000, 6);
    expect(known.flags.map((f) => f.id)).not.toContain('dollar_basis_unknown');
    const unknown = mk('unknown');
    expect(unknown.equity!.shares).toBeCloseTo(15_000, 9);
    expect(unknown.flags.map((f) => f.id)).toContain('dollar_basis_unknown');
  });

  it('14. big-tech refresher: $0, $6,250, $12,500, $18,750', () => {
    const years = bigTechYears({
      base: 0,
      bonus: 0,
      signOn: 0,
      initialGrantValue: 400_000,
      vestSchedule: [0.25, 0.25, 0.25, 0.25],
      refresherAnnual: 25_000,
      stockGrowth: 0,
    });
    expect(years.map((y) => y.refreshVest)).toEqual([0, 6250, 12500, 18750]);
  });

  describe('15. break-even', () => {
    const cases = [
      { label: 'fixture company', a: analyse({ offer: baseOffer, company, assumptions }) },
      {
        label: 'series A default rounds',
        a: analyse({
          offer: OfferSchema.parse({ ...baseOffer, base_salary_usd: 170_000, shares_granted: 120_000 }),
          company: { recruiter: { ...company.recruiter, stage: 'series_a' as const, post_money_valuation_usd: 60e6, total_raised_usd: undefined } },
        }),
      },
      {
        label: 'RSU grant',
        a: analyse({
          offer: OfferSchema.parse({ ...baseOffer, equity_type: 'rsu', strike_price_usd: null }),
          company,
          assumptions: { ...assumptions, discountRate: 0.2 },
        }),
      },
    ];
    for (const { label, a } of cases) {
      it(`pv(net_after_tax(E*)) equals gap within $1 (${label})`, () => {
        const c = compareBigTech(a, {
          id: 'bt',
          kind: 'bigtech',
          label: 'Big tech',
          base: 230_000,
          bonus: 35_000,
          signOn: 50_000,
          initialGrantValue: 400_000,
          vestSchedule: [0.25, 0.25, 0.25, 0.25],
        });
        expect(c.gap).toBeGreaterThan(0);
        expect(c.breakEven!.kind).toBe('found');
        if (c.breakEven!.kind !== 'found') return;
        const years = a.scenarios!.base.years;
        expect(Math.abs(netPvAtExit(a, c.breakEven!.exitValue, years) - c.gap)).toBeLessThanOrEqual(1);
      });
    }

    it('returns "cash alone matches" when gap ≤ 0', () => {
      const r = breakEven({ gap: -10, postMoney: POST, years: 6, netPvAt: () => 0 });
      expect(r.kind).toBe('cash_alone_matches');
      const r0 = breakEven({ gap: 0, postMoney: POST, years: 6, netPvAt: () => 0 });
      expect(r0.kind).toBe('cash_alone_matches');
    });

    it('reports not reachable when even 1000× post-money is not enough', () => {
      const r = breakEven({ gap: 1e12, postMoney: POST, years: 6, netPvAt: (E) => E * 1e-9 });
      expect(r.kind).toBe('not_reachable');
    });
  });

  describe('16. placeholder validator', () => {
    const dict = { base_net_after_tax: { value: 1, format: 'currency' as const, description: 'x' } };
    it('rejects a stray digit', () => {
      expect(validatePlaceholderText('You would take home about {{base_net_after_tax}} in 6 years.', dict).ok).toBe(false);
    });
    it('rejects an unknown key', () => {
      expect(validatePlaceholderText('You would take home about {{made_up_value}}.', dict).ok).toBe(false);
    });
    it('accepts clean text', () => {
      expect(validatePlaceholderText('In the base case you would take home about {{base_net_after_tax}}.', dict).ok).toBe(true);
    });
    it('uses the fallback template on rejection', () => {
      const fallback = [{ requires: ['base_net_after_tax'], text: 'Fallback: about {{base_net_after_tax}}.' }];
      const r = resolveBlock('Bad 7 text {{base_net_after_tax}}', dict, fallback);
      expect(r.origin).toBe('fallback');
      expect(r.text).toBe('Fallback: about {{base_net_after_tax}}.');
      const r2 = resolveBlock('Unknown {{nope}}', dict, fallback);
      expect(r2.origin).toBe('fallback');
    });
  });
});
