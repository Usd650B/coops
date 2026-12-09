"use client";

import { useActionState, useState } from "react";
import { toast } from "sonner";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import type { AdminState } from "@/lib/admin/form";
import { saveUgc } from "../actions";
import { imageMeta, uploadMarketingFile } from "../upload";

type Uploaded = { storage_path?: string; poster_path?: string; captions_path?: string; width?: number; height?: number; blur_data_url?: string };

export function UgcForm() {
  const [state, action] = useActionState<AdminState, FormData>(saveUgc, undefined);
  const [kind, setKind] = useState<"video" | "photo">("video");
  const [source, setSource] = useState<"mux" | "cloudflare" | "storage">("mux");
  const [files, setFiles] = useState<Uploaded>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>, field: "storage_path" | "poster_path" | "captions_path") {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(field);
    try {
      const path = await uploadMarketingFile(file, kind === "photo" ? "photos" : field === "captions_path" ? "captions" : "videos");
      const extra = field === "storage_path" && kind === "photo" ? await imageMeta(file) : null;
      setFiles((f) => ({
        ...f,
        [field]: path,
        ...(extra ? { width: extra.width, height: extra.height, blur_data_url: extra.blurDataUrl } : {}),
      }));
      toast.success("Uploaded");
    } catch (err) {
      toast.error(`Upload failed: ${err instanceof Error ? err.message : String(err)}`);
      e.target.value = "";
    } finally {
      setBusy(null);
    }
  }

  return (
    <form action={action} className="bg-card grid gap-5 rounded-xl border p-6">
      <FormMessage message={state?.message} ok={state?.ok} />
      <div className="grid gap-5 sm:grid-cols-3">
        <NativeSelect name="kind" label="Type" value={kind} onChange={(e) => { setKind(e.target.value as "video" | "photo"); setFiles({}); }}>
          <option value="video">Video (9:16)</option>
          <option value="photo">Photo</option>
        </NativeSelect>
        <Field name="title" label="Title" required maxLength={160} className="sm:col-span-2" />
        <Field name="person_name" label="Person's name" />
        <Field name="person_role" label="Role" />
        <Field name="company" label="Company" />
      </div>

      {kind === "video" ? (
        <div className="grid gap-5 sm:grid-cols-3">
          <NativeSelect name="video_source" label="Source" value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
            <option value="mux">Mux</option>
            <option value="cloudflare">Cloudflare Stream</option>
            <option value="storage">Upload file (MP4)</option>
          </NativeSelect>
          {source !== "storage" ? (
            <>
              <Field name="playback_id" label={source === "mux" ? "Mux playback ID" : "Cloudflare video ID"} required />
              {source === "cloudflare" && <Field name="cloudflare_customer_code" label="Customer code" hint="customer-XXXX" required />}
            </>
          ) : (
            <FileInput label="Video file" accept="video/mp4,video/webm" busy={busy === "storage_path"} done={!!files.storage_path} onChange={(e) => onFile(e, "storage_path")} />
          )}
          <FileInput label="Captions (.vtt) — required to publish" accept=".vtt,text/vtt" busy={busy === "captions_path"} done={!!files.captions_path} onChange={(e) => onFile(e, "captions_path")} />
          <FileInput label="Poster image (optional)" accept="image/*" busy={busy === "poster_path"} done={!!files.poster_path} onChange={(e) => onFile(e, "poster_path")} />
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          <FileInput label="Photo" accept="image/jpeg,image/png,image/webp,image/avif" busy={busy === "storage_path"} done={!!files.storage_path} onChange={(e) => onFile(e, "storage_path")} />
          <Field name="alt_text" label="Alt text — required to publish" maxLength={300} />
        </div>
      )}

      {Object.entries(files).map(([k, v]) => (v === undefined ? null : <input key={k} type="hidden" name={k} value={String(v)} />))}

      <div className="grid gap-5 sm:grid-cols-[1fr_8rem]">
        <div className="grid gap-2">
          <Label htmlFor="consent_note">Consent record</Label>
          <Textarea id="consent_note" name="consent_note" rows={2} placeholder="e.g. Signed release, 2026-12-01, stored in Drive › Releases" />
        </div>
        <Field name="sort_order" label="Sort order" type="number" defaultValue={0} />
      </div>

      <fieldset className="grid gap-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Consent and publishing</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="consent_confirmed" className="accent-brand-ink mt-0.5 size-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>I confirm this person gave written consent for their name, likeness and words to appear on the Coops website.</span>
        </label>
        <label className="flex items-start gap-3 text-sm aria-disabled:opacity-50" aria-disabled={!consent}>
          <input type="checkbox" name="published" className="accent-brand-ink mt-0.5 size-4" disabled={!consent} />
          <span>Publish on the landing page</span>
        </label>
      </fieldset>

      <SubmitButton className="sm:w-auto sm:justify-self-start" disabled={busy !== null}>Save</SubmitButton>
    </form>
  );
}

function FileInput({ label, accept, busy, done, onChange }: { label: string; accept: string; busy: boolean; done: boolean; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) {
  const id = label.replace(/\W+/g, "-").toLowerCase();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="file" accept={accept} onChange={onChange} disabled={busy} />
      <p className="text-muted-foreground text-xs" aria-live="polite">{busy ? "Uploading…" : done ? "Uploaded ✓" : ""}</p>
    </div>
  );
}
