# Coops — Build Plan

AI quality assurance for contact centers: every recorded call (and chat) is transcribed,
graded against the customer's own QA scorecard, checked for compliance failures with
timestamped evidence, and turned into coaching. Primary market: regulated, high-volume
contact centers in East Africa with Swahili–English code-switching.

## Architecture

```
┌──────────────────────────── Vercel ─────────────────────────────┐
│ Next.js 15 (App Router, RSC, Server Actions)                    │
│  ├─ (marketing)  landing, /pricing, /security  — static/ISR     │
│  ├─ (auth)       /login /signup /forgot-password ...            │
│  ├─ (app)        /app/[org]/...  dashboard, calls, scorecards   │
│  ├─ /admin       super-admin (internal, is_super_admin flag)    │
│  └─ /api         inngest endpoint, webhooks, upload API (keys)  │
└───────────────┬──────────────────────────────┬──────────────────┘
                │ supabase-js (user JWT → RLS) │ inngest events
┌───────────────▼────────────┐   ┌─────────────▼───────────────────┐
│ Supabase                   │   │ Inngest functions (retryable,   │
│  Postgres + RLS + pgvector │◄──┤ idempotent, keyed by call_id)   │
│  Auth (Google, email/pw)   │   │  call/uploaded → transcribe →   │
│  Storage (audio, private)  │   │  normalize → grade → alerts     │
└────────────────────────────┘   │  exports, digests, retention    │
                                 └──┬───────────┬──────────────┬───┘
                     TranscriptionProvider  LLMProvider   PaymentProvider
                     AssemblyAI             OpenAI        DPO Pay /
                     (Universal-2)          GPT           Flutterwave
```

### Principles
- **Tenant isolation in the database.** Every tenant table has `org_id` and RLS policies
  built on `is_org_member(org_id)` / `has_org_role(org_id, roles[])` security-definer
  helpers. Agents are further restricted to rows where `agent_id = my_agent_id(org_id)`.
  The service-role key is only used inside Inngest jobs and webhooks, never in user requests.
- **No heavy work in request handlers.** Uploads go straight to Storage via signed upload
  URLs; the server only records the row and emits an Inngest event.
- **Providers behind interfaces**, picked by env var: `TranscriptionProvider`, `LLMProvider`,
  `PaymentProvider`, `EmailProvider`.
- **Zod at every boundary:** env, API input, Server Action input, LLM output.
- **Provenance on every score:** prompt version, model id, scorecard version, transcript id.
- **No fabricated social proof.** Testimonials/UGC load only from `testimonials` and
  `ugc_assets` tables (published + consent). Empty → section hidden (dev-only placeholder).

### Repo layout
```
src/
  app/(marketing)  (auth)  (app)/app/[orgSlug]  admin  api
  components/ui (shadcn)  components/marketing  components/app
  lib/env.ts  lib/supabase/{server,client,admin,middleware}.ts
  lib/auth/  lib/orgs/  lib/providers/{transcription,llm,payments,email}
  lib/jobs/ (inngest client + functions)  lib/validation/
  i18n/{en,sw}.json
supabase/migrations/*.sql   supabase/seed.sql (dev only)   supabase/tests/*.sql
tests/unit  tests/e2e
```

## Data model (Postgres, all tenant tables carry `org_id` + RLS)

**Identity & tenancy**
- `profiles` (id = auth.users.id, full_name, avatar_url, locale, is_super_admin)
- `organizations` (id, slug, name, industry, country, expected_monthly_calls,
  data_residency, retention_days_audio, pii_redaction_enabled, allowed_google_domain,
  default_locale, created_by)
- `org_members` (org_id, user_id, role enum `owner|admin|qa_lead|supervisor|agent|viewer`)
- `invitations` (org_id, email, role, token_hash, expires_at, accepted_at, invited_by)
- `teams` (org_id, name), `team_members`
- `agents` (org_id, user_id nullable, display_name, external_id, filename_pattern, team_id)
- `audit_logs` (org_id nullable, actor_id, action, entity_type, entity_id, metadata, ip, user_agent)
- `auth_rate_limits` (key, window_start, count) — login/signup throttling

**Scorecards & knowledge**
- `scorecards` (org_id, name, channel, current_version_id, archived)
- `scorecard_versions` (scorecard_id, version, definition jsonb, pass_threshold, created_by) — immutable
- `knowledge_documents` (org_id, title, kind, storage_path, status)
- `knowledge_chunks` (document_id, org_id, content, embedding vector(1536))
- `custom_vocabulary` (org_id, term, category; ≤200 per org, unique case-insensitively)
- `agents` (org_id, display_name, external_id, filename_pattern, user_id, archived_at)

**Calls & pipeline**
- `upload_batches` (org_id, source, file_count, uploaded_by)
- `calls` (org_id, batch_id, agent_id, channel `voice|chat|whatsapp`, direction, queue,
  customer_ref, occurred_at, duration_ms, storage_path, file_sha256 unique per org,
  audio_channels, transcription_job_id, audio_deleted_at,
  status `uploading|queued|transcribing|transcribed|grading|scored|needs_review|failed`,
  failure_reason, languages[], scorecard_version_id, billable,
  source `upload|api|amazon_connect|genesys_cloud`, connection_id, external_ref (unique per org+source),
  audited, audit_reason, audio_expires_at; status also `not_sampled` = "Not audited")
- `call_source_refs` (call_id, org_id, data jsonb) — where to fetch a connected call's audio; service role only
- `phone_connections` (org_id, kind, name, config, secret_ciphertext AES-256-GCM, status, cursor,
  last_synced_at, last_success_at, last_error, calls_received) — secrets/cursor not readable by members
- `api_keys` (org_id, name, prefix, key_hash sha256, scopes, last_used_at, revoked_at)
- `audit_policies` (org_id, mode `all|sample`, sample_percent, cap_count, cap_period `day|week|month`,
  agent_minimum, agent_minimum_period, min_duration_seconds, apply_to_uploads)
- `transcripts` (call_id unique, org_id, provider, model, language_code, text, segments jsonb,
  speaker_roles jsonb, warnings[], redacted, words_count, raw jsonb)
- `call_metrics` (call_id, aht, talk_ratio, dead_air_ms, hold_ms, interruptions, sentiment jsonb)
- `job_runs` (org_id, call_id, stage, status, attempts, error, started_at, finished_at)

**Grading & review**
- `evaluations` (call_id, org_id, scorecard_version_id, prompt_version, model, kind `ai|human|calibration`,
  evaluator_id, total_score, max_score, passed, auto_zeroed)
- `criterion_scores` (evaluation_id, criterion_key, score, max_score, verdict, reasoning,
  evidence, start_ms, end_ms, confidence, needs_review)
- `alerts` (org_id, call_id, criterion_key, severity, kind, start_ms, status)
- `review_queue_items`, `calibration_sessions`, `calibration_assignments`
- `disputes` (org_id, criterion_score_id, raised_by, comment, status, resolved_by, resolution)
- `prompt_versions` (key, version, template, model, created_at) — global, read-only for tenants

**Coaching & analytics**
- `coaching_notes`, `coaching_sessions`, `coaching_focus_areas`, `huddle_briefs`
- `saved_views` (org_id, user_id, page, filters jsonb)
- `insight_topics` (org_id, label, call_count, period)

**Billing**
- `pricing_settings`, `pricing_plans`, `pricing_tiers` (global, admin-editable; settings also hold
  invoice due days, overdue grace days, tax name and rate)
- `subscriptions` (org_id, status `pilot|active|past_due|suspended`, billing_period `monthly|annual`,
  activated_at, term_ends_at, past_due_since, billing name/email/TIN/address, preferred_currency)
