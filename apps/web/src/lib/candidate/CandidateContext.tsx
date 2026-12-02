import {
  type Analysis,
  type ComparisonResult,
  analyse,
  buildNamedValues,
  runComparison,
} from '@offer/engine';
import type {
  CandidateLoadResponse,
  CandidateState,
  CompanyLayers,
  EventType,
  NamedValues,
  OfferVersion,
} from '@offer/schema';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { CandidateBackend, VersionInput } from './backend.ts';

export const STEPS = [
  { id: 'welcome', label: 'Welcome' },
  { id: 'offer', label: 'Add offer' },
  { id: 'confirm', label: 'Confirm' },
  { id: 'glance', label: 'At a glance' },
  { id: 'scenarios', label: 'Scenarios' },
  { id: 'leave', label: 'If you leave' },
  { id: 'compare', label: 'Compare' },
  { id: 'questions', label: 'Questions' },
  { id: 'versions', label: 'Versions' },
  { id: 'share', label: 'Share or delete' },
] as const;
export type StepId = (typeof STEPS)[number]['id'];

interface Ctx {
  backend: CandidateBackend;
  basePath: string;
  data: CandidateLoadResponse;
  state: CandidateState;
  setState: (updater: (s: CandidateState) => CandidateState) => void;
  versions: OfferVersion[];
  active: OfferVersion | null;
  saveVersion: (v: VersionInput) => Promise<OfferVersion>;
  deleteVersion: (id: string) => Promise<void>;
  layers: CompanyLayers;
  analysis: Analysis | null;
  comparisons: { id: string; result: ComparisonResult }[];
  values: NamedValues;
  saving: boolean;
  track: (type: EventType, meta?: Parameters<CandidateBackend['track']>[1]) => void;
  go: (step: StepId) => void;
  markShared: (at: string | null) => void;
  flush: () => Promise<void>;
}

const CandidateCtx = createContext<Ctx | null>(null);

export function useCandidate(): Ctx {
  const c = useContext(CandidateCtx);
  if (!c) throw new Error('useCandidate outside provider');
  return c;
}

export function CandidateProvider({
  backend,
  basePath,
  initial,
  children,
}: {
  backend: CandidateBackend;
  basePath: string;
  initial: CandidateLoadResponse;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [data, setData] = useState(initial);
  const [state, setLocalState] = useState<CandidateState>(initial.state);
  const [versions, setVersions] = useState<OfferVersion[]>(initial.versions);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<CandidateState | null>(null);

  const flush = useCallback(async () => {
    if (!pending.current) return;
    const s = pending.current;
    pending.current = null;
    setSaving(true);
    try {
      await backend.saveState(s);
    } finally {
      setSaving(false);
    }
  }, [backend]);

  const setState = useCallback(
    (updater: (s: CandidateState) => CandidateState) => {
      setLocalState((prev) => {
        const next = updater(prev);
        pending.current = next;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), 700);
        return next;
      });
    },
    [flush],
  );

  // Save anything pending when the tab is hidden or closed.
  useEffect(() => {
    const onHide = () => void flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, [flush]);

  const active = versions.at(-1) ?? null;

  const layers: CompanyLayers = useMemo(
    () => ({
      candidate: state.company_overrides,
      company: data.case.company.company,
      offer_letter: active?.company_facts ?? {},
      recruiter: data.case.company.recruiter,
    }),
    [state.company_overrides, data.case.company, active],
  );

  const analysis = useMemo(
    () => (active ? analyse({ offer: active.offer, company: layers, assumptions: state.assumptions }) : null),
    [active, layers, state.assumptions],
  );

  const comparisons = useMemo(
    () => (analysis ? state.comparisons.map((c) => ({ id: c.id, result: runComparison(analysis, c, state.assumptions) })) : []),
    [analysis, state.comparisons, state.assumptions],
  );

  const values = useMemo(
    () =>
      analysis
        ? buildNamedValues(analysis, { comparison: comparisons[0]?.result ?? null, recruiterName: data.case.recruiter.name.split(' ')[0] })
        : {},
    [analysis, comparisons, data.case.recruiter.name],
  );

  const saveVersion = useCallback(
    async (v: VersionInput) => {
      await flush();
      const saved = await backend.saveVersion(v);
      setVersions((prev) => {
        const i = prev.findIndex((x) => x.id === saved.id);
        return i >= 0 ? prev.map((x) => (x.id === saved.id ? saved : x)) : [...prev, saved];
      });
      return saved;
    },
    [backend, flush],
  );

  const deleteVersion = useCallback(
    async (id: string) => {
      await backend.deleteVersion(id);
      setVersions((prev) => prev.filter((v) => v.id !== id));
    },
    [backend],
  );

  const go = useCallback(
    (step: StepId) => {
      void flush();
      navigate({ pathname: `${basePath}/${step}`, hash: location.hash });
      window.scrollTo({ top: 0 });
    },
    [basePath, flush, location.hash, navigate],
  );

  const markShared = useCallback((at: string | null) => setData((d) => ({ ...d, case: { ...d.case, shared_at: at } })), []);

  const value: Ctx = {
    backend,
    basePath,
    data,
    state,
    setState,
    versions,
    active,
    saveVersion,
    deleteVersion,
    layers,
    analysis,
    comparisons,
    values,
    saving,
    track: backend.track,
    go,
    markShared,
    flush,
  };
  return <CandidateCtx.Provider value={value}>{children}</CandidateCtx.Provider>;
}
