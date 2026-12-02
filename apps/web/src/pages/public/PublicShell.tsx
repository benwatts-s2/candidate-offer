import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function PublicShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <Link to="/" className="font-bold text-accent">
            Offer Decoder
          </Link>
          <nav className="ml-auto flex gap-4 text-sm">
            <Link to="/methodology" className="hover:underline">
              Methodology
            </Link>
            <Link to="/privacy" className="hover:underline">
              Privacy
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <h1 className="h1">{title}</h1>
        {children}
      </main>
    </div>
  );
}
