import { z } from 'zod';
import { CompanyContextSchema } from './company.ts';

export const EquityTypeSchema = z.enum(['iso', 'nso', 'rsu', 'mix', 'unknown']);
export type EquityType = z.infer<typeof EquityTypeSchema>;

export const ConversionBasisSchema = z.enum(['preferred', '409a', 'stated_other', 'unknown']);
export type ConversionBasis = z.infer<typeof ConversionBasisSchema>;

export const ConfidenceSchema = z.enum(['high', 'medium', 'low', 'missing']);
export type Confidence = z.infer<typeof ConfidenceSchema>;

const money = z.number().finite().nonnegative();

/** Offer payload (spec 5.2). Every field nullable: extraction never guesses. */
export const OfferSchema = z.object({
  role_title: z.string().max(200).nullable().default(null),
  level: z.string().max(100).nullable().default(null),
  location: z.string().max(200).nullable().default(null),
  remote: z.boolean().nullable().default(null),
  base_salary_usd: money.nullable().default(null),
  bonus_target_usd: money.nullable().default(null),
  bonus_target_pct: z.number().finite().min(0).max(5).nullable().default(null),
  sign_on_usd: money.nullable().default(null),
  equity_type: EquityTypeSchema.nullable().default(null),
  shares_granted: money.nullable().default(null),
  equity_stated_usd: money.nullable().default(null),
  equity_conversion_basis: ConversionBasisSchema.nullable().default(null),
  /** Stated as a fraction, e.g. 0.001 for 0.1% */
  ownership_pct_stated: z.number().finite().min(0).max(1).nullable().default(null),
  strike_price_usd: money.nullable().default(null),
  vesting_years: z.number().finite().positive().max(10).nullable().default(null),
  cliff_months: z.number().finite().min(0).max(60).nullable().default(null),
  vesting_schedule_text: z.string().max(1000).nullable().default(null),
  exercise_window_post_termination_days: z.number().finite().nonnegative().max(36500).nullable().default(null),
  early_exercise_allowed: z.boolean().nullable().default(null),
  acceleration_terms: z.string().max(1000).nullable().default(null),
  start_date: z.string().max(20).nullable().default(null),
  offer_deadline: z.string().max(20).nullable().default(null),
  other_benefits_text: z.string().max(2000).nullable().default(null),
});
export type Offer = z.infer<typeof OfferSchema>;
export type OfferField = keyof Offer;
export const OFFER_FIELDS = Object.keys(OfferSchema.shape) as OfferField[];

/** Fields used for the extraction accuracy metric (spec 1.4, M4). */
export const CORE_OFFER_FIELDS: OfferField[] = [
  'base_salary_usd',
  'bonus_target_usd',
  'sign_on_usd',
  'equity_type',
  'shares_granted',
  'equity_stated_usd',
  'strike_price_usd',
  'vesting_years',
  'cliff_months',
  'exercise_window_post_termination_days',
];

export const FieldConfidenceSchema = z.record(z.string(), ConfidenceSchema);
export type FieldConfidence = Partial<Record<OfferField, Confidence>>;

export function emptyOffer(): Offer {
  return OfferSchema.parse({});
}

export const OfferVersionSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  label: z.string().max(100),
  created_at: z.string(),
  offer: OfferSchema,
  field_confidence: FieldConfidenceSchema.default({}),
  source_snippets: z.record(z.string(), z.string().max(500)).default({}),
  /** Company facts the letter itself states (source `offer_letter`). */
  company_facts: CompanyContextSchema.default({}),
});
export type OfferVersion = z.infer<typeof OfferVersionSchema>;
