import type { Locale } from "@/lib/marketing/data";

export type PricingCopy = {
  meta: { title: string; description: string };
  eyebrow: string;
  title: string;
  lead: string;
  unavailable: string;
  calculator: {
    title: string;
    volume: string;
    perMonth: string;
    length: string;
    lengthHint: string;
    billing: string;
    monthly: string;
    annual: string;
    save: (pct: number) => string;
    rate: string;
    perCall: string;
    estimate: string;
    minimumNote: (min: string) => string;
    setupFee: (fee: string) => string;
    setupWaived: string;
    firstMonth: string;
    effective: string;
    enterpriseTitle: string;
    enterpriseBody: (calls: string) => string;
    enterpriseCta: string;
    start: string;
  };
  table: {
    title: string;
    lead: (discount: number) => string;
    monthly: string;
    annual: string;
  };
  included: { title: string; items: (v: IncludedValues) => string[] };
  faq: {
    title: string;
    items: { q: string; a: (v: IncludedValues) => string }[];
  };
  cta: { title: string; body: string; primary: string; secondary: string };
};

export type IncludedValues = {
  freeCalls: number;
  minimum: string;
  setupFee: string;
  annualPct: number;
  rescorePct: number;
  retentionDays: number;
  maxMinutes: number;
  enterpriseFrom: string;
};

const en: PricingCopy = {
  meta: {
    title: "Pricing",
    description:
      "Pay per scored call, priced by monthly volume and call length. 50 free calls on your own scorecard, no card needed.",
  },
  eyebrow: "Pricing",
  title: "Pay for the calls Coops scores, nothing else.",
  lead: "Uploading and transcribing recordings is free. Each scored call is priced by how many calls you score in the month and how long the call is. Start with free calls on your own scorecard.",
  unavailable: "Prices are being updated. Talk to sales for a quote.",
  calculator: {
    title: "Estimate your monthly bill",
    volume: "Calls scored a month",
    perMonth: "calls a month",
    length: "Typical call length",
    lengthHint: "Calls longer than the last band are charged at its rate.",
    billing: "Billing",
    monthly: "Monthly",
    annual: "Annual",
    save: (pct) => `Save ${pct}%`,
    rate: "Rate",
    perCall: "per call",
    estimate: "Estimated monthly bill",
    minimumNote: (min) =>
      `The monthly minimum of ${min} applies at this volume.`,
    setupFee: (fee) =>
      `Plus a one-time setup fee of ${fee} on the first invoice.`,
    setupWaived: "No setup fee on annual plans.",
    firstMonth: "First invoice",
    effective: "Works out at",
    enterpriseTitle: "Custom quote",
    enterpriseBody: (calls) =>
      `Above ${calls} calls a month we price each contract with you.`,
    enterpriseCta: "Talk to sales",
    start: "Start with 50 free calls",
  },
  table: {
    title: "Price per scored call",
    lead: (d) =>
      `In US dollars. The month's volume picks the row and each call's length picks the column. Annual plans take ${d}% off every rate.`,
    monthly: "Monthly rates",
    annual: "Annual rates",
  },
  included: {
    title: "How billing works",
    items: (v) => [
      `${v.freeCalls} free scored calls on your own scorecard. No card needed.`,
      "Uploading, transcribing and failed recordings are never charged. Only successfully scored calls count.",
      `A monthly minimum of ${v.minimum} on paid plans.`,
      `Monthly plans pay a one-time setup fee of ${v.setupFee}. Annual plans pay none and get ${v.annualPct}% off.`,
      `Scoring a call again costs ${v.rescorePct}% of its rate. It is free during the trial.`,
      `Recordings are kept for ${v.retentionDays} days. Calls up to ${v.maxMinutes} minutes are standard.`,
      "Invoices are in US dollars, issued on the 1st, and paid by card or mobile money.",
    ],
  },
  faq: {
    title: "Questions",
    items: [
      {
        q: "Do deleted calls give back free trial calls?",
        a: (v) =>
          `No. The ${v.freeCalls} free calls count every call ever scored in the workspace, so deleting calls does not reset them.`,
      },
      {
        q: "What decides my rate?",
        a: () =>
          "Two things: the total number of calls scored in the month, which picks the tier, and each call's length, which picks the column. Every call in the month is charged at its tier's rate.",
      },
      {
        q: "What if I score fewer calls than the minimum covers?",
        a: (v) =>
          `You pay the minimum of ${v.minimum} for that month. In the month billing starts, the minimum is reduced to the days billing was on.`,
      },
      {
        q: "Can I pay in shillings?",
        a: () =>
          "Prices are set in US dollars. Each invoice also shows the amount in Tanzanian shillings, and you can pay it by mobile money.",
      },
      {
        q: "What about very large contact centers?",
        a: (v) =>
          `Above ${v.enterpriseFrom} calls a month we agree a custom contract. Talk to sales.`,
      },
    ],
  },
  cta: {
    title: "Score your first calls today.",
    body: "Upload recordings and your scorecard, and see the results on your own calls before you pay anything.",
    primary: "Start free",
    secondary: "Talk to sales",
  },
};

