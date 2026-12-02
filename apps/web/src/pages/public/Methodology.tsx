import { Link } from 'react-router-dom';
import { ALL_ASSUMPTIONS, ASSUMPTIONS_AS_OF, type Assumption } from '../../../../../config/assumptions.ts';
import { formatCurrency, formatPercent } from '../../lib/format.ts';
import { PublicShell } from './PublicShell.tsx';

const STAGE_NAMES = { seed: 'Seed', series_a: 'Series A', series_b: 'Series B', series_c: 'Series C', later: 'Later stage' } as const;

function renderValue(a: Assumption<unknown>): React.ReactNode {
  const v = a.value;
  if (typeof v === 'number') {
    switch (a.format) {
      case 'percent':
        return formatPercent(v);
      case 'days':
        return `${v} days`;
      case 'months':
        return `${v} months`;
      case 'currency':
        return formatCurrency(v);
      default:
        return String(v);
    }
  }
  if (typeof v === 'string') return v.replace(/_/g, ' ');
  if (a === (ALL_ASSUMPTIONS.defaultVesting as Assumption<unknown>)) {
    const x = v as { years: number; cliffMonths: number };
    return `${x.years} years, ${x.cliffMonths}-month cliff`;
  }
  return null;
}

/**
 * Public methodology page (spec 1.3, 9.7). Rendered directly from
 * config/assumptions.ts so it can never drift from the code.
 */
