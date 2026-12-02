/**
 * Placeholder system (spec 7.2).
 *
 * Claude never writes numbers. It receives a dictionary of named values (with
 * descriptions, not formatted numbers) and writes text containing `{{key}}`
 * placeholders. Code validates the text and substitutes formatted values from
 * the deterministic engine. Invented figures are impossible, not just detectable.
 */

export type ValueFormat =
  | 'currency'
  | 'currency_compact'
  | 'percent'
  | 'percent_precise'
  | 'multiple'
  | 'years'
  | 'months'
  | 'days'
  | 'count'
  | 'text';

export interface NamedValue {
  value: number | string;
  format: ValueFormat;
  description: string;
}

export type NamedValues = Record<string, NamedValue>;

const PLACEHOLDER_RE = /\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g;

/**
 * Words that express a quantity. Blocking these stops the model smuggling
 * numbers through as words ("about two million dollars"). Deliberately short:
 * common words like "one" or "half" have too many non-numeric uses.
 */
const NUMBER_WORDS_RE =
  /\b(hundred|thousand|million|billion|trillion|percent|percentage points?|dozen|twice|thrice|double|triple|quadruple|tenfold)\b/i;

/** Two-digit-to-twenty number words. "ten" etc. are almost always numeric in this context. */
const SMALL_NUMBER_WORDS_RE =
  /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/i;

/**
 * Domain terms that contain digits but are names, not quantities. They are
 * removed before the digit check so Claude can say "409A" or "83(b) election".
 * Keep this list short and literal: anything here can appear in generated text.
 */
export const TERM_ALLOWLIST: RegExp[] = [/\b409A\b/gi, /\b83\(b\)/gi, /\b401\(k\)/gi];

export type ValidationFailure =
  | { reason: 'unknown_key'; key: string }
  | { reason: 'digit'; excerpt: string }
  | { reason: 'number_word'; excerpt: string }
  | { reason: 'symbol'; excerpt: string }
  | { reason: 'stray_brace' }
  | { reason: 'empty' }
  | { reason: 'too_long'; words: number };

export interface ValidationResult {
  ok: boolean;
  failures: ValidationFailure[];
  keys: string[];
}

export interface ValidateOptions {
  maxWords?: number;
}

export function extractKeys(text: string): string[] {
  return Array.from(text.matchAll(PLACEHOLDER_RE), (m) => m[1]);
}

function excerptAround(text: string, index: number): string {
  return text.slice(Math.max(0, index - 20), index + 20);
}

/** Validate one generated text block against the dictionary of named values. */
export function validatePlaceholderText(
  text: string,
  dict: Record<string, unknown>,
  opts: ValidateOptions = {},
): ValidationResult {
  const failures: ValidationFailure[] = [];
  if (!text || !text.trim()) {
    return { ok: false, failures: [{ reason: 'empty' }], keys: [] };
  }
  const keys = extractKeys(text);
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(dict, key)) failures.push({ reason: 'unknown_key', key });
  }
  let stripped = text.replace(PLACEHOLDER_RE, ' ');
  for (const term of TERM_ALLOWLIST) stripped = stripped.replace(term, 'TERM');

  if (/[{}]/.test(stripped)) failures.push({ reason: 'stray_brace' });

  // \p{Nd} catches non-ASCII digits too (e.g. Arabic-Indic, full-width).
  const digit = /[\p{Nd}\p{No}]/u.exec(stripped);
  if (digit) failures.push({ reason: 'digit', excerpt: excerptAround(stripped, digit.index) });

  const symbol = /[$%€£¥×]/.exec(stripped);
  if (symbol) failures.push({ reason: 'symbol', excerpt: excerptAround(stripped, symbol.index) });

  const word = NUMBER_WORDS_RE.exec(stripped) ?? SMALL_NUMBER_WORDS_RE.exec(stripped);
  if (word) failures.push({ reason: 'number_word', excerpt: excerptAround(stripped, word.index) });

  if (opts.maxWords) {
    const words = stripped.split(/\s+/).filter(Boolean).length;
    if (words > opts.maxWords) failures.push({ reason: 'too_long', words });
  }
  return { ok: failures.length === 0, failures, keys };
}

