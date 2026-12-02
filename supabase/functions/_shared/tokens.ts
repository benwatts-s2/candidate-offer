import { HttpError } from './http.ts';

/** SHA-256 hex digest. Only hashes of link tokens are stored. */
export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Tokens are 256-bit random values, base64url encoded (43 chars). */
export function readToken(req: Request, header: 'x-case-token' | 'x-company-token'): string {
  const t = req.headers.get(header) ?? '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(t)) throw new HttpError(401, 'invalid_link');
  return t;
}
