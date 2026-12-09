import type {
  JobStatus,
  Segment,
  TranscriptionProvider,
  TranscriptionRequest,
  TranscriptionResult,
} from "./types";

/**
 * AssemblyAI pre-recorded API (REST, no SDK).
 *
 * Swahili is only covered by the Universal-2 model, so it is requested explicitly. Calls are
 * often Swahili–English code-switched, so language detection runs over both with code
 * switching on. Several of these options are documented per language without a full matrix,
 * so a request the API rejects for a language reason is retried with fewer options; each
 * downgrade is recorded as a warning on the transcript.
 */

const BASE_URLS = {
  us: "https://api.assemblyai.com",
  eu: "https://api.eu.assemblyai.com",
} as const;

/** Personal identifiers removed from transcripts when the org enables redaction. */
export const PII_POLICIES = [
  "person_name",
  "phone_number",
  "email_address",
  "credit_card_number",
  "credit_card_cvv",
  "credit_card_expiration",
  "banking_information",
  "account_number",
  "date_of_birth",
  "passport_number",
  "password",
] as const;

const MAX_KEYTERMS = 200; // Universal-2 limit
const MAX_KEYTERM_WORDS = 6;

export type RequestVariant = {
  codeSwitching: boolean;
  keyterms: boolean;
  redact: boolean;
};

/** Most capable request first, then progressively fewer options. */
export function requestVariants(req: TranscriptionRequest): RequestVariant[] {
  const hasTerms = cleanKeyterms(req.keyterms).length > 0;
  const variants: RequestVariant[] = [
    { codeSwitching: true, keyterms: hasTerms, redact: req.redactPii },
    { codeSwitching: false, keyterms: hasTerms, redact: req.redactPii },
  ];
  if (hasTerms)
    variants.push({
      codeSwitching: false,
      keyterms: false,
      redact: req.redactPii,
    });
  if (req.redactPii)
    variants.push({ codeSwitching: false, keyterms: false, redact: false });
  return variants;
}

export function cleanKeyterms(terms: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of terms) {
    const term = raw.trim().replace(/\s+/g, " ");
    const key = term.toLowerCase();
    if (
      term.length < 2 ||
      term.split(" ").length > MAX_KEYTERM_WORDS ||
      seen.has(key)
    )
      continue;
    seen.add(key);
    out.push(term);
    if (out.length === MAX_KEYTERMS) break;
  }
  return out;
}

export function buildRequestBody(
  req: TranscriptionRequest,
  v: RequestVariant,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    audio_url: req.audioUrl,
    speech_models: ["universal-2"],
    language_detection: true,
    language_detection_options: {
      expected_languages: ["sw", "en"],
      code_switching: v.codeSwitching,
    },
    punctuate: true,
    format_text: true,
  };
  if (req.multichannel) body.multichannel = true;
  else body.speaker_labels = true;
  if (v.keyterms) body.keyterms_prompt = cleanKeyterms(req.keyterms);
  if (v.redact) {
    body.redact_pii = true;
    body.redact_pii_policies = [...PII_POLICIES];
    body.redact_pii_sub = "entity_name";
  }
  return body;
}

/** Warnings to store when a downgraded variant was the one accepted. */
export function downgradeWarnings(
  first: RequestVariant,
  used: RequestVariant,
): string[] {
  const w: string[] = [];
  if (first.codeSwitching && !used.codeSwitching)
    w.push(
      "Code-switching detection wasn't available, so one language was used for the whole call.",
    );
  if (first.keyterms && !used.keyterms)
    w.push("Custom vocabulary wasn't applied to this call.");
  if (first.redact && !used.redact)
    w.push(
      "Personal details could not be redacted for this call's language. The transcript is unredacted.",
    );
  return w;
}

/** A 400 that names a language-dependent option: worth retrying with fewer options. */
export function isLanguageOptionError(
  status: number,
  message: string,
): boolean {
  return (
    status === 400 &&
    /language|code[_ -]?switch|not (available|supported)|keyterm|redact|speaker_labels|universal/i.test(
      message,
    )
  );
}

// ---------------------------------------------------------------------------
// Response normalisation
// ---------------------------------------------------------------------------
type AaiWord = {
  text: string;
  start: number;
  end: number;
  confidence?: number;
  speaker?: string | null;
  channel?: string | null;
};
type AaiUtterance = AaiWord & { words?: AaiWord[] };
export type AaiTranscript = {
  id: string;
  status: "queued" | "processing" | "completed" | "error";
  error?: string | null;
  text?: string | null;
  words?: AaiWord[] | null;
  utterances?: AaiUtterance[] | null;
  audio_duration?: number | null;
  language_code?: string | null;
  speech_model_used?: string | null;
  speech_models?: string[] | null;
  redact_pii?: boolean | null;
  metadata?: { warnings?: { message?: string }[] } | null;
};

