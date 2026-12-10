import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { marketingFileUrl } from "@/lib/supabase/public";
import { deleteUgc, setUgcConsent, setUgcPublished } from "../actions";
import { UgcForm } from "./ugc-form";
import { ConfirmButton } from "../confirm-button";

export const metadata = { title: "UGC" };

export default async function AdminUgcPage() {
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("ugc_assets").select("*").order("kind").order("sort_order").order("created_at", { ascending: false });

  return (
    <div className="grid gap-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">UGC videos and photos</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Real customers only, with written consent. Published items appear on the landing page within a few minutes; the sections stay hidden while nothing is published.
        </p>
      </div>

      <section aria-labelledby="ugc-new">
        <h2 id="ugc-new" className="mb-3 font-medium">Add item</h2>
        <UgcForm />
      </section>

      <section aria-labelledby="ugc-list">
        <h2 id="ugc-list" className="mb-3 font-medium">Library ({rows?.length ?? 0})</h2>
        {error && <p className="text-alert text-sm">{error.message}</p>}
        {rows && rows.length === 0 && <p className="text-muted-foreground text-sm">Nothing yet.</p>}
        <ul className="grid gap-3">
          {rows?.map((r) => (
            <li key={r.id} className="bg-card flex flex-wrap items-center gap-4 rounded-xl border p-4">
              <div className="bg-muted relative size-16 shrink-0 overflow-hidden rounded-lg">
                {r.kind === "photo" && r.storage_path && marketingFileUrl(r.storage_path) && (
                  <Image src={marketingFileUrl(r.storage_path)!} alt="" fill sizes="64px" className="object-cover" />
                )}
                {r.kind === "video" && r.poster_path && marketingFileUrl(r.poster_path) ? (
                  <>
                    <Image src={marketingFileUrl(r.poster_path)!} alt="" fill sizes="64px" className="object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-black/65 px-1 py-0.5 text-center font-mono text-[9px] text-white uppercase">
                      {r.video_source}
                    </span>
                  </>
                ) : r.kind === "video" ? (
                  <span className="text-muted-foreground grid h-full place-items-center font-mono text-[10px] uppercase">{r.video_source}</span>
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{r.title}</p>
                <p className="text-muted-foreground truncate text-sm">{[r.person_name, r.person_role, r.company].filter(Boolean).join(" · ") || "—"}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge variant="outline">{r.kind}</Badge>
                  <Badge variant={r.consent_confirmed ? "secondary" : "destructive"}>{r.consent_confirmed ? "consent ✓" : "no consent"}</Badge>
                  {r.published && <Badge>published</Badge>}
                  <Badge variant="outline">#{r.sort_order}</Badge>
                </div>
                {r.consent_note && <p className="text-muted-foreground mt-1.5 truncate text-xs">{r.consent_note}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <form action={setUgcConsent}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="consent" value={String(!r.consent_confirmed)} />
                  <Button size="sm" variant="outline" type="submit">{r.consent_confirmed ? "Withdraw consent" : "Confirm consent"}</Button>
                </form>
                <form action={setUgcPublished}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="published" value={String(!r.published)} />
                  <Button size="sm" variant="outline" type="submit" disabled={!r.consent_confirmed && !r.published}>{r.published ? "Unpublish" : "Publish"}</Button>
                </form>
                <form action={deleteUgc}>
                  <input type="hidden" name="id" value={r.id} />
                  <ConfirmButton size="sm" variant="ghost" className="text-alert" message={`Delete “${r.title}” and its files? This cannot be undone.`}>
                    Delete
                  </ConfirmButton>
                </form>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
