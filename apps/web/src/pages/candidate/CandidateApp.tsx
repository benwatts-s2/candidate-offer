import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { GlossaryProvider, useGlossary } from '../../components/Glossary.tsx';
import { Disclaimer, Spinner } from '../../components/ui.tsx';
import { NoIndex } from '../../components/NoIndex.tsx';
import { BackendError, type CandidateBackend } from '../../lib/candidate/backend.ts';
import { CandidateProvider, STEPS, type StepId, useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { demoBackend, resetDemo } from '../../lib/candidate/demoBackend.ts';
import { liveBackend } from '../../lib/candidate/liveBackend.ts';
import { daysUntil } from '../../lib/format.ts';
import { backendConfigured } from '../../lib/supabase.ts';
import { readHashToken } from '../../lib/tokens.ts';
import { AddOffer } from './AddOffer.tsx';
import { AtAGlance } from './AtAGlance.tsx';
import { Compare } from './Compare.tsx';
import { Confirm } from './Confirm.tsx';
import { LeaveEarly } from './LeaveEarly.tsx';
import { Questions } from './Questions.tsx';
import { Scenarios } from './Scenarios.tsx';
import { Share } from './Share.tsx';
import { Versions } from './Versions.tsx';
import { Welcome } from './Welcome.tsx';

const TOKEN_KEY = 'offer-decoder-token';

function useLiveToken(): string | null {
  return useMemo(() => {
    const fromHash = readHashToken();
    try {
      if (fromHash) sessionStorage.setItem(TOKEN_KEY, fromHash);
      return fromHash ?? sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return fromHash;
    }
  }, []);
}

export function LiveCandidateApp() {
  const token = useLiveToken();
  const backend = useMemo(() => (token && backendConfigured ? liveBackend(token) : null), [token]);
  if (!backendConfigured) return <LinkProblem title="This app isn't connected yet" body="The server for this site hasn't been set up. You can still try the demo." />;
  if (!backend) return <LinkProblem title="Open your link again" body="We couldn't find your private link. Open the link your recruiter sent you, exactly as it was sent." />;
  return <CandidateLoader backend={backend} basePath="/c" />;
}

export function DemoCandidateApp() {
  const backend = useMemo(() => demoBackend(), []);
  return <CandidateLoader backend={backend} basePath="/demo" />;
}

function CandidateLoader({ backend, basePath }: { backend: CandidateBackend; basePath: string }) {
  const q = useQuery({ queryKey: ['candidate-load', backend.kind], queryFn: () => backend.load(), staleTime: Infinity, retry: false });
  if (q.isPending) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl items-center justify-center p-4">
        <Spinner label="Opening your offer" />
      </div>
    );
  }
  if (q.isError) {
    const e = q.error;
    const msg = e instanceof BackendError ? e.message : 'Something went wrong.';
    return <LinkProblem title="We couldn't open this link" body={msg} />;
  }
  return (
    <GlossaryProvider>
      <CandidateProvider backend={backend} basePath={basePath} initial={q.data}>
        <NoIndex />
        <Routes>
          <Route path=":step" element={<StepRouter />} />
          <Route path="*" element={<Navigate to={`welcome${window.location.hash}`} replace />} />
        </Routes>
      </CandidateProvider>
    </GlossaryProvider>
  );
}

const PAGES: Record<StepId, () => ReactNode> = {
  welcome: () => <Welcome />,
  offer: () => <AddOffer />,
  confirm: () => <Confirm />,
  glance: () => <AtAGlance />,
  scenarios: () => <Scenarios />,
  leave: () => <LeaveEarly />,
  compare: () => <Compare />,
  questions: () => <Questions />,
  versions: () => <Versions />,
  share: () => <Share />,
};

/** Analysis screens need a confirmed offer first. */
const NEEDS_OFFER: StepId[] = ['glance', 'scenarios', 'leave', 'compare', 'questions', 'versions', 'share'];