const sw: PricingCopy = {
  meta: {
    title: "Bei",
    description:
      "Lipa kwa kila simu iliyopimwa, kulingana na idadi ya simu kwa mwezi na urefu wa simu. Simu 50 za bure kwenye fomu yako ya QA, bila kadi.",
  },
  eyebrow: "Bei",
  title: "Lipa kwa simu ambazo Coops inapima tu.",
  lead: "Kupakia na kunukuu rekodi ni bure. Kila simu iliyopimwa inatozwa kulingana na idadi ya simu unazopima kwa mwezi na urefu wa simu. Anza na simu za bure kwenye fomu yako ya QA.",
  unavailable: "Bei zinasasishwa. Wasiliana na mauzo kupata nukuu.",
  calculator: {
    title: "Kadiria bili yako ya mwezi",
    volume: "Simu zinazopimwa kwa mwezi",
    perMonth: "simu kwa mwezi",
    length: "Urefu wa kawaida wa simu",
    lengthHint: "Simu ndefu kuliko kundi la mwisho zinatozwa kwa bei yake.",
    billing: "Malipo",
    monthly: "Kila mwezi",
    annual: "Kila mwaka",
    save: (pct) => `Okoa ${pct}%`,
    rate: "Bei",
    perCall: "kwa simu",
    estimate: "Makadirio ya bili ya mwezi",
    minimumNote: (min) =>
      `Kiwango cha chini cha mwezi cha ${min} kinatumika kwa idadi hii.`,
    setupFee: (fee) =>
      `Pamoja na ada ya kuanzisha ya mara moja ya ${fee} kwenye ankara ya kwanza.`,
    setupWaived: "Hakuna ada ya kuanzisha kwa mpango wa mwaka.",
    firstMonth: "Ankara ya kwanza",
    effective: "Ni sawa na",
    enterpriseTitle: "Nukuu maalum",
    enterpriseBody: (calls) =>
      `Zaidi ya simu ${calls} kwa mwezi tunapanga bei ya mkataba pamoja nawe.`,
    enterpriseCta: "Wasiliana na mauzo",
    start: "Anza na simu 50 za bure",
  },
  table: {
    title: "Bei kwa kila simu iliyopimwa",
    lead: (d) =>
      `Kwa dola za Marekani. Idadi ya simu ya mwezi huchagua mstari na urefu wa simu huchagua safu. Mpango wa mwaka unapunguza ${d}% kwenye kila bei.`,
    monthly: "Bei za mwezi",
    annual: "Bei za mwaka",
  },
  included: {
    title: "Jinsi malipo yanavyofanya kazi",
    items: (v) => [
      `Simu ${v.freeCalls} za bure zinazopimwa kwenye fomu yako ya QA. Bila kadi.`,
      "Kupakia, kunukuu na rekodi zilizoshindwa hazitozwi kamwe. Simu zilizopimwa kwa mafanikio tu ndizo zinahesabiwa.",
      `Kiwango cha chini cha ${v.minimum} kwa mwezi kwenye mipango ya kulipia.`,
      `Mpango wa mwezi unalipa ada ya kuanzisha ya mara moja ya ${v.setupFee}. Mpango wa mwaka haulipi na unapata punguzo la ${v.annualPct}%.`,
      `Kupima simu tena kunagharimu ${v.rescorePct}% ya bei yake. Ni bure wakati wa majaribio.`,
      `Rekodi zinahifadhiwa kwa siku ${v.retentionDays}. Simu hadi dakika ${v.maxMinutes} ni za kawaida.`,
      "Ankara ziko kwa dola za Marekani, hutolewa tarehe 1, na hulipwa kwa kadi au pesa kwa simu.",
    ],
  },
  faq: {
    title: "Maswali",
    items: [
      {
        q: "Je, kufuta simu kunarudisha simu za majaribio?",
        a: (v) =>
          `Hapana. Simu ${v.freeCalls} za bure zinahesabu kila simu iliyowahi kupimwa kwenye workspace, kwa hiyo kufuta simu hakuzirudishi.`,
      },
      {
        q: "Nini huamua bei yangu?",
        a: () =>
          "Mambo mawili: jumla ya simu zilizopimwa kwa mwezi, inayochagua kundi, na urefu wa kila simu, unaochagua safu. Kila simu ya mwezi inatozwa kwa bei ya kundi lake.",
      },
      {
        q: "Itakuwaje nikipima simu chache kuliko kiwango cha chini?",
        a: (v) =>
          `Unalipa kiwango cha chini cha ${v.minimum} kwa mwezi huo. Katika mwezi malipo yanapoanza, kiwango hicho hupunguzwa kulingana na siku malipo yalipokuwa yamewashwa.`,
      },
      {
        q: "Je, naweza kulipa kwa shilingi?",
        a: () =>
          "Bei zimewekwa kwa dola za Marekani. Kila ankara pia inaonyesha kiasi kwa shilingi za Tanzania, na unaweza kulipa kwa pesa kwa simu.",
      },
      {
        q: "Vipi kuhusu vituo vikubwa sana?",
        a: (v) =>
          `Zaidi ya simu ${v.enterpriseFrom} kwa mwezi tunakubaliana mkataba maalum. Wasiliana na mauzo.`,
      },
    ],
  },
  cta: {
    title: "Pima simu zako za kwanza leo.",
    body: "Pakia rekodi na fomu yako ya QA, uone matokeo kwenye simu zako kabla ya kulipa chochote.",
    primary: "Anza bure",
    secondary: "Wasiliana na mauzo",
  },
};

export const pricingCopy: Record<Locale, PricingCopy> = { en, sw };
