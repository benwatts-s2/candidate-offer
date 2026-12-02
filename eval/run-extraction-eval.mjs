// Measures extraction accuracy on core fields against hand-labelled letters.
// See eval/README.md. Calls the deployed edge functions exactly as the app does.
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const CORE = ['base_salary_usd', 'bonus_target_usd', 'sign_on_usd', 'equity_type', 'shares_granted', 'equity_stated_usd', 'strike_price_usd', 'vesting_years', 'cliff_months', 'exercise_window_post_termination_days'];
const MIME = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.txt': 'text/plain' };
const { SUPABASE_URL, SUPABASE_ANON_KEY, EVAL_CASE_TOKEN } = process.env;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !EVAL_CASE_TOKEN) throw new Error('Set SUPABASE_URL, SUPABASE_ANON_KEY and EVAL_CASE_TOKEN');

const headers = { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'x-case-token': EVAL_CASE_TOKEN };
const call = async (fn, body) => {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${fn}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${fn}: ${j.error} ${j.message ?? ''}`);
  return j;
};
const same = (a, b) => (typeof b === 'number' && typeof a === 'number' ? Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 0.001) : a === b);

const dir = new URL('./samples/', import.meta.url).pathname;
const files = readdirSync(dir).filter((f) => MIME[extname(f).toLowerCase()]);
let right = 0;
let total = 0;
for (const f of files) {
  const expected = JSON.parse(readFileSync(join(dir, f.replace(extname(f), '.expected.json')), 'utf8'));
  const bytes = readFileSync(join(dir, f));
  const mime = MIME[extname(f).toLowerCase()];
  const up = await call('case-access', { action: 'upload_url', mime, size: bytes.length });
  const put = await fetch(`${SUPABASE_URL}/storage/v1/object/upload/sign/offer-uploads/${up.path}?token=${up.token}`, { method: 'PUT', headers: { 'Content-Type': mime }, body: bytes });
  if (!put.ok) throw new Error(`upload failed for ${f}`);
  const started = Date.now();
  const r = await call('extract-offer', { kind: 'file', path: up.path, mime });
  const wrong = [];
  for (const k of CORE) {
    if (!(k in expected)) continue;
    total++;
    const got = r.ok ? r.extraction.fields[k].value : undefined;
    if (same(got, expected[k])) right++;
    else wrong.push(`${k}: got ${JSON.stringify(got)}, expected ${JSON.stringify(expected[k])}`);
  }
  console.log(`${f}: ${r.ok ? 'ok' : 'FAILED ' + r.message} (${((Date.now() - started) / 1000).toFixed(1)}s)${wrong.length ? '\n  ' + wrong.join('\n  ') : ''}`);
}
const pct = total ? (100 * right) / total : 0;
console.log(`\nCore-field accuracy: ${right}/${total} = ${pct.toFixed(1)}% (target ≥ 90%)`);
process.exit(pct >= 90 ? 0 : 1);
