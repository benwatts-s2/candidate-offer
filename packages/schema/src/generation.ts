import { z } from 'zod';
import { ConfidenceSchema, OFFER_FIELDS, OfferSchema, type OfferField } from './offer.ts';

// ---------------------------------------------------------------------------
// Extraction (spec 7.1)

const fieldExtraction = <T extends z.ZodTypeAny>(value: T) =>
  z.object({
    value: value.nullable(),
    confidence: ConfidenceSchema,
    source_snippet: z.string().max(500).nullable(),
  });

/** Build the Zod extraction schema from the offer schema so the two never drift. */
const extractionShape = Object.fromEntries(
  OFFER_FIELDS.map((f) => {
    const inner = (OfferSchema.shape[f] as z.ZodDefault<z.ZodNullable<z.ZodTypeAny>>)._def.innerType._def.innerType;
    return [f, fieldExtraction(inner)];
  }),
) as Record<OfferField, ReturnType<typeof fieldExtraction>>;

export const ExtractionSchema = z.object({
  fields: z.object(extractionShape),
  /** Company facts the letter states outright (rare). Never inferred. */
  company_facts: z.object({
    fully_diluted_shares: z.number().nonnegative().nullable(),
    preferred_price_per_share: z.number().nonnegative().nullable(),
    latest_409a_per_share: z.number().nonnegative().nullable(),
    company_name: z.string().max(200).nullable(),
  }),
  document_kind: z.enum(['offer_letter', 'not_an_offer', 'unreadable']),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

/** JSON-schema type for each offer field, used for Claude structured outputs. */
const OFFER_FIELD_JSON_TYPES: Record<OfferField, Record<string, unknown>> = {
  role_title: { type: ['string', 'null'] },
  level: { type: ['string', 'null'] },
  location: { type: ['string', 'null'] },
  remote: { type: ['boolean', 'null'] },
  base_salary_usd: { type: ['number', 'null'] },
  bonus_target_usd: { type: ['number', 'null'] },
  bonus_target_pct: { type: ['number', 'null'] },
  sign_on_usd: { type: ['number', 'null'] },
  equity_type: { type: ['string', 'null'], enum: ['iso', 'nso', 'rsu', 'mix', 'unknown', null] },
  shares_granted: { type: ['number', 'null'] },
  equity_stated_usd: { type: ['number', 'null'] },
  equity_conversion_basis: { type: ['string', 'null'], enum: ['preferred', '409a', 'stated_other', 'unknown', null] },
  ownership_pct_stated: { type: ['number', 'null'] },
  strike_price_usd: { type: ['number', 'null'] },
  vesting_years: { type: ['number', 'null'] },
  cliff_months: { type: ['number', 'null'] },
  vesting_schedule_text: { type: ['string', 'null'] },
  exercise_window_post_termination_days: { type: ['number', 'null'] },
  early_exercise_allowed: { type: ['boolean', 'null'] },
  acceleration_terms: { type: ['string', 'null'] },
  start_date: { type: ['string', 'null'] },
  offer_deadline: { type: ['string', 'null'] },
  other_benefits_text: { type: ['string', 'null'] },
};

const strictObject = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const EXTRACTION_JSON_SCHEMA = strictObject({
  fields: strictObject(
    Object.fromEntries(
      OFFER_FIELDS.map((f) => [
        f,
        strictObject({
          value: OFFER_FIELD_JSON_TYPES[f],
          confidence: { type: 'string', enum: ['high', 'medium', 'low', 'missing'] },
          source_snippet: { type: ['string', 'null'] },
        }),
      ]),
    ),
  ),
  company_facts: strictObject({
    fully_diluted_shares: { type: ['number', 'null'] },
    preferred_price_per_share: { type: ['number', 'null'] },
    latest_409a_per_share: { type: ['number', 'null'] },
    company_name: { type: ['string', 'null'] },
  }),
  document_kind: { type: 'string', enum: ['offer_letter', 'not_an_offer', 'unreadable'] },
});

// ---------------------------------------------------------------------------
// Explanations (spec 7.3)

export const EXPLANATION_BLOCK_KEYS = [
  'offer_summary',
  'scenario_bear',
  'scenario_base',
  'scenario_bull',
  'leave_early',
  'comparison_takeaway',
] as const;
export type ExplanationBlockKey = (typeof EXPLANATION_BLOCK_KEYS)[number];

export const ExplanationOutputSchema = z.object({
  blocks: z.object(
    Object.fromEntries(EXPLANATION_BLOCK_KEYS.map((k) => [k, z.string().max(2000)])) as Record<
      ExplanationBlockKey,
      z.ZodString
    >,
  ),
  flags: z.array(z.object({ id: z.string(), what_this_means: z.string().max(1500) })).max(20),
});
export type ExplanationOutput = z.infer<typeof ExplanationOutputSchema>;

export const EXPLANATION_JSON_SCHEMA = strictObject({
  blocks: strictObject(Object.fromEntries(EXPLANATION_BLOCK_KEYS.map((k) => [k, { type: 'string' }]))),
  flags: {
    type: 'array',
    items: strictObject({ id: { type: 'string' }, what_this_means: { type: 'string' } }),
  },
});

// ---------------------------------------------------------------------------
// Negotiation (spec 6.11)

export const NegotiationOutputSchema = z.object({
  questions: z
    .array(z.object({ question: z.string().max(600), why: z.string().max(800), issue_id: z.string().nullable() }))
    .max(8),
  negotiate: z
    .array(z.object({ ask: z.string().max(600), rationale: z.string().max(1000), issue_id: z.string().nullable() }))
    .max(5),
  message_to_recruiter: z.string().max(3000),
});
export type NegotiationOutput = z.infer<typeof NegotiationOutputSchema>;

export const NEGOTIATION_JSON_SCHEMA = strictObject({
  questions: {
    type: 'array',
    items: strictObject({ question: { type: 'string' }, why: { type: 'string' }, issue_id: { type: ['string', 'null'] } }),
  },
  negotiate: {
    type: 'array',
    items: strictObject({ ask: { type: 'string' }, rationale: { type: 'string' }, issue_id: { type: ['string', 'null'] } }),
  },
  message_to_recruiter: { type: 'string' },
});

/** Per-block word limits. */
export const MAX_WORDS_PER_BLOCK = 120;

/**
 * Turn raw model output into a valid Extraction. Fields whose value fails the
 * offer schema (e.g. a negative salary) become null with confidence `missing`
 * rather than failing the whole extraction. Returns null if the overall shape
 * is wrong (caller retries once, then falls back to the manual form).
 */
export function sanitizeExtraction(raw: unknown): Extraction | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const fieldsIn = (r.fields ?? {}) as Record<string, unknown>;
  const fields: Record<string, unknown> = {};
  for (const f of OFFER_FIELDS) {
    const inner = (OfferSchema.shape[f] as z.ZodDefault<z.ZodNullable<z.ZodTypeAny>>)._def.innerType;
    const entry = (fieldsIn[f] ?? {}) as Record<string, unknown>;
    const parsed = inner.safeParse(entry.value ?? null);
    const conf = ConfidenceSchema.safeParse(entry.confidence);
    const value = parsed.success ? parsed.data : null;
    const snippet = typeof entry.source_snippet === 'string' ? entry.source_snippet.slice(0, 500) : null;
    fields[f] = {
      value,
      confidence: value === null ? 'missing' : conf.success && conf.data !== 'missing' ? conf.data : 'low',
      source_snippet: value === null ? null : snippet,
    };
  }
  const cfIn = (r.company_facts ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  const candidate = {
    fields,
    company_facts: {
      fully_diluted_shares: num(cfIn.fully_diluted_shares),
      preferred_price_per_share: num(cfIn.preferred_price_per_share),
      latest_409a_per_share: num(cfIn.latest_409a_per_share),
      company_name: typeof cfIn.company_name === 'string' ? cfIn.company_name.slice(0, 200) : null,
    },
    document_kind: r.document_kind,
  };
  const out = ExtractionSchema.safeParse(candidate);
  return out.success ? out.data : null;
}
