import type { Extraction } from '@offer/schema';
import { useRef, useState } from 'react';
import { Callout, Spinner } from '../../components/ui.tsx';
import { BackendError } from '../../lib/candidate/backend.ts';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { DEMO_LETTER } from '../../lib/candidate/demoBackend.ts';
import { StepNav } from './CandidateApp.tsx';
import { setDraft } from './draft.ts';

export function AddOffer() {
  const { backend, go, track, active } = useCandidate();
  const [mode, setMode] = useState<'upload' | 'paste'>('upload');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  async function run(fn: () => Promise<{ ok: true; extraction: Extraction } | { ok: false; message: string }>) {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (r.ok) {
        setDraft({ kind: 'extraction', extraction: r.extraction });
        go('confirm');
      } else {
        setError(r.message);
      }
    } catch (e) {
      setError(e instanceof BackendError ? e.message : 'Something went wrong reading your offer. You can fill in the form instead.');
    } finally {
      setBusy(false);
    }
  }

  const onFile = (file: File | undefined) => file && run(() => backend.extractFile(file));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Add your offer</h1>
        <p className="muted mt-1">Upload your offer letter and we'll pull out the details for you to check. The file is deleted as soon as we've read it.</p>
      </div>

      {active && (
        <Callout tone="info">
          You've already added an offer. To add a revised one, use{' '}
          <button type="button" className="font-semibold underline" onClick={() => go('versions')}>
            Versions
          </button>
          .
        </Callout>
      )}

      <div role="tablist" className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {(['upload', 'paste'] as const).map((m) => (
          <button key={m} role="tab" type="button" aria-selected={mode === m} onClick={() => setMode(m)} className={`min-h-[40px] flex-1 rounded-lg text-sm font-medium ${mode === m ? 'bg-white shadow-sm' : 'text-slate-600'}`}>
            {m === 'upload' ? 'Upload or photo' : 'Paste text'}
          </button>
        ))}
      </div>

      {busy ? (
        <div className="card flex flex-col items-center gap-3 py-10 text-center">
          <Spinner label="Reading your offer" />
          <p className="muted">This usually takes under a minute.</p>
        </div>
      ) : mode === 'upload' ? (
        <div
          className={`card flex flex-col items-center gap-3 border-2 border-dashed py-10 text-center ${dragging ? 'border-accent bg-accent-faint' : 'border-slate-300'}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            onFile(e.dataTransfer.files[0]);
          }}
        >
          <p className="font-medium text-slate-800">Drop your offer letter here</p>
          <p className="muted">PDF, photo (JPEG, PNG, HEIC) or text file, up to 10 MB</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-primary" onClick={() => fileInput.current?.click()}>
              Choose a file
            </button>
            <button type="button" className="btn-secondary" onClick={() => cameraInput.current?.click()}>
              Take a photo
            </button>
          </div>
          <input ref={fileInput} type="file" className="sr-only" accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.heic,text/plain" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Upload offer letter" />
          <input ref={cameraInput} type="file" className="sr-only" accept="image/*" capture="environment" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Take a photo of your offer letter" />
        </div>
      ) : (
        <div className="card space-y-3">
          <label htmlFor="offer-text" className="label">
            Paste the text of your offer letter or email
          </label>
          <textarea id="offer-text" className="input min-h-[200px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="Dear ..., we are pleased to offer you..." />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={text.trim().length < 20} onClick={() => run(() => backend.extractText(text))}>
              Read my offer
            </button>
            {backend.kind === 'demo' && (
              <button type="button" className="btn-ghost" onClick={() => setText(DEMO_LETTER)}>
                Use the sample letter
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <Callout tone="warning" title="We couldn't read that">
          <p>{error}</p>
        </Callout>
      )}

      <div className="card flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium">Prefer to type it in?</p>
          <p className="muted">A short guided form. Leave anything you don't know blank.</p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setDraft({ kind: 'manual' });
            track('manual_form_used');
            go('confirm');
          }}
        >
          Enter manually
        </button>
      </div>
      {backend.kind === 'demo' && <p className="text-xs text-slate-500">In the demo, uploads aren't sent anywhere. Any file fills in a sample offer so you can see how it works.</p>}
      <StepNav back="welcome" />
    </div>
  );
}
