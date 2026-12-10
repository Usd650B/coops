import type { Definition } from "./definition";

export type ScorecardTemplate = {
  id: string;
  name: string;
  description: string;
  passThreshold: number;
  definition: Definition;
};

/**
 * Starting points an organization can copy and edit. Wording is generic on purpose: teams are
 * expected to adapt names, products and policies to their own operation.
 */
export const TEMPLATES: ScorecardTemplate[] = [
  {
    id: "general_customer_service",
    name: "General customer service",
    description:
      "Greeting, understanding the need, resolution, courtesy and closing. Works for most inbound service lines.",
    passThreshold: 80,
    definition: {
      sections: [
        {
          title: "Opening",
          area: "greeting",
          criteria: [
            {
              key: "greeting",
              label: "Greeted the customer and gave their name",
              guidance:
                "Within the first turns the agent greets the customer (in English or Swahili) and states their own name or the company name.",
              points: 5,
              type: "yes_no",
              critical: false,
              allow_na: false,
            },
            {
              key: "identity_check",
              label:
                "Verified the customer's identity before discussing the account",
              guidance:
                "Before sharing or changing account details, the agent confirms identity using the organization's usual checks (for example name plus account or ID number). Not applicable when no account is discussed.",
              points: 10,
              type: "yes_no",
              critical: true,
              allow_na: true,
            },
          ],
        },
        {
          title: "Understanding and resolution",
          area: "resolution",
          criteria: [
            {
              key: "understood_need",
              label: "Understood the customer's need",
              guidance:
                "The agent asks clarifying questions where needed and restates or confirms the problem before solving it.",
              points: 15,
              type: "scale",
              critical: false,
              allow_na: false,
            },
            {
              key: "accurate_information",
              label: "Gave accurate, complete information",
              guidance:
                "Answers are correct and consistent with what the agent says the policy is; no contradictions or guesses presented as fact. Partial when the answer is incomplete.",
              points: 20,
              type: "scale",
              critical: false,
              allow_na: false,
            },
            {
              key: "resolution",
              label: "Resolved the issue or set a clear next step",
              guidance:
                "The issue is resolved on the call, or the agent explains exactly what happens next and by when (ticket, callback, escalation).",
              points: 20,
              type: "scale",
              critical: false,
              allow_na: false,
            },
            {
              key: "hold_etiquette",
              label:
                "Asked before placing on hold and thanked the customer for waiting",
              guidance:
                "Not applicable when the customer is never put on hold or asked to wait.",
              points: 5,
              type: "yes_no",
              critical: false,
              allow_na: true,
            },
          ],
        },
        {
          title: "Communication",
          area: "communication",
          criteria: [
            {
              key: "courtesy_empathy",
              label: "Courteous and empathetic throughout",
              guidance:
                "Polite tone, acknowledges frustration, no interrupting or talking over the customer.",
              points: 10,
              type: "scale",
              critical: false,
              allow_na: false,
            },
            {
              key: "clear_language",
              label: "Clear language the customer understands",
              guidance:
                "Avoids unexplained jargon; switches to the customer's language (English or Swahili) when the customer prefers it.",
              points: 5,
              type: "scale",
              critical: false,
              allow_na: false,
            },
            {
              key: "no_abuse",
              label: "No rude, abusive or dismissive language",
              guidance:
                "Met unless the agent insults, threatens, mocks or is openly dismissive of the customer.",
              points: 5,
              type: "yes_no",
              critical: true,
              allow_na: false,
            },
          ],
        },
        {
          title: "Closing",
          area: "closing",
          criteria: [
            {
              key: "closing",
              label: "Checked for anything else and closed politely",
              guidance:
                "The agent asks whether there is anything else they can help with and ends the call courteously.",
              points: 5,
              type: "yes_no",
              critical: false,
              allow_na: false,
            },
          ],
        },
      ],
    },
  },
];

export const BLANK_DEFINITION: Definition = {
  sections: [
    {
      title: "Section 1",
      criteria: [
        {
          key: "criterion_1",
          label: "New criterion",
          guidance: "",
          points: 10,
          type: "yes_no",
          critical: false,
          allow_na: false,
        },
      ],
    },
  ],
};
