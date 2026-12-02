export { formatCurrency, formatCurrencyCompact, formatPercent, formatValue, substitutePlaceholders } from '@offer/schema';

export function formatShares(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export function formatDate(d: string | null | undefined): string {
  if (!d) return '–';
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? d : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function daysUntil(d: string | null | undefined): number | null {
  if (!d) return null;
  const t = new Date(d).getTime();
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / 86_400_000);
}

export function uid(): string {
  return crypto.randomUUID();
}
