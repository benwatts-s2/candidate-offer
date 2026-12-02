import { SCENARIO_KEYS } from '@offer/engine';
import type { CandidateAssumptions, Round, ScenarioKey } from '@offer/schema';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Explained } from '../../components/Explained.tsx';
import { Term } from '../../components/Glossary.tsx';
import { Callout, EstimateBadge, InfoTip, Slider, Tabs } from '../../components/ui.tsx';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { useExplanations } from '../../lib/candidate/useGenerated.ts';
import { formatCurrency, formatCurrencyCompact, formatPercent } from '../../lib/format.ts';
import { StepNav } from './CandidateApp.tsx';

const NAMES: Record<ScenarioKey, string> = { bear: 'Bear', base: 'Base', bull: 'Bull' };
const BLURB: Record<ScenarioKey, string> = {
  bear: 'The company sells for less than investors are owed.',
  base: 'A solid, ordinary exit.',
  bull: 'A big success. Rare.',
};

export function Scenarios() {
  const { analysis: a, setState, state, backend, track, data } = useCandidate();
  const { data: ex } = useExplanations();
  const [view, setView] = useState<'full' | 'leave'>('full');

  useEffect(() => {
    if (data.case.status !== 'scenarios_viewed' && data.case.status !== 'shared') void backend.mark('scenarios_viewed');
    track('scenarios_viewed');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!a) return null;
  if (!a.scenarios || !a.dilution || !a.equity) {
    return (
      <div className="space-y-5">
        <h1 className="h1">Equity scenarios</h1>
        <Callout tone="critical" title="We need a bit more information">
          To model scenarios we need the share count, the company's fully diluted share count and its valuation. Go back to{' '}
          <span className="font-semibold">Check the details</span> to add them, or ask the company.
        </Callout>
        <StepNav back="glance" next="leave" />
      </div>
    );
  }

  const s = a.scenarios;
  const post = a.postMoneyNow!;
  const leaveMonth = a.assumptions.leaveMonth;
  const commit = (slider: string) => track('assumption_changed', { slider });
  const update = (fn: (x: CandidateAssumptions) => CandidateAssumptions) => setState((st) => ({ ...st, assumptions: fn(st.assumptions) }));
  const setScenario = (k: ScenarioKey, patch: Partial<{ exitValueUsd: number; probability: number; years: number }>) =>
    update((x) => ({
      ...x,
      scenarios: { ...x.scenarios, [k]: { probability: s[k].probability, years: s[k].years, ...(s[k].exitValueIsDefault ? {} : { exitValueUsd: s[k].exitValue }), ...x.scenarios?.[k], ...patch } },
    }));
  const rounds = a.assumptions.rounds;
  const setRounds = (r: Round[]) => update((x) => ({ ...x, rounds: r }));

  const chartData = SCENARIO_KEYS.map((k) => ({
    name: NAMES[k],
    'Present value': Math.round((view === 'full' ? s[k].fullVest : s[k].atLeave).presentValue),
    'After tax (at exit)': Math.round((view === 'full' ? s[k].fullVest : s[k].atLeave).netAfterTax),
  }));
  const expected = view === 'full' ? a.expectedPvFullVest : a.expectedPvAtLeave;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">
          Equity scenarios {a.isEstimate && <EstimateBadge />}
        </h1>
        <p className="muted mt-1">What your equity could be worth in three different outcomes. Change any assumption below.</p>
      </div>
      <Callout tone="info">Most start-ups don't reach a large exit. The bear case is a realistic outcome, not a worst case.</Callout>

      <Tabs
        tabs={[
          { id: 'full', label: 'Stay to full vest' },
          { id: 'leave', label: `Leave at month ${leaveMonth}` },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'leave' && (
        <div className="card">
          <Slider
            name="leave_month"
            label="Leave after"
            value={leaveMonth}
            min={0}
            max={a.equity.vestingYears * 12}
            step={1}
            display={`${leaveMonth} months`}
            onChange={(v) => update((x) => ({ ...x, leaveMonth: v }))}
            onCommit={commit}
            hint="Assumes you pay to keep your vested options when you leave."
          />
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {SCENARIO_KEYS.map((k) => {
          const r = view === 'full' ? s[k].fullVest : s[k].atLeave;
          return (
            <article key={k} className="card space-y-2 p-4">
              <div className="flex items-baseline justify-between">
                <h2 className="font-semibold">{NAMES[k]}</h2>
                <span className="text-xs text-slate-500">{formatPercent(s[k].probability)} chance</span>
              </div>
              <p className="text-xs text-slate-600">{BLURB[k]}</p>
              <p className="text-sm">
                Exit at <strong className="num">{formatCurrencyCompact(s[k].exitValue)}</strong>
                <span className="text-slate-500"> ({s[k].multipleOfPostMoney.toFixed(1)}× today) in {s[k].years} yrs</span>
              </p>
              <dl className="num space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">
                    Before costs <InfoTip>Your share of the sale price after investors' preferences, before paying the strike price and tax.</InfoTip>
                  </dt>
                  <dd>{formatCurrency(r.grossVested)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">
                    After tax <InfoTip>After paying the strike price for your vested shares and a rough {formatPercent(a.assumptions.exitTaxRate)} tax.</InfoTip>
                  </dt>
                  <dd>{formatCurrency(r.netAfterTax)}</dd>
                </div>
                <div className="flex justify-between font-semibold">
                  <dt>
                    In today's money <InfoTip><Term id="present_value">Present value</Term> at {formatPercent(a.assumptions.discountRate)} a year.</InfoTip>
                  </dt>
                  <dd>{formatCurrency(r.presentValue)}</dd>
                </div>
              </dl>
              {!r.investorsConvert && r.grossVested === 0 && <p className="text-xs text-amber-800">Investors take everything in this case.</p>}
              {r.underwater && r.grossVested > 0 && <p className="text-xs text-amber-800">Your options would be worth less than the strike price, so you wouldn't buy them.</p>}
            </article>
          );
        })}
      </div>

      <div className="card">
        <p className="text-sm text-slate-600">
          Expected value <InfoTip>Each scenario's present value × its probability, added up. A summary, not a forecast.</InfoTip>
        </p>
        <p className="num text-2xl font-bold">{expected != null ? formatCurrency(expected) : '–'}</p>
        <p className="text-xs text-slate-500">Expected value, not a forecast.</p>
        {Math.abs(a.probabilitySum - 1) > 0.005 && (
          <p className="mt-2 text-xs text-amber-800">Your probabilities add up to {formatPercent(a.probabilitySum)}, not 100%. We've scaled them so they do.</p>
        )}
        <div className="mt-4 h-56" aria-label="Chart of after-tax and present value by scenario" role="img">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(v: number) => formatCurrencyCompact(v)} tick={{ fontSize: 11 }} width={56} />
              <Tooltip formatter={(v: number) => formatCurrency(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="After tax (at exit)" fill="#99f6e4" />
              <Bar dataKey="Present value" fill="#0f766e" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="space-y-3">
        {SCENARIO_KEYS.map((k) => (
          <Explained key={k} text={ex?.blocks[`scenario_${k}`].text} className="text-sm" />
        ))}
      </div>

      <div className="card space-y-3">
        <h2 className="h2">
          How your share shrinks before an exit <InfoTip><Term id="dilution">Dilution</Term>: each funding round creates new shares, so your slice gets smaller.</InfoTip>
        </h2>
        <div className="-mx-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Dilution by round">
          <table className="num w-full min-w-[420px] text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="px-2 py-1 font-medium">Round</th>
                <th className="px-2 py-1 font-medium">Valuation</th>
                <th className="px-2 py-1 font-medium">You own</th>
                <th className="px-2 py-1 font-medium">
                  Investors owed first <InfoTip>The <Term id="preference_stack">preference stack</Term>: paid out before ordinary shareholders like you.</InfoTip>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-slate-100">
                <td className="px-2 py-1.5">Today</td>
                <td className="px-2 py-1.5">{formatCurrencyCompact(post)}</td>
                <td className="px-2 py-1.5">{formatPercent(a.equity.ownershipNow, true)}</td>
                <td className="px-2 py-1.5">
                  {formatCurrencyCompact(a.prefStackNow ?? 0)}
                  {a.prefStackNowEstimated && <EstimateBadge />}
                </td>
              </tr>
              {a.dilution.rounds.map((r) => (
                <tr key={r.name} className="border-t border-slate-100">
                  <td className="px-2 py-1.5">{r.name}</td>
                  <td className="px-2 py-1.5">{formatCurrencyCompact(r.postMoney)}</td>
                  <td className="px-2 py-1.5">{formatPercent(r.ownership, true)}</td>
                  <td className="px-2 py-1.5">{formatCurrencyCompact(r.prefStack)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {a.dilution.rounds.length > 0 && (
          <p className="text-sm text-slate-700">
            After {a.dilution.rounds.at(-1)!.name} you'd own {formatPercent(a.dilution.ownershipExit, true)}, and investors would be owed{' '}
            {formatCurrencyCompact(a.dilution.prefStackExit)} before ordinary shareholders get anything.
          </p>
        )}
      </div>

      <details className="card group" open>
        <summary className="h2 cursor-pointer list-none">
          Assumptions <span className="text-sm font-normal text-slate-500">(tap to show or hide)</span>
        </summary>
        <div className="mt-4 space-y-6">
          <section className="space-y-4">
            <h3 className="font-semibold">Exit scenarios</h3>
            {SCENARIO_KEYS.map((k) => (
              <div key={k} className="space-y-3 rounded-xl bg-slate-50 p-3">
                <p className="text-sm font-semibold">{NAMES[k]}</p>
                <Slider
                  name={`${k}_exit`}
                  label="Exit value"
                  value={Math.round(s[k].multipleOfPostMoney * 10) / 10}
                  min={0.1}
                  max={30}
                  step={0.1}
                  display={`${formatCurrencyCompact(s[k].exitValue)} (${s[k].multipleOfPostMoney.toFixed(1)}×)`}
                  onChange={(v) => setScenario(k, { exitValueUsd: v * post })}
                  onCommit={commit}
                  hint={k === 'bear' && s[k].exitValueIsDefault ? "Default: 0.75× what investors are owed at exit." : undefined}
                />
                <Slider name={`${k}_probability`} label="Probability" value={Math.round(s[k].probability * 100)} min={0} max={100} step={1} display={formatPercent(s[k].probability)} onChange={(v) => setScenario(k, { probability: v / 100 })} onCommit={commit} />
                <Slider name={`${k}_years`} label="Years to exit" value={s[k].years} min={1} max={15} step={1} display={`${s[k].years} years`} onChange={(v) => setScenario(k, { years: v })} onCommit={commit} />
              </div>
            ))}
          </section>

          <section className="space-y-3">
            <h3 className="font-semibold">Future funding rounds</h3>
            <p className="text-xs text-slate-600">All modelled rounds are assumed to happen before an exit.</p>
            {rounds.map((r, i) => (
              <div key={i} className="space-y-3 rounded-xl bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <input
                    aria-label="Round name"
                    className="input max-w-[12rem] py-1"
                    value={r.name}
                    onChange={(e) => setRounds(rounds.map((x, j) => (j === i ? { ...x, name: e.target.value.slice(0, 60) } : x)))}
                  />
                  <button type="button" className="text-sm font-medium text-red-700 hover:underline" onClick={() => setRounds(rounds.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                </div>
                <Slider name="round_dilution" label="New investors take" value={Math.round(r.dilution * 100)} min={0} max={50} step={1} display={formatPercent(r.dilution)} onChange={(v) => setRounds(rounds.map((x, j) => (j === i ? { ...x, dilution: v / 100 } : x)))} onCommit={commit} />
                <Slider name="round_step_up" label="Valuation step-up" value={r.stepUp} min={0.5} max={5} step={0.05} display={`${r.stepUp.toFixed(2)}×`} onChange={(v) => setRounds(rounds.map((x, j) => (j === i ? { ...x, stepUp: v } : x)))} onCommit={commit} hint="This round's valuation ÷ the previous one." />
                <Slider name="round_pool" label="Option pool top-up" value={Math.round(r.poolRefresh * 100)} min={0} max={15} step={1} display={formatPercent(r.poolRefresh)} onChange={(v) => setRounds(rounds.map((x, j) => (j === i ? { ...x, poolRefresh: v / 100 } : x)))} onCommit={commit} />
              </div>
            ))}
            {rounds.length < 8 && (
              <button type="button" className="btn-secondary" onClick={() => setRounds([...rounds, { name: `Round ${rounds.length + 1}`, dilution: 0.12, stepUp: 1.75, poolRefresh: 0.03 }])}>
                Add a round
              </button>
            )}
          </section>

          <section className="space-y-4">
            <h3 className="font-semibold">Rates</h3>
            <Slider name="exit_tax_rate" label="Rough tax on proceeds" value={Math.round(a.assumptions.exitTaxRate * 100)} min={0} max={60} step={1} display={formatPercent(a.assumptions.exitTaxRate)} onChange={(v) => update((x) => ({ ...x, exitTaxRate: v / 100 }))} onCommit={commit} hint="A single flat rate. Not tax advice." />
            <Slider
              name="discount_rate"
              label={<>Discount rate <InfoTip>Money you might get in six years is worth less than money you get next year, partly because of the risk and partly because you could invest it.</InfoTip></>}
              value={Math.round(a.assumptions.discountRate * 100)}
              min={0}
              max={30}
              step={1}
              display={`${formatPercent(a.assumptions.discountRate)} a year`}
              onChange={(v) => update((x) => ({ ...x, discountRate: v / 100 }))}
              onCommit={commit}
            />
          </section>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              update((x) => ({ roleFamily: x.roleFamily, leaveMonth: x.leaveMonth }));
              track('assumption_changed', { slider: 'reset' });
            }}
          >
            Reset to defaults
          </button>
        </div>
      </details>
      <StepNav back="glance" next="leave" nextLabel="If you leave early" />
    </div>
  );
}