- `usage_events` (one per billable scored call, unique on call_id, `free` for pilot calls, invoice_id)
- `invoices` (org, number CP-YYYY-NNNNNN, period, calls, rate, usage, prorated minimum, discount, tax,
  total USD, USD→TZS rate snapshot, bill_to snapshot, due/paid/void) — unique per org and month
- `payments` (invoice, provider `dpo|flutterwave|manual|test`, provider_ref, amount, currency USD|TZS,
  status `pending|succeeded|failed|cancelled`) — one successful payment per invoice

**Marketing CMS (public read where published)**
- `ugc_assets` (kind video|photo, title, person_name, role, company, playback_id/url,
  poster_url, captions_url, consent_confirmed, published, sort_order)
- `testimonials` (quote, person_name, role, company, consent_confirmed, published, sort_order)

## Decisions taken (from brief) / open questions
- npm (pnpm not installed). Next.js 15.5, React 19, Tailwind v4.
- Inngest for jobs (works serverless on Vercel; no Redis to run).
- Login rate-limiting stored in Postgres (no extra Redis/Upstash dependency).
- CSRF: Server Actions are origin-checked by Next.js; custom route handlers that mutate
  check `Origin` against `NEXT_PUBLIC_SITE_URL`. Cookies httpOnly + SameSite=Lax via @supabase/ssr.
- Local Supabase needs Docker (not installed on this machine) → migrations are written
  for `supabase db push` against a hosted project; RLS tests run in CI with the Supabase CLI.

## Phase checklist

### Phase 1 — Foundation ✅
- [x] Repo, Next.js 15.5 + TS strict (noUncheckedIndexedAccess) + Tailwind v4 + shadcn/ui, fonts (Geist via next/font/google, Instrument Serif)
- [x] Env validation with Zod (`src/lib/env.ts`, `.env.example`)
- [x] Supabase clients (server, browser, admin, middleware session refresh + route guard)
- [x] Migration `20261209000100_foundation.sql`: profiles, organizations, org_members, invitations,
      audit_logs, auth_rate_limits, RLS + helpers, `create_organization` / `accept_invitation` RPCs,
      last-owner guard, column-level grant blocking self-promotion to super admin
- [x] pgTAP tenant-isolation test (`supabase/tests/001_tenant_isolation.test.sql`) — written, **not yet run** (needs Docker/CI)
- [x] Auth: Google OAuth, email/password sign-up with verification, login, forgot/reset, change password
- [x] Postgres-backed rate limiting (IP + email) and audit log of sign-ins/failures/resets
- [x] Onboarding: create org → invite → scorecard (placeholder) → first calls (placeholder)
- [x] Invites: hashed 256-bit tokens, 7-day expiry, email-match + Google Workspace domain enforcement, revoke
- [x] Members page: role changes (optimistic), remove/leave; org settings (domain, retention, PII redaction, residency, locale)
- [x] App shell: sidebar, org switcher, ⌘K palette, `g`+key shortcuts, toasts, dark mode, skip link
- [x] Vitest (26 unit tests) + Playwright config/auth smoke spec; lint, typecheck, build green
- [ ] Follow-ups carried forward: CI workflow running `supabase test db`; i18n strings (Phase 2);
      Sentry wiring (Phase 8)

### Phase 2 — Landing page ✅ (performance target not yet met — see below)
- [x] Migrations `…0300_marketing_cms_pricing` (ugc_assets, testimonials, pricing_settings/tiers/plans,
      public `marketing` bucket; publish requires consent; published videos need captions, photos need alt),
      `…0400_demo_requests` (server-only insert), `…0500_replace_pricing_tiers` (atomic tier swap) — applied to `coop`
- [x] Pricing engine `src/lib/pricing/calculate.ts` (whole-volume tiers, monthly minimum, annual discount, TZS) + tests
- [x] Landing at `/` (en) and `/sw` (sw), ISR 5 min, all copy in `src/i18n/marketing.ts`: nav, hero with animated
      product mock, UGC video wall (HLS via Mux/Cloudflare or storage, captions, lazy), problem (100 dots),
      scroll-linked how-it-works, bento with real UI snippets, East Africa, photo strip (next/image + blur),
      testimonials, industries + typical checks, security summary, pricing cards + calculator (USD/TZS,
      monthly/annual), FAQ (native details), final CTA, footer with language switcher
- [x] No invented social proof: UGC/testimonial sections hidden when empty (dev-only placeholder);
      pricing section hidden if pricing tables unreachable; draft-pricing notice shown in dev only
- [x] `/security` + `/sw/security` (plain description, Tanzania PDPA 2022 note, no certifications claimed),
      `/demo` (validated, honeypot, IP rate-limited), `/legal/{terms,privacy,dpa}` placeholders (noindex)
- [x] SEO: metadata + hreflang alternates, OG images (next/og) per locale, sitemap.xml, robots.txt, JSON-LD
      (Organization + SoftwareApplication, no ratings), app icon
- [x] Super-admin `/admin` (404 for non-admins; RLS enforces too): UGC upload direct to storage with
      consent gate + blur placeholder, testimonials, pricing editor with live preview (saving clears draft),
      demo-request inbox; all changes audited and revalidate `/` + `/sw`
- [x] Product reel ("See it in action"): five silent 9:16 code-drawn loops (transcribe, score, alert, coach,
      report), pausable, reduced-motion safe; product stills (call review, dashboard, scorecard editor,
      coaching) rendered to static PNGs by next/og at build, shown via next/image with blur placeholders.
      Both labelled as sample data — the customer UGC/photo/testimonial sections stay empty until real,
      consented content is published in /admin
- [x] Checked in browser at 1280px and 380px (en + sw); demo form end-to-end against `coop`
- [x] Lighthouse mobile (local prod build): Accessibility 100, Best practices 100, SEO 100, CLS 0
- [ ] **Performance 57–84 locally (LCP ≈3.3–3.8 s simulated, TBT 0.3–2.5 s)** vs target ≥95 / LCP <2.5 s.
      Done so far: −137 kB JS (direct `@radix-ui/react-slot`, no framer-motion), Latin-subset fonts
      (−110 kB preloaded), deferred hero animation, `content-visibility` on below-fold sections.
      This machine's CPU benchmark swings 825–1980 between runs, so re-measure on the deployed site
      (PageSpeed Insights) before further work; next levers: trim RSC payload (HTML 360 kB raw),
      lazy-hydrate below-fold client islands, lazy-load the global Toaster.
- [ ] Waiting on owner: confirm draft pricing values in `/admin/pricing`; real UGC/testimonials (with consent);
      legal documents from counsel; Swahili copy review by a native speaker
### Phase 3 — Ingestion & transcription ✅ (code done; real-audio quality not yet verified)
- [x] Migration `…0600_calls_ingestion` (agents, upload_batches, calls, transcripts, custom_vocabulary, job_runs,
      `my_agent_id()`, column grants so members can't write status/storage fields, private `calls` bucket
      200 MB, audio MIME list) — applied to `coop`
- [x] Upload: drag-drop files, folders and ZIPs (unzipped in the browser), SHA-256 dedupe (in-batch and across
      uploads), audio header sniffing (channels, WAV duration), signed upload URLs straight to Storage with
      progress, 3 parallel; also embedded in onboarding step 3
- [x] File-name metadata: call time (EAT/CAT by org country), direction; agent matched by ID token or pattern
- [x] AssemblyAI provider (Universal-2, sw/en language detection + code switching, keyterms from vocabulary,
      PII redaction when enabled, stereo → per-channel, mono → speaker labels); option downgrade cascade on
      400s recorded as transcript warnings; duplicated-channel stereo re-submitted as mono
