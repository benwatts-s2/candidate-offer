import { OUTCOMES, type Outcome } from '@offer/schema';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { SnapshotView } from '../../components/SnapshotView.tsx';
import { STATUS_LABEL, StatusChip } from '../../components/StatusChip.tsx';
import { Callout, CopyButton, Spinner } from '../../components/ui.tsx';
import { formatDate } from '../../lib/format.ts';
import { recallLink, rememberLink } from '../../lib/linkStore.ts';
import { candidateEmail, candidateLinkedIn, companyRequestMessage } from '../../lib/messages.ts';
import {
  caseEvents,
  createCompanyRequest,
  deleteCase,
  getCase,
  latestSnapshot,
  listCompanyRequests,
  me,
  regenerateLink,
  revokeCompanyRequest,
  revokeLink,
  updateCase,
} from '../../lib/recruiter.ts';
import { candidateLink, companyLink } from '../../lib/tokens.ts';

const EVENT_LABEL: Record<string, string> = {
  link_opened: 'Candidate opened the link',
  upload_started: 'Upload started',
  extraction_succeeded: 'Offer letter read',
  extraction_failed: 'Offer letter could not be read',
  manual_form_used: 'Used the manual form',
  scenarios_viewed: 'Viewed scenarios',
  leave_cost_viewed: 'Viewed leave-early cost',
  compare_viewed: 'Viewed comparison',
  version_added: 'Added a revised offer',
  negotiation_viewed: 'Viewed questions to ask',
  share_completed: 'Shared a summary',
  data_deleted: 'Candidate deleted their data',
  company_request_sent: 'Company figures requested',
  company_request_submitted: 'Company submitted figures',
};

