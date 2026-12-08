/**
 * Structured JSON logger. Jobs must include tenant_id, call_id and stage in `fields`.
 * Output is one JSON object per line so Vercel/Inngest log drains can index it.
 */
type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const REDACT_KEYS = /password|token|secret|authorization|cookie|api[_-]?key/i;

function redact(fields: Fields): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = REDACT_KEYS.test(k) ? "[redacted]" : v;
  }
  return out;
}

function write(level: Level, msg: string, fields: Fields = {}) {
  if (level === "debug" && process.env.NODE_ENV === "production") return;
  const line = JSON.stringify({ level, msg, time: new Date().toISOString(), ...redact(fields) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, fields?: Fields) => write("debug", msg, fields),
  info: (msg: string, fields?: Fields) => write("info", msg, fields),
  warn: (msg: string, fields?: Fields) => write("warn", msg, fields),
  error: (msg: string, fields?: Fields) => write("error", msg, fields),
  child(base: Fields) {
    return {
      debug: (msg: string, f?: Fields) => write("debug", msg, { ...base, ...f }),
      info: (msg: string, f?: Fields) => write("info", msg, { ...base, ...f }),
      warn: (msg: string, f?: Fields) => write("warn", msg, { ...base, ...f }),
      error: (msg: string, f?: Fields) => write("error", msg, { ...base, ...f }),
    };
  },
};