- [x] Agent/customer roles guessed from greetings (en + sw), reviewer can swap
- [x] Inngest `transcribe-call` (submit + sleep/poll, 10/org concurrency, onFailure marks failed) and
      `daily-housekeeping` (audio retention purge, abandoned upload cleanup, 02:00 Dar es Salaam);
      in-process fallback for local dev without Inngest keys
- [x] Calls list (filters, search, paging, retry), call page (player with click-to-seek transcript, talk time,
      warnings, agent reassignment, delete), Agents and Vocabulary settings; all changes audited
- [x] Tested in browser against `coop` with synthetic tones: upload, dedupe, agent match, failed-without-key,
      retry, audio playback, speaker swap, delete (row + audio), vocabulary; 58 unit tests
- [ ] **Needs ASSEMBLYAI_API_KEY + real recordings** to confirm Swahili accuracy, code switching, speaker
      separation and redaction behave as documented
- [ ] Supabase free plan may cap single uploads at 50 MB (bucket allows 200 MB) — check plan before pilots
- [ ] Mobile: calls table scrolls sideways; consider a card layout
### Phase 3b — Phone-system connections & audit limits ✅ (real AWS/Genesys not yet verified)
- [x] Migrations `…0650_call_status_not_sampled`, `…0700_connections_audit_limits` — applied to `coop`
- [x] Audit limits (Settings → Audit limits): every call, or at most N per day/week/month and/or a %;
      per-agent minimum; skip short calls; optionally apply to uploads. `decide_audit()` runs in Postgres
      with a per-org advisory lock so caps hold under bursts; periods in org local time, weeks from Monday.
      Calls over the limit are "Not audited": listed, audio kept 7 days, "Audit this call" pulls one in
- [x] Amazon Connect: IAM access key reads the recordings S3 prefix (day folders) + DescribeContact/User/Queue;
      IAM policy shown to copy. Audio downloaded only for audited calls
- [x] Genesys Cloud: OAuth client credentials, analytics conversation details query (voice, 2 h overlap),
      recording batch-download jobs for audited calls; 16 regions
- [x] Universal API: `POST /api/v1/calls` (recording_url fetched with SSRF guard, or signed upload +
      `/complete`), `GET /api/v1/calls/{id}`; bearer API keys (hash only, shown once, revocable),
      600 req/min/key, idempotent on external_id
- [x] Inngest: `poll-all-connections` (every 5 min) → `poll-connection` (1 per connection), fetch-audio step
      before transcription, `fetch-call-audio`, not-audited audio purge in daily housekeeping
- [x] Tested against `coop`: audit-limit form (incl. failed-save path), API auth/validation/SSRF/upload/
      complete/duplicate/status, over-limit call → Not audited → Audit this call, key revoke, delete;
      100 unit tests (Genesys with a mocked API)
- [ ] **Needs a real Amazon Connect instance and Genesys Cloud org** to confirm recording layout, channel
      order and permissions; Connect channel roles are still guessed from greetings
- [ ] Amazon Connect uses IAM user keys; a cross-account role (external ID) needs a Coops AWS account
- [ ] Production needs `CONNECTOR_SECRET_KEY` (32 bytes base64); rotating it means re-entering credentials
### Phase 4 — Scorecards & grading ✅ (real OpenAI grading not yet verified)
- [x] Migration `…0800_scorecards_grading` — applied to `coop`: `scorecards`, immutable `scorecard_versions`
      (definition jsonb, pass mark, max score), `evaluations` (ai/human/calibration, provenance: prompt
      version, model, scorecard version, transcript), `criterion_scores` (verdict, reasoning, evidence quote,
      start/end ms, confidence), `alerts`; members read via RLS, all writes through the service role
- [x] Settings → Scorecards: template "General customer service" (100 pts, 2 critical) or blank; builder
      with sections, criteria (points, yes/no or partial credit, guidance, critical, N/A allowed), reorder;
      every save publishes version N+1; one default per org; archive/restore. Excel/PDF import not built
- [x] Grading: OpenAI `gpt-6.3-astra` (`OPENAI_MODEL`) via the Responses API, strict JSON schema from zod, high reasoning effort,
      effort "medium", server-side fallbacks on refusal. Transcript is treated as data; output cites a turn,
      mapped to audio time. Scoring done in code: partial only on scale criteria, N/A only where allowed,
      missed critical = 0 + alert, confidence < 0.6 or corrected verdicts → Needs review
- [x] Inngest `grade-call` (on `call/transcribed`, 3 retries, 5 per org) + inline runner; "Grade this call"/
      "Grade again"; clear error when no default scorecard or no API key
- [x] Call page score panel (per-criterion verdicts, evidence links seek the player); score column and
      "Needs review" filter on Calls; Alerts page (acknowledge / resolve / reopen)
- [x] Tested against `coop`: template create, builder validation, publish v2, no-key error path, full grading
      pipeline with a stand-in model reply (scores, alert, provenance, panel, evidence seek, resolve), then
      test data removed; 116 unit tests (API calls mocked)
- [ ] **Needs OPENAI_API_KEY + real transcripts** to judge grading quality on Swahili/English calls and
      to tune effort (medium) and the 0.6 review threshold
- [x] Human review / overrides and the Review queue → done in Phase 5
### Agent bulk import ✅ (phone-system import not yet tried on a real Connect/Genesys)
- [x] Migration `…0900_agent_import` — applied to `coop`: `agents.platform_user_id` (unique per org) and
      `agents.source` (manual / spreadsheet / amazon_connect / genesys_cloud)
- [x] Settings → Agents → Import: Excel (.xlsx, read in the browser with `read-excel-file`) or CSV/TSV
      (`,` `;` tab); columns guessed from English/Swahili headers and adjustable; preview shows new / update /
      no change / skipped with reasons before anything is saved; template CSV; up to 1000 rows; email links
      a Coops login. Re-importing updates matched agents (by ID, else exact name) and never deletes
- [x] Phone system: reads users from Amazon Connect (`connect:SearchUsers`, added to the IAM policy shown)
      or Genesys Cloud (`/api/v2/users`, active); pick who to import; agents keep their platform user id so
      calls match exactly and re-imports only add new people; IDs set by hand are kept
- [x] Tested in browser against `coop` (xlsx with Swahili headers, CSV re-import, no-connection notice);
      133 unit tests (Connect and Genesys listings mocked); test agents removed
- [ ] Existing Connect connections need `connect:SearchUsers` added to their IAM policy before importing
### Phase 5 — Review experience ✅ (agent disputes not yet clicked through with a real agent login)
- [x] Migrations `…1000_review_experience` and `…1100_review_experience_tuning` — applied to `coop`:
      `calls.final_evaluation_id` (the score that counts: latest human review, else latest AI score) +
      `reviewed_at/by`; `evaluations.based_on_id`, `acknowledged_at/by`, `calibration_session_id`;
      `criterion_scores.ai_verdict` (kept on human/calibration scores for agreement stats);
      `review_queue_items` (one open item per call per reason), `disputes` (one open per criterion),
      `calibration_sessions/_calls/_participants`; `organizations.review_sample_pct` (default 5%).
      Calibration scores are readable only by their own reviewer in RLS; all writes via the service role
- [x] Grading queues calls automatically: critical miss, AI unsure (needs review), or a random spot-check
      of the remaining scored calls; re-grading never replaces a human review as the final score
- [x] Review queue page (`/review`): disputes first, then critical misses, unsure, sent-by-hand,
      spot-checks; tabs All / Assigned to me / Disputes; assign to a reviewer; spot-check share setting;
      stats (waiting, reviewed in 7 days, reviewer–AI agreement over 30 days); "Start reviewing" walks the
      queue call by call
