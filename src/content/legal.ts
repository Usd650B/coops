/**
 * Legal documents for /legal/[doc]. DRAFTS for review by counsel before launch.
 *
 * Company details live in LEGAL_ENTITY. Anything left empty renders as a highlighted blank
 * ("[Company legal name]") so nothing is published with invented details. Fill these in,
 * have counsel review the text, then set LEGAL_STATUS to "final" to drop the draft banner and
 * let search engines index the pages.
 *
 * Claims here must match the Security page (src/i18n/security.ts) and what the product does.
 */

export const LEGAL_STATUS: "draft" | "final" = "draft";

export const LEGAL_ENTITY = {
  /** Registered company name, e.g. "Coops Technologies Limited". */
  company: "",
  /** Registered office address. */
  address: "",
  /** Address for legal and privacy requests. */
  email: "",
  /** Law that governs the Terms, e.g. "the laws of the United Republic of Tanzania". */
  governingLaw: "",
  /** Courts with jurisdiction, e.g. "the courts of Dar es Salaam". */
  courts: "",
  /** Date the documents take effect. */
  effectiveDate: "",
};

export const PLACEHOLDER_LABEL: Record<keyof typeof LEGAL_ENTITY, string> = {
  company: "Company legal name",
  address: "Registered address",
  email: "Legal contact email",
  governingLaw: "Governing law",
  courts: "Courts",
  effectiveDate: "Effective date",
};

export type LegalBlock = {
  h: string;
  p?: string[];
  list?: string[];
  table?: string[][];
};
export type LegalDoc = { title: string; summary: string; blocks: LegalBlock[] };
export type DocKey = "terms" | "privacy" | "dpa";

/** Sub-processors. Keep in step with the providers configured in production. */
export const SUBPROCESSORS: string[][] = [
  ["Provider", "Purpose", "Location"],
  [
    "Supabase",
    "Database, sign-in and file storage (audio, transcripts)",
    "European Union (Frankfurt)",
  ],
  ["Vercel", "Application hosting", "Global edge network; functions in the EU"],
  [
    "Inngest",
    "Background job scheduling (no call content stored)",
    "United States",
  ],
  [
    "Deepgram or AssemblyAI",
    "Speech-to-text transcription (the provider configured for your account)",
    "United States",
  ],
  [
    "Anthropic",
    "AI grading of transcripts against your scorecard",
    "United States",
  ],
  [
    "Resend",
    "Transactional email (invitations, password resets, alerts)",
    "United States",
  ],
  [
    "Sentry",
    "Error monitoring (no call content intentionally sent)",
    "United States",
  ],
  [
    "DPO Pay or Flutterwave",
    "Payment processing (the provider used for your account)",
    "Africa",
  ],
  ["Google", "Optional 'Sign in with Google'", "Global"],
];