function speakerOf(w: {
  speaker?: string | null;
  channel?: string | null;
}): string {
  if (w.channel) return `ch${w.channel}`;
  return w.speaker ?? "A";
}

export function normalizeTranscript(t: AaiTranscript): TranscriptionResult {
  const durationMs =
    typeof t.audio_duration === "number"
      ? Math.round(t.audio_duration * 1000)
      : null;
  let segments: Segment[] = [];

  if (t.utterances && t.utterances.length > 0) {
    segments = t.utterances
      .filter((u) => u.text?.trim())
      .map((u) => ({
        speaker: speakerOf(u),
        role: "unknown",
        start_ms: Math.round(u.start),
        end_ms: Math.round(u.end),
        text: u.text.trim(),
        confidence: typeof u.confidence === "number" ? u.confidence : null,
      }));
  } else if (t.words && t.words.length > 0) {
    // No utterances (e.g. diarization unavailable): group consecutive words by speaker.
    for (const w of t.words) {
      const speaker = speakerOf(w);
      const last = segments.at(-1);
      if (last && last.speaker === speaker) {
        last.text += ` ${w.text}`;
        last.end_ms = Math.round(w.end);
      } else {
        segments.push({
          speaker,
          role: "unknown",
          start_ms: Math.round(w.start),
          end_ms: Math.round(w.end),
          text: w.text,
          confidence: null,
        });
      }
    }
  } else if (t.text?.trim()) {
    segments = [
      {
        speaker: "A",
        role: "unknown",
        start_ms: 0,
        end_ms: durationMs ?? 0,
        text: t.text.trim(),
        confidence: null,
      },
    ];
  }

  const warnings = (t.metadata?.warnings ?? [])
    .map((w) => w.message ?? "")
    .filter(Boolean);
  if (segments.length > 0 && new Set(segments.map((s) => s.speaker)).size < 2) {
    warnings.push(
      "Only one speaker was detected, so agent and caller could not be separated.",
    );
  }

  return {
    text: t.text?.trim() ?? segments.map((s) => s.text).join(" "),
    segments,
    languageCode: t.language_code ?? null,
    durationMs,
    model: t.speech_model_used ?? t.speech_models?.[0] ?? null,
    redacted: t.redact_pii === true,
    warnings,
    raw: t,
  };
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------
export class TransientProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransientProviderError";
  }
}

export function createAssemblyAiProvider(opts: {
  apiKey: string;
  region: "us" | "eu";
  fetchImpl?: typeof fetch;
}): TranscriptionProvider {
  const base = BASE_URLS[opts.region];
  const doFetch = opts.fetchImpl ?? fetch;

  async function call(path: string, init: RequestInit = {}) {
    const res = await doFetch(`${base}${path}`, {
      ...init,
      headers: {
        authorization: opts.apiKey,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (res.status === 429 || res.status >= 500) {
      throw new TransientProviderError(
        `AssemblyAI ${res.status}: ${String(body.error ?? res.statusText)}`,
      );
    }
    return { status: res.status, ok: res.ok, body };
  }

  return {
    id: "assemblyai",

    async submit(req) {
      const variants = requestVariants(req);
      const first = variants[0]!;
      let lastError = "";
      for (const v of variants) {
        const res = await call("/v2/transcript", {
          method: "POST",
          body: JSON.stringify(buildRequestBody(req, v)),
        });
        if (res.ok && typeof res.body.id === "string") {
          return { jobId: res.body.id, warnings: downgradeWarnings(first, v) };
        }
        lastError = String(res.body.error ?? `HTTP ${res.status}`);
        if (res.status === 401 || res.status === 403)
          throw new Error(`AssemblyAI rejected the API key (${res.status}).`);
        if (!isLanguageOptionError(res.status, lastError)) break;
      }
      throw new Error(
        `AssemblyAI could not accept the recording: ${lastError}`,
      );
    },

    async check(jobId): Promise<JobStatus> {
      const res = await call(`/v2/transcript/${encodeURIComponent(jobId)}`);
      if (!res.ok)
        throw new Error(
          `AssemblyAI ${res.status}: ${String(res.body.error ?? "unknown error")}`,
        );
      const t = res.body as unknown as AaiTranscript;
      if (t.status === "error")
        return {
          state: "failed",
          error: t.error || "The provider could not transcribe this file.",
        };
      if (t.status !== "completed") return { state: "pending" };
      return { state: "completed", result: normalizeTranscript(t) };
    },
  };
}