export function CaseDetail() {
  const { id } = useParams() as { id: string };
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const c = useQuery({ queryKey: ['case', id], queryFn: () => getCase(id) });
  const reqs = useQuery({ queryKey: ['company-requests', id], queryFn: () => listCompanyRequests(id) });
  const snap = useQuery({ queryKey: ['snapshot', id], queryFn: () => latestSnapshot(id) });
  const events = useQuery({ queryKey: ['events', id], queryFn: () => caseEvents(id) });
  const profile = useQuery({ queryKey: ['me'], queryFn: me });
  const [candToken, setCandToken] = useState<string | null>(() => recallLink(id, 'candidate'));
  const [coToken, setCoToken] = useState<string | null>(() => recallLink(id, 'company'));
  const [offerReceived, setOfferReceived] = useState('');
  const [outcome, setOutcome] = useState<Outcome>('pending');
  const [outcomeAt, setOutcomeAt] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (c.data) {
      setOfferReceived(c.data.offer_received_at ?? '');
      setOutcome(c.data.outcome);
      setOutcomeAt(c.data.outcome_at ?? '');
    }
  }, [c.data]);

  if (c.isPending) return <Spinner />;
  if (c.isError) return <Callout tone="critical">Case not found.</Callout>;
  const k = c.data;
  const name = profile.data?.name ?? '';
  const refresh = () => qc.invalidateQueries({ queryKey: ['case', id] });
  const linkDead = Boolean(k.revoked_at || k.candidate_deleted_at);
  const link = candToken && !linkDead ? candidateLink(candToken) : null;
  const openReq = reqs.data?.find((r) => !r.submitted_at && !r.revoked_at && new Date(r.expires_at) > new Date());
  const submittedReq = reqs.data?.find((r) => r.submitted_at);
  const coLink = openReq && coToken ? companyLink(coToken) : null;
  const email = link ? candidateEmail({ link, recruiterName: name, company: k.company.company_name, role: k.role_title }) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/app" className="text-sm text-slate-500 hover:underline">
          ← Cases
        </Link>
        <h1 className="h1">{k.candidate_label || 'Unnamed candidate'}</h1>
        <StatusChip status={k.status} />
        <Link to={`/app/cases/${id}/edit`} className="btn-secondary ml-auto">
          Edit
        </Link>
      </div>
      <p className="text-slate-600">
        {k.company.company_name} · {k.role_title ?? 'Role not set'} · {k.level ?? '–'} · {k.location ?? '–'}
      </p>
      {(location.state as { justCreated?: boolean } | null)?.justCreated && <Callout tone="positive">Case created. Copy the link below and send it to your candidate.</Callout>}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="h2">Candidate link</h2>
          {k.candidate_deleted_at ? (
            <p className="muted">The candidate deleted their data on {formatDate(k.candidate_deleted_at)}. You can generate a new link if they want to start again.</p>
          ) : k.revoked_at ? (
            <p className="muted">This link was turned off on {formatDate(k.revoked_at)}.</p>
          ) : link ? (
            <>
              <input className="input font-mono text-xs" readOnly value={link} aria-label="Candidate link" onFocus={(e) => e.target.select()} />
              <p className="text-xs text-slate-500">Expires {formatDate(k.token_expires_at)}.</p>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={link} label="Copy link" className="btn-primary" />
                <CopyButton text={`Subject: ${email!.subject}\n\n${email!.body}`} label="Copy email" />
                <CopyButton text={candidateLinkedIn({ link, company: k.company.company_name })} label="Copy LinkedIn message" />
                <a className="btn-secondary" href={`mailto:?subject=${encodeURIComponent(email!.subject)}&body=${encodeURIComponent(email!.body)}`}>
                  Open in email
                </a>
              </div>
            </>
          ) : (
            <p className="muted">For security only a fingerprint of the link is stored, so it can't be shown again on this device. Regenerate to get a new link (the old one stops working).</p>
          )}
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                if (link && !window.confirm('Generate a new link? The current link will stop working.')) return;
                const t = await regenerateLink(id);
                rememberLink(id, 'candidate', t);
                setCandToken(t);
                await refresh();
              }}
            >
              {link ? 'Regenerate link' : 'Generate new link'}
            </button>
            {!linkDead && (
              <button
                type="button"
                className="btn-danger"
                onClick={async () => {
                  if (!window.confirm('Turn off this link? The candidate will lose access until you send a new one.')) return;
                  await revokeLink(id);
                  rememberLink(id, 'candidate', null);
                  setCandToken(null);
                  await refresh();
                }}
              >
                Revoke
              </button>
            )}
          </div>
        </section>

        <section className="card space-y-3">
          <h2 className="h2">Request numbers from the company</h2>
          <p className="muted">Send the hiring company a one-time form for fully diluted shares, 409A, preferred price, total raised and investor ownership. They won't see anything about the candidate.</p>
          {submittedReq && (
            <Callout tone="positive" title={`Submitted ${formatDate(submittedReq.submitted_at)}`}>
              <ul className="text-xs">
                {Object.entries(submittedReq.payload).map(([key, v]) => (
                  <li key={key}>
                    {key.replace(/_/g, ' ')}: {String(v)}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs">These now show to the candidate as "Provided by the company".</p>
            </Callout>
          )}
          {openReq ? (
            <>
              <p className="text-sm">
                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800">Requested</span> expires {formatDate(openReq.expires_at)}
              </p>
              {coLink ? (
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={coLink} label="Copy company link" className="btn-primary" />
                  <CopyButton text={companyRequestMessage({ link: coLink, recruiterName: name, role: k.role_title })} label="Copy message" />
                </div>
              ) : (
                <p className="text-xs text-slate-500">The link isn't stored on this device. Create a new request to get a fresh link.</p>
              )}
              <button
                type="button"
                className="btn-danger"
                onClick={async () => {
                  await revokeCompanyRequest(openReq.id);
                  rememberLink(id, 'company', null);
                  await qc.invalidateQueries({ queryKey: ['company-requests', id] });
                }}
              >
                Revoke
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="btn-secondary"
            onClick={async () => {
              const t = await createCompanyRequest(id);
              rememberLink(id, 'company', t);
              setCoToken(t);
              await qc.invalidateQueries({ queryKey: ['company-requests', id] });
            }}
          >
            {openReq ? 'Create a new request link' : 'Create request link'}
          </button>
        </section>

        <section className="card space-y-3">
          <h2 className="h2">Offer outcome</h2>
          <p className="muted">Used to measure whether the tool helps (acceptance rate and days to accept).</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="ora">Offer received</label>
              <input id="ora" type="date" className="input" value={offerReceived} onChange={(e) => setOfferReceived(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="out">Outcome</label>
              <select id="out" className="input capitalize" value={outcome} onChange={(e) => setOutcome(e.target.value as Outcome)}>
                {OUTCOMES.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="oat">Outcome date</label>
              <input id="oat" type="date" className="input" value={outcomeAt} onChange={(e) => setOutcomeAt(e.target.value)} />
            </div>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={async () => {
              await updateCase(id, {
                offer_received_at: offerReceived || null,
                outcome,
                outcome_at: outcome === 'pending' ? null : outcomeAt || new Date().toISOString().slice(0, 10),
              });
              setSaved(true);
              await refresh();
            }}
          >
            {saved ? 'Saved' : 'Save outcome'}
          </button>
        </section>

        <section className="card space-y-3">
          <h2 className="h2">Timeline</h2>
          <p className="muted">You see progress only. Offer details stay private unless the candidate shares.</p>
          <ol className="space-y-1 text-sm">
            <li className="flex justify-between gap-2">
              <span>Case created</span>
              <span className="text-slate-500">{formatDate(k.created_at)}</span>
            </li>
            {(events.data ?? [])
              .filter((e) => EVENT_LABEL[e.type])
              .map((e, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span>{EVENT_LABEL[e.type]}</span>
                  <span className="text-slate-500">{formatDate(e.created_at)}</span>
                </li>
              ))}
          </ol>
          <p className="text-xs text-slate-500">Current status: {STATUS_LABEL[k.status]}</p>
        </section>
      </div>

      <section className="card space-y-3">
        <h2 className="h2">Shared summary</h2>
        {snap.data ? (
          <>
            <p className="text-xs text-slate-500">Shared by the candidate on {formatDate(snap.data.shared_at)}. Read-only.</p>
            <SnapshotView p={snap.data.payload} />
          </>
        ) : (
          <p className="muted">The candidate hasn't shared anything. That's their choice; you'll see a summary here if they do.</p>
        )}
      </section>

      <div className="border-t border-slate-200 pt-4">
        <button
          type="button"
          className="text-sm text-red-700 hover:underline"
          onClick={async () => {
            if (!window.confirm('Delete this case permanently? This also deletes any candidate data on it.')) return;
            await deleteCase(id);
            await qc.invalidateQueries({ queryKey: ['cases'] });
            navigate('/app');
          }}
        >
          Delete case
        </button>
      </div>
    </div>
  );
}
