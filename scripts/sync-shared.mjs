// Copies the shared engine, schemas, config and reviewed content into
// supabase/functions/_shared/vendor so edge functions run the exact same code
// as the browser. Run before `supabase functions deploy` (npm run functions:sync).
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const vendor = new URL('supabase/functions/_shared/vendor/', root);
rmSync(vendor, { recursive: true, force: true });
for (const dir of ['packages/engine/src', 'packages/schema/src', 'config', 'content']) {
  mkdirSync(new URL(dir, vendor), { recursive: true });
  cpSync(new URL(dir, root), new URL(dir, vendor), { recursive: true, filter: (p) => !p.endsWith('.test.ts') });
}
console.log('synced shared code into supabase/functions/_shared/vendor');
