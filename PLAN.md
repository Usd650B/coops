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
                     Deepgram/AssemblyAI/   Anthropic     DPO Pay /
                     Whisper                Claude        Flutterwave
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
- `custom_vocabulary` (org_id, term, boost, category)

**Calls & pipeline**
- `upload_batches` (org_id, source, file_count, status)
- `calls` (org_id, batch_id, agent_id, channel `voice|chat|whatsapp`, direction, queue,
  customer_ref, occurred_at, duration_ms, storage_path, file_sha256 unique per org,
  status `uploaded|transcribing|diarized|grading|scored|needs_review|failed`,
  failure_reason, languages[], scorecard_version_id, billable)
- `transcripts` (call_id, org_id, provider, raw jsonb, segments jsonb, redacted, words_count)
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
- `pricing_plans`, `pricing_tiers` (global, admin-editable), `subscriptions`,
  `usage_events` (one per billable scored call, idempotent on call_id), `invoices`, `payments`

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
- [x] Repo, Next.js 15.5 + TS strict (noUncheckedIndexedAccess) + Tailwind v4 + shadcn/ui, fonts (Geist, Instrument Serif)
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

### Phase 2 — Landing page
### Phase 3 — Ingestion & transcription
### Phase 4 — Scorecards & grading
### Phase 5 — Review experience
### Phase 6 — Coaching & analytics
### Phase 7 — Billing
### Phase 8 — Hardening
