import type {
  ComplianceCategory,
  ComplianceSeverity,
} from "@/lib/supabase/database.types";

export type RuleTemplate = {
  key: string;
  title: string;
  description: string;
  category: ComplianceCategory;
  severity: ComplianceSeverity;
  recommendedAction: string;
  failsCall: boolean;
};

/**
 * Common contact-center rules an organization can start from and edit. The wording is generic
 * on purpose: each team should name its own verification steps, fees and procedures, ideally
 * in a reference document the AI can check against.
 */
export const RULE_TEMPLATES: RuleTemplate[] = [
  {
    key: "verify_identity",
    title: "Verify the customer's identity before discussing account details",
    description:
      "Before sharing or changing any account information, the agent confirms the customer's identity using the organization's verification steps. Not applicable when the call involves no account-specific information.",
    category: "verification",
    severity: "critical",
    recommendedAction:
      "Coach the agent on the verification steps and when they are required.",
    failsCall: true,
  },
  {
    key: "no_secret_codes",
    title: "Never ask for a PIN, password or one-time code",
    description:
      "The agent must not ask the customer to say or share a PIN, password, full card number or one-time code, for any reason.",
    category: "privacy",
    severity: "critical",
    recommendedAction:
      "Escalate to the team leader and review the agent's recent calls.",
    failsCall: true,
  },
  {
    key: "accurate_fees",
    title: "Quote fees, limits and timelines exactly as published",
    description:
      "Any fee, limit, rate or timeline the agent gives the customer matches the organization's reference documents. Not applicable when none is mentioned.",
    category: "accuracy",
    severity: "high",
    recommendedAction: "Refresh the agent on the current tariff and limits.",
    failsCall: false,
  },
  {
    key: "no_guarantees",
    title: "Make no promises outside policy",
    description:
      "The agent does not guarantee approvals, refunds, reversals or timelines that the organization's policy does not allow.",
    category: "prohibited",
    severity: "high",
    recommendedAction:
      "Coach on what can and cannot be promised, with examples from policy.",
    failsCall: false,
  },
  {
    key: "recording_notice",
    title: "Tell the customer the call is recorded",
    description:
      "Where policy requires it, the customer is told the call may be recorded or monitored. Mark unclear when a recorded message may have played before the agent joined.",
    category: "disclosure",
    severity: "medium",
    recommendedAction: "Remind the agent of the required opening statement.",
    failsCall: false,
  },
  {
    key: "escalate_complaints",
    title: "Escalate complaints as the procedure requires",
    description:
      "When the customer makes a formal complaint or asks for a supervisor, the agent follows the escalation procedure in the reference documents (log, transfer or call back).",
    category: "escalation",
    severity: "medium",
    recommendedAction: "Walk through the escalation procedure with the agent.",
    failsCall: false,
  },
];