- [x] Review form on the call page (`?review=1`): starts from the AI's verdicts, change verdict / partial
      points / comment per criterion, live score with the scorecard's rules, overall feedback; saving makes
      it the final score, keeps the AI score, closes queue items, raises or resolves critical alerts, and
      requires a decision (uphold / reject + reply) on every open dispute
- [x] Agents: on their own calls, dispute a criterion with a reason (adds it to the queue), withdraw it,
      see the reviewer's reply, and mark the score "I've read this" (acknowledgement shown to reviewers)
- [x] Calibration (`/calibration`): QA leads pick up to 20 scored calls and 2–20 reviewers; reviewers score
      blind (no AI or peer scores shown); closing the session shows reviewer agreement, AI-vs-consensus
      agreement, per-reviewer strictness, criteria read most differently, and a per-call verdict grid.
      Calibration scores never change a call's score
- [x] Tested in browser against `coop`: queue, review with override of a critical miss (80% pass, alert
      resolved, queue closed, AI verdicts kept), call page provenance, blind calibration scoring and
      results; then test data removed. 147 unit tests (review rules, override scoring, calibration maths)
- [ ] Dispute / acknowledgement flow needs a test with a real agent login (only an owner exists in the
      test org); a calibration session with 2+ reviewers needs a second reviewer account
- [ ] No notifications yet: agents only see a reviewed score or a dispute decision when they open the call
### Phase 6 — Coaching & analytics
- [x] Migration `…1200_coaching_analytics` — applied to `coop`: `calls.call_at` (generated: occurred_at,
      else created_at), `contact_reason`, `customer_sentiment`; `coaching_sessions` (planned / completed /
      cancelled, agenda, focus criteria, up to 10 calls, outcome, agent acknowledgement),
      `coaching_focus_areas` (one active per agent and criterion, target %, baseline % at creation),
      `coaching_notes` (on an agent, call or session; shared with the agent or private). Coaches read their
      org's rows, agents only their own and only shared notes; all writes via the service role.
      Reporting functions `analytics_summary/_trend/_agents/_criteria/_agent_criteria/_topics` run as the
      caller, so RLS limits them like the pages (an agent's numbers cover only their own calls)
- [x] Grading also records why the customer called (2–5 word label, reusing the org's existing labels so
      topics group) and how they felt at the end; prompt version `grade-2026-12-10`
- [x] Analytics (`/analytics`): 7 / 30 / 90 days, all agents or one; scored calls, average, pass rate,
      critical misses with change against the previous period; average-score trend (with pass line) and
      volume charts with hover tooltips and a table view; criteria most missed first; agent table.
      Uses each call's final score (a reviewer's where one exists)
- [x] Insights (`/insights`): why customers call, share and change per reason, average score, share ending
      unhappy; "growing" and "leaving customers unhappy" call-outs
- [x] Coaching (`/coaching`): agents who may need coaching first (critical misses, 10+ points below the
      team, down 5+ points; only with 5+ calls), most-missed criterion, focus areas, last/next session;
      planned sessions. Agent page: stats, trend, focus areas with progress against target and baseline,
      sessions, notes, criteria vs team, lowest-scoring recent calls. Session page: plan, calls to listen
      to, complete with an outcome or cancel; the agent confirms they've read it. Coaching notes on the
      call page. Agents land on their own page and see only shared notes
- [x] Browser-checked on seeded data (48 calls, 2 agents, since removed): analytics (30 / 90 days, one
      agent), insights, coaching overview, focus area, planning and completing a session, private and shared
      notes. Agent access checked in SQL as an agent user (own rows and shared notes only, no writes)
- [ ] Agent acknowledgement not clicked through in a browser (needs an agent login)
- [ ] Huddle briefs, saved views and stored `insight_topics` not built (topics are computed on the fly)
- [ ] Calls scored before this phase have no contact reason until graded again
### Phase 7 — Billing ✅ (real DPO Pay / Flutterwave checkout not yet tried: no provider accounts)
- [x] Free pilot: an organization's first `free_pilot_calls` (50) scored calls are free, no card. In-flight
      audited calls count, so the pilot is never overrun; failed calls don't. Once used, new calls are
      "Not audited — Free pilot used; set up billing" (audio kept 7 days, so they can still be audited
      after billing is set up). Manual "Audit now" is gated the same way
- [x] Metering in Postgres: a trigger writes one `usage_events` row when a billable call first reaches
      scored/needs review (re-grading never meters twice); existing scored calls back-filled
- [x] Set up billing (owner only): invoice name, email, TIN, address, preferred currency; monthly or an
      annual commitment (10% off every monthly invoice for 12 months, then monthly). No card stored
- [x] Usage meter on Settings → Billing (owners and admins): pilot progress; this month's scored calls,
      rate, next cheaper tier, estimate with prorated minimum, discount and tax, in USD and TZS
- [x] Monthly invoices (Inngest, 1st at 01:00 EAT) in arrears: whole month's volume at its tier, monthly
      minimum prorated in the first month, annual discount, then tax (0% until set in /admin/pricing).
      Idempotent per org and month; usage attached atomically. Emailed to the invoice email
- [x] Invoice page: printable / save as PDF, USD with the exact TZS amount at the rate on the invoice,
      payment attempts. Pay by DPO Pay or Flutterwave hosted checkout in USD or TZS (card or mobile money)
- [x] Payments are only ever marked paid after asking the provider (DPO verifyToken, Flutterwave
      verify_by_reference) and checking amount and currency: on return, from webhooks
      (`/api/webhooks/dpo` push, `/api/webhooks/flutterwave` with verif-hash or HMAC), and every 10 minutes
      for open checkouts (expire after 48 h). Receipt email on success
- [x] Overdue: daily job sets past due after the due date (14 days) and pauses auditing ("billing_paused")
      once 14 days overdue, matching the Terms; paying brings the subscription back. Banner in the app for
      owners and admins (pilot nearly/used up, overdue, paused)
- [x] Super admin → Billing: tenants with status, usage this month and open invoices; issue invoices for
      last month, refresh statuses, mark an invoice paid by bank transfer (with reference), void
- [x] Dev-only test payment provider (never in production) to exercise checkout without accounts
- [x] Terms of Service wording changed from "billed in advance" to usage billed monthly in arrears
- [x] Browser-checked on the test org: details, set up billing, prorated estimate, November invoice from
      120 seeded usage events ($99 minimum), declined TZS payment, paid USD payment, overdue banner.
      SQL-checked: past due → paused → active, pilot gate, decide_audit, metering under service role. Test
      data removed; invoice numbering reset
- [ ] Real DPO Pay and Flutterwave not tried (need merchant accounts and keys): hosted-page URL, DPO push
      notification URL (set on the DPO merchant account) and Flutterwave webhook payload to confirm in sandbox
