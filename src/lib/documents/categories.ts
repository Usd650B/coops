/** What a reference document is for, as Scorecard & SOPs groups them. */
export const DOCUMENT_CATEGORIES = [
  {
    key: "sop",
    label: "Product and SOP documents",
    short: "SOP",
    description:
      "Procedures, product sheets, price lists, policies and QA guides. The AI checks what agents say against them.",
  },
  {
    key: "opening_script",
    label: "Opening script",
    short: "Opening script",
    description: "How agents should greet and identify the caller.",
  },
  {
    key: "closing_script",
    label: "Closing script",
    short: "Closing script",
    description: "How agents should recap, check for more and close the call.",
  },
  {
    key: "hold_procedure",
    label: "Holding procedure",
    short: "Hold procedure",
    description:
      "When to ask before a hold, how long holds may run and how to return.",
  },
] as const;

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number]["key"];

export function isDocumentCategory(v: unknown): v is DocumentCategory {
  return DOCUMENT_CATEGORIES.some((c) => c.key === v);
}

export function categoryInfo(key: DocumentCategory) {
  return (
    DOCUMENT_CATEGORIES.find((c) => c.key === key) ?? DOCUMENT_CATEGORIES[0]
  );
}

/** The title the AI sees: scripts are named as such so it knows how to use them. */
export function promptTitle(title: string, category: string): string {
  return isDocumentCategory(category) && category !== "sop"
    ? `${categoryInfo(category).label}: ${title}`
    : title;
}
