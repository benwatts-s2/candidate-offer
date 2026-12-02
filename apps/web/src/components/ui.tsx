import { flagInfo, type Flag } from '@offer/engine';
import { SOURCE_LABELS, type Confidence, type Source } from '@offer/schema';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useGlossary } from './Glossary.tsx';

export const DISCLAIMER = 'Informational estimates based on assumptions. Not financial, tax or legal advice.';

export function Disclaimer({ className = '' }: { className?: string }) {
  return (
    <p role="note" className={`rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600 ${className}`}>
      {DISCLAIMER}
    </p>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 text-sm text-slate-600">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-accent" aria-hidden />
      {label}
    </div>
  );
}

/** Small "i" button with an accessible popover. Used on every number. */
export function InfoTip({ children, label = 'More information' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <span ref={ref} className="relative inline-block align-middle">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 text-[11px] font-semibold text-slate-600 hover:border-accent hover:text-accent"
      >
        i
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute left-1/2 top-6 z-30 w-64 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-3 text-left text-xs font-normal leading-relaxed text-slate-700 shadow-lg"
        >
          {children}
        </span>
      )}
    </span>
  );
}

const SOURCE_STYLE: Record<Source, string> = {
  company: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  recruiter: 'bg-sky-50 text-sky-800 border-sky-200',
  offer_letter: 'bg-violet-50 text-violet-800 border-violet-200',
  candidate: 'bg-amber-50 text-amber-900 border-amber-200',
  default: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function SourceChip({ source }: { source: Source | undefined }) {
  if (!source) return null;
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${SOURCE_STYLE[source]}`}>{SOURCE_LABELS[source]}</span>;
}

export function ConfidenceBadge({ confidence }: { confidence: Confidence | undefined }) {
  if (!confidence || confidence === 'high') return null;
  const text = { medium: 'Check this', low: 'Not sure, please check', missing: 'Not found' }[confidence];
  const cls = confidence === 'missing' ? 'bg-red-50 text-red-800 border-red-200' : 'bg-amber-50 text-amber-900 border-amber-200';
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${cls}`}>{text}</span>;
}

export function EstimateBadge() {
  return <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-900">estimate</span>;
}

const TONE_STYLE: Record<Flag['tone'], string> = {
  critical: 'border-red-200 bg-red-50 text-red-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  info: 'border-slate-200 bg-white text-slate-700',
  positive: 'border-emerald-200 bg-emerald-50 text-emerald-800',
};
const TONE_ICON: Record<Flag['tone'], string> = { critical: '!', warning: '!', info: 'i', positive: '✓' };

/** Educational flag with a plain-English "why this matters" popover (spec 6.10). */
export function FlagChip({ flag, text }: { flag: Flag; text?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const info = flagInfo(flag.id);
  const glossary = useGlossary();
  if (!info) return null;
  return (
    <div className={`rounded-xl border ${TONE_STYLE[flag.tone]}`}>
      <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-bold">
          {TONE_ICON[flag.tone]}
        </span>
        <span className="flex-1">{info.title}</span>
        <span aria-hidden className="text-xs font-normal">{open ? 'Hide' : 'Why this matters'}</span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-current/10 px-3 pb-3 pt-2 text-sm leading-relaxed">
          <p>{text ?? info.why}</p>
          <button type="button" className="text-xs font-semibold underline" onClick={() => glossary.open(info.glossary)}>
            Read more in the glossary
          </button>
          <p className="text-[11px] opacity-80">General information, not tax advice.</p>
        </div>
      )}
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  hint,
  name,
  onCommit,
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  display: string;
  hint?: ReactNode;
  name: string;
  onCommit?: (name: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-slate-700">
          {label}
        </label>
        <output htmlFor={id} className="num text-sm font-semibold text-slate-900">
          {display}
        </output>
      </div>
      <input
        id={id}
        name={name}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={() => onCommit?.(name)}
        onKeyUp={() => onCommit?.(name)}
        className="mt-1 h-8 w-full cursor-pointer"
      />
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Callout({ tone = 'info', title, children }: { tone?: 'info' | 'warning' | 'critical' | 'positive'; title?: ReactNode; children: ReactNode }) {
  const cls = {
    info: 'border-sky-200 bg-sky-50 text-sky-900',
    warning: 'border-amber-200 bg-amber-50 text-amber-950',
    critical: 'border-red-200 bg-red-50 text-red-900',
    positive: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  }[tone];
  return (
    <div className={`rounded-xl border p-4 text-sm leading-relaxed ${cls}`}>
      {title && <p className="mb-1 font-semibold">{title}</p>}
      {children}
    </div>
  );
}

export function Stat({ label, value, sub, info, estimate }: { label: ReactNode; value: ReactNode; sub?: ReactNode; info?: ReactNode; estimate?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="flex items-center text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
        {info && <InfoTip>{info}</InfoTip>}
      </p>
      <p className="num mt-1 text-xl font-bold text-slate-900">
        {value}
        {estimate && <EstimateBadge />}
      </p>
      {sub && <div className="mt-1 text-xs text-slate-600">{sub}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`min-h-[40px] flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-medium ${value === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function CopyButton({ text, label = 'Copy', className = 'btn-secondary' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      {done ? 'Copied' : label}
    </button>
  );
}

export function NumberInput({
  label,
  value,
  onChange,
  prefix,
  suffix,
  step = 'any',
  placeholder,
  id,
  invalid,
  describedBy,
}: {
  label?: ReactNode;
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  prefix?: string;
  suffix?: string;
  step?: string;
  placeholder?: string;
  id?: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => {
    const parsed = text.trim() === '' ? null : Number(text.replace(/[, $]/g, ''));
    if (parsed !== value) setText(value == null ? '' : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div>
      {label && (
        <label htmlFor={inputId} className="label">
          {label}
        </label>
      )}
      <div className="relative">
        {prefix && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-500">{prefix}</span>}
        <input
          id={inputId}
          inputMode="decimal"
          step={step}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={`input num ${prefix ? 'pl-7' : ''} ${suffix ? 'pr-12' : ''} ${invalid ? 'border-red-400' : ''}`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const raw = e.target.value.replace(/[, $]/g, '');
            if (raw === '') onChange(null);
            else if (Number.isFinite(Number(raw))) onChange(Number(raw));
          }}
        />
        {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">{suffix}</span>}
      </div>
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className="w-[min(100vw-2rem,32rem)] rounded-2xl p-0 backdrop:bg-slate-900/40">
      <div className="p-5">
        <div className="mb-3 flex items-start justify-between gap-4">
          <h2 className="h2">{title}</h2>
          <button type="button" className="text-slate-500 hover:text-slate-800" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
