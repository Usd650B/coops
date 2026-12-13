import { AdminHeader, StatusPill } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { deleteTestimonial, setTestimonialPublished } from "../actions";
import { ConfirmButton } from "../confirm-button";
import { TestimonialForm } from "./testimonial-form";

export const metadata = { title: "Testimonials" };

export default async function AdminTestimonialsPage() {
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("testimonials").select("*").order("locale").order("sort_order");
  const list = rows ?? [];
  const published = list.filter((r) => r.published).length;
  return (
    <>
      <AdminHeader
        title="Testimonials"
        description="Real quotes only, approved in writing by the person quoted. The landing page hides the section until at least one is published in that language."
      />

      <section aria-labelledby="t-list" className="grid gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="t-list" className="text-[0.9375rem] font-medium">
            Quotes
          </h2>
          <span className="text-muted-foreground text-sm">
            {published} of {list.length} published
          </span>
        </div>
        {error && <p className="text-alert text-sm">{error.message}</p>}
        {list.length === 0 ? (
          <div className="bg-card text-muted-foreground rounded-xl border px-6 py-10 text-center text-sm">
            No testimonials yet. Add the first one below once a customer has approved the wording.
          </div>
        ) : (
          <ul className="bg-card divide-y overflow-hidden rounded-xl border">
            {list.map((r) => (
              <li key={r.id} className="grid gap-4 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto]">
                <div className="grid min-w-0 gap-2">
                  <p className="prose-measure font-serif text-lg leading-snug">“{r.quote}”</p>
                  <p className="text-muted-foreground text-sm">
                    {[r.person_name, r.person_role, r.company].filter(Boolean).join(", ")}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {r.published ? (
                      <StatusPill tone="pass">Published</StatusPill>
                    ) : (
                      <StatusPill tone="neutral">Not published</StatusPill>
                    )}
                    {r.consent_confirmed ? (
                      <StatusPill tone="brand">Consent on file</StatusPill>
                    ) : (
                      <StatusPill tone="alert">No consent</StatusPill>
                    )}
                    <StatusPill tone="neutral">{r.locale === "sw" ? "Kiswahili" : "English"}</StatusPill>
                  </div>
                </div>
                <div className="flex flex-wrap items-start gap-2 md:flex-col md:items-stretch">
                  <form action={setTestimonialPublished}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="published" value={String(!r.published)} />
                    <Button size="sm" variant="outline" type="submit" className="w-full" disabled={!r.consent_confirmed && !r.published}>
                      {r.published ? "Unpublish" : "Publish"}
                    </Button>
                  </form>
                  <form action={deleteTestimonial}>
                    <input type="hidden" name="id" value={r.id} />
                    <ConfirmButton size="sm" variant="ghost" className="text-alert w-full" message="Delete this testimonial? This cannot be undone.">
                      Delete
                    </ConfirmButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="t-new" className="grid gap-3">
        <h2 id="t-new" className="text-[0.9375rem] font-medium">
          Add a testimonial
        </h2>
        <TestimonialForm />
      </section>
    </>
  );
}
