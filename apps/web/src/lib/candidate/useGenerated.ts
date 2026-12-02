/**
 * Plain-English explanations and negotiation text.
 *
 * The reviewed fallback copy renders instantly from the local engine. The
 * Claude-written version is fetched once per qualitative situation (facts,
 * flags, issues), not on every slider move, because its {{placeholders}} pick
 * up the live numbers anyway. Both are re-validated here against the current
 * dictionary before display.
 */
import {
  buildFacts,
  computeIssues,
  resolveExplanations,
  resolveNegotiation,
  type ResolvedExplanations,
  type ResolvedNegotiation,
} from '@offer/engine';
import { EXPLANATION_BLOCK_KEYS, type ExplanationOutput, type NegotiationOutput } from '@offer/schema';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useCandidate } from './CandidateContext.tsx';

export function useExplanations(): { data: ResolvedExplanations | null; aiLoading: boolean; ai: boolean } {
  const { analysis, comparisons, values, backend } = useCandidate();
  const facts = useMemo(() => (analysis ? buildFacts(analysis, comparisons[0]?.result ?? null) : null), [analysis, comparisons]);
  const local = useMemo(() => (analysis ? resolveExplanations(null, values, analysis.flags) : null), [analysis, values]);

  const q = useQuery({
    queryKey: ['explain', backend.kind, JSON.stringify(facts), Object.keys(values).sort().join(','), comparisons[0]?.id ?? null],
    queryFn: () => backend.explain(comparisons[0]?.id ?? null),
    enabled: Boolean(analysis) && backend.kind === 'live',
    staleTime: Infinity,
    retry: false,
  });

  const data = useMemo(() => {
    if (!analysis || !local) return null;
    if (!q.data) return local;
    const asOutput: ExplanationOutput = {
      blocks: Object.fromEntries(EXPLANATION_BLOCK_KEYS.map((k) => [k, q.data.blocks[k]?.text ?? ''])) as ExplanationOutput['blocks'],
      flags: q.data.flags.filter((f) => f.origin === 'generated').map((f) => ({ id: f.id, what_this_means: f.text })),
    };
    return resolveExplanations(asOutput, values, analysis.flags);
  }, [analysis, local, q.data, values]);

  return { data, aiLoading: q.isFetching, ai: Boolean(q.data) };
}

export function useNegotiation(benchmark: NonNullable<Parameters<typeof computeIssues>[2]>['benchmark']): {
  data: ResolvedNegotiation | null;
  issues: ReturnType<typeof computeIssues>;
  aiLoading: boolean;
  ai: boolean;
} {
  const { analysis, comparisons, values, backend, active } = useCandidate();
  const largestGap = comparisons.length ? Math.max(...comparisons.map((c) => c.result.gap)) : null;
  const issues = useMemo(
    () => (analysis && active ? computeIssues(active.offer, analysis, { benchmark, largestGap }) : []),
    [analysis, active, benchmark, largestGap],
  );
  const local = useMemo(() => (analysis ? resolveNegotiation(null, issues, values) : null), [analysis, issues, values]);
  const q = useQuery({
    queryKey: ['negotiate', backend.kind, issues.map((i) => `${i.id}:${i.severity}`).join(','), comparisons[0]?.id ?? null],
    queryFn: () => backend.negotiate(comparisons[0]?.id ?? null),
    enabled: Boolean(analysis) && backend.kind === 'live',
    staleTime: Infinity,
    retry: false,
  });
  const data = useMemo(() => {
    if (!local) return null;
    if (!q.data) return local;
    const asOutput: NegotiationOutput = {
      questions: q.data.origin.questions === 'generated' ? q.data.questions.map((x) => ({ question: x.text, why: x.why, issue_id: x.issueId })) : [],
      negotiate: q.data.origin.negotiate === 'generated' ? q.data.negotiate.map((x) => ({ ask: x.text, rationale: x.rationale, issue_id: x.issueId })) : [],
      message_to_recruiter: q.data.origin.message === 'generated' ? q.data.message : '',
    };
    return resolveNegotiation(asOutput, issues, values);
  }, [local, q.data, issues, values]);
  return { data, issues, aiLoading: q.isFetching, ai: Boolean(q.data) };
}
