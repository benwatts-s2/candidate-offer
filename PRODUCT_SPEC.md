# Product Spec: Offer Decoder (working name)

> Audience: Claude Code (the builder). Read the whole document before writing code.
> Status: v1 spec, revision 2. Items marked **[ASSUMPTION]** were inferred by the PM, not confirmed. Raise them with the product owner before shipping.

---

## 1. Summary

Offer Decoder is a web app that helps candidates understand a start-up job offer, especially the equity. A recruiter creates a "case" with the company's details and sends the candidate a private magic link. The candidate uploads their offer letter (or fills in a guided form) and gets:

1. A plain-English breakdown of what they were actually offered.
2. Bear / base / bull equity scenarios with editable assumptions.
3. What it would cost them to keep their options if they left early.
4. A comparison against a big-tech offer, a competing start-up offer, and market benchmarks.
5. A prioritised list of questions to ask and things to negotiate.

The tool is **candidate-private by default**. The candidate can opt in to share a summary with the recruiter.

### 1.1 Problem

Start-up offers are hard to evaluate. Candidates see "20,000 options" or "$150k of equity" with no idea what that is worth. They don't know the share count, dilution, strike price, preference stack or exercise window. They compare against big-tech offers (liquid RSUs, known value) and can't tell if the start-up offer is good. Their biggest unspoken fear is being trapped: leaving early and having to find cash to keep their options. Result: candidates decline good offers out of fear, accept bad ones out of ignorance, or stall because the offer feels opaque.

### 1.2 Why this works for recruiters (v1 business case)

Free internal tool used on the Storm2 desk (US-facing, Series A–C FinTech, engineering hires, primarily NYC) to:
- Increase offer acceptance and shorten time from offer to acceptance by removing the "I don't understand this" stall.
- Differentiate the recruiter as an adviser, not a middleman.
- Surface (opt-in) the candidate's real concerns to the recruiter early.

No billing in v1. Architecture must not block adding orgs and billing later.

### 1.3 Trust model

The recruiter is paid when the candidate accepts, and sophisticated candidates know it. The product earns trust by being transparent rather than claiming neutrality:
- **Neutral branding.** The product is "Offer Decoder", with "Sent to you by [recruiter name]" on the welcome screen. No Storm2 logo on the candidate analysis screens. **[ASSUMPTION]**
- **Public methodology page** (`/methodology`, no login) listing every default assumption, its value and its source, generated from `config/assumptions.ts` so it can never drift from the code.
- Defaults are deliberately conservative (see 6.2–6.4). The tool must never be tuned to make offers look better.
- Candidate data is invisible to the recruiter unless shared (enforced in the database, see 11.2).

### 1.4 Success metrics (v1)

**Business outcome (the metrics that prove it works):**

| Metric | Target |
|---|---|
| Offer acceptance rate, cases using the tool vs the desk's previous 12 months (baseline from Bullhorn) | +5 percentage points **[ASSUMPTION]** |
| Median days from offer received to accepted, tool vs baseline | −25% |

To measure these, the recruiter records `offer_received_at`, `outcome` (accepted / declined / withdrawn / pending) and `outcome_at` on every case.

**Product health:**

| Metric | Target |
|---|---|
| Link open rate (sent → opened) | >70% |
| Completion rate (opened → viewed scenarios screen) | >50% |
| Opt-in share rate (completed → shared with recruiter) | >30% |
| Time from upload to first insight | <90 seconds |
| Extraction field accuracy (before user correction) | >90% on core fields |
| Qualitative: recruiter says it helped close | Collected via 5-question survey after 20 cases |

---

## 2. Locked decisions (from product discovery)

| Area | Decision |
|---|---|
| Primary user | Candidate, reached via recruiter (recruiter-sent link) |
| Access | Unique magic link, **no signup** for candidates. Recruiters log in. |
| Offer input | Upload offer letter (PDF/image/pasted text) → AI extraction → candidate confirms. Guided form fills gaps / is the fallback. |
| Core outputs in v1 | Equity scenarios (bear/base/bull), leave-early cost, compare vs big tech / competing start-up / market, negotiation questions |
| Explicitly NOT a standalone v1 output | Plain-English term explainer is built in as inline tooltips and a glossary, not a dedicated section |
| Geography / equity | US only. ISOs, NSOs, RSUs. |
| Company data | **Recruiter pre-fills**. Recruiter can also send the hiring company a separate link to fill in cap-table fields directly (see 6.8). Candidate can override in their private copy. |
| Benchmarks | Storm2's own anonymised placement data + public sources |
| Recruiter visibility | Candidate-private by default. Opt-in share of a snapshot. Otherwise the recruiter sees only status (created / opened / offer added / scenarios viewed / shared). |
| Branding | Neutral product brand + public methodology page (see 1.3) |
| Business model | Free internal tool. No billing in v1. |
| Equity maths | Deterministic engine in code, editable assumptions. Claude **explains** results and **cannot output numbers** (placeholder system, 7.2). |
| Data handling | Extract → delete the uploaded file → keep structured fields only. Candidate can delete their case anytime. |
| Stack | React + Vite + TypeScript, Supabase (Postgres, Auth, Storage, Edge Functions), Claude API |

