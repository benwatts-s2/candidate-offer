import { resolveCompany } from '@offer/engine';
import {
  type CompanyContext,
  type CompanyField,
  type Confidence,
  emptyOffer,
  type FieldConfidence,
  type Offer,
  type OfferField,
  OfferSchema,
} from '@offer/schema';
import { useMemo, useState } from 'react';
import { Term } from '../../components/Glossary.tsx';
import { Callout, ConfidenceBadge, NumberInput, SourceChip } from '../../components/ui.tsx';
import { useCandidate } from '../../lib/candidate/CandidateContext.tsx';
import { StepNav } from './CandidateApp.tsx';
import { takeDraft, setDraft } from './draft.ts';
import { COMPANY_FIELD_DEFS, type FieldDef, OFFER_GROUPS } from './offerFields.ts';

export function Confirm() {
  const { active, saveVersion, go, track, state, setState, data, versions } = useCandidate();
  const draft = useMemo(() => takeDraft(), []);

  const initial = useMemo(() => {
    if (draft?.kind === 'extraction') {
      const x = draft.extraction;
      const offer = Object.fromEntries(Object.entries(x.fields).map(([k, v]) => [k, v.value])) as Offer;
      const conf = Object.fromEntries(Object.entries(x.fields).map(([k, v]) => [k, v.confidence])) as FieldConfidence;
      const snippets = Object.fromEntries(Object.entries(x.fields).filter(([, v]) => v.source_snippet).map(([k, v]) => [k, v.source_snippet!]));
      const facts: CompanyContext = {};
      if (x.company_facts.fully_diluted_shares) facts.fully_diluted_shares = x.company_facts.fully_diluted_shares;
      if (x.company_facts.preferred_price_per_share) facts.preferred_price_per_share = x.company_facts.preferred_price_per_share;
      if (x.company_facts.latest_409a_per_share) facts.latest_409a_per_share = x.company_facts.latest_409a_per_share;
      return { offer: OfferSchema.parse(offer), conf, snippets, facts, fromLetter: true, id: undefined as string | undefined, label: draft.label ?? (versions.length ? `Version ${versions.length + 1}` : 'Original') };
    }
    if (draft?.kind === 'copy') return { offer: draft.offer, conf: {}, snippets: {}, facts: {}, fromLetter: false, id: undefined, label: draft.label };
    if (draft?.kind === 'manual' || !active) {
      return { offer: { ...emptyOffer(), role_title: data.case.role_title, level: data.case.level, location: data.case.location }, conf: {}, snippets: {}, facts: {}, fromLetter: false, id: undefined, label: draft?.label ?? (versions.length ? `Version ${versions.length + 1}` : 'Original') };
    }
    return { offer: active.offer, conf: active.field_confidence, snippets: active.source_snippets, facts: active.company_facts, fromLetter: Object.keys(active.source_snippets).length > 0, id: active.id, label: active.label };
  }, [draft, active, data.case, versions.length]);

  const [offer, setOffer] = useState<Offer>(initial.offer);
  const [edited, setEdited] = useState<Set<OfferField>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends OfferField>(k: K, v: Offer[K]) => {
    setOffer((o) => ({ ...o, [k]: v }));
    setEdited((s) => new Set(s).add(k));
  };

  const company = resolveCompany({ candidate: state.company_overrides, company: data.case.company.company, offer_letter: initial.facts, recruiter: data.case.company.recruiter });
  const setCompany = (k: CompanyField, v: number | null) =>
    setState((s) => {
      const overrides = { ...s.company_overrides } as Record<string, unknown>;
      if (v === null) delete overrides[k];
      else overrides[k] = v;
      return { ...s, company_overrides: overrides as CompanyContext };
    });

  const missing = [
    ...OFFER_GROUPS.flatMap((g) => g.fields).filter((f) => f.important && offer[f.key] == null && !(offer.equity_type === 'rsu' && f.key === 'strike_price_usd') && !(f.key === 'shares_granted' && (offer.equity_stated_usd || offer.ownership_pct_stated))),
    ...COMPANY_FIELD_DEFS.filter((f) => f.important && company[f.key].value === undefined),
  ];

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const parsed = OfferSchema.safeParse(offer);
      if (!parsed.success) {
        setError('Some values look wrong. Check numbers are positive and percentages are between 0 and 100.');
        return;
      }
      const conf: FieldConfidence = { ...initial.conf };
      for (const k of edited) conf[k] = 'high';
      if (initial.fromLetter) track('fields_corrected_count', { count: edited.size });
      await saveVersion({ id: initial.id, label: initial.label, offer: parsed.data, field_confidence: conf, source_snippets: initial.snippets, company_facts: initial.facts });
      setDraft(null);
      go('glance');
    } catch {
      setError("We couldn't save that. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Check the details</h1>
        <p className="muted mt-1">
          {initial.fromLetter ? "Here's what we read from your letter. Correct anything that's wrong; nothing is used until you confirm." : 'Fill in what you know. Leave anything blank that you don\'t.'}
        </p>
      </div>

      {missing.length > 0 && (
        <Callout tone="warning" title="Things to find out">
          <p className="mb-2">We couldn't find these. Check your letter or ask the company:</p>
          <ul className="list-disc space-y-0.5 pl-5">
            {missing.map((f) => (
              <li key={f.key}>{f.label}</li>
            ))}
          </ul>
        </Callout>
      )}

      {OFFER_GROUPS.map((g) => (
        <fieldset key={g.title} className="card space-y-4">
          <legend className="h2 px-1">{g.title}</legend>
          {g.fields.map((f) => (
            <OfferInput
              key={f.key}
              def={f}
              value={offer[f.key]}
              onChange={(v) => set(f.key, v as never)}
              confidence={edited.has(f.key) ? undefined : (initial.conf[f.key] as Confidence | undefined)}
              snippet={edited.has(f.key) ? undefined : initial.snippets[f.key]}
              source={offer[f.key] == null ? undefined : edited.has(f.key) || !initial.fromLetter ? 'candidate' : 'offer_letter'}
            />
          ))}
        </fieldset>
      ))}

      <fieldset className="card space-y-4">
        <legend className="h2 px-1">About the company</legend>
        <p className="muted">These come from your recruiter or the company. If you know better, change them here. Your changes stay private.</p>
        {COMPANY_FIELD_DEFS.map((f) => {
          const r = company[f.key];
          const isPct = f.kind === 'pct';
          return (
            <div key={f.key}>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <label className="text-sm font-medium text-slate-700" htmlFor={`co-${f.key}`}>
                  {f.glossary ? <Term id={f.glossary}>{f.label}</Term> : f.label}
                </label>
                <SourceChip source={r.source} />
                {r.value === undefined && f.important && <ConfidenceBadge confidence="missing" />}
              </div>
              <NumberInput
                id={`co-${f.key}`}
                value={r.value === undefined ? null : isPct ? Math.round((r.value as number) * 10000) / 100 : (r.value as number)}
                prefix={f.kind === 'money' ? '$' : undefined}
                suffix={isPct ? '%' : undefined}
                onChange={(v) => setCompany(f.key, v === null ? null : isPct ? v / 100 : v)}
                placeholder={f.key === 'fully_diluted_shares' ? 'Your best estimate' : undefined}
              />
              {f.key === 'fully_diluted_shares' && r.source === 'candidate' && <p className="mt-1 text-xs text-amber-800">This is your estimate, so every equity number will be marked as an estimate.</p>}
              {f.key === 'fully_diluted_shares' && r.value === undefined && (
                <p className="mt-1 text-xs text-slate-600">Ask for the fully diluted share count. You can type an estimate for now.</p>
              )}
            </div>
          );
        })}
      </fieldset>

      {error && <Callout tone="critical">{error}</Callout>}
      <div className="flex items-center justify-between gap-3">
        <StepNav back="offer" />
        <button type="button" className="btn-primary" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Looks right, continue'}
        </button>
      </div>
    </div>
  );
}

