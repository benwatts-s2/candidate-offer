import type { BenchmarkSummary, Issue, ResolvedExplanations, ResolvedNegotiation, SnapshotPayload } from '@offer/engine';
import type {
  CandidateLoadResponse,
  CandidateState,
  CompanyContext,
  EventType,
  Extraction,
  FieldConfidence,
  Offer,
  OfferVersion,
  ShareMode,
} from '@offer/schema';

export type ExtractResult = { ok: true; extraction: Extraction } | { ok: false; message: string };

export interface VersionInput {
  id?: string;
  label: string;
  offer: Offer;
  field_confidence: FieldConfidence;
  source_snippets: Record<string, string>;
  company_facts: CompanyContext;
}

export interface CandidateBackend {
  kind: 'live' | 'demo';
  load(): Promise<CandidateLoadResponse>;
  mark(status: 'opened' | 'offer_added' | 'scenarios_viewed'): Promise<void>;
  saveState(state: CandidateState): Promise<void>;
  saveVersion(v: VersionInput): Promise<OfferVersion>;
  deleteVersion(id: string): Promise<void>;
  extractFile(file: File): Promise<ExtractResult>;
  extractText(text: string): Promise<ExtractResult>;
  explain(comparisonId: string | null): Promise<ResolvedExplanations>;
  negotiate(comparisonId: string | null): Promise<ResolvedNegotiation & { issues: Issue[] }>;
  benchmark(roleFamily: string, level: string, location: string): Promise<BenchmarkSummary | null>;
  sharePreview(mode: ShareMode, note: string): Promise<{ payload: SnapshotPayload; hash: string }>;
  shareConfirm(mode: ShareMode, note: string, hash: string): Promise<{ shared_at: string }>;
  shareWithdraw(): Promise<void>;
  deleteAll(): Promise<void>;
  track(type: EventType, meta?: { slider?: string; kind?: string; count?: number; reason?: string }): void;
}

export class BackendError extends Error {
  constructor(public code: string, message: string, public status = 0) {
    super(message);
  }
}

/** Shrink photos and convert HEIC to JPEG in the browser (Claude reads JPEG/PNG). */
export async function prepareUpload(file: File): Promise<{ blob: Blob; mime: string }> {
  const name = file.name.toLowerCase();
  const isHeic = file.type === 'image/heic' || file.type === 'image/heif' || name.endsWith('.heic') || name.endsWith('.heif');
  const isImage = file.type.startsWith('image/') || isHeic;
  if (!isImage) {
    const mime = file.type || (name.endsWith('.pdf') ? 'application/pdf' : name.endsWith('.txt') ? 'text/plain' : '');
    if (!['application/pdf', 'text/plain'].includes(mime)) {
      throw new BackendError('unsupported', 'Please upload a PDF, a photo (JPEG, PNG or HEIC) or a text file.');
    }
    return { blob: file, mime };
  }
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
    if (!blob) throw new Error('encode');
    return { blob, mime: 'image/jpeg' };
  } catch {
    if (isHeic) throw new BackendError('heic', 'Your browser can\'t read this photo format. Take a screenshot of the letter and upload that instead.');
    if (['image/png', 'image/jpeg'].includes(file.type)) return { blob: file, mime: file.type };
    throw new BackendError('unsupported', 'We couldn\'t read this image. Try a screenshot or a PDF.');
  }
}

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
