import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import https from "node:https";
import { isIP } from "node:net";

/**
 * Downloads a recording from a URL a customer gave us, without letting that URL reach
 * Coops' own network: HTTPS only, every resolved address (including after redirects) must
 * be public, size and time are capped. The address check runs inside the socket's DNS
 * lookup, so a name can't resolve to a public address for the check and a private one for
 * the connection.
 */

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

const MAX_REDIRECTS = 3;

export function isPublicAddress(address: string): boolean {
  const v = isIP(address);
  if (v === 4) {
    const p = address.split(".").map(Number) as [
      number,
      number,
      number,
      number,
    ];
    const [a, b] = p;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 169 && b === 254) return false; // link-local, cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0 && p[2] === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a >= 224) return false; // multicast, reserved, broadcast
    return true;
  }
  if (v === 6) {
    const x = address.toLowerCase();
    if (x === "::" || x === "::1") return false;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
    if (mapped) return isPublicAddress(mapped[1]!);
    if (/^f[cd]/.test(x)) return false; // unique local
    if (/^fe[89ab]/.test(x)) return false; // link-local
    if (/^ff/.test(x)) return false; // multicast
    return true;
  }
  return false;
}

export function checkRecordingUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("The recording URL isn't a valid URL.");
  }
  if (url.protocol !== "https:")
    throw new UnsafeUrlError("The recording URL must use https.");
  if (url.username || url.password)
    throw new UnsafeUrlError(
      "The recording URL can't contain a username or password.",
    );
  if (url.port && url.port !== "443")
    throw new UnsafeUrlError(
      "The recording URL must use the standard https port.",
    );
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host))
    throw new UnsafeUrlError("The recording URL points to a private address.");
  if (/(^|\.)(localhost|internal|local)$/i.test(host))
    throw new UnsafeUrlError("The recording URL points to a private host.");
  return url;
}

function guardedLookup(
  hostname: string,
  options: object,
  callback: (
    err: NodeJS.ErrnoException | null,
    address: string | LookupAddress[],
    family?: number,
  ) => void,
) {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = addresses as LookupAddress[];
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) {
      return callback(
        Object.assign(new Error("Blocked a private address."), {
          code: "EBLOCKED",
        }),
        "",
        4,
      );
    }
    const wantsAll = (options as { all?: boolean }).all;
    if (wantsAll) callback(null, list);
    else callback(null, list[0]!.address, list[0]!.family);
  });
}

export type Downloaded = { bytes: Buffer; contentType: string | null };

export async function safeDownload(
  rawUrl: string,
  opts: { maxBytes: number; timeoutMs?: number },
): Promise<Downloaded> {
  let url = checkRecordingUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await request(url, opts);
    if ("redirect" in res) {
      url = checkRecordingUrl(new URL(res.redirect, url).toString());
      continue;
    }
    return res;
  }
  throw new UnsafeUrlError("The recording URL redirected too many times.");
}

function request(
  url: URL,
  opts: { maxBytes: number; timeoutMs?: number },
): Promise<Downloaded | { redirect: string }> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        lookup: guardedLookup as unknown as typeof dnsLookup,
        timeout: opts.timeoutMs ?? 120_000,
        headers: { "user-agent": "Coops-Recording-Fetcher/1.0" },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ redirect: res.headers.location });
        }
        if (status < 200 || status >= 300) {
          res.resume();
          return reject(
            new Error(`The recording URL returned HTTP ${status}.`),
          );
        }
        const declared = Number(res.headers["content-length"] ?? 0);
        if (declared > opts.maxBytes) {
          res.destroy();
          return reject(new Error("The recording is larger than 200 MB."));
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (c: Buffer) => {
          total += c.length;
          if (total > opts.maxBytes) {
            res.destroy();
            reject(new Error("The recording is larger than 200 MB."));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () =>
          resolve({
            bytes: Buffer.concat(chunks),
            contentType: res.headers["content-type"] ?? null,
          }),
        );
        res.on("error", reject);
      },
    );
    req.on("timeout", () =>
      req.destroy(new Error("Downloading the recording timed out.")),
    );
    req.on("error", (err: NodeJS.ErrnoException) =>
      reject(
        err.code === "EBLOCKED"
          ? new UnsafeUrlError("The recording URL points to a private address.")
          : err,
      ),
    );
  });
}
