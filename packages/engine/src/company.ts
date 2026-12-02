import type { CompanyContext, CompanyField, CompanyLayers, Source, Stage } from '@offer/schema';
import { COMPANY_FIELDS, SOURCE_PRECEDENCE } from '@offer/schema';
import { stageDefaults } from '../../../config/assumptions.ts';

export interface Resolved<T> {
  value: T | undefined;
  source: Source | undefined;
}

export type ResolvedCompany = { [K in CompanyField]: Resolved<NonNullable<CompanyContext[K]>> };

/**
 * Merge company layers by precedence: candidate > company > offer_letter >
 * recruiter > default (spec 5.1). Stage-based defaults fill gaps for
 * investor ownership only; everything else stays undefined if nobody supplied it.
 */
export function resolveCompany(layers: CompanyLayers): ResolvedCompany {
  const out = {} as Record<CompanyField, Resolved<unknown>>;
  for (const field of COMPANY_FIELDS) {
    out[field] = { value: undefined, source: undefined };
    for (const src of SOURCE_PRECEDENCE) {
      if (src === 'default') continue;
      const layer = layers[src as Exclude<Source, 'default'>];
      const v = layer?.[field];
      if (v !== undefined && v !== null && v !== '') {
        out[field] = { value: v, source: src };
        break;
      }
    }
  }
  const stage = out.stage.value as Stage | undefined;
  if (out.investor_ownership_pct.value === undefined && stage) {
    out.investor_ownership_pct = {
      value: stageDefaults.value[stage].investorOwnershipToday,
      source: 'default',
    };
  }
  return out as ResolvedCompany;
}

/** Flatten a resolved company back to plain values. */
export function companyValues(r: ResolvedCompany): CompanyContext {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) if (v.value !== undefined) out[k] = v.value;
  return out as CompanyContext;
}
