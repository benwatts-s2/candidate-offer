# Build decisions and open items

Where the build interprets, extends or departs from `PRODUCT_SPEC.md`, and what's still open. Each item says why.

## Interpretations and deviations

1. **Under-water options floor at zero** (6.3). The spec's formula `net_pretax = gross_vested − exercise_cost × vested_fraction` goes negative when the shares are worth less than the strike. Nobody would exercise in that case, so we floor at zero and say so in the UI and on `/methodology`. Fixture 7 still holds (gross = $0). This also keeps net proceeds non-decreasing in E, which the break-even bisection relies on.
2. **Unknown total raised** (5.1). The spec doesn't say what to do. We estimate the preference stack as investor ownership × post-money, which usually overstates it (conservative), flag it, and mark outputs as estimates.
3. **`later` stage defaults** reuse the Series C path. The spec's table has no `later` row.
4. **Mixed or unknown equity type** is modelled with NSO tax treatment (more cautious), and flagged.
5. **Domain terms with digits.** "No digits" would block "409A" and "83(b)", which the explanations need. The validator allows exactly `409A`, `83(b)` and `401(k)`. It also rejects number words ("two", "million", "percent"…) and `$ % ×`, so quantities can't be smuggled in as words.
6. **Fallback granularity.** Explanations fall back per block. For negotiation, each list (questions, negotiate, message) is one block: if any item in it fails validation, the whole list uses templates, so a list never mixes generated and template wording.
7. **When Claude is called.** The reviewed fallback text renders instantly from the local engine. Claude's version is fetched once per qualitative situation (facts, flags, issues), not on every slider move. Its placeholders still pick up live numbers, and it stays within the 30 generations/day limit.
8. **Share preview = payload.** The server rebuilds the snapshot from stored state on confirm and stores it only if its SHA-256 matches the preview's. The candidate's preview and the recruiter's view use the same `SnapshotView` component.
9. **Offer-letter company facts.** If a letter states company facts (e.g. the FD share count), they're stored on the offer version (`company_facts`) and used as the `offer_letter` precedence layer.
10. **Company submissions merge onto `cases.company`** with `company_sources[field] = 'company'`, per 6.8. If a recruiter later edits that field, it becomes `recruiter` again.
11. **Links in URL fragments** (`/c/welcome#token`) rather than paths, so tokens never reach server logs. See SECURITY.md.
12. **Copying a link later.** Only token hashes are stored, so recruiters can re-copy a link on the device that created it (kept in `localStorage`). Elsewhere they regenerate.
13. **Benchmarks** are stored as individual anonymised rows (rounded, quarter-bucketed) and summarised on read (p25/p50/p75). Cells with n < 5 are dropped on import *and* suppressed on read. Placements carry equity as a percentage, so the market panel shows base, total cash and equity %, not a dollar "total comp".
14. **"Tool cases"** for outcome metrics are cases whose candidate opened the link (status past `created`). Metrics are desk-wide aggregates via a `security definer` function, so recruiters don't see each other's cases.
15. **Model.** `CLAUDE_MODEL` defaults to `claude-sonnet-5-5` as the spec says. Requests use structured outputs and server-side refusal fallback.
16. **Demo mode** (`/demo`) isn't in the spec. It lets people try the flow with no backend and doubles as an end-to-end test target. It never calls Claude and shows "Not enough data" for benchmarks rather than inventing any.

## Verified in this build

* All 16 spec fixtures pass, within 81 unit tests in total; 100% function coverage on the engine.
* 51 RLS and privilege assertions pass on Postgres 16.
* All 8 edge functions type-check under Deno against the real SDK types.
* The full candidate demo flow runs end to end in Chromium at 375px with no console errors or horizontal overflow; axe-core finds no WCAG 2 A/AA violations on any candidate or public screen.

## Not verified here (needs a real Supabase project and API key)

* Edge functions running against a live Supabase project and the Claude API. They type-check, but haven't been executed end to end.
* Lighthouse accessibility score (≥ 95 target). axe-core is clean, but Lighthouse itself wasn't run.
* M4 extraction accuracy (needs the 10 sample letters; use `eval/run-extraction-eval.mjs`).
* "Case + link in < 60s" timing with a real recruiter.

## Open questions for the product owner (spec 17 and `[ASSUMPTION]` items)

1. Storm2/Levin approval for placement data; who supplies the CSV and which columns.
2. Client terms of business: may candidates upload client offer letters, and clients submit cap-table data?
3. Review every default marked "under review" on `/methodology` (dilution, step-ups, investor ownership, scenario probabilities, discount rate, refresher, tax rates).
4. Baseline acceptance rate and median days to accept from Bullhorn (enter on the Outcomes page).
5. 10 anonymised sample offer letters, at least two with equity in dollars.
6. Confirm flat tax rates plus educational flags are enough for v1.
7. Domain, hosting and the recruiter allowlist.
8. UK GDPR obligations for a UK operating entity with US candidates; legal review of `/privacy`.
9. Neutral branding: "Sent to you by [recruiter]" with no Storm2 logo on candidate screens (as built).
10. Big-tech level ranges in `content/bigtech-levels.json` are placeholders and must be checked against current public data.
11. Glossary, flag and fallback copy (`content/*.json`) is marked draft and needs human review before launch.
