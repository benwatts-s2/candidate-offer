import { useState } from 'react';
import { Callout } from '../../components/ui.tsx';
import { supabase } from '../../lib/supabase.ts';

export function Login() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <p className="mb-6 font-bold text-accent">Offer Decoder</p>
      <h1 className="h1 mb-1">Recruiter sign in</h1>
      <p className="muted mb-6">We'll email you a sign-in link. Only allowlisted emails can sign in.</p>
      {state === 'sent' ? (
        <Callout tone="positive">Check your inbox for a sign-in link.</Callout>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setState('sending');
            const { error } = await supabase!.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { emailRedirectTo: `${window.location.origin}/app` } });
            if (error) {
              setError(/allowlist|Database error/i.test(error.message) ? "This email isn't on the recruiter allowlist." : error.message);
              setState('error');
            } else setState('sent');
          }}
        >
          <label htmlFor="email" className="label">
            Work email
          </label>
          <input id="email" type="email" required autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" className="btn-primary w-full" disabled={state === 'sending'}>
            Email me a link
          </button>
          {state === 'error' && <Callout tone="warning">{error}</Callout>}
        </form>
      )}
    </div>
  );
}
