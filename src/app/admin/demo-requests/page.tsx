import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";
import { setDemoStatus } from "../actions";

export const metadata = { title: "Sales enquiries" };

export default async function DemoRequestsPage() {
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("demo_requests").select("*").order("created_at", { ascending: false }).limit(200);
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Sales enquiries</h1>
      {error && <p className="text-alert text-sm">{error.message}</p>}
      {rows && rows.length === 0 && <p className="text-muted-foreground text-sm">No requests yet.</p>}
      <ul className="grid gap-3">
        {rows?.map((r) => (
          <li key={r.id} className="bg-card grid gap-2 rounded-xl border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{r.name}</span>
              <a className="text-brand-ink text-sm underline-offset-2 hover:underline" href={`mailto:${r.email}`}>{r.email}</a>
              <span className="text-muted-foreground text-sm">· {r.company}{r.country ? `, ${r.country}` : ""}</span>
              <Badge variant={r.status === "new" ? "default" : "outline"}>{r.status}</Badge>
              <span className="text-muted-foreground ml-auto font-mono text-xs">{new Date(r.created_at).toLocaleString("en-GB")}</span>
            </div>
            {r.monthly_calls && <p className="text-muted-foreground text-sm">Volume: {r.monthly_calls}</p>}
            {r.message && <p className="text-sm whitespace-pre-wrap">{r.message}</p>}
            <div className="flex gap-2">
              {(["new", "contacted", "closed"] as const).filter((s) => s !== r.status).map((s) => (
                <form key={s} action={setDemoStatus}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="status" value={s} />
                  <Button size="sm" variant="outline" type="submit">Mark {s}</Button>
                </form>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
