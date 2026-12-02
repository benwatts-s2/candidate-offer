import { substitutePlaceholders } from '@offer/schema';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { CopyButton, Spinner } from '../../components/ui.tsx';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { useNegotiation } from '../../lib/candidate/useGenerated.ts';
import { StepNav } from './CandidateApp.tsx';
import { setShareNote } from './shareNote.ts';

const SEVERITY_STYLE = { high: 'bg-red-50 text-red-800', medium: 'bg-amber-50 text-amber-900', low: 'bg-slate-100 text-slate-700' };

export function Questions() {
  const { backend, active, data, state, values, track, go } = useCandidate();
  const roleFamily = state.assumptions.roleFamily ?? 'Software Engineering';
  const level = active?.offer.level ?? data.case.level ?? '';
  const location = active?.offer.location ?? data.case.location ?? '';
  const bench = useQuery({
    queryKey: ['benchmark', roleFamily, level, location],
    queryFn: () => backend.benchmark(roleFamily, level, location),
    enabled: Boolean(level && location),
    staleTime: Infinity,
  });
  const { data: n, issues, aiLoading } = useNegotiation(bench.data ?? null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => track('negotiation_viewed'), [track]);

  if (!n) return <Spinner />;
  const sev = new Map(issues.map((i) => [i.id, i.severity]));
  const msg = message ?? substitutePlaceholders(n.message, values);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Questions to ask and things to negotiate</h1>
        <p className="muted mt-1">Based on what's in your offer and what's missing from it. Asking these is normal, and good companies expect it.</p>
        {aiLoading && <p className="mt-1 text-xs text-slate-400">Tailoring the wording…</p>}
      </div>

      <section className="card space-y-3">
        <h2 className="h2">Questions to ask the company</h2>
        {n.questions.length === 0 ? (
          <p className="muted">Nothing obvious is missing. You might still ask how the company approaches future equity grants.</p>
        ) : (
          <ol className="space-y-3">
            {n.questions.map((q, i) => {
              const s = q.issueId ? sev.get(q.issueId as never) : undefined;
              return (
                <li key={i} className="flex gap-3">
                  <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-light text-xs font-bold text-accent-dark">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-medium text-slate-900">{substitutePlaceholders(q.text, values)}</p>
                    <p className="text-sm text-slate-600">{substitutePlaceholders(q.why, values)}</p>
                    {s && <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${SEVERITY_STYLE[s]}`}>{s === 'high' ? 'Important' : s === 'medium' ? 'Worth asking' : 'Good to know'}</span>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Things you can reasonably negotiate</h2>
        {n.negotiate.length === 0 ? (
          <p className="muted">We didn't spot anything that clearly stands out. That doesn't mean there's no room; it's fine to ask.</p>
        ) : (
          <ul className="space-y-3">
            {n.negotiate.map((x, i) => (
              <li key={i} className="rounded-xl bg-slate-50 p-3">
                <p className="font-medium">{substitutePlaceholders(x.text, values)}</p>
                <p className="text-sm text-slate-600">{substitutePlaceholders(x.rationale, values)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">A message to your recruiter</h2>
        <label htmlFor="msg" className="sr-only">
          Message to your recruiter
        </label>
        <textarea id="msg" className="input min-h-[180px] text-sm" value={msg} onChange={(e) => setMessage(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <CopyButton text={msg} label="Copy message" />
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setShareNote(msg);
              go('share');
            }}
          >
            Send to my recruiter
          </button>
        </div>
        <p className="text-xs text-slate-500">"Send" opens the share screen so you can see exactly what your recruiter would get before anything is sent.</p>
      </section>
      <StepNav back="compare" next="versions" nextLabel="Got a revised offer?" />
    </div>
  );
}
