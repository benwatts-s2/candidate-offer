/** Talks to the Supabase edge functions using the candidate's link token. */
import type { CandidateLoadResponse, OfferVersion } from '@offer/schema';
import { supabase, supabaseAnonKey, supabaseUrl } from '../supabase.ts';
import { BackendError, type CandidateBackend, MAX_UPLOAD_BYTES, prepareUpload } from './backend.ts';

export function liveBackend(token: string): CandidateBackend {
  async function call<T>(fn: string, body: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${supabaseUrl}/functions/v1/${fn}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${supabaseAnonKey}`,
          'x-case-token': token,
        },
        body: JSON.stringify(body),
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw new BackendError('network', 'We couldn\'t reach the server. Check your connection and try again.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new BackendError(data.error ?? 'error', data.message ?? 'Something went wrong. Please try again.', res.status);
    return data as T;
  }

  const access = <T>(body: unknown) => call<T>('case-access', body);

  return {
    kind: 'live',
    load: () => access<CandidateLoadResponse>({ action: 'load' }),
    mark: async (status) => {
      await access({ action: 'mark', status });
    },
    saveState: async (state) => {
      await access({ action: 'save_state', state });
    },
    saveVersion: async (version) => (await access<{ version: OfferVersion }>({ action: 'save_version', version })).version,
    deleteVersion: async (id) => {
      await access({ action: 'delete_version', id });
    },
    async extractFile(file) {
      if (file.size > MAX_UPLOAD_BYTES) return { ok: false, message: 'That file is over 10 MB. Try a smaller file or a screenshot.' };
      const { blob, mime } = await prepareUpload(file);
      if (blob.size > MAX_UPLOAD_BYTES) return { ok: false, message: 'That file is over 10 MB. Try a smaller file or a screenshot.' };
      const up = await access<{ path: string; token: string }>({ action: 'upload_url', mime, size: blob.size });
      const { error } = await supabase!.storage.from('offer-uploads').uploadToSignedUrl(up.path, up.token, blob, { contentType: mime });
      if (error) return { ok: false, message: 'The upload didn\'t work. Try again, or fill in the form.' };
      const r = await call<{ ok: boolean; extraction?: never; message?: string }>('extract-offer', { kind: 'file', path: up.path, mime });
      return r.ok ? { ok: true, extraction: r.extraction! } : { ok: false, message: r.message ?? 'We couldn\'t read that.' };
    },
    async extractText(text) {
      const r = await call<{ ok: boolean; extraction?: never; message?: string }>('extract-offer', { kind: 'text', text });
      return r.ok ? { ok: true, extraction: r.extraction! } : { ok: false, message: r.message ?? 'We couldn\'t read that.' };
    },
    explain: (comparison_id) => call('explain-results', { comparison_id }),
    negotiate: (comparison_id) => call('generate-negotiation', { comparison_id }),
    benchmark: async (role_family, level, location) =>
      (await access<{ summary: never }>({ action: 'benchmark', role_family, level, location })).summary,
    sharePreview: (mode, note) => call('share-snapshot', { action: 'preview', mode, note }),
    shareConfirm: (mode, note, hash) => call('share-snapshot', { action: 'confirm', mode, note, hash }),
    shareWithdraw: async () => {
      await call('share-snapshot', { action: 'withdraw' });
    },
    deleteAll: async () => {
      await call('delete-case', { confirm: 'DELETE' });
    },
    track(type, meta = {}) {
      // Fire and forget; analytics must never block the candidate.
      void access({ action: 'event', type, meta }).catch(() => undefined);
    },
  };
}
