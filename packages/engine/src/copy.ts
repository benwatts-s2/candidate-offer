/**
 * Turns generated (or missing) Claude output into validated placeholder text,
 * falling back to hand-written templates block by block (spec 7.2 step 3).
 * Output still contains {{placeholders}}; callers substitute engine values.
 */
import {
  EXPLANATION_BLOCK_KEYS,
  type ExplanationBlockKey,
  type ExplanationOutput,
  type FallbackVariant,
  MAX_WORDS_PER_BLOCK,
  type NamedValues,
  type NegotiationOutput,
  pickFallback,
  resolveBlock,
  validatePlaceholderText,
} from '@offer/schema';
import fallbackTemplates from '../../../content/fallback-templates.json' with { type: 'json' };
import flagCopy from '../../../content/flags.json' with { type: 'json' };
import type { Flag } from './flags.ts';
import type { Issue } from './issues.ts';

type Origin = 'generated' | 'fallback' | 'none';

interface NegotiationTemplate {
  question?: { text: string; why: string };
  negotiate?: { text: string; rationale: string };
}

const EXPLAIN_FALLBACKS = fallbackTemplates.explanations as Record<ExplanationBlockKey, FallbackVariant[]>;
const NEGOTIATION_FALLBACKS = fallbackTemplates.negotiation as Record<string, NegotiationTemplate>;
const MESSAGE_FALLBACKS = fallbackTemplates.message_to_recruiter as FallbackVariant[];
const FLAG_COPY = flagCopy.flags as Record<string, { title: string; why: string; glossary: string }>;

export const MAX_QUESTIONS = 8;
export const MAX_NEGOTIATE = 5;

export interface ResolvedExplanations {
  blocks: Record<ExplanationBlockKey, { text: string; origin: Origin }>;
  flags: { id: string; text: string; origin: Origin }[];
}

export function flagInfo(id: string): { title: string; why: string; glossary: string } | undefined {
  return FLAG_COPY[id];
}

export function resolveExplanations(
  generated: ExplanationOutput | null,
  values: NamedValues,
  flags: Flag[],
): ResolvedExplanations {
  const blocks = {} as ResolvedExplanations['blocks'];
  for (const key of EXPLANATION_BLOCK_KEYS) {
    blocks[key] = resolveBlock(generated?.blocks?.[key], values, EXPLAIN_FALLBACKS[key], { maxWords: MAX_WORDS_PER_BLOCK });
  }
  const gen = new Map((generated?.flags ?? []).map((f) => [f.id, f.what_this_means]));
  const outFlags = flags.map((f) => {
    const g = gen.get(f.id);
    if (g && validatePlaceholderText(g, values, { maxWords: MAX_WORDS_PER_BLOCK }).ok) {
      return { id: f.id, text: g, origin: 'generated' as const };
    }
    // Fallback: the reviewed static copy. It is static text, so it may name
    // terms with digits (e.g. "$100,000 limit"); it never states offer values.
    return { id: f.id, text: FLAG_COPY[f.id]?.why ?? '', origin: 'fallback' as const };
  });
  return { blocks, flags: outFlags };
}

export interface ResolvedNegotiation {
  questions: { text: string; why: string; issueId: string | null }[];
  negotiate: { text: string; rationale: string; issueId: string | null }[];
  message: string;
  origin: { questions: Origin; negotiate: Origin; message: Origin };
}

function fallbackQuestions(issues: Issue[]) {
  return issues
    .map((i) => ({ issue: i, t: NEGOTIATION_FALLBACKS[i.id]?.question }))
    .filter((x) => x.t)
    .slice(0, MAX_QUESTIONS)
    .map((x) => ({ text: x.t!.text, why: x.t!.why, issueId: x.issue.id as string | null }));
}

function fallbackNegotiate(issues: Issue[]) {
  return issues
    .map((i) => ({ issue: i, t: NEGOTIATION_FALLBACKS[i.id]?.negotiate }))
    .filter((x) => x.t)
    .slice(0, MAX_NEGOTIATE)
    .map((x) => ({ text: x.t!.text, rationale: x.t!.rationale, issueId: x.issue.id as string | null }));
}

export function fallbackMessage(values: NamedValues, questions: { text: string }[]): string {
  const intro = pickFallback(MESSAGE_FALLBACKS, values) ?? '';
  const lines = questions.slice(0, 5).map((q) => `- ${q.text}`);
  return [intro, '', ...lines, '', 'Thanks.'].join('\n').trim();
}

export function resolveNegotiation(generated: NegotiationOutput | null, issues: Issue[], values: NamedValues): ResolvedNegotiation {
  const ok = (s: string) => validatePlaceholderText(s, values, { maxWords: MAX_WORDS_PER_BLOCK }).ok;
  const knownIssue = (id: string | null) => id === null || issues.some((i) => i.id === id);

  let questions = fallbackQuestions(issues);
  let qOrigin: Origin = questions.length ? 'fallback' : 'none';
  if (generated && generated.questions.length > 0 && generated.questions.length <= MAX_QUESTIONS) {
    if (generated.questions.every((q) => ok(q.question) && ok(q.why) && knownIssue(q.issue_id))) {
      questions = generated.questions.map((q) => ({ text: q.question, why: q.why, issueId: q.issue_id }));
      qOrigin = 'generated';
    }
  }

  let negotiate = fallbackNegotiate(issues);
  let nOrigin: Origin = negotiate.length ? 'fallback' : 'none';
  if (generated && generated.negotiate.length <= MAX_NEGOTIATE) {
    if (generated.negotiate.every((n) => ok(n.ask) && ok(n.rationale) && knownIssue(n.issue_id))) {
      negotiate = generated.negotiate.map((n) => ({ text: n.ask, rationale: n.rationale, issueId: n.issue_id }));
      nOrigin = generated.negotiate.length ? 'generated' : nOrigin;
    }
  }

  let message = fallbackMessage(values, questions);
  let mOrigin: Origin = 'fallback';
  if (generated?.message_to_recruiter && validatePlaceholderText(generated.message_to_recruiter, values, { maxWords: 250 }).ok) {
    message = generated.message_to_recruiter;
    mOrigin = 'generated';
  }
  return { questions, negotiate, message, origin: { questions: qOrigin, negotiate: nOrigin, message: mOrigin } };
}