---

## 3. Scope

### 3.1 In scope (v1)

- Recruiter: login, create case with company pre-fill, generate/copy/revoke candidate link, generate company info-request link, see case status, record offer outcome, view opted-in shared summaries.
- Company contact: one-time form to supply cap-table fields (no account).
- Candidate: open link, upload/paste/form, confirm extracted data, offer at a glance, equity scenarios with sliders, leave-early cost, comparison (big tech, competing start-up, market), offer versions and diff, negotiation questions, optional share, delete my data.
- Deterministic engine (shared TypeScript package, unit tested) covering ownership, dilution with growing preference stack, waterfall, discounting, big-tech comp with refreshers, break-even, leave cost, dollar-to-share conversion.
- Claude-powered: offer extraction, plain-English explanations, negotiation questions (placeholder-only numbers).
- Seeded benchmark data and a big-tech level table.
- Public methodology page. Privacy controls, disclaimers, privacy-safe analytics.

Milestone M8 (competing start-up offer, offer versions, company info-request link) is the first thing to cut to v1.1 if time is short.

### 3.2 Out of scope (v1). Do not build

- UK/EU equity (EMI options, UK tax), non-USD currency.
- Full tax modelling (AMT, 83(b), QSBS calculations). v1 uses flat editable rates plus **educational flags** (see 6.7). **[ASSUMPTION]**
- Participating preferences, multiple liquidation multiples, per-series conversion decisions (v1 uses the pooled simplified waterfall in 6.3).
- Crunchbase or any external company-data auto-fill.
- Candidate accounts, payments, multi-tenant orgs, white-labelling.
- Live chat with Claude about the offer (v2).
- Mobile native apps. Responsive web must work well on phones, because most candidates open the link on mobile.

---

## 4. Users and flows

### 4.1 Personas

**Recruiter (Ben and his team):** creates cases, sends links, wants candidates informed and closing faster. Technical comfort: high, but time-poor. Needs case creation in under 60 seconds.

**Candidate:** senior engineer, often with a big-tech background or a competing start-up offer. Smart but not an equity expert. Suspicious of recruiters, so they need to feel the tool is on their side. Often has an offer deadline within days. Opens on mobile, often late evening.

**Company contact (hiring manager, founder or finance lead at the client):** asked to supply fully diluted shares, 409A, preference stack and investor ownership. Wants it quick and confidential. Sees nothing about the candidate's analysis.

### 4.2 Recruiter flow

1. Log in (email magic link, allowlisted emails).
2. "New case" → role, level, location, offer details if known, company context (5.1).
3. Save → unique candidate link → copy / send (copy button, plus prefilled email/LinkedIn message text).
4. Optional: "Request numbers from the company" → company link with prefilled message to send the client.
5. Dashboard: cases with status chips: Created → Opened → Offer added → Scenarios viewed → Shared. Company request chip: Requested / Submitted.
6. Record `offer_received_at` and outcome on the case.
7. If the candidate shares: open the shared summary (read-only snapshot).

### 4.3 Candidate flow

1. Open link → welcome screen ("Sent to you by [recruiter]"), privacy promise first ("Your offer details are private. Your recruiter only sees them if you choose to share."), link to methodology.
2. Add offer: drag-and-drop PDF / photo / paste text, or "Enter manually".
3. Confirm: extracted fields in an editable form. Low-confidence or missing fields highlighted ("We couldn't find this. Check your letter or ask the company").
4. Offer at a glance.
5. Equity scenarios (sliders).
6. If you leave early.
7. Compare (big tech / competing start-up / market).
8. Questions to ask / negotiation.
9. Revised offer? Add a new version and see what changed.
10. Share with recruiter (optional) / Delete my data.

---

## 5. Data inputs

### 5.1 Company context

Source per field is one of: `recruiter`, `company`, `offer_letter`, `candidate`, `default`. Every value the candidate sees shows its source chip ("Provided by the company", "Provided by your recruiter", "From your offer letter", "Your assumption", "Default assumption"). Precedence: candidate override > company > offer_letter > recruiter > default.

| Field | Type | Required | Notes |
|---|---|---|---|
| company_name | text | yes | |
| stage | enum: seed, series_a, series_b, series_c, later | yes | Drives defaults |
| last_round_date | date | no | |
| last_round_size_usd | number | no | |
| post_money_valuation_usd | number | no | |
| total_raised_usd | number | no | Today's preference stack (1× assumed) |
| fully_diluted_shares | number | no | Critical. If missing, flagged |
| investor_ownership_pct | number | no | Share of FD held by preferred investors today. Default by stage (6.2) |
| latest_409a_per_share | number | no | |
| preferred_price_per_share | number | no | If absent: post_money / fully_diluted_shares |
| runway_months | number | no | Risk framing only |
| notes | text | no | Recruiter-only, never shown to candidate |

