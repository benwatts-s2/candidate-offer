/**
 * case-access: every candidate read and write goes through here (spec 11.2).
 * The token is validated first; every query below is scoped to that one case.
 */
import { summariseBenchmarks } from '@offer/engine';
import { type BigTechLevel, type CandidateLoadResponse, CaseAccessRequestSchema, CASE_STATUSES } from '@offer/schema';
import { companyLayersFromCase, loadState, loadVersions, logEvent, recruiterName, requireCase } from '../_shared/case.ts';
import { HttpError, json, readJson, serve } from '../_shared/http.ts';
import { admin, UPLOAD_BUCKET } from '../_shared/supabase.ts';

serve(async (req) => {
  const c = await requireCase(req);
  const parsed = CaseAccessRequestSchema.safeParse(await readJson(req));
  if (!parsed.success) throw new HttpError(400, 'invalid_request');
  const body = parsed.data;
  const db = admin();

  switch (body.action) {
    case 'load': {
      const [state, versions, recruiter, bigtech, snap] = await Promise.all([
        loadState(c.id),
        loadVersions(c.id),
        recruiterName(c.recruiter_id),
        db.from('bigtech_levels').select('*').order('company').order('base_min'),
        db.from('shared_snapshots').select('shared_at').eq('case_id', c.id).order('shared_at', { ascending: false }).limit(1),
      ]);
      const res: CandidateLoadResponse = {
        case: {
          id: c.id,
          role_title: c.role_title,
          level: c.level,
          location: c.location,
          status: (CASE_STATUSES as readonly string[]).includes(c.status) ? (c.status as CandidateLoadResponse['case']['status']) : 'created',
          recruiter,
          company: companyLayersFromCase(c),
          shared_at: snap.data?.[0]?.shared_at ?? null,
        },
        state,
        versions,
        bigtech: (bigtech.data ?? []) as BigTechLevel[],
      };
      return json(res);
    }

    case 'mark': {
      await db.rpc('advance_case_status', { p_case_id: c.id, p_status: body.status });
      if (body.status === 'opened') await logEvent(c.id, 'link_opened');
      return json({ ok: true });
    }

    case 'save_state': {
      const { error } = await db.from('candidate_state').upsert({
        case_id: c.id,
        company_overrides: body.state.company_overrides,
        assumptions: body.state.assumptions,
        comparisons: body.state.comparisons,
      });
      if (error) throw new HttpError(500, 'save_failed');
      return json({ ok: true });
    }

    case 'save_version': {
      const v = body.version;
      if (v.id) {
        const { data, error } = await db
          .from('offer_versions')
          .update({ label: v.label, offer: v.offer, field_confidence: v.field_confidence, source_snippets: v.source_snippets, company_facts: v.company_facts })
          .eq('id', v.id)
          .eq('case_id', c.id)
          .select('id, version, label, offer, field_confidence, source_snippets, company_facts, created_at')
          .maybeSingle();
        if (error || !data) throw new HttpError(404, 'version_not_found');
        return json({ version: data });
      }
      // New version: next number for this case. Retry once on a unique clash.
      for (let attempt = 0; attempt < 2; attempt++) {
        const { data: last } = await db.from('offer_versions').select('version').eq('case_id', c.id).order('version', { ascending: false }).limit(1);
        const next = (last?.[0]?.version ?? 0) + 1;
        if (next > 20) throw new HttpError(400, 'too_many_versions');
        const { data, error } = await db
          .from('offer_versions')
          .insert({ case_id: c.id, version: next, label: v.label, offer: v.offer, field_confidence: v.field_confidence, source_snippets: v.source_snippets, company_facts: v.company_facts })
          .select('id, version, label, offer, field_confidence, source_snippets, company_facts, created_at')
          .single();
        if (!error) {
          await db.rpc('advance_case_status', { p_case_id: c.id, p_status: 'offer_added' });
          if (next > 1) await logEvent(c.id, 'version_added');
          return json({ version: data });
        }
      }
      throw new HttpError(409, 'version_conflict');
    }

    case 'delete_version': {
      await db.from('offer_versions').delete().eq('id', body.id).eq('case_id', c.id);
      return json({ ok: true });
    }

    case 'upload_url': {
      const path = `${c.id}/${crypto.randomUUID()}`;
      const { data, error } = await db.storage.from(UPLOAD_BUCKET).createSignedUploadUrl(path);
      if (error || !data) throw new HttpError(500, 'upload_unavailable');
      await logEvent(c.id, 'upload_started');
      return json({ path, token: data.token, signedUrl: data.signedUrl });
    }

    case 'event': {
      await logEvent(c.id, body.type, body.meta);
      return json({ ok: true });
    }

    case 'benchmark': {
      const { data } = await db
        .from('benchmarks')
        .select('base_usd, bonus_usd, equity_pct, period')
        .ilike('role_family', body.role_family)
        .ilike('level', body.level)
        .ilike('location', body.location)
        .limit(5000);
      const rows = (data ?? []).map((r) => ({
        base_usd: Number(r.base_usd),
        bonus_usd: r.bonus_usd == null ? null : Number(r.bonus_usd),
        equity_pct: r.equity_pct == null ? null : Number(r.equity_pct),
        period: r.period as string,
      }));
      // summariseBenchmarks returns null when n < 5: "Not enough data".
      return json({ summary: summariseBenchmarks(rows) });
    }
  }
});
