import { flagInfo, type SnapshotPayload } from '@offer/engine';
import { formatCurrency, formatCurrencyCompact, formatPercent, formatShares } from '../lib/format.ts';

const CONCERN_LABELS: Record<string, string> = {
  missing_fd: 'Fully diluted share count',
  missing_share_count: 'Exact share count',
  missing_strike: 'Strike price',
  missing_409a: 'Latest 409A price',
  missing_pref_stack: 'Total raised and preference terms',
  missing_exercise_window: 'Exercise window after leaving',
  missing_vesting: 'Vesting schedule',
  dollar_basis_unknown: 'Price used to convert dollar equity to shares',
  dollar_conversion_preferred: 'Exact share count behind the dollar figure',
  short_exercise_window: 'Short exercise window',
  large_leave_cost: 'High cost to keep options if leaving early',
  large_pref_stack: 'Large preference stack',
  base_below_market: 'Base below market median',
  equity_below_market: 'Equity below market median',
  no_acceleration: 'No acceleration on acquisition',
  early_exercise: 'Early exercise availability',
  refresh_policy: 'Refresher grants',
  big_gap_vs_comparison: 'Cash gap vs another offer',
};

/**
 * Renders a shared snapshot. Used for both the candidate's preview and the
 * recruiter's read-only view, so what the candidate previews is what the
 * recruiter sees.
 */
export function SnapshotView({ p }: { p: SnapshotPayload }) {
  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="text-xs uppercase tracking-wide text-slate-500">Shared summary</p>
        <p className="text-base font-semibold">
          {p.role_title ?? 'Role'} {p.company_name ? `at ${p.company_name}` : ''} · {p.offer_label}
        </p>
        {p.is_estimate && <p className="text-xs text-amber-800">Some figures are estimates.</p>}
      </div>
      <dl className="num grid grid-cols-2 gap-x-4 gap-y-1">
        <dt className="text-slate-600">Base</dt>
        <dd>{formatCurrency(p.cash.base)}</dd>
        <dt className="text-slate-600">Target bonus</dt>
        <dd>{formatCurrency(p.cash.bonus)}</dd>
        <dt className="text-slate-600">Sign-on</dt>
        <dd>{formatCurrency(p.cash.sign_on)}</dd>
        <dt className="text-slate-600">Year-one cash</dt>
        <dd className="font-semibold">{formatCurrency(p.cash.year1)}</dd>
        {p.equity && (
          <>
            <dt className="text-slate-600">Equity</dt>
            <dd>
              {formatShares(p.equity.shares)} {p.equity.kind.toUpperCase()}
            </dd>
            <dt className="text-slate-600">Ownership today</dt>
            <dd>{formatPercent(p.equity.ownership_now, true)}</dd>
            <dt className="text-slate-600">Expected equity value</dt>
            <dd>{p.expected_pv != null ? formatCurrency(p.expected_pv) : '–'}</dd>
          </>
        )}
        {p.leave && (
          <>
            <dt className="text-slate-600">To keep options at month {p.leave.month}</dt>
            <dd>{formatCurrency(p.leave.cash_needed)}</dd>
          </>
        )}
      </dl>
      {p.scenarios && (
        <table className="num w-full">
          <thead>
            <tr className="text-left text-xs text-slate-500">
              <th className="py-1 font-medium">Scenario</th>
              <th className="py-1 font-medium">Exit</th>
              <th className="py-1 font-medium">After tax</th>
              <th className="py-1 font-medium">Today's money</th>
            </tr>
          </thead>
          <tbody>
            {p.scenarios.map((s) => (
              <tr key={s.key} className="border-t border-slate-100">
                <td className="py-1 capitalize">
                  {s.key} ({formatPercent(s.probability)})
                </td>
                <td className="py-1">{formatCurrencyCompact(s.exit_value)}</td>
                <td className="py-1">{formatCurrency(s.net_after_tax)}</td>
                <td className="py-1">{formatCurrency(s.present_value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {p.comparisons.length > 0 && (
        <div>
          <p className="mb-1 font-semibold">Comparisons</p>
          <ul className="space-y-1">
            {p.comparisons.map((c, i) => (
              <li key={i}>
                {c.label}: {c.gap > 0 ? `pays ${formatCurrency(c.gap)} more over four years (today's money)` : 'cash alone is matched by this offer'}
                {c.break_even_exit != null && `; break-even exit ${formatCurrencyCompact(c.break_even_exit)} (${c.break_even_multiple}×)`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {p.concerns.length > 0 && (
        <div>
          <p className="mb-1 font-semibold">Things the candidate wants to understand</p>
          <ul className="list-disc space-y-0.5 pl-5">
            {p.concerns.map((c) => (
              <li key={c}>{CONCERN_LABELS[c] ?? c}</li>
            ))}
          </ul>
        </div>
      )}
      {p.flags.length > 0 && <p className="text-xs text-slate-500">Flags: {p.flags.map((f) => flagInfo(f)?.title ?? f).join(', ')}</p>}
      {p.assumptions && (
        <div className="rounded-lg bg-slate-50 p-3 text-xs">
          <p className="mb-1 font-semibold">Assumptions used</p>
          <p>
            Discount rate {formatPercent(p.assumptions.discount_rate)}, exit tax {formatPercent(p.assumptions.exit_tax_rate)}, income tax {formatPercent(p.assumptions.ordinary_tax_rate)}.
          </p>
          <p>Rounds: {p.assumptions.rounds.map((r) => `${r.name} (${formatPercent(r.dilution)} dilution, ${r.step_up}× step-up, ${formatPercent(r.pool_refresh)} pool)`).join('; ') || 'none'}.</p>
        </div>
      )}
      {p.note && (
        <div>
          <p className="mb-1 font-semibold">Message</p>
          <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3">{p.note}</p>
        </div>
      )}
      <p className="text-xs text-slate-500">{p.disclaimer}</p>
    </div>
  );
}