### 5.2 Offer (extracted or manual)

| Field | Type | Notes |
|---|---|---|
| role_title, level | text | |
| location | text | e.g. New York, NY (remote flag) |
| base_salary_usd | number | |
| bonus_target_usd or pct | number | |
| sign_on_usd | number | |
| equity_type | enum: iso, nso, rsu, mix, unknown | |
| shares_granted | number | null if equity stated in dollars or % |
| equity_stated_usd | number | e.g. "$150,000 of equity" |
| equity_conversion_basis | enum: preferred, 409a, stated_other, unknown | Which price converts dollars to shares |
| ownership_pct_stated | number | e.g. "0.1% of the company" |
| strike_price_usd | number | null for RSUs |
| vesting_years | number | default 4 |
| cliff_months | number | default 12 |
| vesting_schedule_text | text | Raw text for display |
| exercise_window_post_termination_days | number | Default assumption 90 if not stated, flagged |
| early_exercise_allowed | boolean/unknown | |
| acceleration_terms | text | single/double trigger, if present |
| start_date | date | |
| offer_deadline | date | Shown as a countdown if present |
| other_benefits_text | text | Not modelled |
| field_confidence | map<field, high/medium/low/missing> | Set by extractor |

### 5.3 Comparison offers (optional, one or more)

Each comparison has `kind`:

- **`bigtech`**: pick company + level + location from the big-tech table, or enter manually: base, bonus, sign-on, initial RSU grant (total value and vesting schedule, e.g. Amazon 5/15/40/40), annual refresher value, assumed stock growth. All numbers editable because published ranges go stale.
- **`startup`**: a competing start-up offer. Same fields as 5.2 plus a company context (5.1) entered by the candidate, with stage defaults. Runs through the identical engine.
- **`manual_cash`**: a simple cash-only alternative (e.g. stay at current job).

### 5.4 Offer versions

A case holds an ordered list of offer versions (v1 = original, v2 = revised after negotiation, ...). Each version has a label ("Original", "After counter"), a date and the full 5.2 payload. The latest version is the active one. The engine can diff any two versions (6.9).

---

## 6. Core logic

All numeric logic lives in `packages/engine`: pure TypeScript functions, no I/O, fully unit tested. It runs client-side (for instant slider feedback) and server-side (for share snapshots). **No number shown to the user may come from an LLM.**

All defaults live in `config/assumptions.ts`, each with `value`, `label`, `rationale` and `source`. The methodology page renders this file.

### 6.1 Ownership and shares

```
price_pref     = preferred_price_per_share ?? post_money / fully_diluted_shares
shares         = shares_granted
              ?? equity_stated_usd / conversion_price          (see 6.6)
              ?? ownership_pct_stated * fully_diluted_shares
ownership_now  = shares / fully_diluted_shares
paper_value    = shares * price_pref     (label: "headline paper value, not what you'd receive")
fair_value_409a= shares * latest_409a_per_share
exercise_cost  = shares * strike_price   (options only; 0 for RSUs)
```

If `fully_diluted_shares` is unknown: show a prominent "Ask for the fully diluted share count" prompt, let the candidate type an estimate, and mark all derived outputs as **estimate**.

### 6.2 Future rounds, dilution and the growing preference stack

The candidate edits a list of future rounds before exit. Each round has: dilution `d_i` (new investors' share of post-money), option-pool refresh `r_i` (applied pre-money), and valuation step-up `s_i` (this round's post-money ÷ previous post-money).

Defaults by current stage **[ASSUMPTION: starting points, to be reviewed by the product owner from desk experience before launch]**:

| Current stage | Future rounds (dilution d, step-up s) | Investor ownership today (default) |
|---|---|---|
| seed | A (20%, 3×), B (18%, 2.5×), C (15%, 2×) | 25% |
| series_a | B (18%, 2.5×), C (15%, 2×), D (12%, 1.75×) | 40% |
| series_b | C (15%, 2×), D (12%, 1.75×) | 55% |
| series_c | D (12%, 1.75×), pre-IPO (8%, 1.5×) | 65% |

Option-pool refresh default `r_i` = 3% per round.

For each round in order:

```
post_i     = post_{i-1} * s_i                     (post_0 = current post-money)
raise_i    = d_i * post_i
o          = o * (1 - r_i) * (1 - d_i)            (candidate ownership)
p_inv      = p_inv * (1 - r_i) * (1 - d_i) + d_i  (investor ownership)
pref_stack = pref_stack + raise_i                 (pref_stack_0 = total_raised_usd)
```

