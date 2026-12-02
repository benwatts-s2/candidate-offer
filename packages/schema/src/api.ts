/**
 * Request/response contracts between the web app and the edge functions.
 */
import { z } from 'zod';
import { CandidateStateSchema } from './candidate.ts';
import { CompanyContextSchema, CompanyRequestPayloadSchema, type CompanyContext, type CompanySources } from './company.ts';
import { FieldConfidenceSchema, OfferSchema, type OfferVersion } from './offer.ts';

export const CASE_STATUSES = ['created', 'opened', 'offer_added', 'scenarios_viewed', 'shared'] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const OUTCOMES = ['pending', 'accepted', 'declined', 'withdrawn'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Analytics events (spec 14). Never carry offer values. */
export const EVENT_TYPES = [
  'link_opened',
  'upload_started',
  'extraction_succeeded',
  'extraction_failed',
  'manual_form_used',
  'fields_corrected_count',
  'scenarios_viewed',
  'assumption_changed',
  'leave_cost_viewed',
  'compare_viewed',
  'version_added',
  'negotiation_viewed',
  'share_clicked',
  'share_completed',
  'data_deleted',
  'company_request_sent',
  'company_request_submitted',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Event metadata is restricted to non-numeric-value keys. */
export const EventMetaSchema = z
  .object({
    slider: z.string().max(60).optional(),
    kind: z.string().max(30).optional(),
    count: z.number().int().min(0).max(100).optional(),
    reason: z.string().max(60).optional(),
  })
  .strict();

export const EventRequestSchema = z.object({ type: z.enum(EVENT_TYPES), meta: EventMetaSchema.default({}) });

export interface BigTechLevel {
  id: string;
  company: string;
  level: string;
  location: string;
  base_min: number;
  base_max: number;
  stock_min: number;
  stock_max: number;
  vest_schedule: number[];
  refresher_typical: number | null;
  bonus_pct: number | null;
  source: string;
  as_of: string;
}

export interface CaseForCandidate {
  id: string;
  role_title: string | null;
  level: string | null;
  location: string | null;
  status: CaseStatus;
  recruiter: { name: string; photo_url: string | null };
  /** Company context split into layers by source. Recruiter notes are never included. */
  company: { recruiter: CompanyContext; company: CompanyContext; sources: CompanySources };
  shared_at: string | null;
}

export interface CandidateLoadResponse {
  case: CaseForCandidate;
  state: z.infer<typeof CandidateStateSchema>;
  versions: OfferVersion[];
  bigtech: BigTechLevel[];
}

export const CaseAccessRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('load') }),
  z.object({ action: z.literal('mark'), status: z.enum(['opened', 'offer_added', 'scenarios_viewed']) }),
  z.object({ action: z.literal('save_state'), state: CandidateStateSchema }),
  z.object({
    action: z.literal('save_version'),
    version: z.object({
      id: z.string().uuid().optional(),
      label: z.string().min(1).max(100),
      offer: OfferSchema,
      field_confidence: FieldConfidenceSchema.default({}),
      source_snippets: z.record(z.string(), z.string().max(500)).default({}),
      company_facts: CompanyContextSchema.default({}),
    }),
  }),
  z.object({ action: z.literal('delete_version'), id: z.string().uuid() }),
  z.object({
    action: z.literal('upload_url'),
    mime: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/heic', 'text/plain']),
    size: z.number().int().positive().max(10 * 1024 * 1024),
  }),
  z.object({ action: z.literal('event') }).merge(EventRequestSchema),
  z.object({
    action: z.literal('benchmark'),
    role_family: z.string().max(60),
    level: z.string().max(60),
    location: z.string().max(100),
  }),
]);
export type CaseAccessRequest = z.infer<typeof CaseAccessRequestSchema>;

export const ExtractRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('file'), path: z.string().max(300), mime: z.string().max(50) }),
  z.object({ kind: z.literal('text'), text: z.string().min(20).max(60_000) }),
]);
export type ExtractRequest = z.infer<typeof ExtractRequestSchema>;

export const GenerateRequestSchema = z.object({
  comparison_id: z.string().max(100).nullable().default(null),
});

export const ShareModeSchema = z.enum(['summary', 'summary_assumptions']);
export type ShareMode = z.infer<typeof ShareModeSchema>;

export const ShareRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('preview'), mode: ShareModeSchema, note: z.string().max(3000).default('') }),
  z.object({ action: z.literal('confirm'), mode: ShareModeSchema, note: z.string().max(3000).default(''), hash: z.string().length(64) }),
  z.object({ action: z.literal('withdraw') }),
]);

export const CompanyAccessRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('load') }),
  z.object({ action: z.literal('save'), payload: CompanyRequestPayloadSchema }),
  z.object({ action: z.literal('submit'), payload: CompanyRequestPayloadSchema }),
]);

export interface CompanyLoadResponse {
  company_name: string | null;
  role_title: string | null;
  recruiter_name: string;
  status: 'open' | 'submitted';
  payload: z.infer<typeof CompanyRequestPayloadSchema>;
}

export { CompanyContextSchema };
