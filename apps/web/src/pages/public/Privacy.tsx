import { Link } from 'react-router-dom';
import { PublicShell } from './PublicShell.tsx';

/** Plain-English privacy notice (spec 11.3). Requires legal review before launch. */
export function Privacy() {
  return (
    <PublicShell title="Privacy notice">
      <p className="text-xs text-slate-500">Draft for review. Last updated 2 December 2026.</p>
      <section className="space-y-2 text-slate-700">
        <h2 className="h2">What we collect</h2>
        <p>
          The details of your offer that you confirm (salary, equity terms and so on), the assumptions you choose, and any comparison offers you add. If you upload an offer letter, we read it to pull
          out those details.
        </p>
        <p>We also record which steps you've reached (for example "opened" or "viewed scenarios") and which features you used. These records never include your offer's numbers.</p>
      </section>
      <section className="space-y-2 text-slate-700">
        <h2 className="h2">Uploaded files</h2>
        <p>
          Your file is deleted as soon as we've read it. If anything goes wrong, an automatic clean-up deletes any file older than one hour. We keep only the details you confirm, not the file. To read the
          file we send it to our AI provider, Anthropic, under our agreement with them; it is not used to train their models.
        </p>
      </section>
      <section className="space-y-2 text-slate-700">
        <h2 className="h2">Who can see what</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>You</strong>: everything, through your private link.
          </li>
          <li>
            <strong>Your recruiter</strong>: only your progress through the steps, unless you choose to share a summary. If you share, they see exactly what you previewed. You can stop sharing at any
            time.
          </li>
          <li>
            <strong>The hiring company</strong>: nothing about your analysis. If your recruiter asks the company for figures such as the share count, the company only supplies those figures.
          </li>
        </ul>
        <p>This is enforced in our database, not just hidden in the app.</p>
      </section>
      <section className="space-y-2 text-slate-700">
        <h2 className="h2">Deleting your data</h2>
        <p>
          Use "Delete my data" on the last step. It permanently deletes your offer details, assumptions, comparisons and any shared summary, and switches off your link. Links also expire after 60 days.
        </p>
      </section>
      <section className="space-y-2 text-slate-700">
        <h2 className="h2">Analytics</h2>
        <p>We don't use third-party trackers or advertising cookies on candidate pages. Usage records stay in our own database.</p>
      </section>
      <p className="text-sm">
        <Link to="/methodology" className="underline">
          How we calculate
        </Link>
      </p>
    </PublicShell>
  );
}
