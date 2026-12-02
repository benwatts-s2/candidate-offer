import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { StatusChip } from '../../components/StatusChip.tsx';
import { Callout, Spinner } from '../../components/ui.tsx';
import { formatDate } from '../../lib/format.ts';
import { listCases } from '../../lib/recruiter.ts';

const OUTCOME_STYLE = { pending: 'text-slate-500', accepted: 'text-emerald-700 font-semibold', declined: 'text-red-700', withdrawn: 'text-slate-500' } as const;

export function CasesList() {
  const q = useQuery({ queryKey: ['cases'], queryFn: listCases });
  const [search, setSearch] = useState('');
  const s = search.trim().toLowerCase();
  const rows = (q.data ?? []).filter(
    (c) => !s || [c.candidate_label, c.role_title, c.company.company_name, c.level, c.location].some((x) => x?.toLowerCase().includes(s)),
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1">Cases</h1>
        <input className="input ml-auto max-w-xs" placeholder="Search" aria-label="Search cases" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Link to="/app/cases/new" className="btn-primary">
          New case
        </Link>
      </div>
      {q.isPending ? (
        <Spinner />
      ) : q.isError ? (
        <Callout tone="critical">Couldn't load cases.</Callout>
      ) : rows.length === 0 ? (
        <div className="card text-center">
          <p className="muted">No cases yet.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">Candidate</th>
                <th className="px-3 py-2 font-medium">Company / role</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Company figures</th>
                <th className="px-3 py-2 font-medium">Outcome</th>
                <th className="px-3 py-2 font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const reqs = c.company_info_requests ?? [];
                const submitted = reqs.some((r) => r.submitted_at);
                const open = reqs.some((r) => !r.submitted_at && !r.revoked_at && new Date(r.expires_at) > new Date());
                return (
                  <tr key={c.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-2">
                      <Link to={`/app/cases/${c.id}`} className="font-medium text-slate-900 hover:underline">
                        {c.candidate_label || 'Unnamed candidate'}
                      </Link>
                      {c.candidate_deleted_at && <span className="ml-2 text-xs text-slate-500">(candidate deleted data)</span>}
                      {c.revoked_at && !c.candidate_deleted_at && <span className="ml-2 text-xs text-slate-500">(link off)</span>}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {c.company.company_name ?? '–'}
                      <span className="text-slate-500"> · {c.role_title ?? '–'}</span>
                    </td>
                    <td className="px-3 py-2">
                      <StatusChip status={c.status} />
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {submitted ? <span className="text-emerald-700">Submitted</span> : open ? <span className="text-sky-700">Requested</span> : <span className="text-slate-400">–</span>}
                    </td>
                    <td className={`px-3 py-2 capitalize ${OUTCOME_STYLE[c.outcome]}`}>{c.outcome}</td>
                    <td className="px-3 py-2 text-slate-500">{formatDate(c.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