- [ ] /admin/billing not opened in a browser (the test account isn't a super admin)
- [ ] Seller details on invoices (Coops legal name, address, TIN) not configured; needed for tax invoices
- [ ] No cancellation flow yet (stopping paid billing is a support request)
- [ ] Payment creation uses the service role inside a server action, after the owner check (the row must
      exist before checkout opens)
### Simplified product (2026-12-10) — in place, not yet clicked through in the browser
The app is cut down to one flow: **bring calls in → prepared → scored → reports**.
- [x] Two user types: **Admin** and **QA analyst** (`qa_lead`). The account owner shows as Admin and keeps billing and deleting the organization. Other roles stay in the DB enum but can't be assigned (`ASSIGNABLE_ROLES`, `inviteRoleSchema`).
- [x] Navigation: Dashboard, Upload, Calls, Reports, Scorecards, Documents, Settings (Account, Organization, Members, Scorecards, Agents, Phone systems, Billing). *(Replaced 2026-12-11 by the spec sidebar; see the enterprise QA build.)*
- [x] Parked, not deleted: review queue, alerts, coaching, calibration, analytics, insights, vocabulary, audit limits. Middleware sends them to the dashboard (`src/lib/app/hidden.ts`).
- [x] Transcripts and AI evidence quotes are server-only: `transcripts` has no user SELECT; `criterion_scores` grants every column except `evidence`, `start_ms`, `end_ms` (migration `20261210001400`). The call page shows the three steps, the score with verdict, points and a written reason, and the recording.
- [x] Reference documents (`/documents`, table `reference_documents`): PDF (unpdf), Word (.docx via fflate), Excel (read-excel-file), CSV and text, up to 4 MB and 60,000 characters each. Active documents (newest first, up to 100,000 characters) are added to the grading system prompt after the scorecard; prompt version `grade-2026-12-10-refs`. Reasoning must not quote the transcript.
- [x] Reports (`/reports`): calls scored, average, pass rate, critical fails, top-scoring agents ranked by average score, scorecard checks weakest first, latest scored calls; 7/30/90-day filter.
- [x] Dashboard: the three steps with live counts, last-30-day results with the top score, and audit setup (scorecard, documents, phone system, team).
- [x] Onboarding wizard removed: a new user fills in one "create your organization" form (`/onboarding`) and lands on the dashboard. `organizations.onboarding_step` is no longer used.
- [x] Landing pricing section and calculator removed (nav, footer and JSON-LD offer too). `/admin/pricing` stays: billing still reads those prices.
- [x] "Book a demo" is now **Talk to sales** at `/contact-sales` (EN + SW); `/demo` redirects there permanently. Admin list renamed "Sales enquiries"; the `demo_requests` table is unchanged.
- [x] Scorecards and reference documents are one **Documents** page (`/documents`). Step 1 is the scorecard (required), uploaded as Excel, CSV or PDF: a sheet in the template layout (`public/templates/coops-scorecard-template.csv`) is read directly, anything else is read by Claude (`src/lib/scorecards/import-ai.ts`); the upload becomes the default scorecard and can be fine-tuned in the editor at `/documents/scorecards/[id]`. Step 2 is reference documents. `/settings/scorecards` redirects there. *(Changed 2026-12-11: scorecards have their own page, `/scorecards`; Documents keeps reference documents.)*
- [x] Scoring follows the organization's documents only (`PROMPT_VERSION` "grade-2026-12-11-docs-only"): the scorecard and active reference documents are the whole standard, and the AI may not add requirements of its own. For each check it first writes the `requirement` and its `source` (a document title or "Scorecard"), then the verdict. A source that is not one of the documents it was given is dropped and the verdict goes to human review (`UNGROUNDED_CONFIDENCE` 0.5). The call page shows "Required by <document>: <rule>". Grading now runs with adaptive thinking at high effort.
- [ ] Score a real call with documents uploaded and check the cited sources.
- [x] Uploaded calls go Upload → Preparation → Audit, all three steps on the upload page (`/calls/upload`, then `?step=prepare` and `?step=audit`, with `batch` or `ids`). In preparation, speakers are separated, the call is transcribed and each recording can be played. "Next: Audit" (`auditCalls`) starts AI scoring and opens the audit step with each score. Uploaded calls are not scored on their own (`autoAuditsAfterPreparing`); calls from a phone system still are. The Calls page is only two lists: Audited, and Waiting for audit.
- [ ] Local dev has no ASSEMBLYAI_API_KEY or ANTHROPIC_API_KEY, so preparation and the audit itself only run where those keys are set.
- [ ] Try a real PDF scorecard upload (the AI reading path) with ANTHROPIC_API_KEY set.
- [ ] Click through upload → prepared → scored → reports with a real recording and a real reference document.
- [ ] Scanned (image-only) PDFs aren't read; would need OCR.

### Enterprise QA build (2026-12-11) — in progress
The two pasted specs (call auditing and agent performance; enterprise UI design system), named Coops and
built into the existing product. Decisions taken with the user:
- Extend the current product: keep the code, database and data.
- Uploaded calls still wait for the Audit button; phone-system calls are scored on their own.
- Calls page: the spec's table, filters and bulk actions, keeping the Audited / Waiting for audit tabs.
- QA scorecards get their own page; Documents keeps only reference documents.
- Transcripts stay server-only: no transcript view, no evidence quotes; results link to the time in the recording.
- No demo data in the shared database without asking (the spec allows it only in a clearly marked demo environment).

- [x] Database (`20261211000200_enterprise_qa`): departments and teams, scorecard targeting and effective
      dates, compliance rules and findings with human review, richer call results, coaching actions,
      ranking settings, analytics functions.
- [x] Scoring engine: the most specific scorecard per call (department, call type, then the default),
      performance areas, an explicit critical rule, compliance checks kept apart from the score,
      resolution and coaching tips. Prompt `grade-2026-12-11-compliance`.
- [x] App shell: spec sidebar (navy, collapsible), top bar (breadcrumb, search, period, alerts, help,
      organization, profile), period kept in a cookie, help page. Sidebar pages not built yet show an
      "on the way" placeholder; Coaching, Customer intelligence and Service quality insights show it at
      their own address while their earlier pages stay parked (`onTheWayPath` in `src/lib/app/hidden.ts`).
- [x] QA scorecards (`/scorecards`): every scorecard with what it applies to, criteria, pass mark,
      compliance checks and version in use; upload one or start from a template. Editor
      (`/scorecards/[id]`) in tabs: Criteria (sections with a performance area, points and weight,
      critical and N/A, the critical rule), Report preview (the evaluation report's layout, no invented
      scores), Where it applies (departments, call types, which compliance rules run:
      `scorecards.compliance_rule_ids`, empty = all active), Versions. A version is published either for
      every call audited from then on (`effective_from` = epoch) or for calls made on or after a date; a
      scored call keeps its version. `/documents/scorecards/[id]` redirects. Migration `20261211000400`.
- [x] Compliance (`/compliance`): pass rate (calls with no standing breach, among calls with a rule
      checked), calls with a breach, critical failures, waiting for review, unclear; a rules table with
      checks, pass rate, failures and open reviews per rule, on/off and edit; six common rules to start
      from; results on calls (needs review, failed, unclear, reviewed, all) with paging and "Open call at
      m:ss". Functions `compliance_overview`, `compliance_summary`, `compliance_findings_page`
      (migrations `20261211000300`, `000500`).
- [x] Human review of a finding: breach, no breach or doesn't apply, with a reason when it differs from
      the AI. The AI's result is kept and the verdict stored beside it (`reviewed_status`, migration
      `20261211000600`) with reviewer and time; every report counts the verdict, the call's pass/fail and
      alerts follow it, and each decision goes to the audit log.
- [x] Teams & departments (`/teams`): departments with their teams, team leader, agents (picker), calls
      audited, average score, compliance and critical failures for the period; teams without a department;
      agents without a team. A department used by a scorecard can't be deleted. Function `team_performance`.
- [x] All calls: the spec's table on both tabs (Call ID, agent, date, duration, department, language, QA
      score and compliance on the Audited tab, status, actions), search (call ID, file, reference, agent),
      filters (dates in the organization's time zone, agent, department, status, language, compliance),
      sortable columns, 50 per page, bulk actions (audit, retry, change agent, export CSV, delete), saved
      views per person (`saved_filters`), old `?status=waiting` links still work. Function `calls_page`
      (migration `20261211000700`). CSV cells that start like a formula are escaped.
- [x] Call audit workspace (`/calls/[id]`): header with call ID, agent, date, duration, department, QA
      score and compliance, and the actions Play recording, Download (exports only, a 5-minute signed
      link, logged), Review evaluation, Export report. Left: the recording with every timed result
      marked along it and a "Moments in the call" list (the playing one is highlighted); `?t=` links
      start there. Right: overall result (pass mark, critical rule, compliance failure), critical
      failures kept apart from deductions, human review, category scores, compliance results (with the
      finding review), every criterion with its reason and a time link, AI observations (summary,
      sentiment, resolution, communication, strengths, areas to improve), coaching recommendations,
      call details, and the call's history (scores, reviews, decisions, disputes, acknowledgements; for
      owners and admins also plays, downloads, retries, agent changes and report prints from the audit
      log). Loader `src/lib/calls/call-audit.ts`, pure helpers `src/lib/calls/audit-view.ts`.
