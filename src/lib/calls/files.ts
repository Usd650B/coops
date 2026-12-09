/**
 * File helpers shared by the browser uploader and the server: which files are accepted,
 * safe storage names, metadata read from file names, and agent matching.
 * Pure functions only (no Node or DOM APIs) so they run in both places and in tests.
 */

export const MAX_FILE_BYTES = 200 * 1024 * 1024; // matches the `calls` bucket limit
export const MAX_FILES_PER_BATCH = 500;

const MIME_BY_EXT: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/opus",
  webm: "audio/webm",
  flac: "audio/flac",
  amr: "audio/amr",
  "3gp": "audio/3gpp",
  wma: "audio/x-ms-wma",
};

export const ACCEPTED_EXTENSIONS = Object.keys(MIME_BY_EXT);

export function extensionOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

/** The MIME type stored for a recording, or null if the file type isn't accepted. */
export function audioMimeFor(name: string): string | null {
  return MIME_BY_EXT[extensionOf(name)] ?? null;
}

export function isZip(name: string): boolean {
  return extensionOf(name) === "zip";
}

/** Hidden/system files that come along with folders and ZIPs. */
export function isJunkPath(path: string): boolean {
  return path
    .split(/[\\/]/)
    .some(
      (part) =>
        part.startsWith(".") || part === "__MACOSX" || part === "Thumbs.db",
    );
}

/** Storage object name: ASCII letters, digits, dot, dash, underscore; extension kept. */
export function storageFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "recording";
  const ext = extensionOf(base);
  const stem = (ext ? base.slice(0, -(ext.length + 1)) : base)
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+|[._]+$/g, "")
    .slice(0, 100);
  return `${stem || "recording"}${ext ? `.${ext}` : ""}`;
}

// ---------------------------------------------------------------------------
// Metadata from file names, e.g. "20261201_143005_AG102_IN_0712345678.wav"
// ---------------------------------------------------------------------------
export type FilenameMeta = {
  occurredAt: string | null;
  direction: "inbound" | "outbound" | null;
};

/** UTC offset in minutes for timestamps written by local call recorders. */
export function utcOffsetMinutesFor(country: string): number {
  return ["RW", "BI", "MW", "ZM", "ZW", "MZ", "CD"].includes(
    country.toUpperCase(),
  )
    ? 120
    : 180;
}

const DATE_TIME = [
  // 2026-12-01 14:30:05, 2026-12-01_14-30-05, 2026-12-01T14.30.05
  /(?<!\d)(\d{4})-(\d{2})-(\d{2})[ _T-](\d{2})[:.-](\d{2})(?:[:.-](\d{2}))?(?!\d)/,
  // 20261201_143005, 20261201-1430, 20261201T143005
  /(?<!\d)(\d{4})(\d{2})(\d{2})[ _T-]?(\d{2})(\d{2})(\d{2})?(?!\d)/,
];

export function parseFilenameMeta(
  name: string,
  utcOffsetMinutes = 180,
): FilenameMeta {
  const base = name.split(/[\\/]/).pop() ?? name;
  let occurredAt: string | null = null;
  for (const re of DATE_TIME) {
    const m = re.exec(base);
    if (!m) continue;
    const [y, mo, d, h, mi, s] = m
      .slice(1)
      .map((v) => (v === undefined ? 0 : Number(v))) as number[];
    if (
      y! < 2000 ||
      y! > 2100 ||
      mo! < 1 ||
      mo! > 12 ||
      d! < 1 ||
      d! > 31 ||
      h! > 23 ||
      mi! > 59 ||
      s! > 59
    )
      continue;
    const utc =
      Date.UTC(y!, mo! - 1, d!, h!, mi!, s!) - utcOffsetMinutes * 60_000;
    occurredAt = new Date(utc).toISOString();
    break;
  }
  const tokens = base.toLowerCase().split(/[^a-z0-9]+/);
  const direction = tokens.some(
    (t) => t === "in" || t === "inbound" || t === "incoming",
  )
    ? "inbound"
    : tokens.some((t) => t === "out" || t === "outbound" || t === "outgoing")
      ? "outbound"
      : null;
  return { occurredAt, direction };
}

// ---------------------------------------------------------------------------
// Agent matching
// ---------------------------------------------------------------------------
export type MatchableAgent = {
  id: string;
  external_id: string | null;
  filename_pattern: string | null;
  archived?: boolean;
};

function globToRegExp(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`, "i");
}

/**
 * The agent a file belongs to, or null when no agent or more than one agent matches.
 * `filename_pattern` is a case-insensitive substring, or a glob when it contains * or ?.
 * Without a pattern, the agent's external id must appear as a whole token in the name.
 */
export function matchAgent(
  name: string,
  agents: MatchableAgent[],
): string | null {
  const base = (name.split(/[\\/]/).pop() ?? name).toLowerCase();
  const stem = base.replace(/\.[^.]+$/, "");
  const tokens = new Set(stem.split(/[^a-z0-9]+/).filter(Boolean));
  const hits = agents.filter((a) => {
    if (a.archived) return false;
    const pattern = a.filename_pattern?.trim();
    if (pattern) {
      return /[*?]/.test(pattern)
        ? globToRegExp(pattern).test(base) || globToRegExp(pattern).test(stem)
        : base.includes(pattern.toLowerCase());
    }
    const ext = a.external_id?.trim().toLowerCase();
    return Boolean(ext) && tokens.has(ext!);
  });
  return hits.length === 1 ? hits[0]!.id : null;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return "—";
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}
