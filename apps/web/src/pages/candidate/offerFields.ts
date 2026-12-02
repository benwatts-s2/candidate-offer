import type { CompanyField, OfferField } from '@offer/schema';

export type FieldKind = 'money' | 'number' | 'pct' | 'text' | 'longtext' | 'date' | 'bool' | 'enum';

export interface FieldDef<K extends string = OfferField> {
  key: K;
  label: string;
  kind: FieldKind;
  help?: string;
  options?: { value: string; label: string }[];
  /** Raise "Things to find out" if missing. */
  important?: boolean;
  glossary?: string;
}

export const OFFER_GROUPS: { title: string; fields: FieldDef[] }[] = [
  {
    title: 'Role',
    fields: [
      { key: 'role_title', label: 'Job title', kind: 'text' },
      { key: 'level', label: 'Level', kind: 'text', help: 'e.g. Senior, Staff, L5' },
      { key: 'location', label: 'Location', kind: 'text', help: 'e.g. New York, NY' },
    ],
  },
  {
    title: 'Cash',
    fields: [
      { key: 'base_salary_usd', label: 'Base salary (per year)', kind: 'money', important: true },
      { key: 'bonus_target_usd', label: 'Target bonus (per year, $)', kind: 'money', help: 'Or fill in the percentage below' },
      { key: 'bonus_target_pct', label: 'Target bonus (% of base)', kind: 'pct' },
      { key: 'sign_on_usd', label: 'Sign-on bonus', kind: 'money' },
    ],
  },
  {
    title: 'Equity',
    fields: [
      {
        key: 'equity_type',
        label: 'Type of equity',
        kind: 'enum',
        important: true,
        glossary: 'iso',
        options: [
          { value: 'iso', label: 'Stock options: ISO' },
          { value: 'nso', label: 'Stock options: NSO' },
          { value: 'rsu', label: 'RSUs' },
          { value: 'mix', label: 'A mix' },
          { value: 'unknown', label: "Options, but I don't know which type" },
        ],
      },
      { key: 'shares_granted', label: 'Number of shares or options', kind: 'number', important: true, glossary: 'fully_diluted_shares' },
      { key: 'equity_stated_usd', label: 'Equity stated as a dollar amount', kind: 'money', help: 'Only if your offer gives a dollar value instead of a share count' },
      {
        key: 'equity_conversion_basis',
        label: 'Price used to turn dollars into shares',
        kind: 'enum',
        glossary: 'preferred_price',
        options: [
          { value: 'preferred', label: "Investors' (preferred) price" },
          { value: '409a', label: '409A fair value' },
          { value: 'stated_other', label: 'Another stated price' },
          { value: 'unknown', label: 'Not stated' },
        ],
      },
      { key: 'ownership_pct_stated', label: 'Equity stated as % of the company', kind: 'pct', help: 'Only if your offer gives a percentage' },
      { key: 'strike_price_usd', label: 'Strike price per share', kind: 'money', important: true, glossary: 'strike_price', help: 'The price you would pay to buy each share. Not used for RSUs.' },
    ],
  },
  {
    title: 'Terms',
    fields: [
      { key: 'vesting_years', label: 'Vesting period (years)', kind: 'number', glossary: 'vesting' },
      { key: 'cliff_months', label: 'Cliff (months)', kind: 'number', glossary: 'cliff' },
      { key: 'vesting_schedule_text', label: 'Vesting schedule as written', kind: 'longtext' },
      { key: 'exercise_window_post_termination_days', label: 'Exercise window after leaving (days)', kind: 'number', important: true, glossary: 'exercise_window' },
      { key: 'early_exercise_allowed', label: 'Early exercise allowed?', kind: 'bool', glossary: 'early_exercise' },
      { key: 'acceleration_terms', label: 'Acceleration on acquisition', kind: 'longtext', glossary: 'acceleration' },
      { key: 'start_date', label: 'Start date', kind: 'date' },
      { key: 'offer_deadline', label: 'Offer deadline', kind: 'date' },
      { key: 'other_benefits_text', label: 'Other benefits (not modelled)', kind: 'longtext' },
    ],
  },
];

export const COMPANY_FIELD_DEFS: FieldDef<CompanyField>[] = [
  { key: 'fully_diluted_shares', label: 'Fully diluted shares', kind: 'number', important: true, glossary: 'fully_diluted_shares' },
  { key: 'post_money_valuation_usd', label: 'Valuation at last round (post-money)', kind: 'money', glossary: 'post_money' },
  { key: 'preferred_price_per_share', label: "Investors' price per share (preferred)", kind: 'money', glossary: 'preferred_price' },
  { key: 'latest_409a_per_share', label: 'Latest 409A price per share', kind: 'money', glossary: '409a' },
  { key: 'total_raised_usd', label: 'Total raised so far', kind: 'money', glossary: 'preference_stack' },
  { key: 'investor_ownership_pct', label: 'Share of company held by investors', kind: 'pct' },
];
