import { z } from "zod";
import { ACCEPTED_EXTENSIONS, extensionOf } from "@/lib/calls/files";

/** Request body for POST /api/v1/calls. Exactly one of recording_url or upload. */
export const createCallSchema = z
  .object({
    external_id: z.string().trim().min(1).max(200).optional(),
    recording_url: z.string().url().max(2000).optional(),
    upload: z
      .object({
        filename: z
          .string()
          .trim()
          .min(1)
          .max(255)
          .refine(
            (n) => ACCEPTED_EXTENSIONS.includes(extensionOf(n)),
            `Unsupported audio type. Use one of: ${ACCEPTED_EXTENSIONS.join(", ")}`,
          ),
        size: z
          .number()
          .int()
          .positive()
          .max(200 * 1024 * 1024, "Recordings can be up to 200 MB."),
      })
      .optional(),
    filename: z.string().trim().min(1).max(255).optional(),
    agent: z.string().trim().min(1).max(120).optional(),
    direction: z.enum(["inbound", "outbound"]).optional(),
    started_at: z.string().datetime({ offset: true }).optional(),
    duration_seconds: z.number().min(0).max(36_000).optional(),
    queue: z.string().trim().max(120).optional(),
    customer_ref: z.string().trim().max(120).optional(),
  })
  .strict()
  .refine((b) => Boolean(b.recording_url) !== Boolean(b.upload), {
    message: "Send exactly one of recording_url or upload.",
    path: ["recording_url"],
  });

export type CreateCallBody = z.infer<typeof createCallSchema>;

/** A file name for a call sent by URL: the URL's last path segment if it looks like audio. */
export function filenameForUrl(url: string, fallback: string): string {
  try {
    const last = decodeURIComponent(
      new URL(url).pathname.split("/").pop() ?? "",
    );
    if (last && ACCEPTED_EXTENSIONS.includes(extensionOf(last)))
      return last.slice(0, 255);
  } catch {
    // fall through
  }
  return fallback;
}

export function zodMessage(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
    .join("; ");
}
