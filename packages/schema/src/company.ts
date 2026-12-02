import { z } from 'zod';

export const StageSchema = z.enum(['seed', 'series_a', 'series_b', 'series_c', 'later']);
export type Stage = z.infer<typeof StageSchema>;

/** Where a value came from. Precedence: candidate > company > offer_letter > recruiter > default. */
export const SourceSchema = z.enum(['recruiter', 'company', 'offer_letter', 'candidate', 'default']);
export type Source = z.infer<typeof SourceSchema>;

export const SOURCE_PRECEDENCE: Source[] = ['candidate', 'company', 'offer_letter', 'recruiter', 'default'];

export const SOURCE_LABELS: Record<Source, string> = {
  company: 'Provided by the company',
  recruiter: 'Provided by your recruiter',
  offer_letter: 'From your offer letter',
  candidate: 'Your assumption',
  default: 'Default assumption',
};

const nonNegative = z.number().finite().nonnegative();
const pct = z.number().finite().min(0).max(1);

/** Company context values (spec 5.1). All optional except where the recruiter form requires them. */
export const CompanyContextSchema = z.object({
  company_name: z.string().max(200).optional(),
  stage: StageSchema.optional(),
  last_round_date: z.string().max(20).optional(),
  last_round_size_usd: nonNegative.optional(),
  post_money_valuation_usd: nonNegative.optional(),
  total_raised_usd: nonNegative.optional(),
  fully_diluted_shares: nonNegative.optional(),
  investor_ownership_pct: pct.optional(),
  latest_409a_per_share: nonNegative.optional(),
  preferred_price_per_share: nonNegative.optional(),
  runway_months: nonNegative.optional(),
});
export type CompanyContext = z.infer<typeof CompanyContextSchema>;
export type CompanyField = keyof CompanyContext;

export const COMPANY_FIELDS = Object.keys(CompanyContextSchema.shape) as CompanyField[];

/** Fields a company contact may supply through the info-request link (spec 6.8). */
export const COMPANY_REQUEST_FIELDS = [
  'fully_diluted_shares',
  'latest_409a_per_share',
  'preferred_price_per_share',
  'total_raised_usd',
  'investor_ownership_pct',
  'post_money_valuation_usd',
] as const satisfies readonly CompanyField[];

export const CompanyRequestPayloadSchema = CompanyContextSchema.pick({
  fully_diluted_shares: true,
  latest_409a_per_share: true,
  preferred_price_per_share: true,
  total_raised_usd: true,
  investor_ownership_pct: true,
  post_money_valuation_usd: true,
}).extend({ notes: z.string().max(2000).optional() });
export type CompanyRequestPayload = z.infer<typeof CompanyRequestPayloadSchema>;

/** Recruiter-entered company record stored on `cases.company`. `notes` is recruiter-only. */
export const RecruiterCompanySchema = CompanyContextSchema.extend({
  notes: z.string().max(5000).optional(),
});
export type RecruiterCompany = z.infer<typeof RecruiterCompanySchema>;

export const CompanySourcesSchema = z.record(z.string(), SourceSchema);
export type CompanySources = Partial<Record<CompanyField, Source>>;

/**
 * The layers the engine merges. Each layer is partial; `resolveCompany` in the
 * engine picks the highest-precedence defined value for each field.
 */
export interface CompanyLayers {
  candidate?: CompanyContext;
  company?: CompanyContext;
  offer_letter?: CompanyContext;
  recruiter?: CompanyContext;
}
