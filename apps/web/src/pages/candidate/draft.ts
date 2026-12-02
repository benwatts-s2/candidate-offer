import type { Extraction, Offer } from '@offer/schema';

/**
 * Hand-off between "Add offer" and "Confirm" (and "Versions"). Kept in memory
 * only: an unconfirmed extraction is never persisted.
 */
export type Draft =
  | { kind: 'extraction'; extraction: Extraction; label?: string }
  | { kind: 'manual'; label?: string }
  | { kind: 'copy'; offer: Offer; label: string };

let current: Draft | null = null;
export const setDraft = (d: Draft | null) => {
  current = d;
};
export const takeDraft = (): Draft | null => current;
