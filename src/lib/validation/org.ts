import { z } from "zod";
import { emailSchema } from "./auth";

export const INDUSTRIES = [
  { value: "bank", label: "Bank" },
  { value: "telecom", label: "Telecom" },
  { value: "mobile_money", label: "Mobile money" },
  { value: "insurance", label: "Insurance" },
  { value: "utility", label: "Utility" },
  { value: "healthcare", label: "Hospital / healthcare" },
  { value: "sacco", label: "SACCO / microfinance" },
  { value: "government", label: "Government" },
  { value: "bpo", label: "BPO / outsourced contact center" },
  { value: "other", label: "Other" },
] as const;

export const COUNTRIES = [
  { value: "TZ", label: "Tanzania" },
  { value: "KE", label: "Kenya" },
  { value: "UG", label: "Uganda" },
  { value: "RW", label: "Rwanda" },
  { value: "BI", label: "Burundi" },
  { value: "CD", label: "DR Congo" },
  { value: "ET", label: "Ethiopia" },
  { value: "MZ", label: "Mozambique" },
  { value: "ZM", label: "Zambia" },
  { value: "MW", label: "Malawi" },
  { value: "ZA", label: "South Africa" },
  { value: "NG", label: "Nigeria" },
  { value: "GH", label: "Ghana" },
  { value: "OTHER", label: "Other" },
] as const;

export const VOLUME_BANDS = [
  { value: "500", label: "Under 1,000 calls / month" },
  { value: "5000", label: "1,000 – 10,000" },
  { value: "30000", label: "10,000 – 50,000" },
  { value: "100000", label: "50,000 – 200,000" },
  { value: "300000", label: "More than 200,000" },
] as const;

export const createOrgSchema = z.object({
  name: z.string().trim().min(2, "Enter your organization's name").max(120),
  industry: z.enum(
    [
      "bank",
      "telecom",
      "mobile_money",
      "insurance",
      "utility",
      "healthcare",
      "sacco",
      "government",
      "bpo",
      "other",
    ],
    { message: "Choose an industry" },
  ),
  country: z
    .string()
    .length(2)
    .or(z.literal("OTHER"))
    .transform((c) => (c === "OTHER" ? "ZZ" : c.toUpperCase())),
  expectedMonthlyCalls: z.coerce.number().int().min(0).max(10_000_000),
});

export const CALL_LANGUAGES = [
  { value: "sw", label: "Kiswahili" },
  { value: "en", label: "English" },
  { value: "sheng", label: "Sheng" },
  { value: "fr", label: "French" },
  { value: "other", label: "Another language" },
] as const;

export const CALL_SOURCES = [
  { value: "upload", label: "We'll upload recordings" },
  { value: "avaya", label: "Avaya" },
  { value: "genesys", label: "Genesys" },
  { value: "cisco", label: "Cisco" },
  { value: "3cx", label: "3CX" },
  { value: "asterisk", label: "Asterisk / Issabel" },
  { value: "other", label: "Another phone system" },
] as const;

export const QA_COVERAGE = [
  { value: "none", label: "We don't review calls yet" },
  { value: "under_2", label: "Fewer than 2 in 100" },
  { value: "2_to_5", label: "2 to 5 in 100" },
  { value: "5_to_10", label: "5 to 10 in 100" },
  { value: "over_10", label: "More than 10 in 100" },
] as const;

export const PRIMARY_GOALS = [
  { value: "compliance", label: "Catch compliance misses", hint: "Disclosures, identity checks, consent" },
  { value: "customer_experience", label: "Improve customer experience", hint: "Greeting, empathy, resolution" },
  { value: "coaching", label: "Coach agents faster", hint: "Feedback tied to the moment in the call" },
  { value: "sales", label: "Grow sales and retention", hint: "Offers, objections, closing" },
  { value: "efficiency", label: "Cut manual review time", hint: "Score every call instead of a sample" },
] as const;

const labelOf = <T extends readonly { value: string; label: string }[]>(list: T, v: string | null | undefined) =>
  list.find((o) => o.value === v)?.label ?? null;
export const callSourceLabel = (v: string | null | undefined) => labelOf(CALL_SOURCES, v);
export const qaCoverageLabel = (v: string | null | undefined) => labelOf(QA_COVERAGE, v);
export const primaryGoalLabel = (v: string | null | undefined) => labelOf(PRIMARY_GOALS, v);
export const industryLabel = (v: string | null | undefined) => labelOf(INDUSTRIES, v);
export const languageLabels = (vs: readonly string[]) =>
  vs.map((v) => labelOf(CALL_LANGUAGES, v)).filter((l): l is string => Boolean(l));

const count = (max: number, what: string) =>
  z.coerce.number({ message: `Enter the number of ${what}` }).int("Enter a whole number").min(0, "Can't be below 0").max(max);
const blankToUndefined = (v: unknown) => (v === "" || v == null ? undefined : v);
const headcount = (max: number, what: string) => z.preprocess(blankToUndefined, count(max, what));
/** Left empty means "not given", not zero. */
const optionalHeadcount = (max: number, what: string) => z.preprocess(blankToUndefined, count(max, what).optional());

/** Team and ways of working, asked at onboarding and editable in Settings > Company. */
export const workspaceProfileSchema = z.object({
  agentCount: headcount(100_000, "agents"),
  qaAnalystCount: headcount(10_000, "QA analysts"),
  supervisorCount: optionalHeadcount(10_000, "supervisors"),
  callLanguages: z
    .array(z.enum(["sw", "en", "sheng", "fr", "other"]))
    .min(1, "Choose at least one language"),
  callSource: z.enum(["upload", "avaya", "genesys", "cisco", "3cx", "asterisk", "other"], {
    message: "Choose where your recordings come from",
  }),
  qaCoverage: z.enum(["none", "under_2", "2_to_5", "5_to_10", "over_10"], {
    message: "Choose how many calls you review today",
  }),
  primaryGoal: z.enum(["compliance", "customer_experience", "coaching", "sales", "efficiency"], {
    message: "Choose what you want first",
  }),
  contactRole: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => v || undefined),
});
export type WorkspaceProfile = z.infer<typeof workspaceProfileSchema>;

/** Form data → plain object, keeping the repeated language checkboxes as a list. */
export function profileInput(formData: FormData) {
  return { ...Object.fromEntries(formData), callLanguages: formData.getAll("callLanguages").map(String) };
}

/** Columns to write for a validated profile. */
export function profileColumns(p: WorkspaceProfile) {
  return {
    agent_count: p.agentCount,
    qa_analyst_count: p.qaAnalystCount,
    supervisor_count: p.supervisorCount ?? null,
    call_languages: p.callLanguages,
    call_source: p.callSource,
    qa_coverage: p.qaCoverage,
    primary_goal: p.primaryGoal,
    contact_role: p.contactRole ?? null,
  };
}

/** Members are Admins or QA analysts (qa_lead). */
export const inviteRoleSchema = z.enum(["admin", "qa_lead"]);

export const inviteSchema = z.object({
  orgId: z.string().uuid(),
  emails: z
    .string()
    .transform((raw) => [
      ...new Set(
        raw
          .split(/[\s,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      ),
    ])
    .pipe(
      z
        .array(emailSchema)
        .min(1, "Add at least one email")
        .max(50, "Invite up to 50 people at a time"),
    ),
  role: inviteRoleSchema,
});

export const changeRoleSchema = z.object({
  orgId: z.string().uuid(),
  userId: z.string().uuid(),
  role: inviteRoleSchema,
});
