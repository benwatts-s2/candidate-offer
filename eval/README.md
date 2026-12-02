# Extraction evaluation (M4)

Acceptance: 10 anonymised sample offer letters, at least 90% accuracy on core
fields before user correction, uploaded files gone within 60 seconds.

1. Put each letter in `eval/samples/` as `NAME.pdf` (or `.png`, `.jpg`, `.txt`)
   with the correct answers in `NAME.expected.json`, using the offer field
   names from `packages/schema/src/offer.ts`, e.g.
   `{ "base_salary_usd": 205000, "equity_type": "iso", "shares_granted": 32000, "exercise_window_post_termination_days": null }`.
   Include at least two letters with equity quoted in dollars. **Never commit
   real letters**: `eval/samples/` is git-ignored.
2. Create a test case in the recruiter app and copy its link token (the part
   after `#`).
3. Run:

```bash
SUPABASE_URL=https://YOUR-PROJECT.supabase.co SUPABASE_ANON_KEY=... EVAL_CASE_TOKEN=... node eval/run-extraction-eval.mjs
```

Each run uses one extraction from the case's daily limit of 10.
