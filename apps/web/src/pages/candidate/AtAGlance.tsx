import { Explained } from '../../components/Explained.tsx';
import { Term } from '../../components/Glossary.tsx';
import { Callout, FlagChip, SourceChip, Stat } from '../../components/ui.tsx';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { useExplanations } from '../../lib/candidate/useGenerated.ts';
import { formatCurrency, formatPercent, formatShares } from '../../lib/format.ts';
import { StepNav } from './CandidateApp.tsx';

const KIND_LABEL = { iso: 'ISO stock options', nso: 'NSO stock options', rsu: 'RSUs' } as const;

export function AtAGlance() {
  const { analysis: a, active, go } = useCandidate();
  const { data: ex, aiLoading } = useExplanations();
  if (!a || !active) return null;
  const eq = a.equity;
  const flagText = new Map(ex?.flags.map((f) => [f.id, f.text]) ?? []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Your offer at a glance</h1>
        <p className="muted mt-1">{active.label}</p>
      </div>

      <div className="card space-y-2">
        <Explained text={ex?.blocks.offer_summary.text} />
        {aiLoading && <p className="text-xs text-slate-400">Writing a fuller explanation…</p>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Stat
          label="Cash in year one"
          value={formatCurrency(a.cash.year1)}
          sub={
            <>
              {formatCurrency(a.cash.base)} base
              {a.cash.bonus > 0 && ` + ${formatCurrency(a.cash.bonus)} target bonus`}
              {a.cash.signOn > 0 && ` + ${formatCurrency(a.cash.signOn)} sign-on`}
            </>
          }
          info="Guaranteed pay, apart from the bonus, which is a target. This is money you can spend."
        />
        <Stat
          label="Expected value of equity"
          value={a.expectedPvFullVest != null ? formatCurrency(a.expectedPvFullVest) : '–'}
          estimate={a.isEstimate}
          sub="Speculative. Probability-weighted across our scenarios, in today's money, if you stay until fully vested. Expected value, not a forecast."
          info="See the Scenarios screen for how this is worked out and to change the assumptions."
        />
      </div>

      {eq ? (
        <div className="card space-y-4">
          <h2 className="h2">Your equity in plain English</h2>
          <p className="text-lg text-slate-800">
            You'd own about <strong className="num">{formatPercent(eq.ownershipNow, true)}</strong> of the company today
            {a.isEstimate && <span className="text-sm text-amber-800"> (estimate)</span>}.
          </p>
          <p className="text-sm text-slate-600">
            {formatShares(eq.shares)} {eq.kindAssumed ? 'shares or options' : KIND_LABEL[eq.kind]}, vesting over {eq.vestingYears} years
            {eq.cliffMonths > 0 && ` with a ${eq.cliffMonths}-month cliff`}.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Share count" value={formatShares(eq.shares)} info={eq.sharesMethod === 'dollar_conversion' ? 'Worked out from the dollar amount in your offer (see below).' : eq.sharesMethod === 'ownership_pct' ? 'Worked out from the percentage in your offer and the fully diluted share count.' : 'As stated in your offer.'} />
            <Stat
              label="At investors' price"
              value={eq.paperValue != null ? formatCurrency(eq.paperValue) : '–'}
              sub="Headline paper value, not what you'd receive"
              info={<>Your shares × the price investors paid (the <Term id="preferred_price">preferred price</Term>). It ignores the strike price, dilution, the preference stack, tax and time.</>}
            />
            <Stat
              label="At 409A fair value"
              value={eq.fairValue409a != null ? formatCurrency(eq.fairValue409a) : '–'}
              sub="Today's fair value of ordinary shares"
              info={<>Your shares × the <Term id="409a">409A price</Term>, an independent estimate of what one ordinary share is worth today.</>}
            />
          </div>
          {eq.kind !== 'rsu' && (
            <p className="text-sm text-slate-700">
              To buy all of them you'd pay <strong className="num">{formatCurrency(eq.exerciseCost)}</strong> (the price you'd pay to buy each share, the{' '}
              <Term id="strike_price">strike price</Term>, is {formatCurrency(eq.strike)}).
            </p>
          )}
          {eq.conversion && (
            <Callout tone={eq.conversion.basisAssumed ? 'warning' : 'info'} title="Your equity was stated in dollars">
              <p>
                {formatCurrency(eq.conversion.statedUsd)} converted at the {eq.conversion.usedBasis === '409a' ? '409A' : "investors' (preferred)"} price is{' '}
                {formatShares(eq.shares)} shares. At the preferred price that's {eq.conversion.valueAtPreferred != null ? formatCurrency(eq.conversion.valueAtPreferred) : '–'}; at the 409A price it's{' '}
                {eq.conversion.valueAt409a != null ? formatCurrency(eq.conversion.valueAt409a) : '–'}.
              </p>
              <p className="mt-1">Companies usually quote equity at the investors' price. Your options' fair value today is lower.</p>
              {eq.conversion.basisAssumed && <p className="mt-1 font-medium">We assumed the investors' price, which gives the smaller share count. Ask which price they used.</p>}
            </Callout>
          )}
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="text-slate-500">Company figures:</span>
            <SourceChip source={a.company.fully_diluted_shares.source} />
          </div>
        </div>
      ) : (
        <Callout tone="critical" title="We can't value the equity yet">
          {a.missing.includes('fully_diluted_shares') ? (
            <p>
              We need the company's fully diluted share count. Ask for it, or{' '}
              <button type="button" className="font-semibold underline" onClick={() => go('confirm')}>
                type an estimate
              </button>
              .
            </p>
          ) : a.missing.includes('share_count') ? (
            <p>We need the number of shares or options in your grant, or the price used to convert a dollar amount.</p>
          ) : (
            <p>Your offer doesn't seem to include equity. You can still compare the cash.</p>
          )}
        </Callout>
      )}

      {a.flags.length > 0 && (
        <div className="space-y-2">
          <h2 className="h2">Things worth knowing</h2>
          {a.flags.map((f) => (
            <FlagChip key={f.id} flag={f} text={flagText.get(f.id)} />
          ))}
        </div>
      )}
      <StepNav back="confirm" next="scenarios" nextLabel="See the scenarios" />
    </div>
  );
}
