import {
  definitionSchema,
  keyFromLabel,
  type Criterion,
  type Definition,
} from "./definition";

/**
 * Turning an uploaded scorecard (spreadsheet or PDF) into a scorecard definition. A sheet laid
 * out like the Coops template is read directly; anything else is read by the AI (see
 * import-ai.ts) and passed through normalizeScorecard. Pure: no I/O.
 */

export const TEMPLATE_HEADERS = [
  "Section",
  "Criterion",
  "Points",
  "Critical",
  "Type",
  "Guidance",
] as const;

/** A loosely-typed scorecard as the AI or a sheet describes it, before the rules apply. */
export type DraftScorecard = {
  name?: string | null;
  pass_threshold?: number | null;
  sections: {
    title: string;
    criteria: {
      label: string;
      guidance?: string | null;
      points?: number | null;
      scale?: boolean | null;
      critical?: boolean | null;
      allow_na?: boolean | null;
    }[];
  }[];
};

export type ImportedScorecard = {
  name: string | null;
  passThreshold: number;
  definition: Definition;
};

const LIMITS = { sections: 12, perSection: 30, total: 60 };

const clean = (s: unknown, max: number) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Applies the scorecard rules: keys, bounds, limits. Returns null when nothing usable is left. */
export function normalizeScorecard(
  draft: DraftScorecard,
): ImportedScorecard | null {
  const taken = new Set<string>();
  let total = 0;
  const sections: Definition["sections"] = [];
  for (const s of draft.sections.slice(0, LIMITS.sections)) {
    const criteria: Criterion[] = [];
    for (const c of s.criteria) {
      if (criteria.length >= LIMITS.perSection || total >= LIMITS.total) break;
      const label = clean(c.label, 120);
      if (label.length < 2) continue;
      const key = keyFromLabel(label, taken);
      taken.add(key);
      const raw = Number(c.points);
      criteria.push({
        key,
        label,
        guidance: clean(c.guidance, 1000),
        points:
          Number.isFinite(raw) && raw > 0
            ? Math.min(100, Math.max(1, Math.round(raw)))
            : 1,
        type: c.scale ? "scale" : "yes_no",
        critical: Boolean(c.critical),
        allow_na: Boolean(c.allow_na),
      });
      total++;
    }
    if (criteria.length)
      sections.push({ title: clean(s.title, 80) || "Checks", criteria });
  }
  const parsed = definitionSchema.safeParse({ sections });
  if (!parsed.success) return null;
  const pass = Number(draft.pass_threshold);
  return {
    name: clean(draft.name, 120) || null,
    passThreshold:
      Number.isFinite(pass) && pass > 0 && pass <= 100 ? Math.round(pass) : 80,
    definition: parsed.data,
  };
}

const YES = /^(y|yes|true|1|x|✓|critical|ndiyo)$/i;

/**
 * Reads rows laid out like the Coops template (a header row with at least "Criterion" and
 * "Points"; Section, Critical, Type and Guidance are optional). Returns null for other layouts.
 */
export function scorecardFromRows(rows: string[][]): ImportedScorecard | null {
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z]/g, "");
  const headerAt = rows.findIndex((r) => {
    const cells = r.map(norm);
    return (
      cells.some(
        (c) => c === "criterion" || c === "criteria" || c === "check",
      ) &&
      cells.some(
        (c) =>
          c === "points" || c === "score" || c === "weight" || c === "marks",
      )
    );
  });
  if (headerAt < 0) return null;
  const header = rows[headerAt]!.map(norm);
  const col = (...names: string[]) =>
    header.findIndex((h) => names.includes(h));
  const at = {
    section: col("section", "category", "area"),
    label: col("criterion", "criteria", "check"),
    points: col("points", "score", "weight", "marks"),
    critical: col("critical", "autofail", "fatal"),
    type: col("type", "scoring"),
    guidance: col("guidance", "description", "notes", "whattolookfor"),
    na: col("naallowed", "na", "allowna"),
  };

  const draft: DraftScorecard = { sections: [] };
  let current: DraftScorecard["sections"][number] | undefined;
  for (const r of rows.slice(headerAt + 1)) {
    const cell = (i: number) => (i >= 0 ? String(r[i] ?? "").trim() : "");
    const label = cell(at.label);
    if (!label) continue;
    const title = cell(at.section);
    if (!current || (title && title !== current.title)) {
      current = { title: title || current?.title || "Checks", criteria: [] };
      draft.sections.push(current);
    }
    current.criteria.push({
      label,
      points: Number(cell(at.points).replace(/[^0-9.]/g, "")) || null,
      critical: YES.test(cell(at.critical)),
      scale: /scale|partial|rating/i.test(cell(at.type)),
      guidance: cell(at.guidance) || null,
      allow_na: YES.test(cell(at.na)),
    });
  }
  return normalizeScorecard(draft);
}

/** Minimal CSV reader: quoted fields, doubled quotes, commas, semicolons or tabs. */
export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = [",", ";", "\t"].reduce((best, s) =>
    first.split(s).length > first.split(best).length ? s : best,
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
