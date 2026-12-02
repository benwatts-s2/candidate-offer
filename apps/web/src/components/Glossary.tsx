import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import glossary from '../../../../content/glossary.json' with { type: 'json' };

interface GlossaryCtx {
  open: (id?: string) => void;
}
const Ctx = createContext<GlossaryCtx>({ open: () => undefined });
export const useGlossary = () => useContext(Ctx);

/** Glossary drawer available from every candidate screen (spec 8). */
export function GlossaryProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [focus, setFocus] = useState<string | undefined>();
  const [query, setQuery] = useState('');
  const panel = useRef<HTMLDivElement>(null);

  const open = useCallback((id?: string) => {
    setFocus(id);
    setQuery('');
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    setTimeout(() => {
      const el = focus ? document.getElementById(`glossary-${focus}`) : null;
      if (el) el.scrollIntoView({ block: 'start' });
      panel.current?.focus();
    }, 0);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, focus]);

  const q = query.trim().toLowerCase();
  const entries = glossary.entries.filter((e) => !q || e.term.toLowerCase().includes(q) || e.plain.toLowerCase().includes(q));

  return (
    <Ctx.Provider value={{ open }}>
      {children}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="glossary-title">
          <button type="button" className="absolute inset-0 bg-slate-900/30" aria-label="Close glossary" onClick={() => setOpen(false)} />
          <div ref={panel} tabIndex={-1} className="relative flex h-full w-full max-w-md flex-col bg-white shadow-xl outline-none">
            <div className="flex items-center justify-between border-b border-slate-200 p-4">
              <h2 id="glossary-title" className="h2">
                Glossary
              </h2>
              <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
            <div className="border-b border-slate-200 p-4">
              <label htmlFor="glossary-search" className="sr-only">
                Search the glossary
              </label>
              <input id="glossary-search" className="input" placeholder="Search terms" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {entries.map((e) => (
                <article key={e.id} id={`glossary-${e.id}`} className={`rounded-xl p-3 ${focus === e.id ? 'bg-accent-faint ring-1 ring-accent/30' : ''}`}>
                  <h3 className="font-semibold text-slate-900">{e.term}</h3>
                  <p className="text-sm font-medium text-accent-dark">{e.plain}</p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-700">{e.body}</p>
                </article>
              ))}
              {entries.length === 0 && <p className="muted">No matching terms.</p>}
              <p className="border-t border-slate-200 pt-3 text-xs text-slate-500">
                {glossary.disclaimer} Content as of {glossary.as_of}.
              </p>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function Term({ id, children }: { id: string; children: ReactNode }) {
  const { open } = useGlossary();
  return (
    <button type="button" onClick={() => open(id)} className="underline decoration-dotted decoration-slate-400 underline-offset-2 hover:decoration-accent">
      {children}
    </button>
  );
}
