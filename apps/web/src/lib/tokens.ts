/**
 * Link tokens: 256 random bits, base64url (43 chars). The raw token only ever
 * lives in the link itself; the database stores its SHA-256 hash.
 */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Tokens go in the URL fragment so they never reach server logs or referrers. */
export function candidateLink(token: string): string {
  return `${window.location.origin}/c/welcome#${token}`;
}

export function companyLink(token: string): string {
  return `${window.location.origin}/company#${token}`;
}

export function readHashToken(): string | null {
  const t = window.location.hash.replace(/^#/, '');
  return /^[A-Za-z0-9_-]{43}$/.test(t) ? t : null;
}
