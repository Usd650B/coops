import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { deleteTestimonial, setTestimonialPublished } from "../actions";
import { ConfirmButton } from "../confirm-button";
import { TestimonialForm } from "./testimonial-form";

export const metadata = { title: "Testimonials" };

export default async function AdminTestimonialsPage() {
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("testimonials").select("*").order("locale").order("sort_order");
  return (
    <div className="grid gap-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Testimonials</h1>
        <p className="text-muted-foreground mt-1 text-sm">Only real, approved quotes. The section is hidden on the landing page until at least one is published for that language.</p>
      </div>
      <section aria-labelledby="t-new">
        <h2 id="t-new" className="mb-3 font-medium">Add testimonial</h2>
        <TestimonialForm />
      </section>
      <section aria-labelledby="t-list">
        <h2 id="t-list" className="mb-3 font-medium">All ({rows?.length ?? 0})</h2>
        {error && <p className="text-alert text-sm">{error.message}</p>}
        {rows && rows.length === 0 && <p className="text-muted-foreground text-sm">Nothing yet.</p>}
        <ul className="grid gap-3">
          {rows?.map((r) => (
            <li key={r.id} className="bg-card flex flex-wrap items-start gap-4 rounded-xl border p-4">
              <div className="min-w-0 flex-1">
                <p className="font-serif text-lg">“{r.quote}”</p>
                <p className="text-muted-foreground mt-1 text-sm">{[r.person_name, r.person_role, r.company].filter(Boolean).join(" · ")}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge variant="outline">{r.locale}</Badge>
                  <Badge variant={r.consent_confirmed ? "secondary" : "destructive"}>{r.consent_confirmed ? "consent ✓" : "no consent"}</Badge>
                  {r.published && <Badge>published</Badge>}
                </div>
              </div>
              <div className="flex gap-2">
                <form action={setTestimonialPublished}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="published" value={String(!r.published)} />
                  <Button size="sm" variant="outline" type="submit" disabled={!r.consent_confirmed && !r.published}>{r.published ? "Unpublish" : "Publish"}</Button>
                </form>
                <form action={deleteTestimonial}>
                  <input type="hidden" name="id" value={r.id} />
                  <ConfirmButton size="sm" variant="ghost" className="text-alert" message="Delete this testimonial? This cannot be undone.">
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