- [x] Human review: approve the AI's evaluation as it stands (`approveScore`: a reviewer's score with the
      same verdicts, refused while the agent's dispute is open) or review it, where every changed verdict
      or partial points needs a reason (checked in the browser and again on the server). The AI's score
      stays on record; reviewer, time and changes show on the call and in its history. After saving,
      the reviewer returns to the call.
- [x] Printable report (`/calls/[id]/report`, exports only): result, critical failures, category scores,
      compliance, criteria with reasons and times, observations, coaching and history. "Print or save as
      PDF", and a print from the browser menu, are logged (`call.report_exported`). The sidebar and top
      bar are hidden and colours forced light when printing.
- [ ] Not clicked through: approving or saving a review, a finding decision, playing or downloading the
      recording, printing (each writes to the shared database or downloads a file). No call is scored
      yet, so the scored workspace, review mode and report were checked with made-up data on a temporary
      local page (removed): layout at 1440px and 375px, review mode, the approve dialog opening and
      closing, the report. Real calls checked: a prepared call, a failed call, `?t=`, the report's
      "no report yet".
- [ ] Agents' own acknowledge and dispute controls on the call page are still not wired (they weren't
      before either; the server actions exist). Belongs with the coaching / agent profile work.
- [x] Ranking (`src/lib/performance/ranking.ts` and `board.ts`, pure and unit-tested): weights per
      organization (defaults QA 50, compliance 20, resolution 15, communication 10, customer experience 5;
      QA at least 30, customer experience at most 20, total 100) and a minimum of audited calls in the
      period before an agent is ranked (default 5, "Insufficient data" below it). A part nothing measured
      shares its weight among the others, so sentiment never ranks an agent alone; equal scores share a
      rank; the previous rank comes from the period before. Trend: average QA up or down 3 points or more.
      Needs coaching: a critical failure (any number of calls), or with enough calls failing over half of
      them, 10 points below the team (everyone in scope when the agent has no team), down 5 points, or
      compliance under 90%; a planned session or open action shows as "In coaching". Owners and admins
      change the settings (`saveRankingSettings`, logged as `org.ranking_changed`).
- [x] Agent Performance (`/agents`): agents evaluated, average QA score, compliance, agents improving and
      agents requiring coaching (each opens the filtered list), filters (department, team, manager,
      agent), a sortable table (rank, agent, team, calls evaluated, average QA, compliance, trend, coaching
      status with its reasons) and the agents with no audited call listed under it. An agent opens their
      profile.
- [x] Agent Leaderboard (`/leaderboard`): weekly, monthly or quarterly; filters (department, team,
      manager, scorecard, so ranks compare calls on one scorecard); a restrained top-three podium; the
      ranking table (rank or "Insufficient data", score and each part, calls, previous rank and move,
      trend); "How the ranking works" with the weights, what each part measures and the rules, where
      owners and admins adjust the weights.
- [x] Agent profile (`/agents/[id]`): name, agent ID, team, department, team leader, rank among the ranked
      agents (or the calls still needed), reporting period, coaching status and reasons, calls checked by a
      reviewer; open disputes on the agent's calls; QA score, compliance, calls, critical failures and
      trend against the previous period; the performance score part by part; QA score and compliance over
      time (daily, weekly, monthly); performance by evaluation category next to the organization; recent
      audited calls; repeated gaps and strong areas; coaching recommendations (from the gaps and the calls'
      tips, each linking to its call); coaching history (sessions and actions).
- [x] Database: `agent_results`, `score_trend` and `criterion_results` (migration `20261211000800`),
      `agent_open_disputes` (`20261211000900`); security invoker, not callable without signing in. The
      earlier `agent_performance`, `quality_trend` and `criteria_breakdown` functions are unused but still
      in the database: dropping them needs a go-ahead.
- [x] Shared pieces: `FilterBar`, `Panel`, a monthly chart bucket; chart dates spaced for narrow screens,
      the "Pass" label kept clear of the latest value, KPI change badges kept on one line.
- [ ] Not clicked through: saving ranking weights (writes to the shared database). With no scored calls
      in the test organization, the filled-in agents table, podium, ranking table, methodology with custom
      weights and the profile were checked with made-up figures on a temporary local page (removed), at
      1440px and 390px; the real pages were checked empty.
- [x] Quality Overview (the dashboard, `/app/[org]`): the reporting period as whole local days (today
      and the days before it) against the same number of days before, with department and team filters.
      KPIs: calls evaluated (of calls received), average QA score, compliance pass rate, critical
      failures, agents evaluated, each with its change where the previous period had audited calls and
      each opening its records. QA performance trend (a point opens that day's or week's calls);
      compliance overview (pass and failure rates, audited calls by result, each result opening its
      calls); evaluation breakdown by area, opening onto its criteria; agent performance (top five ranked,
      agents requiring attention with their reasons); common QA failures; recurring problems (rules failed
      on two or more calls, customer issues not fully resolved); team performance. Every link opens the
      All calls list for the same days and filters, so a figure and its list count the same calls. With no
      audited calls: what is waiting, upload, and the audit setup checklist. Agents (who see only their
      own calls) get their own figures, without agents and teams. Figures worked out in
      `src/lib/analytics/overview.ts` (pure, unit-tested).
- [x] All calls drill-downs: a team filter, and from the dashboard a missed criterion, a failed rule and
      how the customer's issue ended, each shown as a chip that removes it.
- [x] Database: `call_list` (the calls list with team, missed criterion, failed rule and resolution
      filters) and `quality_overview` (one row of period counts), migration `20261212000100`, security
      invoker, not callable without signing in. `calls_page` is now unused too and can go with
      `agent_performance`, `quality_trend` and `criteria_breakdown` once dropping them is agreed.
- [ ] Not verified with real audited calls (the test organization has none): the filled-in dashboard
      was checked with made-up figures on a temporary local page (removed) at 1440px and 390px, including
      a chart point's click; the real dashboard was checked empty (2 calls waiting, which its link opens),
      and the calls list's chips and team filter in the browser.
