import type { SnapshotPayload } from '@offer/engine';
import type { ShareMode } from '@offer/schema';
import { useState } from 'react';
import { SnapshotView } from '../../components/SnapshotView.tsx';
import { Callout, Modal } from '../../components/ui.tsx';
import { BackendError } from '../../lib/candidate/backend.ts';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { formatDate } from '../../lib/format.ts';
import { StepNav } from './CandidateApp.tsx';
import { takeShareNote } from './shareNote.ts';

export function Share() {
  const { backend, data, markShared, basePath, flush } = useCandidate();
  const [mode, setMode] = useState<ShareMode>('summary');
  const [note, setNote] = useState(takeShareNote());
  const [preview, setPreview] = useState<{ payload: SnapshotPayload; hash: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleted, setDeleted] = useState(false);
  const recruiter = data.case.recruiter.name;

  async function doPreview() {
    setBusy(true);
    setError(null);
    try {
      await flush();
      setPreview(await backend.sharePreview(mode, note));
    } catch (e) {
      setError(e instanceof BackendError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const r = await backend.shareConfirm(mode, note, preview.hash);
      markShared(r.shared_at);
      setPreview(null);
    } catch (e) {
      setError(e instanceof BackendError ? e.message : 'Something went wrong.');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  async function doDelete() {
    setBusy(true);
    try {
      await backend.deleteAll();
      setDeleted(true);
      setDeleteOpen(false);
      try {
        sessionStorage.clear();
      } catch {
        /* ignore */
      }
    } catch (e) {
      setError(e instanceof BackendError ? e.message : 'We couldn\'t delete your data. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (deleted) {
    return (
      <div className="card space-y-3">
        <h1 className="h1">Your data has been deleted</h1>
        <p className="text-slate-700">Your offer details, assumptions, comparisons and any shared summary have been permanently deleted, and this link no longer works.</p>
        {backend.kind === 'demo' && (
          <a className="btn-secondary" href={`${basePath}/welcome`}>
            Start the demo again
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Share with your recruiter (optional)</h1>
        <p className="muted mt-1">Nothing is shared unless you confirm. You'll see exactly what {recruiter} would get first.</p>
      </div>

      {data.case.shared_at && (
        <Callout tone="positive" title={`Shared on ${formatDate(data.case.shared_at)}`}>
          <p>{recruiter} can see the summary you shared. Sharing again replaces what they see with your latest numbers.</p>
          <button
            type="button"
            className="mt-2 font-semibold underline"
            onClick={async () => {
              await backend.shareWithdraw();
              markShared(null);
            }}
          >
            Stop sharing
          </button>
        </Callout>
      )}

      <div className="card space-y-4">
        <fieldset className="space-y-2">
          <legend className="label">What to share</legend>
          {(
            [
              ['summary', 'Summary only', 'Your offer, the scenario results, comparisons and the questions you have.'],
              ['summary_assumptions', 'Summary and assumptions', 'Also the assumptions you chose, such as dilution, exit values and tax rates.'],
            ] as const
          ).map(([value, label, desc]) => (
            <label key={value} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${mode === value ? 'border-accent bg-accent-faint' : 'border-slate-200'}`}>
              <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-1" />
              <span>
                <span className="block font-medium">{label}</span>
                <span className="block text-sm text-slate-600">{desc}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div>
          <label htmlFor="note" className="label">
            Message (optional)
          </label>
          <textarea id="note" className="input min-h-[120px] text-sm" value={note} maxLength={3000} onChange={(e) => setNote(e.target.value)} placeholder="Anything you'd like your recruiter to know or ask for you" />
        </div>
        <button type="button" className="btn-primary" onClick={doPreview} disabled={busy}>
          Preview what will be shared
        </button>
        {error && <Callout tone="warning">{error}</Callout>}
      </div>

      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} title={`This is exactly what ${recruiter} will see`}>
        {preview && (
          <div className="space-y-4">
            <div className="max-h-[60vh] overflow-y-auto rounded-xl border border-slate-200 p-3">
              <SnapshotView p={preview.payload} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setPreview(null)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={confirm} disabled={busy}>
                Share this
              </button>
            </div>
          </div>
        )}
      </Modal>

      <div className="card space-y-3 border-red-200">
        <h2 className="h2">Delete my data</h2>
        <p className="text-sm text-slate-700">
          Permanently delete your offer details, assumptions, comparisons and any shared summary. Your link will stop working. {recruiter} will still see that the link was used, but none of your numbers.
        </p>
        <button type="button" className="btn-danger" onClick={() => setDeleteOpen(true)}>
          Delete my data
        </button>
      </div>
      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete everything?">
        <div className="space-y-3">
          <p className="text-sm text-slate-700">This can't be undone. Type DELETE to confirm.</p>
          <label htmlFor="confirm-delete" className="sr-only">
            Type DELETE to confirm
          </label>
          <input id="confirm-delete" className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setDeleteOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-danger" disabled={confirmText !== 'DELETE' || busy} onClick={doDelete}>
              Delete permanently
            </button>
          </div>
        </div>
      </Modal>
      <StepNav back="versions" />
    </div>
  );
}
