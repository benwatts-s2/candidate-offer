import { RecruiterCompanySchema, type RecruiterCompany, type Stage } from '@offer/schema';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Callout, NumberInput, Spinner } from '../../components/ui.tsx';
import { rememberLink } from '../../lib/linkStore.ts';
import { createCase, getCase, me, updateCase } from '../../lib/recruiter.ts';

const STAGES: { value: Stage; label: string }[] = [
  { value: 'seed', label: 'Seed' },
  { value: 'series_a', label: 'Series A' },
  { value: 'series_b', label: 'Series B' },
  { value: 'series_c', label: 'Series C' },
  { value: 'later', label: 'Later' },
];

export function CaseForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const existing = useQuery({ queryKey: ['case', id], queryFn: () => getCase(id!), enabled: Boolean(id) });
  const profile = useQuery({ queryKey: ['me'], queryFn: me });
  const [label, setLabel] = useState('');
  const [role, setRole] = useState('');
  const [level, setLevel] = useState('');
  const [location, setLocation] = useState('New York, NY');
  const [company, setCompany] = useState<RecruiterCompany>({ stage: 'series_a' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (existing.data) {
      const c = existing.data;
      setLabel(c.candidate_label ?? '');
      setRole(c.role_title ?? '');
      setLevel(c.level ?? '');
      setLocation(c.location ?? '');
      setCompany(c.company);
    }
  }, [existing.data]);

  if (id && existing.isPending) return <Spinner />;
  const setC = (patch: Partial<RecruiterCompany>) => setCompany((c) => ({ ...c, ...patch }));
  const companySources = existing.data?.company_sources ?? {};
  const fromCompany = (k: string) => companySources[k] === 'company';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const clean = Object.fromEntries(Object.entries(company).filter(([, v]) => v !== undefined && v !== null && v !== '')) as RecruiterCompany;
    const parsed = RecruiterCompanySchema.safeParse(clean);
    if (!parsed.success) return setError('Check the company figures: numbers must be positive and percentages between 0 and 100.');
    if (!parsed.data.company_name) return setError('Company name is required.');
    setSaving(true);
    try {
      const fields = { candidate_label: label.trim() || null, role_title: role.trim() || null, level: level.trim() || null, location: location.trim() || null };
      if (id) {
        await updateCase(id, { ...fields, company: parsed.data }, existing.data);
        await qc.invalidateQueries({ queryKey: ['case', id] });
        navigate(`/app/cases/${id}`);
      } else {
        const { record, token } = await createCase({ ...fields, company: parsed.data });
        rememberLink(record.id, 'candidate', token);
        await qc.invalidateQueries({ queryKey: ['cases'] });
        navigate(`/app/cases/${record.id}`, { state: { justCreated: true } });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  const money = (k: keyof RecruiterCompany, lbl: string) => (
    <NumberInput label={<>{lbl}{fromCompany(k) && <span className="ml-1 text-xs text-emerald-700">(from company)</span>}</>} prefix="$" value={(company[k] as number) ?? null} onChange={(v) => setC({ [k]: v ?? undefined })} />
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <form className="space-y-5" onSubmit={submit}>
        <h1 className="h1">{id ? 'Edit case' : 'New case'}</h1>
        <fieldset className="card grid gap-3 sm:grid-cols-2">
          <legend className="h2 px-1">Candidate and role</legend>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="cl">Candidate label (only you see this)</label>
            <input id="cl" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. initials or Bullhorn ID" maxLength={200} />
          </div>
          <div>
            <label className="label" htmlFor="role">Role title</label>
            <input id="role" className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Senior Software Engineer" />
          </div>
          <div>
            <label className="label" htmlFor="lvl">Level</label>
            <input id="lvl" className="input" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Senior" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="loc">Location</label>
            <input id="loc" className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
        </fieldset>

        <fieldset className="card grid gap-3 sm:grid-cols-2">
          <legend className="h2 px-1">Company (pre-fill what you know)</legend>
          <div>
            <label className="label" htmlFor="cn">Company name *</label>
            <input id="cn" className="input" required value={company.company_name ?? ''} onChange={(e) => setC({ company_name: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="st">Stage *</label>
            <select id="st" className="input" value={company.stage ?? 'series_a'} onChange={(e) => setC({ stage: e.target.value as Stage })}>
              {STAGES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
          <NumberInput label={<>Fully diluted shares{fromCompany('fully_diluted_shares') && <span className="ml-1 text-xs text-emerald-700">(from company)</span>}</>} value={company.fully_diluted_shares ?? null} onChange={(v) => setC({ fully_diluted_shares: v ?? undefined })} />
          {money('post_money_valuation_usd', 'Post-money valuation')}
          {money('total_raised_usd', 'Total raised')}
          {money('latest_409a_per_share', 'Latest 409A per share')}
          {money('preferred_price_per_share', 'Preferred price per share')}
          <NumberInput label="Investor ownership" suffix="%" value={company.investor_ownership_pct == null ? null : Math.round(company.investor_ownership_pct * 10000) / 100} onChange={(v) => setC({ investor_ownership_pct: v == null ? undefined : v / 100 })} />
          {money('last_round_size_usd', 'Last round size')}
          <div>
            <label className="label" htmlFor="lrd">Last round date</label>
            <input id="lrd" type="date" className="input" value={company.last_round_date ?? ''} onChange={(e) => setC({ last_round_date: e.target.value || undefined })} />
          </div>
          <NumberInput label="Runway (months)" value={company.runway_months ?? null} onChange={(v) => setC({ runway_months: v ?? undefined })} />
          <div className="sm:col-span-2">
            <label className="label" htmlFor="notes">Notes (recruiter-only, never shown to the candidate)</label>
            <textarea id="notes" className="input min-h-[72px]" value={company.notes ?? ''} onChange={(e) => setC({ notes: e.target.value || undefined })} />
          </div>
        </fieldset>
        {error && <Callout tone="critical">{error}</Callout>}
        <div className="flex gap-2">
          <button type="submit" className="btn-primary" disabled={saving}>
            {id ? 'Save' : 'Create case and link'}
          </button>
          <button type="button" className="btn-secondary" onClick={() => navigate(-1)}>
            Cancel
          </button>
        </div>
      </form>
      <aside className="space-y-2 lg:sticky lg:top-4 lg:self-start">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Candidate preview</p>
        <div className="card space-y-3 text-sm">
          <p className="font-bold text-accent">Offer Decoder</p>
          <p className="text-slate-600">
            Sent to you by <strong className="text-slate-900">{profile.data?.name || 'you'}</strong>
          </p>
          <p className="text-lg font-bold">Understand your offer{company.company_name ? ` from ${company.company_name}` : ''}, especially the equity.</p>
          <p className="rounded-lg bg-emerald-50 p-2 text-emerald-900">Your offer details are private. Your recruiter only sees them if you choose to share.</p>
        </div>
        <p className="text-xs text-slate-500">The candidate never sees your notes or the candidate label.</p>
      </aside>
    </div>
  );
}