- [x] AI evaluations (`/app/[org]/evaluations`): every AI evaluation made in the reporting period
      (whole local days) with what happened to it since: the AI's result standing, AI unsure, disputed,
      approved without changes, adjusted by a reviewer (how many criteria, by whom and when), superseded
      by a later audit, or not applied (a reviewed call audited again keeps the review). Tabs All, AI
      unsure, Disputed, Reviewed and Earlier versions with counts; figures for evaluations, AI unsure,
      disputed, reviewed and AI agreement (reviews that kept the AI's result), each opening its list;
      search, agent, scorecard and result filters; sorting by date, score and agent; the AI's own score
      next to a reviewed one; scorecard version and model. Each row opens its call's audit workspace.
      Managers only (agents go to the dashboard). (The review queue is still parked, so the page
      doesn't link to it; its AI unsure and Disputed tabs are the lists to work from.)
- [x] Database: `ai_evaluation_rows`, `evaluation_list`, `evaluation_summary` (migrations
      `20261212000200` and `20261212000300`), security invoker, not callable without signing in. A
      review is matched to the AI evaluation it started from by following `based_on_id` back, and
      changes are counted against the AI's own result. The states were checked with made-up rows held
      in the query itself (nothing written): plain, unsure, approved, adjusted, a review of a review,
      superseded, audited again after a review, disputed, and calls with no final evaluation.
- [x] Shared: a sortable column header (`SortTH`), a search box in the filter bar, date labels in
      `src/lib/dates.ts` (moved from the calls page). The top bar's period button shows just its
      calendar on phones, so pages with a period fit 375px.
- [ ] Not verified with real evaluations (none exist yet): the filled-in table was checked with made-up
      rows on a temporary local page (removed) at 1440px and 375px; the real page was checked empty and
      filtered (links, tabs, chip, search, sorting).
- [x] Coaching workspace (`/app/[org]/coaching`, no longer parked): agents who need coaching, flagged
      by the same rules as Agent performance, with the criteria they miss most; figures for agents
      needing coaching, open and overdue actions, sessions held and how many sessions were followed by
      an improvement. Coaching records, one per session, In progress / Completed / All: agent,
      improvement area (focus criteria), example calls, coaching action, coach, due date, status
      (planned, overdue, actions open, action overdue, completed, cancelled) and the change after
      coaching. The old separate "may need coaching" rule on this page is gone.
- [x] Improvement actions: coaches assign them (what to do, the area, a due date, two weeks ahead by
      default) on the agent's coaching page or in a session, mark them done with feedback, cancel or
      reopen them; agents read theirs. Every change is in the audit log.
- [x] Session page: the record's status, its actions, and before and after: the agent's audited calls
      in the 30 days after the session against the 30 days before, on the focus criteria (when scored
      on 3 or more calls each side) and the average QA score; nothing is shown with fewer than 3 calls
      on a side. Worked out in `src/lib/coaching/records.ts` (pure, unit-tested).
- [x] Database: `coaching_effect` (migration `20261212000400`), security invoker, not callable without
      signing in; checked on made-up rows held in the query (calls outside the window, without an
      evaluation, planned sessions and other organizations are left out).
- [ ] Not verified with real coaching (the test organization has no sessions, actions or audited
      calls): the filled-in tables, action list and before-and-after were checked with made-up rows on
      a temporary local page (removed) at 1440px and 375px; the real pages were checked empty.
      Not clicked through: assigning, completing or cancelling an action (each writes to the shared
      database).
- [x] Superseded by the seven-page product below (2026-12-12): reports and exports are now the QA
      reports page as it stands.
- [ ] Not verified: compliance results and reviews with real findings (the test organization has no
      scored calls; scoring needs ANTHROPIC_API_KEY).
- [ ] Not clicked through: publishing a scorecard version with a start date, saving "where it applies",
      adding rules (each writes to the shared database).
- [ ] Not clicked through: bulk audit, retry, change agent and delete; saving a view; creating teams and
      departments; the CSV download (each writes to the shared database or downloads a file). Checked in
      the browser: search, every filter, sorting, the old link, selection and the bulk bar, the dialogs
      opening fresh and closing cleanly, and the page at 558px and 1440px wide.

### Super-admin dashboard (2026-12-13)

- `/admin` has a sidebar (Overview; Customers: Workspaces, Billing; Sales: Enquiries; Website: Pricing, Testimonials) with counts for new enquiries and overdue invoices, and a tab row below `lg`.
- New Overview: headline numbers, a "Needs attention" list, weekly sign-ups for 12 weeks and the newest workspaces.
- Workspaces is a searchable, filterable table; `/admin/workspaces/[id]` shows onboarding answers, team, billing and invoices.
- Billing, Enquiries (status tabs), Pricing and Testimonials use the same header, panels, tables and status pills (`src/components/admin`).
- The UGC admin page, its form, upload helper and actions are removed: the landing page no longer shows UGC (the `ugc_assets` table is untouched).
- Every admin page that reads with the service key calls `requireSuperAdmin()` itself, because a layout's check does not re-run on client navigation.

## Onboarding, admin workspaces and settings (2026-12-13)

- New users set up their workspace in three steps at `/onboarding`: company (name, industry, country, their role), team (agents, QA analysts, supervisors, calls a month) and how they work (caller languages, where recordings come from, share of calls reviewed by hand, what they want first). Answers are kept in React state so Back and server errors lose nothing; each step is checked with the same zod rules the server uses (`lib/validation/org`).
- Stored on `organizations` (migration `20261213000100_workspace_profile`, all columns optional; `onboarded_at` marks a finished onboarding). Workspaces made before this have no answers and are not sent back through onboarding.
- `/admin/workspaces` (now the admin home) lists every workspace with its owner, members and onboarding answers, for super admins.
- Settings rebuilt after the Supabase dashboard: a grouped menu that folds to a thin rail (state in the `coops_settings_menu` cookie, tabs on small screens), and bordered panels with label-left rows and a Save/Cancel footer that stays idle until something changes (`components/app/settings-panel`). General is split into Company details, Team and calls (the onboarding answers, editable) and Data and privacy, each saved on its own.

### Redesign, AssemblyAI-inspired (2026-12-13)

- One palette for the site and the app: paper #FAF9F5, ink #1D1B16, graphite #57554F, rules #E6E3DB, indigo #3923C7 for actions and the data series. Lime and the separate app theme are gone; logo files, favicon, link-preview image and emails use the new colours (`npm run brand`).
- Headlines and headline numbers in Newsreader (light, tightly tracked); Geist stays for interface text.
- Landing page rebuilt: top navigation instead of the sidebar frame, a live sample-call demo in the hero (transcript, scorecard with evidence, coaching card), numbered steps, feature index, East Africa band, industry picker, security, FAQ. Reel, stills, spiral gallery and their generators were removed. Copy stays in `src/i18n/marketing.ts` (English and Swahili); the demo call is labelled as a fictional sample.
- App analytics: headline numbers as one band with serif figures, Overview with call-volume and average-score charts, pipeline bars and today's audits; QA reports and leaderboard restyled. Charts say so when a period is empty.
- Not yet seen with real data: QA reports and leaderboard only showed their empty states in the test org.
- No photos or video on the landing page: the customer video wall and photo strip were replaced by two drawn, CSS-animated pieces in `components/marketing/art.tsx` (a waveform ring with orbiting languages; a radar sweeping over the day's calls). Testimonials show without photos. `ugc_assets` and the admin upload screen still exist but the landing page no longer reads them; `hls.js` was removed.

### Demo deployment (2026-12-12)
- [x] Vercel project `coops` (team usd650bs-projects), connected to Usd650B/coops; pushes to main deploy.
      Live at https://coops-sand.vercel.app as a demo: `COOPS_DEMO=1` lets production start without
      the AI, transcription, email and Inngest keys, and uploads run in-process. Uploads are not
      transcribed or scored and no email goes out.
- [ ] To go live for customers: add ANTHROPIC_API_KEY, ASSEMBLYAI_API_KEY, RESEND_API_KEY and the
      Inngest integration (INNGEST_EVENT_KEY, INNGEST_SIGNING_KEY) in Vercel, remove COOPS_DEMO,
      redeploy. Add https://coops-sand.vercel.app to Supabase Auth redirect URLs for Google sign-in.

### Seven pages (2026-12-12)

At the user's request the app is cut down to seven pages, grouped as in the sidebar:
Operations (Overview, Audit pipeline, Call library), Intelligence (Leaderboard, QA reports) and
Governance (Scorecard & SOPs, Settings). Everything else is parked in `src/lib/app/hidden.ts`
(agents, teams, coaching, AI evaluations, compliance, review, alerts, calibration, analytics,
insights, settings/vocabulary, settings/audit-limits): the code stays, visiting them goes to the
Overview. The "on the way" placeholder page is removed, as every sidebar page now exists.

- [x] Overview (`/app/[org]`): today's activity against the day before (calls received, prepared,
      audited, average QA score, critical failures), the audit pipeline right now (in preparation,
      ready for audit, being audited, failed), calls audited per day for 14 days, the calls audited
      today and a day-by-day table. Days are the organization's local days. Database function
      `daily_activity` (migration `20261212000500`, security invoker, not callable signed out);
      figures in `src/lib/analytics/daily.ts` (pure, unit-tested). The old Quality Overview
      panels are gone from this page.
- [x] Audit pipeline (`/calls/upload`, was Upload calls): Uploading → Preparation (transcription
      and speaker separation) → Scoring & analysis; the last step sends people to the Call library
      and the Leaderboard.
- [x] Call library (`/calls`, was All calls), Leaderboard (ranks agents automatically on audited
      calls; an agent's row now opens their calls, since agent profiles are parked) and QA reports.
- [x] Scorecard & SOPs (`/scorecards`): scorecards and the knowledge base, SOPs and other documents
      on one page, with a note that the AI scores only against them. `/documents` redirects there.
      Scoring already worked this way (`src/lib/grading/prompt.ts`): no requirements or facts of
      the AI's own, the document each criterion relied on, and low confidence (a person checks)
      when the documents don't settle a point.
- [x] Links into parked pages removed: the agents search in the command palette, "View all alerts",
      the Teams and Compliance links on a scorecard, the compliance link in Help; the Vocabulary
      and Audit limits settings tabs (already parked, but still shown) are hidden.
- [x] Removed at the user's request: the Audit setup checklist on the Overview, "How the ranking
      works" and the weight settings on the Leaderboard (stored weights still apply; the defaults
      otherwise), and the explanations on Scorecard & SOPs (the page description, "Scored on your
      documents only" and "Which scorecard scores a call"). The old dashboard panels file is deleted.
- [x] Product look (2026-12-12): a white sidebar (no longer navy), deep blue (#1d4ed8) for actions,
      links and the active page instead of lime, and darker secondary text (#3d4758, about 8.6:1 on
      white). Sidebar text is 14px; 11px and 13px text in the app is now 12px and 14px. The tokens
      sit on `:root:has([data-app-theme])`, set by `src/app/(app)/layout.tsx`, so dialogs and menus
      match and the marketing site keeps its lime. Checked at 1440px and 375px.
- [ ] Not verified with real activity: the test organization has no audited calls, so the Overview
      was checked with zeros and one received call. Nothing was uploaded or audited to test it.

### Phase 8 — Hardening

## Duration-based pricing (2026-12-15)

Matches the reference price list; brand, colours and copy stay Coops.

- [x] Migration `20261215000100_duration_pricing.sql` (applied): `pricing_tiers.band_rates_usd` (5 rates: 0–3, >3–6,
      >6–9, >9–12, >12 min); settings `setup_fee_usd` 288, `rescore_rate_pct` 50, `audio_retention_days` 90,
      `max_call_minutes` 15, `enterprise_from_calls` 100,000; minimum $192; published.
- [x] Tiers: 0–1,000 / 1,001–5,000 / 5,001–10,000 / 10,001–30,000 / 30,001–100,000; custom quote above.
- [x] Metering: `usage_events.duration_band`; new `rescore_events` (free on the trial, charged at 50% on paid plans).
- [x] Invoices: `band_lines`, `rescore_calls`, `rescore_usd`, `setup_fee_usd`; setup fee once on a monthly plan's first
      invoice, waived on annual; annual discount off usage, then the minimum, then tax.
- [x] Public `/pricing` and `/sw/pricing`: calculator (volume, call length, monthly/annual), both rate tables, billing
      rules and FAQ. Linked in the header, footer and sitemap.
- [x] Billing settings: volume tier, call-length mix, per-band lines, re-scores, setup fee. Admin pricing edits the
      rate grid. "Free pilot" is now "Free trial" everywhere.
- [ ] Not checked in a browser: admin pricing form (needs the super-admin sign-in) and an issued invoice with bands.

## Inner pages to the blueprint (2026-12-15)

Layout and UX from the inner-pages guide, in Coops' own colours, fonts and name.

- [x] Overview as a QA command centre: period switcher (7/30/90 days, all time), pipeline strip,
      four KPI cards that filter the audited-calls table, QA trend with pass-mark line, quality
      mix (score tiers, sentiment, languages), top agents, recurring gaps, call themes, and a
      side drawer to inspect a call (score ring, audio, summary and rubric). New RPC
      `overview_mix` (applied).
- [x] Score tiers shared app-wide: Excellent ≥85, Good 70–84, Needs review 50–69, Poor <50
      (`src/lib/analytics/tiers.ts`).
- [x] Call library: KPI strip (total recordings, audited, average score, needs review), each
      card a shortcut into the list.
- [x] Leaderboard: KPI strip (top performer, floor average QA, evaluated calls, ranked agents),
      rank badges, monograms with team, tier-coloured QA bars, secondary columns hidden on
      narrower screens.
- [x] QA reports as a printable briefing: headline and recommended action, four figures against
      the prior period, priority coaching queue, flagged calls, weakest checks, Calls/Agents
      tabs, Print briefing (browser print / Save as PDF).
- [x] Scorecard & SOPs: documents split into required "Product and SOP documents" and three
      optional scripts (opening, closing, holding procedure). New column
      `reference_documents.category` (applied; existing documents are SOPs). Scripts reach the
      grader titled by kind, e.g. "Opening script: …".
- [ ] Excel export for QA reports (the briefing prints today).
- [ ] Populated states not seen in a browser: the shared database has no audited calls.

## Page-switch speed (2026-12-15)

- [x] Server functions run in Frankfurt (`vercel.json` regions `fra1`), next to the Supabase
      database (eu-central-1). They ran in Washington (iad1), so every query crossed the
      Atlantic (~90 ms each, several in a row per page); users arrive via Cape Town.
- [x] Middleware checks the session with `getClaims()` (local signature check with asymmetric
      keys) instead of a round trip to Supabase Auth on every request.
- [x] Billing banner streams in its own Suspense boundary instead of holding up each page.
- [x] `loading.tsx` for workspace pages: an outline of the page shows at once on navigation
      (production prefetches it), with the sidebar and top bar kept.
- Note: `next dev` compiles each page on first visit and is far slower than production; judge
  speed on the deployed site.

## AI providers: AssemblyAI + OpenAI only (2026-12-15)
- Claude/Anthropic removed. Grading and scorecard reading call OpenAI (`openai` SDK, Responses API,
  `zodTextFormat` strict schema, `store: false`). Transcription stays on AssemblyAI.
- Settings: `OPENAI_API_KEY`, `AI_REASONING_MODEL` (grading) and `AI_FAST_MODEL` (scorecard reading),
  both default `gpt-4o-mini`; `AI_TEMPERATURE` 0.1, `AI_MAX_RETRIES` 2, `AI_TIMEOUT` 300000 ms.
  gpt-4o-family models get temperature and a 16k answer cap; reasoning models get an effort level.
  `LLM_PROVIDER`, `EMBEDDING_PROVIDER` and `AI_EMBEDDING_MODEL` are not read (no embedding features).
- [ ] **gpt-4o-mini shuts down 2027-01-14** (OpenAI deprecations page). Switch both models to
  `gpt-6-luna` (or another current model) before then.
- Subprocessor list on the privacy page names OpenAI.
- [ ] Add `OPENAI_API_KEY` and `ASSEMBLYAI_API_KEY` on Vercel (Production); delete `ANTHROPIC_MODEL` and `LLM_PROVIDER` there.
- [ ] First real graded call: check verdict quality on Swahili/English calls.
