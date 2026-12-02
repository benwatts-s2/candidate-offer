import type { Session } from '@supabase/supabase-js';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { Callout, Spinner } from '../../components/ui.tsx';
import { me } from '../../lib/recruiter.ts';
import { supabase } from '../../lib/supabase.ts';
import { BenchmarksAdmin } from './BenchmarksAdmin.tsx';
import { CaseDetail } from './CaseDetail.tsx';
import { CaseForm } from './CaseForm.tsx';
import { CasesList } from './CasesList.tsx';
import { Login } from './Login.tsx';
import { Outcomes } from './Outcomes.tsx';
import { Profile } from './Profile.tsx';

export function RecruiterApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Callout tone="warning" title="Backend not configured">
          Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to use the recruiter tools. See README. The <Link className="underline" to="/demo/welcome">candidate demo</Link> works without a backend.
        </Callout>
      </div>
    );
  }
  if (session === undefined) return <div className="p-6"><Spinner /></div>;
  if (!session) return <Login />;
  return <AuthedApp />;
}

function AuthedApp() {
  const profile = useQuery({ queryKey: ['me'], queryFn: me });
  if (profile.isPending) return <div className="p-6"><Spinner /></div>;
  if (!profile.data) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Callout tone="warning" title="No recruiter access">
          Your account isn't on the recruiter allowlist. Ask an admin to add your email.
          <button type="button" className="mt-2 block underline" onClick={() => void supabase!.auth.signOut()}>
            Sign out
          </button>
        </Callout>
      </div>
    );
  }
  const nav = 'rounded-lg px-3 py-1.5 text-sm font-medium';
  const active = ({ isActive }: { isActive: boolean }) => `${nav} ${isActive ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`;
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-2">
          <Link to="/app" className="mr-3 font-bold text-accent">
            Offer Decoder <span className="text-xs font-medium text-slate-500">recruiter</span>
          </Link>
          <NavLink end to="/app" className={active}>
            Cases
          </NavLink>
          <NavLink to="/app/outcomes" className={active}>
            Outcomes
          </NavLink>
          {profile.data.is_admin && (
            <NavLink to="/app/benchmarks" className={active}>
              Benchmarks
            </NavLink>
          )}
          <span className="ml-auto" />
          <NavLink to="/app/profile" className={active}>
            {profile.data.name || 'Profile'}
          </NavLink>
          <button type="button" className={`${nav} text-slate-600 hover:bg-slate-100`} onClick={() => void supabase!.auth.signOut()}>
            Sign out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Routes>
          <Route index element={<CasesList />} />
          <Route path="cases/new" element={<CaseForm />} />
          <Route path="cases/:id" element={<CaseDetail />} />
          <Route path="cases/:id/edit" element={<CaseForm />} />
          <Route path="outcomes" element={<Outcomes isAdmin={profile.data.is_admin} />} />
          <Route path="benchmarks" element={profile.data.is_admin ? <BenchmarksAdmin /> : <Callout>Admins only.</Callout>} />
          <Route path="profile" element={<Profile />} />
        </Routes>
      </main>
    </div>
  );
}
