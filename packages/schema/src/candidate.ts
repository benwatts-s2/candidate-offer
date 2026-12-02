import { z } from 'zod';
import { CompanyContextSchema, StageSchema } from './company.ts';
import { OfferSchema } from './offer.ts';

const frac = z.number().finite().min(0).max(1);

export const RoundSchema = z.object({
  name: z.string().max(60),
  dilution: z.number().finite().min(0).max(0.9),
  poolRefresh: z.number().finite().min(0).max(0.5),
  stepUp: z.number().finite().min(0.1).max(50),
});
export type Round = z.infer<typeof RoundSchema>;

export const ScenarioKeySchema = z.enum(['bear', 'base', 'bull']);
export type ScenarioKey = z.infer<typeof ScenarioKeySchema>;

export const ScenarioInputSchema = z.object({
  /** Absolute exit equity value. Undefined = use the default rule for this scenario. */
  exitValueUsd: z.number().finite().nonnegative().optional(),
  probability: frac,
  years: z.number().finite().min(0).max(30),
});
export type ScenarioInput = z.infer<typeof ScenarioInputSchema>;

/** The candidate's editable assumptions (stored in candidate_state.assumptions). */
export const CandidateAssumptionsSchema = z.object({
  /** Undefined = stage defaults. */
  rounds: z.array(RoundSchema).max(8).optional(),
  scenarios: z
    .object({ bear: ScenarioInputSchema, base: ScenarioInputSchema, bull: ScenarioInputSchema })
    .partial()
    .optional(),
  discountRate: z.number().finite().min(0).max(0.3).optional(),
  exitTaxRate: frac.optional(),
  ordinaryTaxRate: frac.optional(),
  leaveMonth: z.number().int().min(0).max(120).optional(),
  roleFamily: z.string().max(60).optional(),
});
export type CandidateAssumptions = z.infer<typeof CandidateAssumptionsSchema>;

export const BigTechComparisonSchema = z.object({
  id: z.string(),
  kind: z.literal('bigtech'),
  label: z.string().max(100),
  bigtechLevelId: z.string().optional(),
  base: z.number().finite().nonnegative(),
  bonus: z.number().finite().nonnegative(),
  signOn: z.number().finite().nonnegative(),
  initialGrantValue: z.number().finite().nonnegative(),
  /** Fraction of the initial grant vesting in each of years 1..4. */
  vestSchedule: z.array(frac).length(4),
  /** Undefined = default fraction of initial annual grant. */
  refresherAnnual: z.number().finite().nonnegative().optional(),
  stockGrowth: z.number().finite().min(-0.5).max(1).optional(),
});
export type BigTechComparison = z.infer<typeof BigTechComparisonSchema>;

export const StartupComparisonSchema = z.object({
  id: z.string(),
  kind: z.literal('startup'),
  label: z.string().max(100),
  offer: OfferSchema,
  company: CompanyContextSchema.extend({ stage: StageSchema }),
});
export type StartupComparison = z.infer<typeof StartupComparisonSchema>;

export const CashComparisonSchema = z.object({
  id: z.string(),
  kind: z.literal('manual_cash'),
  label: z.string().max(100),
  base: z.number().finite().nonnegative(),
  bonus: z.number().finite().nonnegative(),
  signOn: z.number().finite().nonnegative(),
});
export type CashComparison = z.infer<typeof CashComparisonSchema>;

export const ComparisonSchema = z.discriminatedUnion('kind', [
  BigTechComparisonSchema,
  StartupComparisonSchema,
  CashComparisonSchema,
]);
export type Comparison = z.infer<typeof ComparisonSchema>;

export const CandidateStateSchema = z.object({
  company_overrides: CompanyContextSchema.default({}),
  assumptions: CandidateAssumptionsSchema.default({}),
  comparisons: z.array(ComparisonSchema).max(10).default([]),
});
export type CandidateState = z.infer<typeof CandidateStateSchema>;