export function Methodology() {
  const { stageDefaults, scenarioDefaults, ...rest } = ALL_ASSUMPTIONS;
  return (
    <PublicShell title="How Offer Decoder calculates">
      <p className="text-slate-700">
        Every number Offer Decoder shows comes from a deterministic calculation in code, never from an AI model. The AI only writes plain-English explanations, and it isn't allowed to write numbers: it
        uses placeholders that our code fills in. This page lists every default assumption, its value and where it comes from. It's generated from the same file the calculations use. Assumptions as of{' '}
        {ASSUMPTIONS_AS_OF}.
      </p>
      <p className="text-slate-700">
        Our defaults are deliberately conservative. When in doubt, a default makes an offer look slightly worse, not better. You can change every assumption in the tool.
      </p>

      <section className="space-y-3">
        <h2 className="h2">{stageDefaults.label}</h2>
        <div className="-mx-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Stage defaults table">
          <table className="num w-full min-w-[480px] text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="px-2 py-1 font-medium">Stage today</th>
                <th className="px-2 py-1 font-medium">Future rounds (new investors' share, valuation step-up)</th>
                <th className="px-2 py-1 font-medium">Investors own today</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(stageDefaults.value).map(([stage, d]) => (
                <tr key={stage} className="border-t border-slate-100">
                  <td className="px-2 py-1.5">{STAGE_NAMES[stage as keyof typeof STAGE_NAMES]}</td>
                  <td className="px-2 py-1.5">{d.rounds.map((r) => `${r.name} (${formatPercent(r.dilution)}, ${r.stepUp}×)`).join(', ')}</td>
                  <td className="px-2 py-1.5">{formatPercent(d.investorOwnershipToday)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Meta a={stageDefaults} />
      </section>

      <section className="space-y-3">
        <h2 className="h2">{scenarioDefaults.label}</h2>
        <table className="num w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500">
              <th className="py-1 font-medium">Scenario</th>
              <th className="py-1 font-medium">Exit value</th>
              <th className="py-1 font-medium">Probability</th>
              <th className="py-1 font-medium">Years</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-slate-100">
              <td className="py-1.5">Bear</td>
              <td className="py-1.5">{scenarioDefaults.value.bear.prefStackMultiple}× what investors are owed at exit</td>
              <td className="py-1.5">{formatPercent(scenarioDefaults.value.bear.probability)}</td>
              <td className="py-1.5">{scenarioDefaults.value.bear.years}</td>
            </tr>
            <tr className="border-t border-slate-100">
              <td className="py-1.5">Base</td>
              <td className="py-1.5">{scenarioDefaults.value.base.postMoneyMultiple}× today's valuation</td>
              <td className="py-1.5">{formatPercent(scenarioDefaults.value.base.probability)}</td>
              <td className="py-1.5">{scenarioDefaults.value.base.years}</td>
            </tr>
            <tr className="border-t border-slate-100">
              <td className="py-1.5">Bull</td>
              <td className="py-1.5">{scenarioDefaults.value.bull.postMoneyMultiple}× today's valuation</td>
              <td className="py-1.5">{formatPercent(scenarioDefaults.value.bull.probability)}</td>
              <td className="py-1.5">{scenarioDefaults.value.bull.years}</td>
            </tr>
          </tbody>
        </table>
        <Meta a={scenarioDefaults} />
      </section>

      <section className="space-y-4">
        <h2 className="h2">Other defaults</h2>
        {Object.entries(rest).map(([key, a]) => (
          <div key={key} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">{a.label}</h3>
              <span className="num font-semibold text-accent-dark">{renderValue(a as Assumption<unknown>)}</span>
            </div>
            <Meta a={a as Assumption<unknown>} />
          </div>
        ))}
      </section>

      <section className="space-y-2 text-slate-700">
        <h2 className="h2">How the maths works</h2>
        <p>
          <strong>Ownership.</strong> Your shares ÷ the company's fully diluted share count. If your equity is stated in dollars, we convert it to shares using the investors' price unless the offer says
          otherwise.
        </p>
        <p>
          <strong>Dilution.</strong> Each future round sells a share of the company to new investors and usually tops up the option pool first. Your ownership shrinks by both. Each round adds what it raised
          to the amount investors are owed (the preference stack).
        </p>
        <p>
          <strong>Who gets paid at exit (simplified waterfall).</strong> We treat all investors as one group with a standard 1× non-participating preference. If their share of the sale is worth more than
          what they're owed, they convert and everyone shares pro rata. Otherwise they take what they're owed first, and ordinary shareholders, including you, share what's left. Real waterfalls can differ
          (for example participating preferences or different terms per round), which we don't model.
        </p>
        <p>
          <strong>Your proceeds.</strong> Your share of the proceeds × how much you've vested, minus the strike price you pay for vested options, minus a rough flat tax. If your options would be worth less
          than the strike price, we assume you wouldn't buy them, so the result is zero rather than negative.
        </p>
        <p>
          <strong>Today's money.</strong> Future amounts are discounted each year at the discount rate: cash and big-tech stock by the year you receive them, exit proceeds by the years to exit.
        </p>
        <p>
          <strong>Expected value.</strong> Each scenario's present value × its probability, added up. A summary, not a forecast.
        </p>
        <p>
          <strong>Big-tech comparison.</strong> Base + bonus + sign-on (year one) + stock vesting each year, plus refresher grants given at each anniversary and vesting evenly over four years.
        </p>
        <p>
          <strong>Break-even exit.</strong> The company sale price at which your after-tax equity, in today's money and fully vested, equals how much more the other offer pays over four years.
        </p>
        <p>
          <strong>Leaving early.</strong> Vested options × strike price, plus income tax on the spread for NSOs. For ISOs, the spread may count toward AMT, which we flag but don't calculate.
        </p>
      </section>

      <section className="space-y-2 text-slate-700">
        <h2 className="h2">Limitations</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>US offers only: ISOs, NSOs and RSUs in US dollars.</li>
          <li>Tax uses flat rates. We don't calculate AMT, 83(b) or QSBS; we explain when they might matter.</li>
          <li>We assume every modelled funding round happens before an exit.</li>
          <li>Market benchmarks only appear when there are at least five comparable data points, with the sample size and date shown.</li>
          <li>Informational estimates based on assumptions. Not financial, tax or legal advice.</li>
        </ul>
      </section>
      <p className="text-sm">
        <Link to="/privacy" className="underline">
          Privacy notice
        </Link>
      </p>
    </PublicShell>
  );
}

function Meta({ a }: { a: Assumption<unknown> }) {
  return (
    <div className="mt-1 space-y-1 text-sm text-slate-600">
      <p>{a.rationale}</p>
      <p className="text-xs text-slate-500">
        Source: {a.source}
        {a.reviewStatus === 'pending_product_owner' && ' · Starting point, under review'}
      </p>
    </div>
  );
}
