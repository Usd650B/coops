/**
 * Bulk agent import, shared by the spreadsheet upload and the phone-system import.
 * Pure and client-safe: the browser uses it for the preview, the server runs it again
 * against fresh data before writing.
 */

import type { AgentSource } from "@/lib/supabase/database.types";

export const MAX_IMPORT_ROWS = 1000;
export const AGENT_ID_PATTERN = /^[\w.@+-]+$/;

export type ImportRow = {
  /** Spreadsheet line number (1-based, header included) or list position. */
  line: number;
  name: string;
  externalId: string | null;
  filenamePattern: string | null;
  email: string | null;
  platformUserId: string | null;
};

export type ExistingAgent = {
  id: string;
  display_name: string;
  external_id: string | null;
  filename_pattern: string | null;
  platform_user_id: string | null;
  user_id: string | null;
  archived: boolean;
};

export type Member = { id: string; email: string };

export type AgentPatch = Partial<{
  display_name: string;
  external_id: string;
  filename_pattern: string;
  platform_user_id: string;
  user_id: string;
}>;

export type NewAgent = {
  display_name: string;
  external_id: string | null;
  filename_pattern: string | null;
  platform_user_id: string | null;
  user_id: string | null;
  source: AgentSource;
};

export type RowStatus = "add" | "update" | "same" | "error";

export type RowResult = {
  line: number;
  name: string;
  status: RowStatus;
  /** For update/same: the agent it matched. */
  agentId?: string;
  note?: string;
};

export type ImportPlan = {
  adds: { line: number; agent: NewAgent }[];
  updates: { line: number; id: string; patch: AgentPatch }[];
  results: RowResult[];
  counts: Record<RowStatus, number>;
};

const lower = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();

function validate(row: ImportRow): string | null {
  if (!row.name) return "Name is missing";
  if (row.name.length > 120) return "Name is longer than 120 characters";
  if (row.externalId) {
    if (row.externalId.length > 64)
      return "Agent ID is longer than 64 characters";
    if (!AGENT_ID_PATTERN.test(row.externalId))
      return "Agent ID may only use letters, digits and . _ - @ +";
  }
  if (row.filenamePattern) {
    if (row.filenamePattern.length < 2 || row.filenamePattern.length > 64)
      return "File name pattern must be 2–64 characters";
  }
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email))
    return "Email doesn't look right";
  return null;
}

/**
 * Works out what an import would do. Each row is matched to an existing agent by
 * phone-system user id, then agent ID, then (when neither side has a conflicting ID)
 * exact name. Unmatched rows become new agents. Nothing is ever deleted or archived.
 *
 * `overwriteIds`: a spreadsheet may change an agent's ID; a phone-system import only
 * fills in a missing one, so IDs set by hand for file-name matching are kept.
 */