// ---------------------------------------------------------------------------
// Formatting

const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function formatCurrency(n: number): string {
  if (!Number.isFinite(n)) return '–';
  if (Math.abs(n) > 0 && Math.abs(n) < 100 && !Number.isInteger(n)) return usd2.format(n);
  return usd0.format(Math.round(n));
}

export function formatCurrencyCompact(n: number): string {
  if (!Number.isFinite(n)) return '–';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  const fmt = (v: number, suffix: string) => {
    const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2;
    return `${sign}$${Number(v.toFixed(digits)).toLocaleString('en-US')}${suffix}`;
  };
  if (abs >= 1e9) return fmt(abs / 1e9, 'B');
  if (abs >= 1e6) return fmt(abs / 1e6, 'M');
  if (abs >= 1e4) return fmt(abs / 1e3, 'k');
  return formatCurrency(n);
}

export function formatPercent(fraction: number, precise = false): string {
  if (!Number.isFinite(fraction)) return '–';
  const pct = fraction * 100;
  let digits: number;
  if (precise) digits = Math.abs(pct) < 1 ? 3 : 2;
  else digits = Math.abs(pct) < 1 && pct !== 0 ? 2 : Math.abs(pct) < 10 && !Number.isInteger(pct) ? 1 : 0;
  return `${Number(pct.toFixed(digits))}%`;
}

export function formatValue(v: NamedValue): string {
  if (typeof v.value === 'string') return v.value;
  const n = v.value;
  switch (v.format) {
    case 'currency':
      return formatCurrency(n);
    case 'currency_compact':
      return formatCurrencyCompact(n);
    case 'percent':
      return formatPercent(n);
    case 'percent_precise':
      return formatPercent(n, true);
    case 'multiple':
      return `${Number(n.toFixed(n >= 10 ? 0 : 1))}×`;
    case 'years': {
      const r = Number(n.toFixed(1));
      return `${r} ${r === 1 ? 'year' : 'years'}`;
    }
    case 'months': {
      const r = Math.round(n);
      return `${r} ${r === 1 ? 'month' : 'months'}`;
    }
    case 'days': {
      const r = Math.round(n);
      return `${r} ${r === 1 ? 'day' : 'days'}`;
    }
    case 'count':
      return int.format(Math.round(n));
    case 'text':
      return String(n);
  }
}

/** Replace every `{{key}}` with its formatted value. Unknown keys become an en dash. */
export function substitutePlaceholders(text: string, values: NamedValues): string {
  return text.replace(PLACEHOLDER_RE, (_m, key: string) => {
    const v = values[key];
    return v ? formatValue(v) : '–';
  });
}

// ---------------------------------------------------------------------------
// Fallback templates

export interface FallbackVariant {
  /** Keys that must all exist for this variant to be used. */
  requires: string[];
  text: string;
}

/**
 * Pick the first variant whose required keys exist. Hand-written variants are
 * reviewed copy; they pass the same validator in tests.
 */
export function pickFallback(variants: FallbackVariant[] | undefined, values: NamedValues): string | null {
  if (!variants) return null;
  for (const v of variants) {
    if (v.requires.every((k) => k in values)) return v.text;
  }
  return null;
}

export interface ResolvedBlock {
  text: string;
  /** 'generated' if Claude's text passed validation, otherwise 'fallback'. */
  origin: 'generated' | 'fallback' | 'none';
}

/**
 * Validate a generated block; on failure use the fallback. Returns placeholder
 * text (not yet substituted), so the caller can store it and substitute later.
 */
export function resolveBlock(
  generated: string | null | undefined,
  values: NamedValues,
  fallback: FallbackVariant[] | undefined,
  opts: ValidateOptions = {},
): ResolvedBlock {
  if (generated && validatePlaceholderText(generated, values, opts).ok) {
    return { text: generated, origin: 'generated' };
  }
  const fb = pickFallback(fallback, values);
  if (fb) return { text: fb, origin: 'fallback' };
  return { text: '', origin: 'none' };
}

/** The dictionary sent to Claude: names and descriptions only, never formatted numbers. */
export function describeForModel(values: NamedValues): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) out[k] = `${v.description} (${v.format})`;
  return out;
}
