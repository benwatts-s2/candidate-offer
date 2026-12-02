import { Link } from 'react-router-dom';
import { PublicShell } from './PublicShell.tsx';

export function Home() {
  return (
    <PublicShell title="Understand a start-up job offer, especially the equity">
      <p className="text-lg text-slate-700">
        Offer Decoder turns "20,000 options" into plain English: what you'd own, what it could be worth in a bad, middling and great outcome, what leaving early would cost, and how it compares with
        a big-tech offer.
      </p>
      <ul className="space-y-2 text-slate-700">
        <li>• Every number comes from a transparent calculation you can inspect and change.</li>
        <li>• Your offer stays private. Your recruiter only sees it if you choose to share.</li>
        <li>• Defaults are deliberately conservative.</li>
      </ul>
      <div className="flex flex-wrap gap-3">
        <Link to="/demo/welcome" className="btn-primary">
          Try the demo
        </Link>
        <Link to="/methodology" className="btn-secondary">
          How we calculate
        </Link>
        <Link to="/app" className="btn-ghost">
          Recruiter login
        </Link>
      </div>
      <p className="text-sm text-slate-500">If a recruiter sent you a private link, open that link to get started.</p>
    </PublicShell>
  );
}