export function planAgentImport(
  existing: ExistingAgent[],
  rows: ImportRow[],
  opts: { source: AgentSource; overwriteIds: boolean; members?: Member[] },
): ImportPlan {
  const byPlatform = new Map<string, ExistingAgent>();
  const byExt = new Map<string, ExistingAgent>();
  const byName = new Map<string, ExistingAgent[]>();
  const linkedUsers = new Set<string>();
  for (const a of existing) {
    if (a.platform_user_id) byPlatform.set(lower(a.platform_user_id), a);
    if (a.external_id) byExt.set(lower(a.external_id), a);
    const k = lower(a.display_name);
    byName.set(k, [...(byName.get(k) ?? []), a]);
    if (a.user_id) linkedUsers.add(a.user_id);
  }
  const memberByEmail = new Map(
    (opts.members ?? []).map((m) => [lower(m.email), m.id]),
  );

  // Keys claimed by earlier rows of this import, to catch duplicates in the file.
  const seenAgent = new Map<string, number>();
  const seenExt = new Map<string, number>();
  const seenPlatform = new Map<string, number>();
  const seenNewName = new Map<string, number>();

  const plan: ImportPlan = {
    adds: [],
    updates: [],
    results: [],
    counts: { add: 0, update: 0, same: 0, error: 0 },
  };
  const push = (r: RowResult) => {
    plan.results.push(r);
    plan.counts[r.status]++;
  };

  for (const raw of rows) {
    const row: ImportRow = {
      ...raw,
      name: raw.name.trim().replace(/\s+/g, " "),
      externalId: raw.externalId?.trim() || null,
      filenamePattern: raw.filenamePattern?.trim() || null,
      email: raw.email?.trim() || null,
      platformUserId: raw.platformUserId?.trim() || null,
    };
    const problem = validate(row);
    if (problem) {
      push({ line: row.line, name: row.name, status: "error", note: problem });
      continue;
    }
    const ext = lower(row.externalId);
    const plat = lower(row.platformUserId);

    const dupLine =
      (plat && seenPlatform.get(plat)) || (ext && seenExt.get(ext)) || null;
    if (dupLine) {
      push({
        line: row.line,
        name: row.name,
        status: "error",
        note: `Same agent as line ${dupLine}`,
      });
      continue;
    }

    // 1. phone-system user id, 2. agent ID, 3. exact name without conflicting IDs.
    let target: ExistingAgent | undefined = plat
      ? byPlatform.get(plat)
      : undefined;
    let idTakenByOther = false;
    if (!target && ext) {
      const hit = byExt.get(ext);
      if (hit && (!hit.platform_user_id || !plat)) target = hit;
      else if (hit) idTakenByOther = true;
    }
    if (!target) {
      // A spreadsheet ID that differs may mean a different person with the same name.
      // A phone-system username differing from an ID set by hand doesn't: keep the ID.
      const named = (byName.get(lower(row.name)) ?? []).filter(
        (a) =>
          (!opts.overwriteIds ||
            !a.external_id ||
            !ext ||
            lower(a.external_id) === ext) &&
          (!a.platform_user_id || !plat),
      );
      if (named.length === 1) target = named[0];
    }

    const userId = row.email ? memberByEmail.get(lower(row.email)) : undefined;

    if (target) {
      const prev = seenAgent.get(target.id);
      if (prev) {
        push({
          line: row.line,
          name: row.name,
          status: "error",
          agentId: target.id,
          note: `Same agent as line ${prev}`,
        });
        continue;
      }
      seenAgent.set(target.id, row.line);
      if (ext) seenExt.set(ext, row.line);
      if (plat) seenPlatform.set(plat, row.line);

      const patch: AgentPatch = {};
      const notes: string[] = [];
      if (row.name !== target.display_name) patch.display_name = row.name;
      if (row.externalId && lower(target.external_id) !== ext) {
        const owner = byExt.get(ext);
        if (owner && owner.id !== target.id) {
          notes.push(`ID ${row.externalId} is used by ${owner.display_name}`);
        } else if (!target.external_id || opts.overwriteIds) {
          patch.external_id = row.externalId;
        }
      }
      if (
        row.filenamePattern &&
        row.filenamePattern !== target.filename_pattern
      )
        patch.filename_pattern = row.filenamePattern;
      if (row.platformUserId && !target.platform_user_id)
        patch.platform_user_id = row.platformUserId;
      if (userId && !target.user_id && !linkedUsers.has(userId)) {
        patch.user_id = userId;
        linkedUsers.add(userId);
      }
      if (Object.keys(patch).length) {
        plan.updates.push({ line: row.line, id: target.id, patch });
        push({
          line: row.line,
          name: row.name,
          status: "update",
          agentId: target.id,
          note: [describePatch(patch, target), ...notes].join("; "),
        });
      } else {
        push({
          line: row.line,
          name: row.name,
          status: "same",
          agentId: target.id,
          note: notes.join("; ") || undefined,
        });
      }
      continue;
    }

    // New agent. A name without any ID that repeats in the file is a duplicate row.
    if (!ext && !plat) {
      const prev = seenNewName.get(lower(row.name));
      if (prev) {
        push({
          line: row.line,
          name: row.name,
          status: "error",
          note: `Same name as line ${prev}; add an agent ID to tell them apart`,
        });
        continue;
      }
      seenNewName.set(lower(row.name), row.line);
    }
    if (ext && !idTakenByOther) seenExt.set(ext, row.line);
    if (plat) seenPlatform.set(plat, row.line);
    const linkUser = userId && !linkedUsers.has(userId) ? userId : null;
    if (linkUser) linkedUsers.add(linkUser);
    plan.adds.push({
      line: row.line,
      agent: {
        display_name: row.name,
        external_id: idTakenByOther ? null : row.externalId,
        filename_pattern: row.filenamePattern,
        platform_user_id: row.platformUserId,
        user_id: linkUser,
        source: opts.source,
      },
    });
    push({
      line: row.line,
      name: row.name,
      status: "add",
      note: idTakenByOther
        ? `ID ${row.externalId} is already used, added without it`
        : linkUser
          ? "Linked to their Coops login"
          : undefined,
    });
  }
  return plan;
}

function describePatch(patch: AgentPatch, before: ExistingAgent): string {
  const parts: string[] = [];
  if (patch.display_name) parts.push(`name was ${before.display_name}`);
  if (patch.external_id)
    parts.push(
      before.external_id ? `ID was ${before.external_id}` : "adds agent ID",
    );
  if (patch.filename_pattern) parts.push("new file name pattern");
  if (patch.platform_user_id) parts.push("linked to phone system");
  if (patch.user_id) parts.push("linked to Coops login");
  return parts.join(", ");
}

// ---------------------------------------------------------------------------
// Spreadsheets
// ---------------------------------------------------------------------------

