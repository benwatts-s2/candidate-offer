/**
 * Claude API wrapper (spec 7). Server-side only; the API key never reaches the
 * browser. Uses structured outputs so responses are JSON matching our schema,
 * then validates again with Zod in the caller.
 *
 * Data retention: configure the Anthropic organisation for the strictest
 * retention available to it (zero data retention where the account is
 * eligible). See docs/SECURITY.md.
 */
import Anthropic from '@anthropic-ai/sdk';
import { HttpError } from './http.ts';

const MODEL = Deno.env.get('CLAUDE_MODEL') ?? 'claude-sonnet-5-5';

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!client) {
    const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!apiKey) throw new HttpError(503, 'ai_unavailable');
    client = new Anthropic({ apiKey, maxRetries: 2, timeout: 90_000 });
  }
  return client;
}

export interface StructuredCallResult {
  /** Parsed JSON, or null if the model refused or returned unparseable output. */
  json: unknown | null;
  tokens: number;
  stop: string | null;
}

export async function callStructured(args: {
  system: string;
  content: Anthropic.Beta.BetaContentBlockParam[];
  schema: Record<string, unknown>;
  effort?: 'low' | 'medium' | 'high';
  maxTokens?: number;
}): Promise<StructuredCallResult> {
  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await anthropic().beta.messages.create({
      model: MODEL,
      max_tokens: args.maxTokens ?? 16000,
      betas: ['server-side-fallback-2026-07-01'],
      // A safety classifier can decline benign requests; this retries on
      // Anthropic's recommended fallback model instead of failing.
      fallbacks: 'default',
      system: args.system,
      messages: [{ role: 'user', content: args.content }],
      output_config: {
        effort: args.effort ?? 'medium',
        format: { type: 'json_schema', schema: args.schema },
      },
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'ai_busy', 'Our assistant is busy. Try again in a minute.');
    if (e instanceof Anthropic.APIError) {
      console.error('claude_api_error', e.status);
      return { json: null, tokens: 0, stop: 'api_error' };
    }
    console.error('claude_network_error');
    return { json: null, tokens: 0, stop: 'network_error' };
  }
  const tokens = (response.usage.input_tokens ?? 0) + (response.usage.output_tokens ?? 0);
  if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') {
    return { json: null, tokens, stop: response.stop_reason };
  }
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
  try {
    return { json: JSON.parse(text), tokens, stop: response.stop_reason };
  } catch {
    return { json: null, tokens, stop: 'invalid_json' };
  }
}