function StepRouter() {
  const { step } = useParams();
  const { active, backend, data } = useCandidate();
  const id = (STEPS.find((s) => s.id === step)?.id ?? 'welcome') as StepId;
  useEffect(() => {
    if (id === 'welcome' && data.case.status === 'created') void backend.mark('opened');
  }, [id, backend, data.case.status]);
  if (NEEDS_OFFER.includes(id) && !active) return <Navigate to={`../offer${window.location.hash}`} relative="path" replace />;
  return <Shell step={id}>{PAGES[id]()}</Shell>;
}

function Shell({ step, children }: { step: StepId; children: ReactNode }) {
  const { data, active, saving, basePath, backend } = useCandidate();
  const glossary = useGlossary();
  const index = STEPS.findIndex((s) => s.id === step);
  const deadline = daysUntil(active?.offer.offer_deadline);
  const analysisScreen = NEEDS_OFFER.includes(step);
  return (
    <div className="min-h-dvh">
      {backend.kind === 'demo' && (
        <div className="bg-slate-800 px-4 py-2 text-center text-xs text-white">
          Demo with a fictional company. Data stays in this browser.{' '}
          <button
            type="button"
            className="underline"
            onClick={() => {
              resetDemo();
              window.location.assign(`${basePath}/welcome`);
            }}
          >
            Reset demo
          </button>
        </div>
      )}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3">
          <span className="font-bold text-accent">Offer Decoder</span>
          {deadline !== null && deadline >= 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900" title={`Offer deadline: ${active?.offer.offer_deadline}`}>
              {deadline === 0 ? 'Deadline today' : `${deadline} day${deadline === 1 ? '' : 's'} to decide`}
            </span>
          )}
          <span className="ml-auto text-xs text-slate-500" aria-live="polite">
            {saving ? 'Saving…' : ''}
          </span>
          <button type="button" className="btn-ghost min-h-[36px] px-2 py-1" onClick={() => glossary.open()}>
            Glossary
          </button>
        </div>
        <div className="mx-auto max-w-2xl px-4 pb-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Step {index + 1} of {STEPS.length}: {STEPS[index].label}
            </span>
            {data.case.shared_at && <span className="text-emerald-700">Shared with your recruiter</span>}
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={index + 1} aria-label="Progress">
            <div className="h-1.5 rounded-full bg-accent transition-all" style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} />
          </div>
          {active && (
            <nav aria-label="Sections" className="-mx-1 mt-2 flex gap-1 overflow-x-auto pb-1">
              {STEPS.slice(3).map((s) => (
                <Link
                  key={s.id}
                  to={`${basePath}/${s.id}${window.location.hash}`}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${s.id === step ? 'bg-accent text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                  aria-current={s.id === step ? 'page' : undefined}
                >
                  {s.label}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        {analysisScreen && <Disclaimer />}
        {children}
      </main>
      <footer className="mx-auto max-w-2xl px-4 pb-10 text-xs text-slate-500">
        <Link to="/methodology" className="underline">
          How we calculate
        </Link>{' '}
        ·{' '}
        <Link to="/privacy" className="underline">
          Privacy
        </Link>
      </footer>
    </div>
  );
}

export function StepNav({ back, next, nextLabel = 'Continue', nextDisabled }: { back?: StepId; next?: StepId; nextLabel?: string; nextDisabled?: boolean }) {
  const { go } = useCandidate();
  return (
    <div className="flex items-center justify-between gap-3 pt-2">
      {back ? (
        <button type="button" className="btn-secondary" onClick={() => go(back)}>
          Back
        </button>
      ) : (
        <span />
      )}
      {next && (
        <button type="button" className="btn-primary" disabled={nextDisabled} onClick={() => go(next)}>
          {nextLabel}
        </button>
      )}
    </div>
  );
}

function LinkProblem({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto max-w-xl p-6">
      <NoIndex />
      <div className="card mt-10 space-y-3">
        <p className="font-bold text-accent">Offer Decoder</p>
        <h1 className="h1">{title}</h1>
        <p className="text-slate-700">{body}</p>
        <Link to="/demo/welcome" className="btn-secondary">
          Try the demo
        </Link>
      </div>
    </div>
  );
}

export function useStepParam(): string | undefined {
  return useParams().step;
}