function OfferInput({
  def,
  value,
  onChange,
  confidence,
  snippet,
  source,
}: {
  def: FieldDef;
  value: Offer[OfferField];
  onChange: (v: unknown) => void;
  confidence?: Confidence;
  snippet?: string;
  source?: 'offer_letter' | 'candidate';
}) {
  const id = `f-${def.key}`;
  const label = def.glossary ? <Term id={def.glossary}>{def.label}</Term> : def.label;
  const lowConf = confidence === 'low' || confidence === 'medium' || (confidence === 'missing' && def.important);
  return (
    <div className={lowConf ? '-mx-2 rounded-lg bg-amber-50/60 px-2 py-2' : ''}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="text-sm font-medium text-slate-700">
          {label}
        </label>
        <SourceChip source={source} />
        <ConfidenceBadge confidence={confidence} />
      </div>
      {def.kind === 'money' || def.kind === 'number' ? (
        <NumberInput id={id} value={value as number | null} onChange={onChange} prefix={def.kind === 'money' ? '$' : undefined} />
      ) : def.kind === 'pct' ? (
        <NumberInput id={id} value={value == null ? null : Math.round((value as number) * 1e6) / 1e4} onChange={(v) => onChange(v == null ? null : v / 100)} suffix="%" />
      ) : def.kind === 'enum' ? (
        <select id={id} className="input" value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Not stated</option>
          {def.options!.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : def.kind === 'bool' ? (
        <select id={id} className="input" value={value == null ? '' : value ? 'yes' : 'no'} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value === 'yes')}>
          <option value="">Not stated</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      ) : def.kind === 'date' ? (
        <input id={id} type="date" className="input" value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || null)} />
      ) : def.kind === 'longtext' ? (
        <textarea id={id} className="input min-h-[72px]" value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || null)} />
      ) : (
        <input id={id} className="input" value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || null)} />
      )}
      {def.help && <p className="mt-1 text-xs text-slate-500">{def.help}</p>}
      {snippet && <p className="mt-1 text-xs italic text-slate-500">We read this from: "{snippet}"</p>}
      {confidence === 'missing' && def.important && <p className="mt-1 text-xs text-amber-900">We couldn't find this. Check your letter or ask the company.</p>}
    </div>
  );
}
