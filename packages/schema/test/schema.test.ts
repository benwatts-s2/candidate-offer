import { describe, expect, it } from 'vitest';
import glossary from '../../../content/glossary.json' with { type: 'json' };
import flagCopy from '../../../content/flags.json' with { type: 'json' };
import templates from '../../../content/fallback-templates.json' with { type: 'json' };
import {
  EXTRACTION_JSON_SCHEMA,
  OFFER_FIELDS,
  OfferSchema,
  describeForModel,
  extractKeys,
  formatCurrencyCompact,
  formatPercent,
  formatValue,
  pickFallback,
  sanitizeExtraction,
  substitutePlaceholders,
  validatePlaceholderText,
  type NamedValues,
} from '../src/index.ts';
import type { FlagId } from '../../engine/src/flags.ts';

describe('placeholder validator', () => {
  const dict = { a: 1, b: 2 };
  it.each([
    ['Plain {{a}} text.', true],
    ['The 409A price and an 83(b) election.', true],
    ['Digit 5 here', false],
    ['Full-width ５', false],
    ['About two million dollars', false],
    ['Ten percent', false],
    ['Costs $ {{a}}', false],
    ['Stray { brace', false],
    ['{{ a }} spaced ok', true],
    ['{{A}} uppercase key', false],
    ['', false],
  ])('%s → %s', (text, ok) => {
    expect(validatePlaceholderText(text, dict).ok).toBe(ok);
  });
  it('enforces a word limit', () => {
    expect(validatePlaceholderText('word '.repeat(130), dict, { maxWords: 120 }).ok).toBe(false);
  });
  it('extracts keys', () => {
    expect(extractKeys('{{a}} and {{b}}')).toEqual(['a', 'b']);
  });
});

describe('formatting and substitution', () => {
  const v: NamedValues = {
    money: { value: 36_600, format: 'currency', description: '' },
    big: { value: 337_500_000, format: 'currency_compact', description: '' },
    own: { value: 0.002, format: 'percent_precise', description: '' },
    mult: { value: 3, format: 'multiple', description: '' },
    yrs: { value: 6, format: 'years', description: '' },
  };
  it('substitutes formatted engine values', () => {
    expect(substitutePlaceholders('{{money}} / {{big}} / {{own}} / {{mult}} / {{yrs}} / {{missing}}', v)).toBe(
      '$36,600 / $338M / 0.2% / 3× / 6 years / –',
    );
  });
  it('formats edge cases', () => {
    expect(formatCurrencyCompact(1_250_000_000)).toBe('$1.25B');
    expect(formatCurrencyCompact(45_000)).toBe('$45k');
    expect(formatCurrencyCompact(999)).toBe('$999');
    expect(formatPercent(0.35)).toBe('35%');
    expect(formatPercent(0.00136, true)).toBe('0.136%');
    expect(formatValue({ value: 1, format: 'days', description: '' })).toBe('1 day');
    expect(formatValue({ value: 2.5, format: 'currency', description: '' })).toBe('$2.50');
    expect(formatValue({ value: 'Acme 1', format: 'text', description: '' })).toBe('Acme 1');
    expect(formatValue({ value: 12, format: 'months', description: '' })).toBe('12 months');
    expect(formatValue({ value: 20000, format: 'count', description: '' })).toBe('20,000');
  });
  it('sends names and descriptions to the model, never values', () => {
    const d = describeForModel(v);
    expect(JSON.stringify(d)).not.toMatch(/36600|36,600/);
  });
});

describe('content integrity', () => {
  it('every fallback template passes the validator when its required keys exist', () => {
    const all: { requires: string[]; text: string }[] = [
      ...Object.values(templates.explanations).flat(),
      ...templates.message_to_recruiter,
    ];
    for (const t of all) {
      const dict = Object.fromEntries(t.requires.map((k) => [k, 1]));
      const r = validatePlaceholderText(t.text, dict, { maxWords: 120 });
      expect(r, t.text).toMatchObject({ ok: true });
      expect(new Set(extractKeys(t.text))).toEqual(new Set(t.requires));
    }
    type NegT = { question?: { text: string; why: string }; negotiate?: { text: string; rationale: string } };
    for (const [id, n] of Object.entries(templates.negotiation as Record<string, NegT>)) {
      for (const s of [n.question?.text, n.question?.why, n.negotiate?.text, n.negotiate?.rationale]) {
        if (s) expect(validatePlaceholderText(s, {}).ok, `${id}: ${s}`).toBe(true);
      }
    }
    expect(pickFallback(templates.message_to_recruiter, {})).toContain('Hi, thanks');
  });

  it('flags.json has copy for every engine flag, each linked to a glossary entry', () => {
    const ids: FlagId[] = [
      'short_exercise_window', 'exercise_window_assumed', 'extended_exercise_window', 'dollar_basis_unknown',
      'iso_100k_limit', 'amt_exposure', 'election_83b', 'qsbs', 'strike_vs_prices', 'missing_share_count',
      'missing_fd', 'fd_estimated', 'no_acceleration', 'large_pref_stack', 'equity_type_unknown', 'vesting_assumed',
      'rsu_illiquid', 'strike_unknown', 'pref_stack_estimated',
    ];
    const glossaryIds = new Set(glossary.entries.map((e) => e.id));
    const flags = flagCopy.flags as Record<string, { glossary: string }>;
    expect(Object.keys(flags).sort()).toEqual([...ids].sort());
    for (const id of ids) expect(glossaryIds.has(flags[id].glossary), id).toBe(true);
  });
});

describe('extraction schema', () => {
  it('covers every offer field', () => {
    const props = (EXTRACTION_JSON_SCHEMA.properties.fields as { properties: Record<string, unknown> }).properties;
    expect(Object.keys(props).sort()).toEqual([...OFFER_FIELDS].sort());
  });
  it('sanitises invalid values to missing instead of failing', () => {
    const raw = {
      fields: {
        base_salary_usd: { value: 200000, confidence: 'high', source_snippet: 'base salary of $200,000' },
        sign_on_usd: { value: -5, confidence: 'high', source_snippet: 'x' },
        equity_type: { value: 'warrants', confidence: 'high', source_snippet: 'x' },
        shares_granted: { value: 40000, confidence: 'missing', source_snippet: 'x' },
      },
      company_facts: { fully_diluted_shares: 'lots' },
      document_kind: 'offer_letter',
    };
    const s = sanitizeExtraction(raw)!;
    expect(s.fields.base_salary_usd).toEqual({ value: 200000, confidence: 'high', source_snippet: 'base salary of $200,000' });
    expect(s.fields.sign_on_usd).toEqual({ value: null, confidence: 'missing', source_snippet: null });
    expect(s.fields.equity_type.value).toBeNull();
    expect(s.fields.shares_granted.confidence).toBe('low');
    expect(s.fields.role_title.confidence).toBe('missing');
    expect(s.company_facts.fully_diluted_shares).toBeNull();
    expect(sanitizeExtraction({ fields: {}, document_kind: 'poem' })).toBeNull();
    expect(sanitizeExtraction(null)).toBeNull();
  });
  it('offer schema defaults every field to null', () => {
    expect(Object.values(OfferSchema.parse({})).every((v) => v === null)).toBe(true);
  });
});