/** Parses CSV/TSV text (quoted fields, "" escapes, CRLF, BOM; delimiter , ; or tab). */
export function parseDelimited(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const delim = ["\t", ";", ","].reduce((best, d) =>
    count(d) > count(best) ? d : best,
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

export type ColumnField =
  | "name"
  | "firstName"
  | "lastName"
  | "externalId"
  | "filenamePattern"
  | "email";

export type ColumnMap = Partial<Record<ColumnField, number>>;

export const COLUMN_LABELS: Record<ColumnField, string> = {
  name: "Name",
  firstName: "First name",
  lastName: "Last name",
  externalId: "Agent ID",
  filenamePattern: "File name pattern",
  email: "Email",
};

const HEADER_WORDS: [ColumnField, string[]][] = [
  ["firstName", ["first name", "firstname", "given name", "jina la kwanza"]],
  [
    "lastName",
    [
      "last name",
      "lastname",
      "surname",
      "family name",
      "jina la mwisho",
      "jina la ukoo",
    ],
  ],
  [
    "filenamePattern",
    ["file name pattern", "filename pattern", "pattern", "file pattern"],
  ],
  [
    "email",
    [
      "email",
      "e mail",
      "email address",
      "e mail address",
      "mail",
      "barua pepe",
    ],
  ],
  [
    "externalId",
    [
      "agent id",
      "agentid",
      "id",
      "employee id",
      "employee number",
      "staff id",
      "staff number",
      "staff no",
      "extension",
      "ext",
      "login",
      "login id",
      "username",
      "user name",
      "user id",
      "agent code",
      "code",
      "agent number",
      "badge",
    ],
  ],
  [
    "name",
    [
      "name",
      "agent name",
      "full name",
      "agent",
      "display name",
      "names",
      "jina",
      "employee name",
      "staff name",
    ],
  ],
];

const norm = (h: string) =>
  h
    .toLowerCase()
    .replace(/[_\-.#:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Guesses which column holds what from the header row. */
export function guessColumns(header: string[]): ColumnMap {
  const map: ColumnMap = {};
  const used = new Set<number>();
  for (const [field, words] of HEADER_WORDS) {
    const idx = header.findIndex(
      (h, i) => !used.has(i) && words.includes(norm(h)),
    );
    if (idx >= 0) {
      map[field] = idx;
      used.add(idx);
    }
  }
  // Looser pass: a header that contains the word "name" (but isn't a first/last name).
  if (map.name === undefined && map.firstName === undefined) {
    const idx = header.findIndex(
      (h, i) => !used.has(i) && /\bname\b|\bjina\b/.test(norm(h)),
    );
    if (idx >= 0) map.name = idx;
  }
  return map;
}

/** Turns spreadsheet cells into import rows using the column map (row 0 is the header). */
export function rowsFromSheet(sheet: string[][], map: ColumnMap): ImportRow[] {
  const cell = (r: string[], f: ColumnField) => {
    const i = map[f];
    return i === undefined ? "" : (r[i] ?? "").trim();
  };
  return sheet
    .slice(1)
    .map((r, i) => {
      const name =
        cell(r, "name") ||
        [cell(r, "firstName"), cell(r, "lastName")].filter(Boolean).join(" ");
      return {
        line: i + 2,
        name,
        externalId: cell(r, "externalId") || null,
        filenamePattern: cell(r, "filenamePattern") || null,
        email: cell(r, "email") || null,
        platformUserId: null,
      };
    })
    .filter((r) => r.name || r.externalId || r.email || r.filenamePattern);
}

/** Spreadsheet cell values (from CSV or .xlsx) as trimmed strings. */
export function cellsToStrings(rows: unknown[][]): string[][] {
  return rows
    .map((r) =>
      r.map((v) => {
        if (v == null) return "";
        if (v instanceof Date) return v.toISOString().slice(0, 10);
        if (typeof v === "number" && Number.isInteger(v)) return String(v);
        return String(v).trim();
      }),
    )
    .filter((r) => r.some((v) => v !== ""));
}

export const TEMPLATE_CSV =
  "Name,Agent ID,Email,File name pattern\n" +
  "Neema Mushi,AG102,neema@example.co.tz,\n" +
  "Baraka Otieno,AG103,,\n" +
  "Amina Hassan,,,*_amina_*\n";

// ---------------------------------------------------------------------------
// Phone systems
// ---------------------------------------------------------------------------

export type PlatformAgent = {
  platformUserId: string;
  name: string;
  username: string | null;
  email: string | null;
};

/** Phone-system users as import rows. The username becomes the agent ID when it fits. */
export function rowsFromPlatform(users: PlatformAgent[]): ImportRow[] {
  return users.map((u, i) => {
    const username = u.username?.trim() ?? "";
    return {
      line: i + 1,
      name: (u.name.trim() || username || u.platformUserId).slice(0, 120),
      externalId:
        username && username.length <= 64 && AGENT_ID_PATTERN.test(username)
          ? username
          : null,
      filenamePattern: null,
      email: u.email,
      platformUserId: u.platformUserId,
    };
  });
}
