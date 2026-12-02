import type { CompanyLoadResponse, CompanyRequestPayload } from '@offer/schema';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { NoIndex } from '../../components/NoIndex.tsx';
import { Callout, NumberInput, Spinner } from '../../components/ui.tsx';
import { backendConfigured, supabaseAnonKey, supabaseUrl } from '../../lib/supabase.ts';
import { readHashToken } from '../../lib/tokens.ts';

async function call<T>(token: string, body: unknown): Promise<T> {
  const res = await fetch(`${supabaseUrl}/functions/v1/company-access`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}`, 'x-company-token': token },
    body: JSON.stringify(body),
    referrerPolicy: 'no-referrer',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? 'Something went wrong.');
  return data as T;
}

const FIELDS: { key: keyof CompanyRequestPayload; label: string; help: string; kind: 'money' | 'number' | 'pct' }[] = [
  { key: 'fully_diluted_shares', label: 'Fully diluted shares outstanding', help: 'All issued shares plus the full option pool, warrants and convertibles.', kind: 'number' },
  { key: 'latest_409a_per_share', label: 'Latest 409A price per common share', help: 'From your most recent 409A valuation.', kind: 'money' },
  { key: 'preferred_price_per_share', label: 'Preferred price per share (last round)', help: 'The price investors paid in your most recent priced round.', kind: 'money' },
  { key: 'post_money_valuation_usd', label: 'Post-money valuation (last round)', help: '', kind: 'money' },
  { key: 'total_raised_usd', label: 'Total raised to date (liquidation preference stack)', help: 'Total preferred investment with standard 1× preferences.', kind: 'money' },
  { key: 'investor_ownership_pct', label: 'Share of fully diluted equity held by preferred investors', help: '', kind: 'pct' },
];

/** One-time form for the hiring company (spec 6.8). No login. */
export function CompanyForm() {
  const token = useMemo(() => readHashToken(), []);
  const q = useQuery({
    queryKey: ['company-load', token],
    queryFn: () => call<CompanyLoadResponse>(token!, { action: 'load' }),
    enabled: Boolean(token && backendConfigured),
    retry: false,
  });
  const [payload, setPayload] = useState<CompanyRequestPayload | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'submitted' | 'error'>('idle');
  const [error, setError] = useState('');
  const p = payload ?? q.data?.payload ?? {};

  async function send(action: 'save' | 'submit') {
    setStatus('saving');
    try {
      await call(token!, { action, payload: p });
      setStatus(action === 'submit' ? 'submitted' : 'saved');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
      setStatus('error');
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-8">
      <NoIndex />
      <p className="font-bold text-accent">Offer Decoder</p>
      {!token || !backendConfigured ? (
        <Callout tone="warning">This link isn't valid. Open the link exactly as it was sent to you.</Callout>
      ) : q.isPending ? (
        <Spinner />
      ) : q.isError ? (
        <Callout tone="warning">{(q.error as Error).message}</Callout>
      ) : q.data.status === 'submitted' || status === 'submitted' ? (
        <div className="card space-y-2">
          <h1 className="h1">Thank you</h1>
          <p className="text-slate-700">Your answers have been sent. This link can't be used again.</p>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <h1 className="h1">A few figures to help your candidate understand their offer</h1>
            <p className="text-slate-700">
              {q.data.recruiter_name} has asked for these on behalf of your candidate
              {q.data.role_title ? ` for the ${q.data.role_title} role` : ''}
              {q.data.company_name ? ` at ${q.data.company_name}` : ''}.
            </p>
            <Callout tone="info">Your answers are used only to help your candidate understand their offer. You won't see their analysis. Leave anything blank that you'd rather not share.</Callout>
          </div>
          <form
            className="card space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send('submit');
            }}
          >
            {FIELDS.map((f) => (
              <div key={f.key}>
                <NumberInput
                  label={f.label}
                  prefix={f.kind === 'money' ? '$' : undefined}
                  suffix={f.kind === 'pct' ? '%' : undefined}
                  value={p[f.key] == null ? null : f.kind === 'pct' ? Math.round((p[f.key] as number) * 10000) / 100 : (p[f.key] as number)}
                  onChange={(v) => setPayload({ ...p, [f.key]: v == null ? undefined : f.kind === 'pct' ? v / 100 : v })}
                />
                {f.help && <p className="mt-1 text-xs text-slate-500">{f.help}</p>}
              </div>
            ))}
            <div>
              <label htmlFor="co-notes" className="label">
                Notes (optional, seen by the recruiter)
              </label>
              <textarea id="co-notes" className="input min-h-[80px]" maxLength={2000} value={p.notes ?? ''} onChange={(e) => setPayload({ ...p, notes: e.target.value || undefined })} />
            </div>
            {status === 'error' && <Callout tone="warning">{error}</Callout>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="btn-primary" disabled={status === 'saving'}>
                Submit
              </button>
              <button type="button" className="btn-secondary" disabled={status === 'saving'} onClick={() => void send('save')}>
                {status === 'saved' ? 'Saved' : 'Save and finish later'}
              </button>
            </div>
            <p className="text-xs text-slate-500">You can edit your answers until you submit. The link expires 14 days after it was created.</p>
          </form>
        </>
      )}
    </div>
  );
}
