/**
 * explain-results (spec 7.3). Claude explains engine results in plain English
 * using {{placeholders}} only. Code validates and falls back per block.
 */
import { resolveExplanations } from '@offer/engine';
import {
  describeForModel,
  EXPLANATION_BLOCK_KEYS,
  EXPLANATION_JSON_SCHEMA,
  ExplanationOutputSchema,
  GenerateRequestSchema,
  MAX_WORDS_PER_BLOCK,
  validatePlaceholderText,
  type ExplanationOutput,
} from '@offer/schema';
import { analyseCase } from '../_shared/analysis.ts';
import { requireCase } from '../_shared/case.ts';
import { callStructured } from '../_shared/claude.ts';
import { HttpError, json, readJson, serve } from '../_shared/http.ts';
import { checkLimit, recordUsage } from '../_shared/limits.ts';

const SYSTEM = `You explain a start-up job offer to a candidate in calm, plain English. You are on the candidate's side but balanced and factual. Never alarmist. Never advise accepting or declining.

Hard rules:
- NEVER write a number, digit, numeral, percentage, currency amount or number word (such as "two", "ten", "million", "percent", "double"). Every quantity must be a {{placeholder}} from the dictionary provided, written exactly as {{key}}.
- Use only keys that appear in the dictionary. If a value you want is not in the dictionary, describe it qualitatively without a number.
- You may name the terms "409A" and "83(b)".
- Each block is at most ${MAX_WORDS_PER_BLOCK} words, for a smart reader who is not an equity expert. Explain jargon briefly the first time (e.g. "the price you'd pay to buy each share (strike price)").
- Say "estimate" where values rest on assumptions. Expected value is "not a forecast".
- If a block does not apply (for example, no comparison has been added), return an empty string for it.
- Not financial, tax or legal advice; for tax points suggest asking a tax adviser.

Blocks:
- offer_summary: three or four sentences on what was actually offered.
- scenario_bear, scenario_base, scenario_bull: one paragraph each on what happens in that scenario.
- leave_early: what it would cost to keep equity if they leave at the chosen month.
- comparison_takeaway: the main takeaway from the comparison, including the break-even exit if available.
- flags: for each flag id provided, "what this means" for this candidate.`;

serve(async (req) => {
  const c = await requireCase(req);
  const parsed = GenerateRequestSchema.safeParse(await readJson(req, 5_000));
  if (!parsed.success) throw new HttpError(400, 'invalid_request');
  await checkLimit(c.id, 'generations');

  const { a, values, facts } = await analyseCase(c, parsed.data.comparison_id);
  const prompt = JSON.stringify({
    named_values: describeForModel(values),
    facts,
    flag_ids: a.flags.map((f) => f.id),
  });

  // Retry once if any block fails validation, then fall back per block.
  let generated: ExplanationOutput | null = null;
  let tokens = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await callStructured({
      system: SYSTEM,
      content: [{ type: 'text', text: `Here is the engine output as named values (descriptions only) and facts:\n${prompt}` }],
      schema: EXPLANATION_JSON_SCHEMA,
      effort: 'low',
      maxTokens: 8000,
    });
    tokens += r.tokens;
    const out = ExplanationOutputSchema.safeParse(r.json);
    if (!out.success) continue;
    generated = out.data;
    const allValid = EXPLANATION_BLOCK_KEYS.every(
      (k) => !out.data.blocks[k] || validatePlaceholderText(out.data.blocks[k], values, { maxWords: MAX_WORDS_PER_BLOCK }).ok,
    );
    if (allValid || r.stop === 'refusal') break;
  }
  await recordUsage(c.id, 'generations', tokens);

  const resolved = resolveExplanations(generated, values, a.flags);
  // Text still holds {{placeholders}}; the browser substitutes engine values.
  return json(resolved);
});
