export type AdminState = { ok: boolean; message: string } | undefined;

export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
};
export const num = (fd: FormData, k: string) => {
  const v = str(fd, k);
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
export const bool = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";

/** Turn Postgres check-constraint names into messages an editor can act on. */
export function friendlyDbError(message: string): string {
  const map: Record<string, string> = {
    ugc_publish_requires_consent: "Confirm consent before publishing.",
    testimonials_publish_requires_consent: "Confirm consent before publishing.",
    ugc_video_has_source: "A video needs a Mux/Cloudflare playback ID or an uploaded file.",
    ugc_cloudflare_code: "Cloudflare videos need the customer code.",
    ugc_photo_has_file: "Upload the photo first.",
    ugc_published_video_captions: "Published videos need a captions (.vtt) file.",
    ugc_published_photo_alt: "Published photos need alt text.",
  };
  for (const [k, v] of Object.entries(map)) if (message.includes(k)) return v;
  return message;
}
