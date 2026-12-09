# Coops

AI quality assurance for contact centers: every recorded call and chat graded against your own
QA scorecard, compliance failures flagged with timestamped evidence, results turned into coaching.
Built for Swahili–English contact centers in East Africa.

See [PLAN.md](PLAN.md) for architecture, data model and build phases.

## Stack

Next.js 15 (App Router, TypeScript strict) · Tailwind CSS v4 · shadcn/ui · Supabase (Postgres + RLS,
Auth, Storage) · Inngest · Zod · Vitest · Playwright. AssemblyAI for transcription; later phases add
Anthropic Claude, Resend, DPO Pay/Flutterwave, Sentry.

## Local setup

```bash
npm install
cp .env.example .env.local   # fill in the Supabase keys at minimum
npm run dev                  # http://localhost:3000
```

### Supabase

1. Create a project at supabase.com (choose the EU Frankfurt region for now; see `data_residency`).
2. Link and push the schema:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npm run db:push
   npm run db:types         # regenerate src/lib/supabase/database.types.ts
   ```
3. **Auth → URL configuration**: Site URL = your `NEXT_PUBLIC_SITE_URL`; add
   `http://localhost:3000/**` and your production URL `/**` to redirect URLs.
4. **Auth → Providers → Email**: enable "Confirm email", minimum password length 10,
   "Secure password change" on.
5. **Auth → Providers → Google**: paste the OAuth client ID/secret from Google Cloud Console.
   Authorized redirect URI in Google: `https://<ref>.supabase.co/auth/v1/callback`.
6. **Auth → Email templates** — point links at our confirm route so verification works across devices:
   - Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup&next=/onboarding`
   - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
   - Configure custom SMTP with Resend so Supabase auth emails don't hit the default rate limit.
7. Make yourself a super admin (internal panel, later phases):
   `update public.profiles set is_super_admin = true where email = '<you>';`

Local Supabase (`npx supabase start`) needs Docker; it reads `supabase/config.toml`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run check` | lint + typecheck + unit tests |
| `npm run test:e2e` | Playwright (desktop + mobile). Set `E2E_SUPABASE=1` with a test project for full flows |
| `npm run test:db` | pgTAP tenant-isolation tests (`supabase/tests`, needs local Supabase/Docker or CI) |

## Security notes

- Every tenant table has RLS; membership checks live in `SECURITY DEFINER` helpers.
- The service-role client (`src/lib/supabase/admin.ts`) is only for jobs, webhooks and audit writes.
- Session cookies are httpOnly + SameSite=Lax; Server Actions are origin-checked by Next.js.
- Logins, sign-ups and resets are rate-limited in Postgres (`hit_rate_limit`) and audited.
- Invite tokens are 256-bit random; only their SHA-256 hash is stored; they expire after 7 days.
