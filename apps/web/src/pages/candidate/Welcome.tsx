import { Link } from 'react-router-dom';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';

export function Welcome() {
  const { data, go, active } = useCandidate();
  const r = data.case.recruiter;
  const company = data.case.company.recruiter.company_name ?? data.case.company.company.company_name;
  return (
    <div className="space-y-5">
      <div className="card space-y-4">
        <div className="flex items-center gap-3">
          {r.photo_url ? (
            <img src={r.photo_url} alt="" className="h-12 w-12 rounded-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-light text-lg font-bold text-accent-dark">
              {r.name.slice(0, 1).toUpperCase()}
            </span>
          )}
          <p className="text-sm text-slate-600">
            Sent to you by <span className="font-semibold text-slate-900">{r.name}</span>
          </p>
        </div>
        <h1 className="h1">Understand your offer{company ? ` from ${company}` : ''}, especially the equity.</h1>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <p className="font-semibold">Your offer details are private.</p>
          <p className="mt-1">
            Your recruiter only sees them if you choose to share. Until then they see only your progress (for example, "opened" or "viewed
            scenarios"), never your numbers. Uploaded files are deleted as soon as we've read them.
          </p>
        </div>
        <div>
          <h2 className="h2">How it works</h2>
          <ul className="mt-2 space-y-2 text-sm text-slate-700">
            <li className="flex gap-2">
              <span aria-hidden className="font-bold text-accent">1.</span> Upload your offer letter, or type in the details.
            </li>
            <li className="flex gap-2">
              <span aria-hidden className="font-bold text-accent">2.</span> See what the equity could be worth in a bad, middling and great outcome, and what leaving early would cost.
            </li>
            <li className="flex gap-2">
              <span aria-hidden className="font-bold text-accent">3.</span> Compare it with other offers and get a list of questions to ask.
            </li>
          </ul>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn-primary" onClick={() => go(active ? 'glance' : 'offer')}>
            {active ? 'Continue where you left off' : 'Start'}
          </button>
          <Link to="/methodology" className="btn-ghost">
            How we calculate
          </Link>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        All figures are estimates based on assumptions you can see and change. Not financial, tax or legal advice.{' '}
        <Link className="underline" to="/privacy">
          Privacy notice
        </Link>
      </p>
    </div>
  );
}
