/**
 * Benchmarks (spec 6.5 market panel, spec 10 anonymisation).
 */
import { benchmarkMinSample, benchmarkRounding } from '../../../config/assumptions.ts';

export interface Percentiles {
  p25: number;
  p50: number;
  p75: number;
}

export interface BenchmarkSummary {
  n: number;
  asOf: string;
  base: Percentiles;
  totalCash: Percentiles;
  equityPct: Percentiles | null;
}

/** Linear-interpolated percentile (same method as Excel PERCENTILE.INC). */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function percentiles(values: number[]): Percentiles {
  const s = [...values].sort((x, y) => x - y);
  return { p25: percentile(s, 0.25), p50: percentile(s, 0.5), p75: percentile(s, 0.75) };
}

export interface BenchmarkRow {
  base_usd: number;
  bonus_usd: number | null;
  equity_pct: number | null;
  period: string;
}

/** Summarise rows for one cell. Returns null (show "Not enough data") if n < 5. */
export function summariseBenchmarks(rows: BenchmarkRow[]): BenchmarkSummary | null {
  if (rows.length < benchmarkMinSample.value) return null;
  const eq = rows.map((r) => r.equity_pct).filter((x): x is number => x != null);
  return {
    n: rows.length,
    asOf: rows.map((r) => r.period).sort().at(-1) ?? '',
    base: percentiles(rows.map((r) => r.base_usd)),
    totalCash: percentiles(rows.map((r) => r.base_usd + (r.bonus_usd ?? 0))),
    equityPct: eq.length >= benchmarkMinSample.value ? percentiles(eq) : null,
  };
}

// ---------------------------------------------------------------------------
// Anonymisation on import

export interface RawPlacement {
  role_family: string;
  level: string;
  location: string;
  stage: string;
  base_usd: number;
  bonus_usd?: number | null;
  equity_pct?: number | null;
  strike_usd?: number | null;
  date: string;
}

export interface AnonymisedPlacement {
  role_family: string;
  level: string;
  location: string;
  stage: string;
  base_usd: number;
  bonus_usd: number | null;
  equity_pct: number | null;
  period: string;
  year: number;
}

export function roundTo(n: number, step = benchmarkRounding.value): number {
  return Math.round(n / step) * step;
}

export function quarterOf(date: string): { period: string; year: number } | null {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getUTCFullYear();
  const q = Math.floor(d.getUTCMonth() / 3) + 1;
  return { period: `${year}-Q${q}`, year };
}

export interface AnonymiseReport {
  rows: AnonymisedPlacement[];
  droppedInvalid: number;
  suppressedCells: { role_family: string; level: string; location: string; n: number }[];
  suppressedRows: number;
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ');

/**
 * Anonymise placements: only whitelisted columns survive (company and candidate
 * names never enter this type), salaries rounded to $5k, dates bucketed by
 * quarter, and cells (role family × level × location) with n < 5 suppressed.
 */
export function anonymisePlacements(raw: RawPlacement[]): AnonymiseReport {
  let droppedInvalid = 0;
  const rows: AnonymisedPlacement[] = [];
  for (const r of raw) {
    const q = quarterOf(r.date);
    if (!q || !Number.isFinite(r.base_usd) || r.base_usd <= 0 || !r.role_family || !r.level || !r.location) {
      droppedInvalid++;
      continue;
    }
    rows.push({
      role_family: norm(r.role_family),
      level: norm(r.level),
      location: norm(r.location),
      stage: norm(r.stage || 'unknown'),
      base_usd: roundTo(r.base_usd),
      bonus_usd: r.bonus_usd != null && Number.isFinite(r.bonus_usd) ? roundTo(r.bonus_usd) : null,
      // Equity % rounded to 0.01 percentage points.
      equity_pct: r.equity_pct != null && Number.isFinite(r.equity_pct) ? Math.round(r.equity_pct * 10000) / 10000 : null,
      period: q.period,
      year: q.year,
    });
  }
  const key = (r: AnonymisedPlacement) => `${r.role_family.toLowerCase()}|${r.level.toLowerCase()}|${r.location.toLowerCase()}`;
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1);
  const suppressedCells: AnonymiseReport['suppressedCells'] = [];
  const seen = new Set<string>();
  const kept: AnonymisedPlacement[] = [];
  for (const r of rows) {
    const n = counts.get(key(r)) ?? 0;
    if (n < benchmarkMinSample.value) {
      if (!seen.has(key(r))) {
        seen.add(key(r));
        suppressedCells.push({ role_family: r.role_family, level: r.level, location: r.location, n });
      }
    } else kept.push(r);
  }
  return { rows: kept, droppedInvalid, suppressedCells, suppressedRows: rows.length - kept.length };
}

/** Column names that suggest identifying data; the admin UI refuses to map them. */
export const IDENTIFYING_COLUMN_RE = /(name|company|client|candidate|email|phone|linkedin|employer|address|id$)/i;
