import { diffOffers, type Delta } from '@offer/engine';
import { OFFER_FIELDS, type OfferField } from '@offer/schema';
import { useMemo, useState } from 'react';
import { Callout } from '../../components/ui.tsx';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { formatCurrency, formatDate } from '../../lib/format.ts';
import { StepNav } from './CandidateApp.tsx';
import { setDraft } from './draft.ts';
import { OFFER_GROUPS } from './offerFields.ts';

const LABELS = Object.fromEntries(OFFER_GROUPS.flatMap((g) => g.fields).map((f) => [f.key, f.label])) as Record<OfferField, string>;

function fmtField(field: OfferField, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'not stated';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number') {
    if (field.endsWith('_usd')) return formatCurrency(v);
    if (field.endsWith('_pct') || field === 'ownership_pct_stated') return `${Number((v * 100).toFixed(4))}%`;
    return v.toLocaleString('en-US');
  }
  return String(v);
}

function DeltaRow({ label, d, better = 'up' }: { label: string; d: Delta; better?: 'up' | 'down' }) {
  const change = d.change;
  const good = change != null && (better === 'up' ? change > 0 : change < 0);
  const bad = change != null && (better === 'up' ? change < 0 : change > 0);
  return (
    <tr className="border-t border-slate-100">
      <td className="py-1.5 pr-2 text-slate-600">{label}</td>
      <td className="py-1.5 pr-2">{d.from != null ? formatCurrency(d.from) : '–'}</td>
      <td className="py-1.5 pr-2">{d.to != null ? formatCurrency(d.to) : '–'}</td>
      <td className={`py-1.5 font-semibold ${good ? 'text-emerald-700' : bad ? 'text-red-700' : ''}`}>
        {change == null ? '–' : `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatCurrency(Math.abs(change))}`}
      </td>
    </tr>
  );
}

export function Versions() {
  const { versions, active, go, layers, state, comparisons, deleteVersion } = useCandidate();
  const [aId, setA] = useState(versions.at(-2)?.id ?? versions[0]?.id);
  const [bId, setB] = useState(versions.at(-1)?.id);
  const a = versions.find((v) => v.id === aId);
  const b = versions.find((v) => v.id === bId);
  const referencePv = comparisons[0]?.result.otherPv4;
  const diff = useMemo(() => (a && b && a.id !== b.id ? diffOffers(a.offer, b.offer, layers, state.assumptions, referencePv) : null), [a, b, layers, state.assumptions, referencePv]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Offer versions</h1>
        <p className="muted mt-1">Got a revised offer? Add it as a new version and see exactly what changed. The latest version is the one used everywhere else.</p>
      </div>
      <div className="card space-y-3">
        <ul className="divide-y divide-slate-100">
          {versions.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-2 py-2">
              <div>
                <p className="font-medium">
                  {v.label} {v.id === active?.id && <span className="ml-1 rounded bg-accent-light px-1.5 py-0.5 text-[11px] font-semibold text-accent-dark">Active</span>}
                </p>
                <p className="text-xs text-slate-500">Added {formatDate(v.created_at)}</p>
              </div>
              {versions.length > 1 && (
                <button
                  type="button"
                  className="text-sm text-red-700 hover:underline"
                  onClick={() => {
                    if (window.confirm(`Delete "${v.label}"?`)) void deleteVersion(v.id);
                  }}
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setDraft({ kind: 'copy', offer: active!.offer, label: versions.length === 1 ? 'After counter' : `Version ${versions.length + 1}` });
              go('confirm');
            }}
          >
            Edit a copy
          </button>
          <button type="button" className="btn-secondary" onClick={() => go('offer')}>
            Upload a revised letter
          </button>
        </div>
      </div>

      {versions.length > 1 ? (
        <div className="card space-y-4">
          <h2 className="h2">What changed</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="va" className="label">
                From
              </label>
              <select id="va" className="input" value={aId} onChange={(e) => setA(e.target.value)}>
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="vb" className="label">
                To
              </label>
              <select id="vb" className="input" value={bId} onChange={(e) => setB(e.target.value)}>
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {diff ? (
            <>
              <p className="text-lg leading-snug">
                {b!.label} {diff.year1Cash.change! >= 0 ? 'adds' : 'removes'} <strong className="num">{formatCurrency(Math.abs(diff.year1Cash.change ?? 0))}</strong> in year-one cash
                {diff.expectedEquityPv.change != null && (
                  <>
                    {' '}
                    and {diff.expectedEquityPv.change >= 0 ? 'adds' : 'removes'} <strong className="num">{formatCurrency(Math.abs(diff.expectedEquityPv.change))}</strong> in expected equity value
                  </>
                )}
                .
              </p>
              <div className="-mx-2 overflow-x-auto px-2" tabIndex={0} role="region" aria-label="Changes between versions">
              <table className="num w-full min-w-[440px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="py-1 font-medium" />
                    <th className="py-1 font-medium">{a!.label}</th>
                    <th className="py-1 font-medium">{b!.label}</th>
                    <th className="py-1 font-medium">Change</th>
                  </tr>
                </thead>
                <tbody>
                  <DeltaRow label="Year-one cash" d={diff.year1Cash} />
                  <DeltaRow label="Four-year cash (today's money)" d={diff.cashPv4} />
                  <DeltaRow label="Expected equity value" d={diff.expectedEquityPv} />
                  <DeltaRow label="Cost to keep options if you leave" d={diff.leaveCost} better="down" />
                  {referencePv !== undefined && <DeltaRow label="Break-even exit vs your first comparison" d={diff.breakEvenExit} better="down" />}
                </tbody>
              </table>
              </div>
              <div>
                <h3 className="mb-1 text-sm font-semibold">Changed terms</h3>
                {diff.changes.length === 0 ? (
                  <p className="muted">No terms changed.</p>
                ) : (
                  <ul className="space-y-1 text-sm">
                    {diff.changes
                      .filter((c) => OFFER_FIELDS.includes(c.field))
                      .map((c) => (
                        <li key={c.field}>
                          <span className="text-slate-600">{LABELS[c.field] ?? c.field}:</span> {fmtField(c.field, c.from)} → <strong>{fmtField(c.field, c.to)}</strong>
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <p className="muted">Pick two different versions.</p>
          )}
        </div>
      ) : (
        <Callout tone="info">When you add a second version, you'll see the changes here.</Callout>
      )}
      <StepNav back="questions" next="share" nextLabel="Share or delete" />
    </div>
  );
}
