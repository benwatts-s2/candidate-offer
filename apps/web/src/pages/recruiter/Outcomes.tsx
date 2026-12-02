import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Callout, NumberInput, Spinner, Stat } from '../../components/ui.tsx';
import { formatPercent } from '../../lib/format.ts';
import { addBaseline, baselines, outcomeMetrics } from '../../lib/recruiter.ts';

/** Business-outcome metrics (spec 1.4, 9.8): tool cases vs the desk baseline. */
export function Outcomes({ isAdmin }: { isAdmin: boolean }) {
  const m = useQuery({ queryKey: ['outcomes'], queryFn: outcomeMetrics });
  const b = useQuery({ queryKey: ['baselines'], queryFn: baselines });
  const qc = useQueryClient();
  const [label, setLabel] = useState('Bullhorn, previous 12 months');
  const [period, setPeriod] = useState('');
  const [rate, setRate] = useState<number | null>(null);
  const [days, setDays] = useState<number | null>(null);
  if (m.isPending || b.isPending) return <Spinner />;
  const base = b.data?.[0];
  const metrics = m.data;
  const rateDelta = metrics?.acceptance_rate != null && base ? metrics.acceptance_rate - base.acceptance_rate : null;
  const daysDelta = metrics?.median_days_to_accept != null && base ? metrics.median_days_to_accept / base.median_days_to_accept - 1 : null;
  return (
    <div className="space-y-5">
      <h1 className="h1">Outcomes</h1>
      <p className="muted">Cases where the candidate opened the link, across the desk, compared with the baseline. Targets: +5 points acceptance, −25% days to accept.</p>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Tool cases" value={metrics?.tool_cases ?? 0} sub={`${metrics?.decided ?? 0} decided`} />
        <Stat label="Acceptance rate" value={metrics?.acceptance_rate != null ? formatPercent(Number(metrics.acceptance_rate)) : '–'} sub={rateDelta != null ? `${rateDelta >= 0 ? '+' : ''}${(rateDelta * 100).toFixed(1)} pts vs baseline` : 'No baseline yet'} />
        <Stat label="Median days to accept" value={metrics?.median_days_to_accept != null ? Number(metrics.median_days_to_accept).toFixed(1) : '–'} sub={daysDelta != null ? `${daysDelta >= 0 ? '+' : ''}${(daysDelta * 100).toFixed(0)}% vs baseline` : 'No baseline yet'} />
        <Stat label="Baseline" value={base ? formatPercent(base.acceptance_rate) : '–'} sub={base ? `${base.median_days_to_accept} days · ${base.period}` : 'Ask an admin to add it'} />
      </div>
      {(metrics?.decided ?? 0) < 20 && <Callout tone="info">Fewer than 20 decided cases so far, so treat these numbers as early signals.</Callout>}
      {isAdmin && (
        <form
          className="card grid max-w-2xl gap-3 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (rate == null || days == null) return;
            await addBaseline({ label, period, acceptance_rate: rate / 100, median_days_to_accept: days });
            await qc.invalidateQueries({ queryKey: ['baselines'] });
          }}
        >
          <h2 className="h2 sm:col-span-2">Enter baseline (admin)</h2>
          <div>
            <label className="label" htmlFor="bl">Label</label>
            <input id="bl" className="input" value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="bp">Period</label>
            <input id="bp" className="input" required value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="Dec 2025 – Nov 2026" />
          </div>
          <NumberInput label="Acceptance rate" suffix="%" value={rate} onChange={setRate} />
          <NumberInput label="Median days from offer to accept" value={days} onChange={setDays} />
          <button className="btn-primary sm:col-span-2" type="submit">Save baseline</button>
        </form>
      )}
    </div>
  );
}
