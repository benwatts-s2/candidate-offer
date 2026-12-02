/**
 * generate-negotiation (spec 6.11 / 7.4). The rules engine decides the issues;
 * Claude only words them, with {{placeholders}} for every number.
 */
import { MAX_NEGOTIATE, MAX_QUESTIONS, resolveNegotiation } from '@offer/engine';
import {
  describeForModel,
  GenerateRequestSchema,
  NEGOTIATION_JSON_SCHEMA,
  NegotiationOutputSchema,
  validatePlaceholderText,
  type NegotiationOutput,
} from '@offer/schema';
import { analyseCase } from '../_shared/analysis.ts';
import { requireCase } from '../_shared/case.ts';
import { callStructured } from '../_shared/claude.ts';
import { HttpError, json, readJson, serve } from '../_shared/http.ts';
import { checkLimit, recordUsage } from '../_shared/limits.ts';

const SYSTEM = `You help a candidate prepare questions and negotiation points for a US start-up job offer. You receive a list of issues found by a rules engine, with severity, plus named values. Tone: balanced and factual. Never say they are being ripped off. Prefer "ask" over "demand". Never advise accepting or declining.

Hard rules:
- NEVER write a number, digit, percentage, currency amount or number word. Every quantity must be a {{placeholder}} from the dictionary, exactly as {{key}}. Only use keys that exist. You may name "409A" and "83(b)".
- questions: at most ${MAX_QUESTIONS}, highest severity first, each tied to an issue_id from the list (or null for a general question). Each has a one-sentence "why".
- negotiate: at most ${MAX_NEGOTIATE} things the candidate can reasonably negotiate, only for issues of kind "negotiate" or "both", each with a short rationale.
- message_to_recruiter: a short, friendly, editable message (under 150 words) from the candidate to their recruiter listing the most important questions. You may address the recruiter with {{recruiter_name}} if it exists. Do not reveal private numbers unless needed for a question.
- Each item at most 60 words.`;

serve(async (req) => {
  const c = await requireCase(req);
  const parsed = GenerateRequestSchema.safeParse(await readJson(req, 5_000));
  if (!parsed.success) throw new HttpError(400, 'invalid_request');
  await checkLimit(c.id, 'generations');

  const { values, facts, issues } = await analyseCase(c, parsed.data.comparison_id);
  const prompt = JSON.stringify({ issues, named_values: describeForModel(values), facts });
  const ok = (s: string) => validatePlaceholderText(s, values, { maxWords: 250 }).ok;

  let generated: NegotiationOutput | null = null;
  let tokens = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await callStructured({
      system: SYSTEM,
      content: [{ type: 'text', text: `Issues and named values:\n${prompt}` }],
      schema: NEGOTIATION_JSON_SCHEMA,
      effort: 'low',
      maxTokens: 8000,
    });
    tokens += r.tokens;
    const out = NegotiationOutputSchema.safeParse(r.json);
    if (!out.success) continue;
    generated = out.data;
    const valid =
      out.data.questions.every((q) => ok(q.question) && ok(q.why)) &&
      out.data.negotiate.every((n) => ok(n.ask) && ok(n.rationale)) &&
      ok(out.data.message_to_recruiter);
    if (valid || r.stop === 'refusal') break;
  }
  await recordUsage(c.id, 'generations', tokens);

  return json({ ...resolveNegotiation(generated, issues, values), issues });
});
