import { anonymisePlacements, IDENTIFYING_COLUMN_RE, type AnonymiseReport, type RawPlacement } from '@offer/engine';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Callout, Spinner } from '../../components/ui.tsx';
import { parseCsv } from '../../lib/csv.ts';
import { supabase } from '../../lib/supabase.ts';

const TARGETS = [
  { key: 'role_family', label: 'Role family', required: true },
  { key: 'level', label: 'Level', required: true },
  { key: 'location', label: 'Location', required: true },
  { key: 'stage', label: 'Company stage', required: false },
  { key: 'base_usd', label: 'Base salary (USD)', required: true },
  { key: 'bonus_usd', label: 'Bonus (USD)', required: false },
  { key: 'equity_pct', label: 'Equity (% of company)', required: false },
  { key: 'date', label: 'Placement date', required: true },
] as const;
type Target = (typeof TARGETS)[number]['key'];

const num = (s: string | undefined) => {
  if (s == null || s.trim() === '') return null;
  const n = Number(s.replace(/[$,\s%]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/**
 * Benchmarks admin (spec 9.5, 10). Placement CSVs are anonymised in the
 * browser before anything is sent: only mapped, non-identifying columns
 * survive, salaries are rounded to $5k, dates become quarters, and cells with
 * fewer than five placements are dropped.
 */
export function BenchmarksAdmin() {
  const qc = useQueryClient();
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Partial<Record<Target, number>>>({});
  const [equityIsPercent, setEquityIsPercent] = useState(true);
  const [report, setReport] = useState<AnonymiseReport | null>(null);
  const [msg, setMsg] = useState('');
  const batches = useQuery({
    queryKey: ['benchmark-batches'],
    queryFn: async () => {
      const { data } = await supabase!.from('benchmarks').select('import_batch, created_at').order('created_at', { ascending: false }).limit(5000);
      const m = new Map<string, { created_at: string; n: number }>();
      for (const r of data ?? []) {
        const k = r.import_batch ?? 'seed';
        const e = m.get(k) ?? { created_at: r.created_at, n: 0 };
        e.n++;
        m.set(k, e);
      }
      return Array.from(m, ([id, v]) => ({ id, ...v }));
    },
  });

  function onFile(f: File | undefined) {
    if (!f) return;
    void f.text().then((t) => {
      const parsed = parseCsv(t);
      setHeaders(parsed[0] ?? []);
      setRows(parsed.slice(1).filter((r) => r.some((c) => c.trim())));
      setReport(null);
      // Guess mapping by header name, never for identifying columns.
      const guess: Partial<Record<Target, number>> = {};
      (parsed[0] ?? []).forEach((h, i) => {
        const n = h.toLowerCase().replace(/[^a-z]/g, '');
        if (IDENTIFYING_COLUMN_RE.test(h)) return;
        for (const t of TARGETS) if (n.includes(t.key.replace(/_/g, '').replace('usd', '')) && guess[t.key] === undefined) guess[t.key] = i;
      });
      setMapping(guess);
    });
  }

  const missingRequired = TARGETS.filter((t) => t.required && mapping[t.key] === undefined);
  const identifying = headers.filter((h) => IDENTIFYING_COLUMN_RE.test(h));

  function check() {
    const raw: RawPlacement[] = rows.map((r) => {
      const get = (t: Target) => (mapping[t] === undefined ? undefined : r[mapping[t]!]);
      const eq = num(get('equity_pct'));
      return {
        role_family: get('role_family') ?? '',
        level: get('level') ?? '',
        location: get('location') ?? '',
        stage: get('stage') ?? 'unknown',
        base_usd: num(get('base_usd')) ?? NaN,
        bonus_usd: num(get('bonus_usd')),
        equity_pct: eq == null ? null : equityIsPercent ? eq / 100 : eq,
        date: get('date') ?? '',
      };
    });
    setReport(anonymisePlacements(raw));
  }

  async function importRows() {
    if (!report) return;
    const batch = crypto.randomUUID();
    for (let i = 0; i < report.rows.length; i += 500) {
      const { error } = await supabase!.from('benchmarks').insert(report.rows.slice(i, i + 500).map((r) => ({ ...r, import_batch: batch })));
      if (error) {
        setMsg(`Import failed: ${error.message}`);
        return;
      }
    }
    setMsg(`Imported ${report.rows.length} anonymised rows.`);
    setReport(null);
    setRows([]);
    setHeaders([]);
    await qc.invalidateQueries({ queryKey: ['benchmark-batches'] });
  }

  return (
    <div className="space-y-5">
      <h1 className="h1">Benchmarks</h1>
      <Callout tone="warning" title="Before importing">
        Use of placement data requires internal approval from Storm2/Levin. Company and candidate names are never imported.
      </Callout>
      <div className="card space-y-3">
        <label htmlFor="csv" className="label">
          Placement CSV
        </label>
        <input id="csv" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
        {headers.length > 0 && (
          <>
            <p className="text-sm text-slate-600">{rows.length} rows. Map the columns:</p>
            {identifying.length > 0 && <p className="text-xs text-amber-900">These columns look identifying and can't be mapped: {identifying.join(', ')}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {TARGETS.map((t) => (
                <div key={t.key}>
                  <label className="label" htmlFor={`map-${t.key}`}>
                    {t.label}
                    {t.required && ' *'}
                  </label>
                  <select
                    id={`map-${t.key}`}
                    className="input"
                    value={mapping[t.key] ?? ''}
                    onChange={(e) => setMapping((m) => ({ ...m, [t.key]: e.target.value === '' ? undefined : Number(e.target.value) }))}
                  >
                    <option value="">Not mapped</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i} disabled={IDENTIFYING_COLUMN_RE.test(h)}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={equityIsPercent} onChange={(e) => setEquityIsPercent(e.target.checked)} /> Equity column is in percent (0.15 means 0.15%)
            </label>
            <button type="button" className="btn-primary" disabled={missingRequired.length > 0} onClick={check}>
              Run anonymisation check
            </button>
          </>
        )}
        {report && (
          <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
            <p>
              <strong>{report.rows.length}</strong> rows will be imported. {report.droppedInvalid} invalid rows dropped. {report.suppressedRows} rows in {report.suppressedCells.length} cells suppressed (fewer
              than five placements).
            </p>
            <p className="text-xs text-slate-600">Salaries rounded to $5,000; dates bucketed into quarters; only the mapped columns are kept.</p>
            {report.rows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="num text-xs">
                  <thead>
                    <tr className="text-left text-slate-500">
                      {Object.keys(report.rows[0]).map((k) => (
                        <th key={k} className="px-2 py-1 font-medium">{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.slice(0, 5).map((r, i) => (
                      <tr key={i}>
                        {Object.values(r).map((v, j) => (
                          <td key={j} className="px-2 py-1">{String(v ?? '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <button type="button" className="btn-primary" disabled={report.rows.length === 0} onClick={importRows}>
              Import {report.rows.length} rows
            </button>
          </div>
        )}
        {msg && <p className="text-sm">{msg}</p>}
      </div>
      <div className="card space-y-2">
        <h2 className="h2">Imported batches</h2>
        {batches.isPending ? (
          <Spinner />
        ) : (batches.data ?? []).length === 0 ? (
          <p className="muted">None yet.</p>
        ) : (
          <ul className="text-sm">
            {batches.data!.map((b) => (
              <li key={b.id} className="flex items-center justify-between border-t border-slate-100 py-1.5">
                <span>
                  {b.n} rows · {new Date(b.created_at).toLocaleDateString()}
                </span>
                <button
                  type="button"
                  className="text-red-700 hover:underline"
                  onClick={async () => {
                    if (!window.confirm('Delete this batch?')) return;
                    const q = supabase!.from('benchmarks').delete();
                    await (b.id === 'seed' ? q.is('import_batch', null) : q.eq('import_batch', b.id));
                    await qc.invalidateQueries({ queryKey: ['benchmark-batches'] });
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
