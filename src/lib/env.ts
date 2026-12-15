import { z } from "zod";

/**
 * Environment validation. Public vars are inlined at build time by Next.js, so they must
 * be referenced explicitly (process.env.NEXT_PUBLIC_X), never via dynamic access.
 *
 * Set SKIP_ENV_VALIDATION=1 for lint/typecheck in CI where secrets are absent.
 */

const skip = process.env.SKIP_ENV_VALIDATION === "1";

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_SITE_URL: z.string().url(),
  NEXT_PUBLIC_SENTRY_DSN: z.string().url().optional(),
});

const serverSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),

    // Email
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default("Coops <no-reply@coops.local>"),

    // Jobs
    INNGEST_EVENT_KEY: z.string().optional(),
    INNGEST_SIGNING_KEY: z.string().optional(),

    // Transcription
    TRANSCRIPTION_PROVIDER: z.enum(["assemblyai"]).default("assemblyai"),
    ASSEMBLYAI_API_KEY: z.string().optional(),
    // "us" has the widest model coverage (Swahili needs Universal-2); "eu" keeps processing in the EU.
    ASSEMBLYAI_REGION: z.enum(["us", "eu"]).default("us"),

    // Phone-system connections: 32 random bytes, base64. Encrypts stored platform credentials.
    CONNECTOR_SECRET_KEY: z.string().optional(),

    // Grading
    OPENAI_API_KEY: z.string().optional(),
    // Grading calls. gpt-4o-mini is cheap but OpenAI retires it on 2027-01-14 (replacement:
    // gpt-6-luna); gpt-6.3-astra is the flagship.
    AI_REASONING_MODEL: z.string().min(1).default("gpt-4o-mini"),
    // Reading uploaded scorecards.
    AI_FAST_MODEL: z.string().min(1).default("gpt-4o-mini"),
    // Used only by older chat models (gpt-4o family); reasoning models ignore it.
    AI_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.1),
    AI_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(2),
    // Milliseconds per AI request.
    AI_TIMEOUT: z.coerce.number().int().min(10_000).default(300_000),

    // Payments
    // Payments: a provider is offered once its keys are set. PAYMENT_PROVIDER is listed first.
    PAYMENT_PROVIDER: z.enum(["dpo", "flutterwave"]).default("dpo"),
    DPO_COMPANY_TOKEN: z.string().optional(),
    DPO_SERVICE_TYPE: z.string().optional(),
    DPO_API_URL: z.string().url().optional().or(z.literal("")),
    DPO_PAYMENT_URL: z.string().url().optional().or(z.literal("")),
    FLUTTERWAVE_SECRET_KEY: z.string().optional(),
    FLUTTERWAVE_WEBHOOK_HASH: z.string().optional(),

    // Observability
    SENTRY_DSN: z.string().url().optional(),
  })
  .superRefine((env, ctx) => {
    // COOPS_DEMO=1 lets a demo deployment start without the provider keys: pages work, but
    // uploads are not transcribed or scored and no email is sent. Never set it for customers.
    if (env.NODE_ENV !== "production" || process.env.COOPS_DEMO === "1") return;
    const need = (key: keyof typeof env, when: boolean) => {
      if (when && !env[key]) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${key} is required in production`,
        });
      }
    };
    need("RESEND_API_KEY", true);
    need("INNGEST_SIGNING_KEY", true);
    need("INNGEST_EVENT_KEY", true);
    need("OPENAI_API_KEY", true);
    need("ASSEMBLYAI_API_KEY", true);
    need("CONNECTOR_SECRET_KEY", true);
  });

function format(error: z.ZodError) {
  return error.issues
    .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
    .join("\n");
}

function parsePublic() {
  const raw = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SITE_URL:
      process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN || undefined,
  };
  if (skip) return raw as z.infer<typeof publicSchema>;
  const parsed = publicSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Invalid public environment variables:\n${format(parsed.error)}`,
    );
  }
  return parsed.data;
}

export const publicEnv = parsePublic();

let cachedServerEnv: z.infer<typeof serverSchema> | undefined;

/** Server-only env. Call inside server code; throws in the browser. */
export function serverEnv() {
  if (typeof window !== "undefined") {
    throw new Error("serverEnv() must not be called in the browser");
  }
  if (cachedServerEnv) return cachedServerEnv;
  const cleaned = Object.fromEntries(
    Object.entries(process.env).map(([k, v]) => [k, v === "" ? undefined : v]),
  );
  if (skip) {
    cachedServerEnv = serverSchema.parse({
      ...cleaned,
      SUPABASE_SERVICE_ROLE_KEY:
        cleaned.SUPABASE_SERVICE_ROLE_KEY ?? "x".repeat(20),
    });
    return cachedServerEnv;
  }
  const parsed = serverSchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new Error(
      `Invalid server environment variables:\n${format(parsed.error)}`,
    );
  }
  cachedServerEnv = parsed.data;
  return cachedServerEnv;
}