Outputs: `ownership_exit`, `investor_ownership_exit`, `pref_stack_exit`, plus a per-round table for the UI ("After Series C you'd own 0.14%, and investors would be owed $337.5M before common shareholders get anything").

All modelled rounds are assumed to happen before exit.

### 6.3 Exit scenarios and simplified waterfall

Three scenarios with editable exit equity value (E), years to exit (T) and probability:

| Scenario | Default exit value E | Default probability | Default T |
|---|---|---|---|
| Bear | 0.75 × pref_stack_exit (below the stack) | 50% | 5 yrs |
| Base | 3 × current post-money | 35% | 6 yrs |
| Bull | 10 × current post-money | 15% | 7 yrs |

**[ASSUMPTION]** on all defaults. UI note: "Most start-ups don't reach a large exit. The bear case is a realistic outcome, not a worst case."

**Pooled waterfall** (all preferred treated as one class of non-participating 1× preference; labelled "simplified" in the UI):

```
investors_convert = p_inv_exit * E >= pref_stack_exit

if investors_convert:
    gross = ownership_exit * E
else:
    remaining = max(0, E - pref_stack_exit)
    gross     = (ownership_exit / (1 - p_inv_exit)) * remaining

vested_fraction = 0 if months_employed < cliff_months
                  else min(1, months_employed / (vesting_years * 12))
gross_vested    = gross * vested_fraction
net_pretax      = gross_vested - exercise_cost * vested_fraction
net_after_tax   = net_pretax - max(0, net_pretax) * exit_tax_rate     (default 25%, labelled "rough")
pv              = net_after_tax / (1 + discount_rate) ^ T             (6.4)
```

Per scenario show: gross, net after tax, present value, and the probability-weighted expected present value (labelled "expected value, not a forecast"). Show both "if you stay through full vest" and "if you leave at month X" (slider).

### 6.4 Discounting

Start-up equity is illiquid and years away; big-tech RSUs are cash within a year. Every comparison uses present value.

```
discount_rate default 12% per year (editable, 0–30%)   [ASSUMPTION]
pv(x, t) = x / (1 + discount_rate) ^ t
```

Cash and RSU vests are discounted by the year they're received (year 1 = t 1). Exit proceeds are discounted at T. A tooltip explains: "Money you might get in 6 years is worth less than money you get next year, partly because of the risk and partly because you could invest it."

### 6.5 Big-tech, competing start-up and market comparison

**Big tech, year n (n = 1..4):**

```
initial_vest_n = initial_grant_value * vest_schedule[n] * (1 + stock_growth) ^ (n - 1)
refresh_vest_n = refresher_annual * (n - 1) / 4 * (1 + stock_growth) ^ (n - 1)
                 (one refresher granted at each anniversary, each vesting evenly over 4 years)
bigtech_total_n = base + bonus + (sign_on if n == 1) + initial_vest_n + refresh_vest_n
```

Defaults: `refresher_annual` = 25% of initial annual grant value, `stock_growth` = 0%. **[ASSUMPTION]**

**Start-up, year n:** `cash_n = base + bonus + (sign_on if n == 1)` (liquid), plus equity (illiquid, from 6.3).

**Competing start-up:** run the full engine (6.1–6.4) on the competing offer and show both side by side: cash by year, expected PV of equity, leave-early cost, flags.

**Chart:** years 1–4, liquid and illiquid stacked separately, so the candidate sees guaranteed vs speculative value.

**Break-even exit value (headline insight):**

```
gap = Σ pv(bigtech_total_n, n) - Σ pv(cash_n, n)       over n = 1..4
Find E* such that pv(net_after_tax(E*, full vest), T_base) = gap
```

Solve by bisection on E between 0 and 1000 × post-money; net_after_tax is non-decreasing in E. If gap ≤ 0, show "The start-up's cash alone matches or beats the big-tech offer." Display: "For this offer to match the big-tech offer, the company needs to exit for about $X (Y× today's valuation) in Z years." The same calculation works against a competing start-up's expected PV.

**Market benchmark panel:** for role + level + location show p25/p50/p75 base and total comp where data exists, with sample size and "as of" date. If n < 5, show "Not enough data", not a number.

### 6.6 Dollar-denominated equity

When the offer states equity as a dollar amount:

```
conversion_price = preferred price if basis == preferred or unknown
                   409A price      if basis == 409a
shares           = equity_stated_usd / conversion_price
```

