/**
 * Only the hash of a link token is stored in the database, so the raw link
 * can't be fetched later. We keep it in this recruiter's browser so they can
 * copy it again; on another device they regenerate (which kills the old link).
 */
const KEY = 'offer-decoder-recruiter-links';

type Store = Record<string, { candidate?: string; company?: string }>;

function read(): Store {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Store;
  } catch {
    return {};
  }
}

export function rememberLink(caseId: string, kind: 'candidate' | 'company', token: string | null) {
  try {
    const s = read();
    s[caseId] = { ...s[caseId], [kind]: token ?? undefined };
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

export function recallLink(caseId: string, kind: 'candidate' | 'company'): string | null {
  return read()[caseId]?.[kind] ?? null;
}
