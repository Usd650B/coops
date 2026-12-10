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
