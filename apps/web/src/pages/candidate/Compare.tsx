import { defaultRefresher, type BenchmarkSummary, type ComparisonResult } from '@offer/engine';
import {
  type BigTechComparison,
  type BigTechLevel,
  type CashComparison,
  type Comparison,
  emptyOffer,
  type StartupComparison,
} from '@offer/schema';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Term } from '../../components/Glossary.tsx';
import { Callout, InfoTip, NumberInput, Spinner, Tabs } from '../../components/ui.tsx';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { formatCurrency, formatCurrencyCompact, formatPercent, uid } from '../../lib/format.ts';
import { StepNav } from './CandidateApp.tsx';

type Tab = 'bigtech' | 'startup' | 'manual_cash' | 'market';

export function Compare() {
  const { track } = useCandidate();
  const [tab, setTab] = useState<Tab>('bigtech');
  useEffect(() => track('compare_viewed', { kind: tab }), [tab, track]);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Compare</h1>
        <p className="muted mt-1">Every comparison uses money in today's terms, so cash now and equity later can be compared fairly.</p>
      </div>
      <Tabs
        tabs={[
          { id: 'bigtech', label: 'Big tech' },
          { id: 'startup', label: 'Other start-up' },
          { id: 'manual_cash', label: 'Cash offer' },
          { id: 'market', label: 'Market' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'market' ? <MarketPanel /> : <ComparisonTab kind={tab} />}
      <StepNav back="leave" next="questions" nextLabel="Questions to ask" />
    </div>
  );
}

function ComparisonTab({ kind }: { kind: Comparison['kind'] }) {
  const { state, setState, comparisons, data } = useCandidate();
  const list = state.comparisons.filter((c) => c.kind === kind);
  const [selected, setSelected] = useState<string | null>(list[0]?.id ?? null);
  const current = list.find((c) => c.id === selected) ?? list[0];
  const result = comparisons.find((c) => c.id === current?.id)?.result;

  const upsert = (c: Comparison) =>
    setState((s) => {
      const exists = s.comparisons.some((x) => x.id === c.id);
      return { ...s, comparisons: exists ? s.comparisons.map((x) => (x.id === c.id ? c : x)) : [...s.comparisons, c] };
    });
  const remove = (id: string) => setState((s) => ({ ...s, comparisons: s.comparisons.filter((x) => x.id !== id) }));

  const add = (c: Comparison) => {
    upsert(c);
    setSelected(c.id);
  };

  return (
    <div className="space-y-4">
      {list.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {list.map((c) => (
            <button key={c.id} type="button" onClick={() => setSelected(c.id)} className={`rounded-full px-3 py-1 text-sm ${c.id === current?.id ? 'bg-accent text-white' : 'bg-slate-100'}`}>
              {c.label}
            </button>
          ))}
        </div>
      )}
      {!current && <AddComparison kind={kind} levels={data.bigtech} onAdd={add} />}
      {current && (
        <>
          {result && <ComparisonResultView result={result} />}
          <div className="card space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="h2">Details</h2>
              <button type="button" className="text-sm font-medium text-red-700 hover:underline" onClick={() => remove(current.id)}>
                Remove
              </button>
            </div>
            {current.kind === 'bigtech' && <BigTechForm c={current} onChange={upsert} />}
            {current.kind === 'manual_cash' && <CashForm c={current} onChange={upsert} />}
            {current.kind === 'startup' && <StartupForm c={current} onChange={upsert} />}
          </div>
          {list.length < 3 && (
            <details className="card">
              <summary className="cursor-pointer font-medium">Add another</summary>
              <div className="mt-3">
                <AddComparison kind={kind} levels={data.bigtech} onAdd={add} />
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

function AddComparison({ kind, levels, onAdd }: { kind: Comparison['kind']; levels: BigTechLevel[]; onAdd: (c: Comparison) => void }) {
  const [levelId, setLevelId] = useState('');
  if (kind === 'bigtech') {
    return (
      <div className="card space-y-3">
        <p className="font-medium">Compare with a big-tech offer</p>
        <label htmlFor="bt-level" className="label">
          Pick a company and level, then adjust the numbers to match your real offer
        </label>
        <select id="bt-level" className="input" value={levelId} onChange={(e) => setLevelId(e.target.value)}>
          <option value="">Choose…</option>
          {levels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.company} {l.level} ({l.location})
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={!levelId}
            onClick={() => {
              const l = levels.find((x) => x.id === levelId)!;
              const base = Math.round((l.base_min + l.base_max) / 2 / 1000) * 1000;
              const annualStock = (l.stock_min + l.stock_max) / 2;
              onAdd({
                id: uid(),
                kind: 'bigtech',
                label: `${l.company} ${l.level}`,
                bigtechLevelId: l.id,
                base,
                bonus: Math.round(base * (l.bonus_pct ?? 0)),
                signOn: 0,
                initialGrantValue: Math.round((annualStock * 4) / 1000) * 1000,
                vestSchedule: l.vest_schedule,
                refresherAnnual: l.refresher_typical ?? undefined,
              });
            }}
          >
            Add
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onAdd({ id: uid(), kind: 'bigtech', label: 'Big-tech offer', base: 0, bonus: 0, signOn: 0, initialGrantValue: 0, vestSchedule: [0.25, 0.25, 0.25, 0.25] })}
          >
            Enter my own numbers
          </button>
        </div>
        <p className="text-xs text-slate-500">Published ranges go stale quickly; the table is a starting point. As of {levels[0]?.as_of ?? '–'}. Source: {levels[0]?.source ?? '–'}</p>
      </div>
    );
  }
  if (kind === 'manual_cash') {
    return (
      <div className="card space-y-3">
        <p className="font-medium">Compare with a cash-only option, such as staying in your current job</p>
        <button type="button" className="btn-primary" onClick={() => onAdd({ id: uid(), kind: 'manual_cash', label: 'Current job', base: 0, bonus: 0, signOn: 0 })}>
          Add a cash offer
        </button>
      </div>
    );
  }
  return (
    <div className="card space-y-3">
      <p className="font-medium">Compare with another start-up offer</p>
      <p className="muted">We'll run it through exactly the same model, with that company's stage defaults.</p>
      <button
        type="button"
        className="btn-primary"
        onClick={() =>
          onAdd({ id: uid(), kind: 'startup', label: 'Other start-up', offer: { ...emptyOffer(), equity_type: 'iso', vesting_years: 4, cliff_months: 12 }, company: { stage: 'series_a' } })
        }
      >
        Add a start-up offer
      </button>
    </div>
  );
}

function ComparisonResultView({ result }: { result: ComparisonResult }) {
  const { analysis: a, data } = useCandidate();
  const company = data.case.company.recruiter.company_name ?? 'this start-up';
  const chartData = result.ours.map((o, i) => ({
    year: `Year ${o.year}`,
    'This offer: cash': Math.round(o.liquid),
    'This offer: equity (speculative)': Math.round(o.illiquid),
    [`${result.label}: liquid`]: Math.round(result.other[i].liquid),
    [`${result.label}: equity (speculative)`]: Math.round(result.other[i].illiquid),
  }));
  const be = result.breakEven;
  return (
    <div className="space-y-4">
      <div className="card space-y-2 border-accent/40 bg-accent-faint">
        {be?.kind === 'cash_alone_matches' ? (
          <p className="text-lg">The start-up's cash alone matches or beats {result.label} over four years, in today's money.</p>
        ) : be?.kind === 'found' ? (
          <p className="text-lg leading-snug">
            For this offer to match {result.label}, {company} needs to exit for about <strong className="num">{formatCurrencyCompact(be.exitValue)}</strong> ({be.multipleOfPostMoney.toFixed(1)}× today's
            valuation) in {be.years} years.
          </p>
        ) : be?.kind === 'not_reachable' ? (
          <p className="text-lg">Even an exit at 1,000× today's valuation wouldn't close the gap with {result.label} under these assumptions.</p>
        ) : (
          <p>We need the company's share count and valuation to work out a break-even exit.</p>
        )}
        <p className="text-sm text-slate-700">
          Four years in today's money: {result.label} {formatCurrency(result.otherPv4)} vs this offer's cash {formatCurrency(result.oursCashPv4)}
          {result.gap > 0 ? `, a gap of ${formatCurrency(result.gap)} for your equity to make up.` : '.'}{' '}
          <InfoTip>
            <Term id="break_even">Break-even exit value</Term>: the sale price at which your after-tax equity, in today's money, equals the cash gap. Uses the base-case years to exit.
          </InfoTip>
        </p>
      </div>
      <div className="card">
        <h2 className="h2 mb-2">Guaranteed vs speculative, year by year</h2>
        <div className="h-72" role="img" aria-label="Stacked bar chart comparing liquid and speculative value by year">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="year" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={(v: number) => formatCurrencyCompact(v)} tick={{ fontSize: 11 }} width={56} />
              <Tooltip formatter={(v: number) => formatCurrency(v)} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="This offer: cash" stackId="ours" fill="#0f766e" />
              <Bar dataKey="This offer: equity (speculative)" stackId="ours" fill="#99f6e4" />
              <Bar dataKey={`${result.label}: liquid`} stackId="other" fill="#475569" />
              <Bar dataKey={`${result.label}: equity (speculative)`} stackId="other" fill="#cbd5e1" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Start-up equity is shown as its expected value spread over vesting: illiquid, and only worth anything if there's an exit. Big-tech stock vests into shares you can sell.
        </p>
      </div>
      {result.competing && a && <StartupSideBySide ours={a} result={result} />}
    </div>
  );
}

function StartupSideBySide({ ours, result }: { ours: NonNullable<ReturnType<typeof useCandidate>['analysis']>; result: ComparisonResult }) {
  const them = result.competing!;
  const rows: [string, (x: typeof ours) => string][] = [
    ['Cash in year one', (x) => formatCurrency(x.cash.year1)],
    ['Cash over four years (today\'s money)', (x) => formatCurrency(x.cash.pv4)],
    ['Ownership today', (x) => (x.equity ? formatPercent(x.equity.ownershipNow, true) : '–')],
    ['Expected equity value (today\'s money)', (x) => (x.expectedPvFullVest != null ? formatCurrency(x.expectedPvFullVest) : '–')],
    [`Cost to keep options if you leave at month ${ours.assumptions.leaveMonth}`, (x) => (x.leave ? formatCurrency(x.leave.cashNeeded) : '–')],
    ['Things to check', (x) => String(x.flags.filter((f) => f.tone === 'critical' || f.tone === 'warning').length)],
  ];
  return (
    <div className="card">
      <h2 className="h2 mb-2">Side by side</h2>
      <table className="num w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="py-1 font-medium" />
            <th className="py-1 font-medium">This offer</th>
            <th className="py-1 font-medium">{result.label}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, f]) => (
            <tr key={label} className="border-t border-slate-100">
              <td className="py-1.5 pr-2 text-slate-600">{label}</td>
              <td className="py-1.5 pr-2">{f(ours)}</td>
              <td className="py-1.5">{f(them)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {them.isEstimate && <p className="mt-2 text-xs text-amber-800">The other offer uses default assumptions for anything you left blank, so treat it as an estimate.</p>}
    </div>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

function LabelInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="label" htmlFor="cmp-label">
        Name
      </label>
      <input id="cmp-label" className="input" value={value} onChange={(e) => onChange(e.target.value.slice(0, 100))} />
    </div>
  );
}

function BigTechForm({ c, onChange }: { c: BigTechComparison; onChange: (c: BigTechComparison) => void }) {
  const set = (patch: Partial<BigTechComparison>) => onChange({ ...c, ...patch });
  return (
    <div className="space-y-3">
      <LabelInput value={c.label} onChange={(label) => set({ label })} />
      <Grid>
        <NumberInput label="Base salary" prefix="$" value={c.base} onChange={(v) => set({ base: v ?? 0 })} />
        <NumberInput label="Annual bonus" prefix="$" value={c.bonus} onChange={(v) => set({ bonus: v ?? 0 })} />
        <NumberInput label="Sign-on bonus" prefix="$" value={c.signOn} onChange={(v) => set({ signOn: v ?? 0 })} />
        <NumberInput label="Initial stock grant (total value)" prefix="$" value={c.initialGrantValue} onChange={(v) => set({ initialGrantValue: v ?? 0 })} />
        <NumberInput
          label={<>Annual refresher <InfoTip><Term id="refresher">Refresher grants</Term>. Blank uses our default: 25% of the initial grant's yearly value.</InfoTip></>}
          prefix="$"
          value={c.refresherAnnual ?? null}
          placeholder={String(Math.round(defaultRefresher(c.initialGrantValue)))}
          onChange={(v) => set({ refresherAnnual: v ?? undefined })}
        />
        <NumberInput label="Stock growth per year" suffix="%" value={c.stockGrowth == null ? null : c.stockGrowth * 100} placeholder="0" onChange={(v) => set({ stockGrowth: v == null ? undefined : v / 100 })} />
      </Grid>
      <fieldset>
        <legend className="label">Share of the initial grant vesting each year</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {c.vestSchedule.map((v, i) => (
            <NumberInput
              key={i}
              label={`Yr ${i + 1}`}
              suffix="%"
              value={Math.round(v * 1000) / 10}
              onChange={(x) => set({ vestSchedule: c.vestSchedule.map((y, j) => (j === i ? Math.min(1, (x ?? 0) / 100) : y)) })}
            />
          ))}
        </div>
        {Math.abs(c.vestSchedule.reduce((s, x) => s + x, 0) - 1) > 0.001 && <p className="mt-1 text-xs text-amber-800">These add up to {formatPercent(c.vestSchedule.reduce((s, x) => s + x, 0))}, not 100%.</p>}
      </fieldset>
    </div>
  );
}

function CashForm({ c, onChange }: { c: CashComparison; onChange: (c: CashComparison) => void }) {
  const set = (patch: Partial<CashComparison>) => onChange({ ...c, ...patch });
  return (
    <div className="space-y-3">
      <LabelInput value={c.label} onChange={(label) => set({ label })} />
      <Grid>
        <NumberInput label="Base salary" prefix="$" value={c.base} onChange={(v) => set({ base: v ?? 0 })} />
        <NumberInput label="Annual bonus" prefix="$" value={c.bonus} onChange={(v) => set({ bonus: v ?? 0 })} />
        <NumberInput label="Sign-on bonus" prefix="$" value={c.signOn} onChange={(v) => set({ signOn: v ?? 0 })} />
      </Grid>
    </div>
  );
}

function StartupForm({ c, onChange }: { c: StartupComparison; onChange: (c: StartupComparison) => void }) {
  const o = c.offer;
  const co = c.company;
  const setO = (patch: Partial<typeof o>) => onChange({ ...c, offer: { ...o, ...patch } });
  const setC = (patch: Partial<typeof co>) => onChange({ ...c, company: { ...co, ...patch } });
  return (
    <div className="space-y-4">
      <LabelInput value={c.label} onChange={(label) => onChange({ ...c, label })} />
      <h3 className="font-semibold">The offer</h3>
      <Grid>
        <NumberInput label="Base salary" prefix="$" value={o.base_salary_usd} onChange={(v) => setO({ base_salary_usd: v })} />
        <NumberInput label="Annual bonus" prefix="$" value={o.bonus_target_usd} onChange={(v) => setO({ bonus_target_usd: v })} />
        <NumberInput label="Sign-on bonus" prefix="$" value={o.sign_on_usd} onChange={(v) => setO({ sign_on_usd: v })} />
        <div>
          <label className="label" htmlFor="su-type">
            Equity type
          </label>
          <select id="su-type" className="input" value={o.equity_type ?? 'unknown'} onChange={(e) => setO({ equity_type: e.target.value as typeof o.equity_type })}>
            <option value="iso">ISO options</option>
            <option value="nso">NSO options</option>
            <option value="rsu">RSUs</option>
            <option value="unknown">Not sure</option>
          </select>
        </div>
        <NumberInput label="Shares or options" value={o.shares_granted} onChange={(v) => setO({ shares_granted: v })} />
        <NumberInput label="Strike price" prefix="$" value={o.strike_price_usd} onChange={(v) => setO({ strike_price_usd: v })} />
        <NumberInput label="Exercise window (days)" value={o.exercise_window_post_termination_days} placeholder="90" onChange={(v) => setO({ exercise_window_post_termination_days: v })} />
      </Grid>
      <h3 className="font-semibold">The company</h3>
      <Grid>
        <div>
          <label className="label" htmlFor="su-stage">
            Stage
          </label>
          <select id="su-stage" className="input" value={co.stage} onChange={(e) => setC({ stage: e.target.value as typeof co.stage })}>
            <option value="seed">Seed</option>
            <option value="series_a">Series A</option>
            <option value="series_b">Series B</option>
            <option value="series_c">Series C</option>
            <option value="later">Later</option>
          </select>
        </div>
        <NumberInput label="Fully diluted shares" value={co.fully_diluted_shares ?? null} onChange={(v) => setC({ fully_diluted_shares: v ?? undefined })} />
        <NumberInput label="Valuation (post-money)" prefix="$" value={co.post_money_valuation_usd ?? null} onChange={(v) => setC({ post_money_valuation_usd: v ?? undefined })} />
        <NumberInput label="Total raised" prefix="$" value={co.total_raised_usd ?? null} placeholder="Estimated if blank" onChange={(v) => setC({ total_raised_usd: v ?? undefined })} />
        <NumberInput label="409A price per share" prefix="$" value={co.latest_409a_per_share ?? null} onChange={(v) => setC({ latest_409a_per_share: v ?? undefined })} />
      </Grid>
    </div>
  );
}

const ROLE_FAMILIES = ['Software Engineering', 'Data Engineering', 'Machine Learning', 'Engineering Management', 'Product Management', 'Security Engineering'];

function MarketPanel() {
  const { backend, active, data, state, setState } = useCandidate();
  const roleFamily = state.assumptions.roleFamily ?? 'Software Engineering';
  const level = active?.offer.level ?? data.case.level ?? '';
  const location = active?.offer.location ?? data.case.location ?? '';
  const q = useQuery({
    queryKey: ['benchmark', roleFamily, level, location],
    queryFn: () => backend.benchmark(roleFamily, level, location),
    enabled: Boolean(level && location),
    staleTime: Infinity,
  });
  return (
    <div className="card space-y-4">
      <div>
        <h2 className="h2">Market benchmark</h2>
        <p className="muted">From Storm2's anonymised placement data. We only show a figure when there are at least five data points.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="mk-role">
            Role family
          </label>
          <select id="mk-role" className="input" value={roleFamily} onChange={(e) => setState((s) => ({ ...s, assumptions: { ...s.assumptions, roleFamily: e.target.value } }))}>
            {ROLE_FAMILIES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </div>
        <div>
          <p className="label">Level</p>
          <p className="text-sm">{level || 'Add your level on the details screen'}</p>
        </div>
        <div>
          <p className="label">Location</p>
          <p className="text-sm">{location || 'Add your location on the details screen'}</p>
        </div>
      </div>
      {q.isFetching ? <Spinner /> : <BenchmarkTable summary={q.data ?? null} base={active?.offer.base_salary_usd ?? null} />}
    </div>
  );
}

function BenchmarkTable({ summary, base }: { summary: BenchmarkSummary | null; base: number | null }) {
  if (!summary) return <Callout tone="info" title="Not enough data">We don't have at least five comparable placements for this role, level and location yet, so we won't show a figure.</Callout>;
  const rows: [string, BenchmarkSummary['base'] | null, (n: number) => string][] = [
    ['Base salary', summary.base, formatCurrency],
    ['Total cash (base + bonus)', summary.totalCash, formatCurrency],
    ['Equity (% of company)', summary.equityPct, (n) => formatPercent(n, true)],
  ];
  return (
    <div className="space-y-2">
      <table className="num w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="py-1 font-medium" />
            <th className="py-1 font-medium">25th</th>
            <th className="py-1 font-medium">Median</th>
            <th className="py-1 font-medium">75th</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, p, f]) => (
            <tr key={label} className="border-t border-slate-100">
              <td className="py-1.5 pr-2 text-slate-600">{label}</td>
              {p ? (
                <>
                  <td className="py-1.5">{f(p.p25)}</td>
                  <td className="py-1.5 font-semibold">{f(p.p50)}</td>
                  <td className="py-1.5">{f(p.p75)}</td>
                </>
              ) : (
                <td colSpan={3} className="py-1.5 text-slate-500">
                  Not enough data
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-slate-500">
        Sample size {summary.n}, as of {summary.asOf}. Rounded to the nearest $5,000.
        {base != null && ` Your base: ${formatCurrency(base)}.`}
      </p>
    </div>
  );
}
