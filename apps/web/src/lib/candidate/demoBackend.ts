/**
 * Offline demo: the full candidate flow with a fictional company, stored in
 * this browser only. No network calls, no Claude: explanations and questions
 * use the same reviewed fallback templates the live app falls back to.
 */
import {
  analyse,
  buildNamedValues,
  buildSnapshot,
  canonicalJson,
  computeIssues,
  resolveExplanations,
  resolveNegotiation,
  runComparison,
} from '@offer/engine';
import {
  CandidateStateSchema,
  type CandidateLoadResponse,
  type CandidateState,
  type BigTechLevel,
  type Extraction,
  OFFER_FIELDS,
  OfferSchema,
  type OfferVersion,
} from '@offer/schema';
import bigtech from '../../../../../content/bigtech-levels.json' with { type: 'json' };
import { sha256Hex } from '../tokens.ts';
import { BackendError, type CandidateBackend, type VersionInput } from './backend.ts';

const KEY = 'offer-decoder-demo-v1';

interface DemoStore {
  state: CandidateState;
  versions: OfferVersion[];
  status: CandidateLoadResponse['case']['status'];
  shared_at: string | null;
}

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export const DEMO_COMPANY = {
  company_name: 'Northwind Payments (fictional)',
  stage: 'series_b' as const,
  post_money_valuation_usd: 240_000_000,
  total_raised_usd: 62_000_000,
  fully_diluted_shares: 18_500_000,
  latest_409a_per_share: 2.1,
  last_round_date: '2026-03-15',
};

export const DEMO_LETTER = `Northwind Payments, Inc. (fictional, for the Offer Decoder demo)

Dear Alex,

We are delighted to offer you the position of Senior Software Engineer, based in our New York, NY office, starting on ${inDays(30)}.

Base salary: $205,000 per year, paid semi-monthly.
Annual bonus: target of 10% of base salary, based on company and individual performance.
Sign-on bonus: $15,000, payable with your first paycheck.

Equity: subject to approval by the Board, you will be granted an option to purchase 32,000 shares of common stock as incentive stock options, at an exercise price equal to the fair market value on the date of grant (currently $2.10 per share). The options vest over four years, with 25% vesting on the first anniversary of your start date and the remainder vesting monthly over the following 36 months.

Please sign and return this letter by ${inDays(5)}.`;

function demoExtraction(): Extraction {
  const f = (value: unknown, confidence: 'high' | 'medium' | 'low' | 'missing', source_snippet: string | null = null) => ({
    value: value as never,
    confidence,
    source_snippet,
  });
  const fields = Object.fromEntries(OFFER_FIELDS.map((k) => [k, f(null, 'missing')])) as unknown as Extraction["fields"];
  Object.assign(fields, {
    role_title: f('Senior Software Engineer', 'high', 'the position of Senior Software Engineer'),
    level: f('Senior', 'medium', 'Senior Software Engineer'),
    location: f('New York, NY', 'high', 'based in our New York, NY office'),
    base_salary_usd: f(205_000, 'high', 'Base salary: $205,000 per year'),
    bonus_target_pct: f(0.1, 'high', 'target of 10% of base salary'),
    sign_on_usd: f(15_000, 'high', 'Sign-on bonus: $15,000'),
    equity_type: f('iso', 'high', 'as incentive stock options'),
    shares_granted: f(32_000, 'high', 'an option to purchase 32,000 shares'),
    strike_price_usd: f(2.1, 'medium', 'currently $2.10 per share'),
    vesting_years: f(4, 'high', 'vest over four years'),
    cliff_months: f(12, 'high', '25% vesting on the first anniversary'),
    vesting_schedule_text: f('25% after one year, then monthly over 36 months', 'high', '25% vesting on the first anniversary ... monthly over the following 36 months'),
    start_date: f(inDays(30), 'high', 'starting on'),
    offer_deadline: f(inDays(5), 'high', 'sign and return this letter by'),
  });
  return {
    fields,
    company_facts: { fully_diluted_shares: null, preferred_price_per_share: null, latest_409a_per_share: 2.1, company_name: 'Northwind Payments' },
    document_kind: 'offer_letter',
  };
}

function read(): DemoStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as DemoStore;
      return { ...s, state: CandidateStateSchema.parse(s.state) };
    }
  } catch {
    /* storage unavailable or corrupt: start fresh */
  }
  return { state: CandidateStateSchema.parse({}), versions: [], status: 'created', shared_at: null };
}

let memory: DemoStore | null = null;
function store(): DemoStore {
  memory ??= read();
  return memory;
}
function write(s: DemoStore) {
  memory = s;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode: keep in memory only */
  }
}

const RANKS = ['created', 'opened', 'offer_added', 'scenarios_viewed', 'shared'] as const;
const delay = (ms = 350) => new Promise((r) => setTimeout(r, ms));

