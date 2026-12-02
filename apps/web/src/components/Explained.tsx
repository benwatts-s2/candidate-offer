import { substitutePlaceholders } from '@offer/schema';
import { useCandidate } from '../lib/candidate/CandidateContext.tsx';

/**
 * Renders validated placeholder text with engine values substituted. Numbers
 * always come from the live engine output, so they track the sliders.
 */
export function Explained({ text, className = '' }: { text: string | undefined; className?: string }) {
  const { values } = useCandidate();
  if (!text) return null;
  return <p className={`leading-relaxed text-slate-700 ${className}`}>{substitutePlaceholders(text, values)}</p>;
}
