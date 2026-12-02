import { extendedExerciseWindowDays } from '../../../../../config/assumptions.ts';
import { useEffect } from 'react';
import { Explained } from '../../components/Explained.tsx';
import { Term } from '../../components/Glossary.tsx';
import { Callout, EstimateBadge, InfoTip, Slider, Stat } from '../../components/ui.tsx';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { useExplanations } from '../../lib/candidate/useGenerated.ts';
import { formatCurrency, formatPercent, formatShares } from '../../lib/format.ts';
import { StepNav } from './CandidateApp.tsx';

export function LeaveEarly() {
  const { analysis: a, setState, track, active } = useCandidate();
  const { data: ex } = useExplanations();
  useEffect(() => track('leave_cost_viewed'), [track]);
  if (!a || !active) return null;
  const eq = a.equity;
  const l = a.leave;
  if (!eq || !l) {
    return (
      <div className="space-y-5">
        <h1 className="h1">If you leave early</h1>
        <Callout tone="warning">We need your share count (and the company's fully diluted share count) to work this out.</Callout>
        <StepNav back="scenarios" next="compare" />
      </div>
    );
  }
  const month = a.assumptions.leaveMonth;
  const setMonth = (v: number) => setState((s) => ({ ...s, assumptions: { ...s.assumptions, leaveMonth: v } }));
  const isOption = eq.kind !== 'rsu';
  const extended = eq.exerciseWindowDays >= extendedExerciseWindowDays.value;
  const windowText = eq.exerciseWindowDays >= 365 ? `${Math.round(eq.exerciseWindowDays / 365)} year${eq.exerciseWindowDays >= 730 ? 's' : ''}` : `${eq.exerciseWindowDays} days`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">If you leave early</h1>
        <p className="muted mt-1">What it would cost to keep your equity if you left the company.</p>
      </div>
      <div className="card">
        <Slider name="leave_month" label="If I leave after" value={month} min={0} max={Math.max(eq.vestingYears * 12, 12)} step={1} display={`${month} months`} onChange={setMonth} onCommit={(s) => track('assumption_changed', { slider: s })} />
      </div>

      {l.vestedFraction === 0 ? (
        <Callout tone="warning" title={`Before the ${eq.cliffMonths}-month cliff`}>
          If you leave before month {eq.cliffMonths}, nothing has vested yet, so you'd leave with no equity. See <Term id="cliff">cliff</Term>.
        </Callout>
      ) : isOption ? (
        <div className="card space-y-2 border-accent/40 bg-accent-faint">
          <p className="text-lg leading-snug text-slate-900">
            If you leave at month {month}, you'd need about <strong className="num">{formatCurrency(l.cashNeeded)}</strong> within {windowText} to keep your{' '}
            {formatShares(l.vestedShares)} vested options. Otherwise you lose them.
            {a.isEstimate && <EstimateBadge />}
          </p>
          {extended && <p className="text-sm font-medium text-emerald-800">Good news: you'd have an extended window ({windowText}) to decide.</p>}
          {eq.exerciseWindowAssumed && <p className="text-sm text-amber-900">Your letter doesn't state the window, so we've assumed 90 days. Ask the company.</p>}
        </div>
      ) : (
        <div className="card space-y-2">
          <p className="text-lg leading-snug">
            If you leave at month {month}, you'd keep {formatShares(l.vestedShares)} vested RSUs. They cost nothing to keep, but at a private company you usually can't sell them until there's a sale or IPO.
          </p>
        </div>
      )}

      {isOption && l.vestedFraction > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="To buy the shares" value={formatCurrency(l.cashToExercise)} info={<>Vested options × the <Term id="strike_price">strike price</Term> of {formatCurrency(eq.strike)}.</>} />
          <Stat
            label={eq.kind === 'nso' ? 'Income tax now' : 'Tax now'}
            value={formatCurrency(l.taxNow)}
            info={
              eq.kind === 'nso' ? (
                <>NSOs: the gap between the 409A value and your strike ({formatCurrency(l.spread)}) is taxed as income when you buy, at a rough {formatPercent(a.assumptions.ordinaryTaxRate)}.</>
              ) : (
                <>ISOs: no regular income tax when you buy, but the {formatCurrency(l.spread)} gap may count toward <Term id="amt">AMT</Term>. Talk to a tax adviser.</>
              )
            }
          />
          <Stat label="Total cash needed" value={formatCurrency(l.cashNeeded)} sub={`within ${windowText}`} />
        </div>
      )}
      {l.amtFlag && (
        <Callout tone="info" title="May count toward AMT">
          The {formatCurrency(l.spread)} spread on exercise may count toward the alternative minimum tax. You could owe tax even though you can't sell the shares yet. This isn't tax advice.
        </Callout>
      )}
      {l.spreadUnknown && isOption && <p className="text-xs text-amber-800">We don't know the 409A price, so we can't estimate tax on exercise. Ask the company for it.</p>}

      <div className="card space-y-2 text-sm text-slate-700">
        <h2 className="h2">What happens to the rest</h2>
        <p>
          {formatShares(l.unvestedShares)} unvested {isOption ? 'options' : 'RSUs'} ({formatPercent(1 - l.vestedFraction)}) would go back to the company when you leave.
        </p>
        {active.offer.early_exercise_allowed && (
          <p>
            Your plan allows <Term id="early_exercise">early exercise</Term>: buying options before they vest, when the strike and 409A are close, can mean little or no tax later. You must file an{' '}
            <Term id="83b">83(b) election</Term> within 30 days. You'd be paying cash for shares that could become worthless.
          </p>
        )}
        <Explained text={ex?.blocks.leave_early.text} className="text-sm" />
        {eq.kind === 'nso' && (
          <Slider
            name="ordinary_tax_rate"
            label={<>Income tax rate on exercise <InfoTip>Federal, state and city combined. Rough, not tax advice.</InfoTip></>}
            value={Math.round(a.assumptions.ordinaryTaxRate * 100)}
            min={0}
            max={60}
            step={1}
            display={formatPercent(a.assumptions.ordinaryTaxRate)}
            onChange={(v) => setState((s) => ({ ...s, assumptions: { ...s.assumptions, ordinaryTaxRate: v / 100 } }))}
            onCommit={(s) => track('assumption_changed', { slider: s })}
          />
        )}
      </div>
      <StepNav back="scenarios" next="compare" nextLabel="Compare offers" />
    </div>
  );
}