export function resetDemo() {
  memory = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

function context() {
  const s = store();
  const latest = s.versions.at(-1);
  if (!latest) throw new BackendError('no_offer', 'Add your offer first.');
  const layers = { candidate: s.state.company_overrides, offer_letter: latest.company_facts, recruiter: DEMO_COMPANY };
  const a = analyse({ offer: latest.offer, company: layers, assumptions: s.state.assumptions });
  return { s, latest, layers, a };
}

export function demoBackend(): CandidateBackend {
  return {
    kind: 'demo',
    async load() {
      const s = store();
      return {
        case: {
          id: 'demo',
          role_title: 'Senior Software Engineer',
          level: 'Senior',
          location: 'New York, NY',
          status: s.status,
          recruiter: { name: 'Ben (demo recruiter)', photo_url: null },
          company: {
            recruiter: DEMO_COMPANY,
            company: {},
            sources: Object.fromEntries(Object.keys(DEMO_COMPANY).map((k) => [k, 'recruiter'])),
          },
          shared_at: s.shared_at,
        },
        state: s.state,
        versions: s.versions,
        bigtech: bigtech.levels as BigTechLevel[],
      };
    },
    async mark(status) {
      const s = store();
      if (RANKS.indexOf(status) > RANKS.indexOf(s.status)) write({ ...s, status });
    },
    async saveState(state) {
      write({ ...store(), state });
    },
    async saveVersion(v: VersionInput) {
      const s = store();
      if (v.id) {
        const versions = s.versions.map((x) => (x.id === v.id ? { ...x, ...v, id: x.id, offer: OfferSchema.parse(v.offer) } : x));
        write({ ...s, versions });
        return versions.find((x) => x.id === v.id)!;
      }
      const version: OfferVersion = {
        id: crypto.randomUUID(),
        version: (s.versions.at(-1)?.version ?? 0) + 1,
        label: v.label,
        created_at: new Date().toISOString(),
        offer: OfferSchema.parse(v.offer),
        field_confidence: v.field_confidence,
        source_snippets: v.source_snippets,
        company_facts: v.company_facts,
      };
      write({ ...s, versions: [...s.versions, version], status: RANKS.indexOf(s.status) < 2 ? 'offer_added' : s.status });
      return version;
    },
    async deleteVersion(id) {
      const s = store();
      write({ ...s, versions: s.versions.filter((v) => v.id !== id) });
    },
    async extractFile() {
      await delay(1200);
      return { ok: true, extraction: demoExtraction() };
    },
    async extractText(text) {
      await delay(900);
      if (text.trim().length < 20) return { ok: false, message: 'Paste the full text of your offer letter.' };
      return { ok: true, extraction: demoExtraction() };
    },
    async explain(comparisonId) {
      await delay();
      const { s, a } = context();
      const comps = s.state.comparisons;
      const chosen = comps.find((c) => c.id === comparisonId) ?? comps[0];
      const comparison = chosen ? runComparison(a, chosen, s.state.assumptions) : null;
      const values = buildNamedValues(a, { comparison });
      return resolveExplanations(null, values, a.flags);
    },
    async negotiate(comparisonId) {
      await delay();
      const { s, latest, a } = context();
      const comps = s.state.comparisons.map((c) => ({ id: c.id, r: runComparison(a, c, s.state.assumptions) }));
      const chosen = comps.find((c) => c.id === comparisonId)?.r ?? comps[0]?.r ?? null;
      const values = buildNamedValues(a, { comparison: chosen, recruiterName: 'Ben' });
      const issues = computeIssues(latest.offer, a, { largestGap: comps.length ? Math.max(...comps.map((c) => c.r.gap)) : null });
      return { ...resolveNegotiation(null, issues, values), issues };
    },
    async benchmark() {
      // The demo has no placement data; the panel shows "Not enough data".
      return null;
    },
    async sharePreview(mode, note) {
      const { s, latest, layers } = context();
      const payload = buildSnapshot({
        offer: latest.offer,
        offerLabel: latest.label,
        company: layers,
        assumptions: s.state.assumptions,
        comparisons: s.state.comparisons,
        mode,
        note,
        roleTitle: 'Senior Software Engineer',
      });
      return { payload, hash: await sha256Hex(canonicalJson(payload)) };
    },
    async shareConfirm(mode, note, hash) {
      const preview = await this.sharePreview(mode, note);
      if (preview.hash !== hash) throw new BackendError('preview_stale', 'Your numbers changed since the preview. Please check the preview again.');
      const shared_at = new Date().toISOString();
      write({ ...store(), status: 'shared', shared_at });
      return { shared_at };
    },
    async shareWithdraw() {
      write({ ...store(), shared_at: null });
    },
    async deleteAll() {
      resetDemo();
    },
    track() {
      /* no analytics in the demo */
    },
  };
}