export const LEGAL_DOCS: Record<DocKey, LegalDoc> = {
  terms: {
    title: "Terms of service",
    summary:
      "The agreement between {{company}} and the organization that uses Coops. In short: you own your data, you are responsible for having the right to record and analyse calls, we provide the service with reasonable care, and either side can end it.",
    blocks: [
      {
        h: "1. Who these terms are between",
        p: [
          'These terms form an agreement between {{company}}, {{address}} ("Coops", "we") and the organization that creates a Coops workspace or signs an order form ("Customer", "you"). The person accepting them confirms they are authorised to bind that organization.',
          'They take effect on {{effectiveDate}} and apply to the Coops website, web application and related services (the "Service").',
        ],
      },
      {
        h: "2. The Service",
        p: [
          "Coops lets you upload call recordings and chats, transcribes them, grades them against scorecards you configure, and produces alerts, reports and coaching material.",
          "Scores and transcripts are produced with the help of automated and AI systems. They can be wrong. They are decision support for your QA team, not a substitute for human judgement, and you should review results before taking action that affects an employee or customer.",
        ],
      },
      {
        h: "3. Accounts and users",
        list: [
          "You are responsible for the people you invite, the roles you give them and for keeping sign-in details secure.",
          "Tell us promptly at {{email}} if you suspect unauthorised access to your workspace.",
          "Users must be at least 18 years old and use the Service only for your organization's business.",
        ],
      },
      {
        h: "4. Your data and your responsibilities",
        p: [
          'You keep all rights in the recordings, transcripts, scorecards and other content you put into Coops ("Customer Data"). You give us permission to host, copy, process and display Customer Data only as needed to provide, secure and support the Service for you.',
          "You are the controller of personal data in Customer Data. You are responsible for having a lawful basis to record and analyse calls, for giving callers and staff any notices the law requires, and for any consents needed under applicable law, including the Tanzania Personal Data Protection Act, 2022. Our Data Processing Agreement forms part of these terms.",
          "We do not use Customer Data to train AI models, and the AI providers we use are not permitted to do so.",
        ],
      },
      {
        h: "5. Acceptable use",
        p: ["You agree not to:"],
        list: [
          "upload recordings you have no right to process, or content that is unlawful;",
          "use the Service to monitor people unlawfully or in breach of employment law;",
          "attempt to access other customers' data, probe or bypass security controls, or overload the Service;",
          "copy, resell or reverse engineer the Service, except where the law allows it;",
          "use outputs of the Service as the sole basis for decisions with legal or similarly significant effects on a person.",
        ],
      },
      {
        h: "6. Free tier, plans and payment",
        list: [
          "The free tier and paid plans, and their prices and limits, are described on our pricing page or in your order form.",
          "Paid plans are billed in advance for each billing period unless your order form says otherwise. Usage above your plan is billed at the rates shown when you incurred it.",
          "Prices exclude taxes, which you will pay where applicable. Payments are handled by our payment providers.",
          "If an invoice is more than 14 days overdue we may suspend paid features after giving you notice.",
          "We will give at least 30 days' notice of price changes; they apply from your next billing period.",
        ],
      },
      {
        h: "7. Availability and support",
        p: [
          "We aim to keep the Service available and to fix problems promptly, but we do not guarantee uninterrupted or error-free operation unless a separate service level agreement says so. We may change features as the product develops; we will not materially reduce the core functionality of a paid plan during a paid period.",
        ],
      },
      {
        h: "8. Security and confidentiality",
        p: [
          "We protect Customer Data with the measures described on our Security page and in the Data Processing Agreement. Each party will keep the other's non-public information confidential and use it only for this agreement.",
        ],
      },
      {
        h: "9. Our intellectual property",
        p: [
          "Coops, its software, design and documentation belong to us or our licensors. Apart from the right to use the Service under these terms, no rights are transferred. If you send us feedback, we may use it without obligation.",
        ],
      },
      {
        h: "10. Term, ending and your data",
        list: [
          "These terms continue until your workspace is closed. You may close it at any time; paid periods already started are not refunded unless the law requires.",
          "We may end or suspend the Service if you materially breach these terms and do not fix the breach within 14 days of notice, or immediately where needed to prevent harm or comply with law.",
          "After closure you can export your data for 30 days. We then delete Customer Data, including backups within our normal backup cycle, unless the law requires us to keep it.",
        ],
      },
      {
        h: "11. Warranties and liability",
        p: [
          'Except as expressly stated in these terms, the Service is provided "as is" to the extent the law allows.',
          "Neither party is liable for indirect or consequential loss, or loss of profit, revenue or goodwill. Each party's total liability under this agreement is limited to the fees you paid in the 12 months before the claim arose (or USD 100 on the free tier). These limits do not apply to liability that cannot be limited by law, to fraud, or to your payment obligations.",
        ],
      },
      {
        h: "12. Changes to these terms",
        p: [
          "We may update these terms. We will give at least 30 days' notice of material changes by email or in the app. Continuing to use the Service after that means you accept the change; if you do not, you can close your workspace before it takes effect.",
        ],
      },
      {
        h: "13. Governing law and disputes",
        p: [
          "These terms are governed by {{governingLaw}}. The parties will first try to resolve any dispute in good faith; if that fails, {{courts}} have jurisdiction.",
        ],
      },
      {
        h: "14. Contact",
        p: [
          "Notices under these terms go to {{email}}, or to the address on your account for notices to you.",
        ],
      },
    ],
  },

  privacy: {
    title: "Privacy policy",
    summary:
      "How {{company}} handles personal data: for visitors and account users we decide how data is used; for calls you upload, your organization decides and we process the data on its behalf.",
    blocks: [
      {
        h: "1. Who we are",
        p: [
          "{{company}}, {{address}}, operates Coops. Contact us about privacy at {{email}}. This policy takes effect on {{effectiveDate}}.",
        ],
      },
      {
        h: "2. Two roles",
        list: [
          "Website visitors, people who request a demo and the users of a Coops workspace: we are the controller of their personal data and this policy explains how we use it.",
          "Callers, customers and agents whose voices and details appear in recordings uploaded by a customer: the customer organization is the controller and we act as its processor under our Data Processing Agreement. If you were on a call analysed with Coops, please contact the organization you spoke to.",
        ],
      },
      {
        h: "3. What we collect",
        list: [
          "Account data: name, work email, organization, role, and authentication details (passwords are stored hashed; Google sign-in shares your name and email with us).",
          "Demo requests: the details you submit in the form.",
          "Usage and device data: pages visited, actions in the app, IP address, browser type and error reports, used to run, secure and improve the Service.",
          "Billing data: plan, invoices and payment status. Card or mobile-money details are handled by our payment providers, not stored by us.",
          "Communications: messages you send us and emails we send you.",
        ],
      },
      {
        h: "4. Why we use it, and our legal basis",
        list: [
          "To provide the Service and your account (performance of our contract with your organization).",
          "To keep the Service secure, prevent abuse and keep audit logs (legitimate interests and legal obligations).",
          "To reply to demo requests and send service messages (legitimate interests; contract).",
          "To send product updates or marketing, where you agreed or the law permits; you can opt out at any time.",
          "To meet legal, tax and accounting obligations.",
        ],
      },
      {
        h: "5. Who we share it with",
        p: [
          "We share personal data only with service providers that help us run Coops (listed below), with professional advisers, where the law requires, or as part of a merger or sale with appropriate safeguards. We do not sell personal data.",
        ],
        table: SUBPROCESSORS,
      },
      {
        h: "6. International transfers",
        p: [
          "Our main hosting is in the European Union (Frankfurt), and some providers process data in the United States or elsewhere. Where personal data leaves the country it was collected in, we rely on the safeguards required by applicable law, such as contractual protections with each provider.",
        ],
      },
      {
        h: "7. How long we keep it",
        list: [
          "Account data: while the account is active and for up to 12 months after it closes, unless a longer period is required by law.",
          "Demo requests: up to 24 months after our last contact with you.",
          "Audit and security logs: up to 24 months.",
          "Billing records: as long as tax law requires.",
          "Call recordings and transcripts: as set by the customer organization, and deleted within 30 days after its workspace closes.",
        ],
      },
      {
        h: "8. Security",
        p: [
          "We use access controls, encryption in transit and at rest, private storage with short-lived links, and audit logging, as described on our Security page. No system is perfectly secure; we will notify you and the authorities where the law requires if a breach affects your data.",
        ],
      },
      {
        h: "9. Your rights",
        p: [
          "Depending on the law that applies to you, including the Tanzania Personal Data Protection Act, 2022, you can ask to access, correct or delete your personal data, object to or restrict certain uses, and receive a copy of data you gave us. Contact {{email}}; we will respond within the time the law allows. You can also complain to the data protection authority, in Tanzania the Personal Data Protection Commission.",
        ],
      },
      {
        h: "10. Cookies",
        p: [
          "We use cookies that are needed for sign-in, security and remembering your preferences such as language and theme. We do not use advertising cookies. If we add optional analytics, we will ask first where the law requires.",
        ],
      },
      {
        h: "11. Children",
        p: [
          "Coops is a business service and not intended for anyone under 18.",
        ],
      },
      {
        h: "12. Changes",
        p: [
          "We will post updates here and, for significant changes, tell account holders by email or in the app.",
        ],
      },
    ],
  },

  dpa: {
    title: "Data processing agreement",
    summary:
      "The terms under which {{company}} processes personal data in your calls and chats on your behalf. It forms part of the Terms of service.",
    blocks: [
      {
        h: "1. Parties and scope",
        p: [
          'This agreement is between the customer organization ("Controller") and {{company}}, {{address}} ("Processor"). It applies to personal data the Processor handles on the Controller\'s behalf when providing Coops, and forms part of the Terms of service. It takes effect on {{effectiveDate}}.',
        ],
      },
      {
        h: "2. Details of the processing",
        table: [
          ["Item", "Description"],
          [
            "Subject matter",
            "Providing Coops: storing, transcribing and grading call recordings and chats, and producing reports",
          ],
          [
            "Duration",
            "For the term of the Terms of service, plus the deletion period below",
          ],
          [
            "Data subjects",
            "The Controller's customers and callers, agents and other staff, and anyone else heard or named in recordings",
          ],
          [
            "Personal data",
            "Voice recordings, transcripts, names, phone numbers, account or reference numbers, and any other details spoken or written in the content",
          ],
          [
            "Special categories",
            "Only if they appear in the content the Controller uploads (for example health information in healthcare calls)",
          ],
          [
            "Purpose",
            "Quality assurance, compliance monitoring and coaching, as directed by the Controller",
          ],
        ],
      },
      {
        h: "3. Controller's instructions and responsibilities",
        p: [
          "The Processor processes personal data only on the Controller's documented instructions, which are given through these terms and the Controller's use and configuration of Coops, unless the law requires otherwise; in that case it will tell the Controller first where the law allows.",
          "The Controller is responsible for the lawfulness of the processing, including having a lawful basis to record and analyse calls and giving the notices the law requires.",
        ],
      },
      {
        h: "4. Confidentiality",
        p: [
          "The Processor ensures that people it authorises to process the personal data are bound by confidentiality and access it only as needed.",
        ],
      },
      {
        h: "5. Security",
        p: [
          "The Processor maintains the technical and organizational measures in Annex A and may update them provided the overall level of protection is not reduced.",
        ],
      },
      {
        h: "6. Sub-processors",
        p: [
          "The Controller authorises the sub-processors listed in Annex B. The Processor will give at least 30 days' notice of a new sub-processor; the Controller may object on reasonable data-protection grounds, and if the parties cannot resolve it the Controller may end the affected service. The Processor imposes data-protection terms on each sub-processor that are no less protective than these and remains responsible for their performance.",
        ],
      },
      {
        h: "7. International transfers",
        p: [
          "Personal data is hosted in the European Union and may be processed by sub-processors in other countries as listed in Annex B. The Processor puts in place the safeguards required by applicable law for such transfers.",
        ],
      },
      {
        h: "8. AI processing",
        p: [
          "Transcription and grading use third-party AI providers listed in Annex B under terms that prohibit them from training models on the Controller's data. The Processor does not use the Controller's data to train models.",
        ],
      },
      {
        h: "9. Assisting the Controller",
        p: [
          "Taking into account the nature of the processing, the Processor will help the Controller respond to data subjects exercising their rights (for example by exporting or deleting a recording and its transcript), and with security, breach notification, impact assessments and consultations with the authority.",
        ],
      },
      {
        h: "10. Personal data breaches",
        p: [
          "The Processor will notify the Controller without undue delay, and where feasible within 48 hours, after becoming aware of a breach affecting the Controller's personal data, with the information the Controller reasonably needs to meet its own obligations, and will take reasonable steps to contain it.",
        ],
      },
      {
        h: "11. Deletion and return",
        p: [
          "At the end of the service the Controller can export its data for 30 days. The Processor then deletes the personal data, including from backups within its normal backup cycle, unless the law requires it to be kept. During the service, recordings and transcripts are deleted according to the retention settings the Controller chooses, once available, or when the Controller deletes them.",
        ],
      },
      {
        h: "12. Audits",
        p: [
          "The Processor will make available the information reasonably needed to demonstrate compliance with this agreement and will allow and contribute to audits by the Controller or its auditor, on reasonable notice, no more than once a year unless a breach or an authority requires it, and subject to confidentiality.",
        ],
      },
      {
        h: "13. Liability and precedence",
        p: [
          "Liability under this agreement is subject to the limits in the Terms of service. If this agreement conflicts with the Terms of service on data protection, this agreement prevails.",
        ],
      },
      {
        h: "Annex A: Security measures",
        list: [
          "Tenant isolation: every customer-data table carries an organization ID and is protected by database row-level security, covered by automated cross-tenant tests.",
          "Access control: per-organization roles (owner, admin, QA lead, supervisor, agent, viewer); agents see only their own calls; optional authenticator-app two-factor sign-in; rate-limited sign-in, sign-up and password reset.",
          "Encryption: TLS in transit; databases and file storage encrypted at rest by the infrastructure provider.",
          "Private storage: audio is never public; playback uses short-lived signed links.",
          "Audit log: sign-ins, membership and role changes, invitations and exports are written to an append-only log customers cannot edit or delete.",
          "Staff access: limited to what is needed to operate and support the Service.",
          "Retention and redaction: configurable retention and redaction of identifiers such as phone and card numbers are being built and will be added here when available.",
        ],
      },
      {
        h: "Annex B: Sub-processors",
        table: SUBPROCESSORS,
      },
    ],
  },
};