If the basis is `unknown`, assume preferred (the less generous reading, so the candidate isn't misled), raise a flag and add the question "Which share price did you use to convert my equity to a share count?" Always show three numbers side by side: share count, value at preferred price, value at 409A price, with an explainer: "Companies usually quote equity at the investors' price. Your options' fair value today is lower."

### 6.7 Leave-early cost

The candidate picks a leave month (slider, default 24). For options:

```
vested_shares   = shares * vested_fraction(month)
cash_to_exercise= vested_shares * strike_price
spread          = vested_shares * max(0, latest_409a_per_share - strike_price)
tax_now         = spread * ordinary_tax_rate   if NSO   (default 35%, editable)  [ASSUMPTION]
                  0, plus AMT flag             if ISO   (show spread as "may count toward AMT")
cash_needed     = cash_to_exercise + tax_now
deadline_days   = exercise_window_post_termination_days
```

Headline card: "If you leave at month 24, you'd need about $X within 90 days to keep your 20,000 vested options. Otherwise you lose them." If the window is extended (≥ 1 year) show it as a positive. RSUs: show that vested RSUs are kept but may be illiquid until exit. If early exercise is allowed, mention it as an alternative with an 83(b) flag.

### 6.8 Company info request

The recruiter generates a company link for a case. The company contact sees a short form: fully diluted shares, latest 409A, preferred price, total raised / preference stack, investor ownership %, post-money, and optional notes. Copy at the top: "Your answers are used only to help your candidate understand their offer. You won't see their analysis." Submitted values merge into the case's company context with source `company`. The candidate sees "Provided by the company" chips. The company link is single-use (editable until submitted), expires after 14 days and is revocable.

### 6.9 Offer version diff

`diffOffers(a, b)` returns changed fields plus engine deltas: year-1 cash, 4-year cash PV, expected equity PV, leave-early cost, break-even exit. UI: "Your revised offer adds $X in year-1 cash and $Y in expected equity value."

### 6.10 Educational flags (rule-based, not calculations)

Shown as chips with a plain-English "why this matters" popover, each linked to a glossary entry:
- **Short exercise window** (≤ 90 days) → flag. Extended window → positive.
- **Equity stated in dollars, basis unknown** (6.6).
- **ISO $100k limit** and AMT exposure (generic explainer).
- **83(b) election**: 30-day deadline if early exercise or restricted stock is offered.
- **QSBS**: possible tax benefit, "ask a tax adviser".
- **Strike vs 409A vs preferred price**: why strike is below the headline price.
- **No share count / no FD count**: red flag, "you can't value this without it".
- **No acceleration** on acquisition: informational.
- **Large preference stack vs valuation** (pref_stack_exit > 50% of base exit): "Investors are owed a lot before you get paid."

All copy human-reviewed, with an "as of" date and a "not tax advice" note.

### 6.11 Negotiation and questions to ask

Hybrid:
1. Rules engine produces candidate-specific issues (missing fields, flags, gap vs benchmark, short exercise window, low equity vs level, unfavourable dollar conversion, large leave-early cost) with severity.
2. Claude turns the structured issues into: (a) a prioritised "Questions to ask the company" list (max 8), (b) "Things you can reasonably negotiate" (max 5) with rationale, (c) a short suggested message to the recruiter (editable, copy button).

Tone: balanced and factual, never "you're being ripped off". Never advise accepting or declining. Numbers only via placeholders (7.2).

---

## 7. AI integration (Claude API, server-side only)

All calls go through Supabase Edge Functions. The API key never reaches the browser. Model ID in an env var (default `claude-sonnet-5-5`).

### 7.1 Extraction (`extract-offer`)

- Input: PDF/image/pasted text (PDF and images sent as native document/image content).
- Structured output matching 5.2 plus `field_confidence` and `source_snippet` per field (short excerpt, so the UI can show "we read this from…").
- Rules: extract only what is stated, never guess. Missing = `null` + confidence `missing`. Numbers as numbers. Dollar or percentage equity goes into `equity_stated_usd` / `ownership_pct_stated`, never converted by the model. Capture `equity_conversion_basis` only if the letter states it.
- After extraction, **delete the uploaded file from storage immediately** (finally block), plus a scheduled sweeper deleting anything older than 1 hour as a safety net.
- Validate with Zod. On failure retry once, then fall back to the manual form with a friendly message.
- This is the only Claude call allowed to output numbers; they are always shown to the candidate for confirmation before use.

### 7.2 Placeholder system (all generated text)

Claude never writes numerals in explanations or negotiation text. Instead:

1. The edge function sends Claude the engine output as a dictionary of **named values** (e.g. `base_net_after_tax`, `breakeven_exit_multiple`, `leave_cost_month_24`) with descriptions, not the formatted numbers.
2. Claude writes text using `{{key}}` placeholders only, e.g. "In the base case you'd take home about {{base_net_after_tax}}."
3. Validation, in code:
   - Every `{{key}}` must exist in the dictionary.
   - After removing placeholders, the text must contain **no digits**.
   - On failure: retry once, then use a hand-written template string for that block.
4. Code substitutes formatted values (currency, %, multiples, durations) from the engine output.

This makes invented figures impossible rather than just detectable.

### 7.3 Explanations (`explain-results`)

Input: named values + flags. Output: structured blocks: offer summary (3–4 sentences), one paragraph per scenario, leave-early explainer, comparison takeaway, "what this means" per flag. Smart non-expert reading level, no jargon without a tooltip, ≤ 120 words per block.

### 7.4 Negotiation (`generate-negotiation`)

See 6.11. Same placeholder rules.

### 7.5 Limits

Rate limit per case token (10 extractions and 30 generations per day). Log token usage per case for cost tracking.

---

## 8. Screens (candidate)

Mobile-first, single column, progress indicator, calm and trustworthy. Reading time per screen under 60 seconds. Offer deadline countdown in the header if known.

1. **Welcome**: "Sent to you by [recruiter name/photo]", privacy promise, "Start", "How it works" in three bullets, link to methodology.
2. **Add your offer**: upload dropzone / camera / paste / "Enter manually".
3. **Confirm details**: editable form grouped as Cash / Equity / Terms. Each field shows source chip and confidence badge. Missing items at the top as "Things to find out".
4. **Offer at a glance**: year-1 cash; equity in plain English ("You'd own about 0.2% of the company today"); share count, preferred value and 409A value side by side; guaranteed vs speculative; flag chips.
5. **Equity scenarios**: three scenario cards plus chart; per-round dilution table showing ownership and preference stack growing; assumptions panel (sliders for dilution, step-up, exit value, years, probabilities, tax, discount rate); "Reset to defaults"; info tooltip on every number. Persistent banner: "Estimates based on assumptions. Not financial advice."
6. **If you leave early**: leave-month slider, cash-needed headline, deadline, what happens to unvested shares, early-exercise note.
7. **Compare**: tabs for big tech / competing start-up / cash alternative. Year-by-year liquid vs illiquid chart, **break-even exit value** headline, side-by-side start-up comparison, market benchmark panel.
8. **Questions & negotiation**: prioritised lists, copyable message, "Send to my recruiter" (opens share flow).
9. **Offer versions**: "Got a revised offer?" → add a version (upload or edit a copy) → diff view (6.9).
10. **Share / delete**: choose what to share (summary only, or summary + assumptions), preview exactly what will be shared, confirm. "Delete my data" hard-deletes the case's candidate data.

A glossary drawer is available from every screen. Entries are static, human-reviewed content in `content/glossary.json`.

## 9. Screens (recruiter, company, public)

1. **Login**: magic link.
2. **Cases list**: search, status chips, company-request chip, outcome, "New case".
3. **New/edit case**: form per 5.1 plus role/level/location. Live preview of the candidate welcome screen.
4. **Case detail**: candidate link (copy/regenerate/revoke); company request link (generate/copy/revoke, status); status timeline; offer received date and outcome; shared snapshot if any (read-only); prefilled message templates.
5. **Benchmarks admin (minimal)**: CSV import for placement data with column mapping and anonymisation check (see 10).
6. **Company form** (token link, no login): 6.8.
7. **Methodology** (public): every assumption from `config/assumptions.ts` with value, rationale, source; how the waterfall and discounting work; limitations.
8. **Recruiter outcomes view**: acceptance rate and median days to accept for tool cases vs the baseline figure entered by an admin.

---

## 10. Benchmark data

- `benchmarks` table seeded from Storm2 placement data via a CSV import script: role family, level, location, base, bonus, equity (% and strike), company stage, year. **Anonymise on import**: drop company and candidate names, round to nearest $5k, bucket dates by quarter, suppress cells with n < 5.
- `bigtech_levels` table: company, level, location, base range, annual stock range, vesting schedule, typical refresher, bonus %, source, as_of. Seed by hand from public data (JSON).
- The UI always shows sample size and as-of date. No benchmark is shown without both.
- **[ASSUMPTION]** Use of placement data requires internal approval from Storm2/Levin before launch.

---

## 11. Technical architecture

```
/apps/web            React + Vite + TS + Tailwind, React Router, TanStack Query, Recharts
/packages/engine     Pure TS engine + unit tests (Vitest)
/packages/schema     Zod schemas shared between web and edge functions
/supabase/migrations SQL migrations
/supabase/functions  extract-offer, explain-results, generate-negotiation, case-access,
                     company-access, share-snapshot, delete-case, sweep-uploads
/content             glossary.json, flags.json, fallback-templates.json (reviewed copy)
/config              assumptions.ts (defaults + rationale + source)
```

### 11.1 Data model (Postgres / Supabase)

```sql
recruiters(id uuid pk references auth.users, name text, photo_url text, is_admin bool, created_at)

cases(
  id uuid pk, recruiter_id uuid fk, candidate_label text,          -- optional, recruiter-entered
  role_title text, level text, location text,
  company jsonb, company_sources jsonb,                             -- 5.1 values + source per field
  status text check (status in ('created','opened','offer_added','scenarios_viewed','shared')),
  token_hash text unique, token_expires_at timestamptz, revoked_at timestamptz,
  offer_received_at date, outcome text check (outcome in ('pending','accepted','declined','withdrawn')),
  outcome_at date,
  created_at, updated_at
)

company_info_requests(
  id uuid pk, case_id fk, token_hash text unique, expires_at, revoked_at,
  submitted_at timestamptz, payload jsonb
)

candidate_state(                                                    -- candidate-private
  case_id uuid pk fk, company_overrides jsonb, assumptions jsonb, comparisons jsonb, updated_at
)

offer_versions(                                                     -- candidate-private
  id uuid pk, case_id fk, version int, label text,
  offer jsonb, field_confidence jsonb, created_at,
  unique(case_id, version)
)

shared_snapshots(id uuid pk, case_id fk, payload jsonb, shared_at)  -- only if candidate opts in

benchmarks(id, role_family, level, location, stage, base_usd, bonus_usd, equity_pct, year, n int)
bigtech_levels(id, company, level, location, base_min, base_max, stock_min, stock_max,
               vest_schedule jsonb, refresher_typical, bonus_pct, source, as_of)
baseline_metrics(id, label, acceptance_rate, median_days_to_accept, period, entered_by, created_at)
events(id, case_id, type text, meta jsonb, created_at)              -- no offer values
usage(case_id, date, extractions int, generations int, tokens bigint)
```

### 11.2 Access and security (critical)

- Recruiters authenticate with Supabase Auth. RLS: a recruiter can read/write only their own `cases`, `company_info_requests` and `shared_snapshots` for those cases.
- **Recruiters have no RLS access to `candidate_state` or `offer_versions`.** This enforces candidate-private. Write RLS tests proving it.
- Candidates and company contacts have no Supabase accounts. Links carry a 256-bit random token; only the hash is stored. All their reads/writes go through `case-access` / `company-access` edge functions (service role), which validate token, expiry and revocation and scope to one case.
- The company link can write only company fields and can read nothing about the candidate.
- Candidate tokens expire after 60 days (configurable), are revocable, and are dead once the candidate deletes their data.
- Uploads: private bucket, signed URLs, 10 MB limit, MIME allowlist (pdf, png, jpeg, heic, txt), deleted after extraction.
- Never log offer values or document text (edge function logs and analytics included).
- `Referrer-Policy: no-referrer` and `noindex` on candidate and company pages. Strict CSP.
- Use the strictest available Claude API data-retention setting and document the choice.

### 11.3 Privacy, compliance and confidentiality

- Plain-English privacy notice linked from the welcome screen: what's collected, that files are deleted after reading, who can see what, how to delete.
- "Delete my data" hard-deletes `candidate_state`, `offer_versions` and `shared_snapshots` for the case and revokes the token. Test end to end.
- Disclaimer on every analysis screen and in shared snapshots: "Informational estimates based on assumptions. Not financial, tax or legal advice."
- **Client confidentiality [ASSUMPTION, must be confirmed before launch]:** candidates will upload offer letters issued by Storm2's clients, and company contacts will submit cap-table data. Check this against Storm2's client terms of business. Mitigations built in: files deleted after extraction, candidate data invisible to recruiters by default, company data visible only within that case, and nothing reused in benchmarks without anonymisation.
- **[ASSUMPTION]** Candidates are US-based (CCPA-style handling); the operating entity is UK-based, so confirm UK GDPR obligations.

---

## 12. Later (not v1, but don't block)

- Auto-fill company data from Crunchbase with candidate/recruiter override.
- Crowdsourced anonymised benchmark growth from completed analyses.
- Orgs/teams, white-label, Stripe billing (free for candidates, paid by agencies).
- UK EMI/tax, multi-currency.
- Participating prefs, per-series waterfall, QSBS/AMT calculators.
- Secondary / tender offer modelling.
- Conversational "ask about my offer" assistant.
- PDF export of the candidate's analysis.

---

## 13. Tone, design and copy principles

- Candidate voice: calm, on-your-side, plain English. On first use, "strike price" becomes "the price you'd pay to buy each share (strike price)".
- Never alarmist. Be honest about uncertainty. Prefer "ask" over "demand".
- Show assumptions next to every number. Anything estimated is labelled "estimate".
- Conservative defaults. If in doubt, a default should make the offer look slightly worse, not better.
- Visuals: clean, light, generous whitespace, one accent colour, WCAG AA contrast, charts readable on a 375px screen. No casino imagery (no rockets or moons).
- Recruiter UI: dense and fast, a functional internal tool.

---

## 14. Analytics (privacy-safe)

Events without offer values: link_opened, upload_started, extraction_succeeded/failed, manual_form_used, fields_corrected_count, scenarios_viewed, assumption_changed (slider name only), leave_cost_viewed, compare_viewed (kind only), version_added, negotiation_viewed, share_clicked, share_completed, data_deleted, company_request_sent, company_request_submitted. First-party `events` table only, no third-party trackers on candidate or company pages.

---

## 15. Engine test fixtures (must pass)

Shared base inputs: shares N = 40,000; FD = 20,000,000; post-money $200M; total raised $50M; investor ownership today 40%; strike $1.20; 409A $3.00; 4-year vest, 12-month cliff. Future rounds: two rounds, d = 20% then 15%, step-up 2.5× each, pool refresh 0%.

| # | Case | Inputs | Expected |
|---|---|---|---|
| 1 | Ownership | base | ownership_now 0.2% |
| 2 | Dilution | base | retention 0.68; ownership_exit 0.136% |
| 3 | Rounds | base | post_1 $500M, raise_1 $100M; post_2 $1,250M, raise_2 $187.5M |
| 4 | Pref stack | base | pref_stack_exit $337.5M |
| 5 | Investor ownership | base | p_inv after round 1 = 0.52; exit = 0.592 |
| 6 | Convert | E = $2,500M, full vest | investors_convert true; gross $3,400,000; net pre-tax $3,352,000 |
| 7 | Below prefs | E = $300M | investors_convert false; gross $0 |
| 8 | Partial recovery | E = $500M | investors_convert false; remaining $162.5M; gross $541,666.67 (±$0.01) |
| 9 | Cliff | leave at month 8 | vested_fraction 0 |
| 10 | Discounting | $100,000, rate 12%, t = 6 | pv ≈ $50,663 (±$1) |
| 11 | Leave cost (NSO) | leave month 24, ordinary rate 35% | vested 20,000; cash_to_exercise $24,000; spread $36,000; tax $12,600; cash_needed $36,600 |
| 12 | Leave cost (ISO) | same, ISO | tax_now $0; AMT flag raised; cash_needed $24,000 |
| 13 | Dollar equity | $150,000, basis preferred, price $10 | shares 15,000; value at 409A $45,000; basis-unknown flag only when basis unknown |
| 14 | Big-tech refresher | initial grant $400k over 4 yrs even, refresher $25k/yr, growth 0 | refresh_vest years 1–4 = $0, $6,250, $12,500, $18,750 |
| 15 | Break-even | any generated case | pv(net_after_tax(E*)) equals gap within $1; returns "cash alone matches" when gap ≤ 0 |
| 16 | Placeholder validator | text with a stray digit, or an unknown key | rejected; fallback template used |

---

## 16. Build plan

| Milestone | Deliverable | Acceptance criteria |
|---|---|---|
| M0 Setup | Monorepo, Supabase project, CI, lint, Vitest | CI green; empty app deploys |
| M1 Engine | `packages/engine`: 6.1–6.7, 6.9, `config/assumptions.ts` | Fixtures 1–15 pass; 100% of engine functions covered |
| M2 Recruiter | Auth, RLS, case create/list/detail, links, outcome fields | Case + link in < 60s; RLS tests prove one recruiter cannot read another's cases |
| M3 Candidate core | Token access, manual form, at a glance, scenarios, leave-early | Full manual flow on a 375px screen; tests prove recruiter cannot read `candidate_state` or `offer_versions` |
| M4 Extraction | `extract-offer`, confirm screen, file deletion | 10 sample offer letters ≥ 90% core-field accuracy; file gone within 60s; failure falls back to form |
| M5 Compare + benchmarks | Big-tech compare, break-even, benchmark import, methodology page | Break-even shown; no benchmark with n < 5; sources/as-of visible; methodology renders from config |
| M6 AI explain + negotiation | `explain-results`, `generate-negotiation`, placeholder system | Fixture 16 passes; no generated block contains a digit outside placeholders |
| M7 Share, delete, polish | Opt-in share, delete-my-data, disclaimers, analytics, outcomes view, a11y | Share preview matches payload exactly; delete verified end to end; Lighthouse a11y ≥ 95 |
| M8 (cut to v1.1 if needed) | Competing start-up compare, offer versions + diff, company info request | Competing offer runs through same engine; diff shows engine deltas; company link cannot read candidate data (tested) |

Build in this order. Do not start a screen's UI before its engine function exists.

---

## 17. Open questions for the product owner

1. **Placement data:** is Storm2/Levin approval needed to use anonymised offer data? Who supplies the CSV and what columns exist?
2. **Client confidentiality:** do Storm2's client terms allow candidates to upload client offer letters, and clients to submit cap-table data, to a Storm2 tool?
3. **Default assumptions** (6.2–6.5): sanity-check dilution, step-ups, investor ownership, scenario probabilities, discount rate and refresher defaults against desk experience.
4. **Baseline metrics:** pull acceptance rate and median days from offer to acceptance for the last 12 months from Bullhorn.
5. **Sample offer letters:** 10 anonymised real examples for extraction testing (M4), ideally including at least two with equity quoted in dollars.
6. **Tax scope:** confirm flat rates plus educational flags are enough for v1.
7. **Domain/hosting** and which email addresses are allowlisted for recruiter login.
