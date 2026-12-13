import type { Metadata } from "next";
import { AdminSidebar, AdminTopNav } from "@/components/admin/admin-nav";
import { requireSuperAdmin } from "@/lib/admin/guard";
import { getProfile } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: { template: "%s · Coops admin", default: "Coops admin" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireSuperAdmin();
  const db = createAdminClient();
  const [profile, enquiries, overdue] = await Promise.all([
    getProfile(),
    db
      .from("demo_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "new"),
    db
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .eq("status", "open")
      .lt("due_at", new Date().toISOString()),
  ]);
  const counts = {
    enquiries: enquiries.count ?? 0,
    overdue: overdue.count ?? 0,
  };

  return (
    <div className="flex min-h-dvh">
      <AdminSidebar
        counts={counts}
        user={{
          name: profile?.full_name ?? null,
          email: profile?.email ?? user.email ?? "",
        }}
      />
      <div className="min-w-0 flex-1">
        <AdminTopNav counts={counts} />
        <main className="mx-auto grid max-w-[1180px] gap-8 px-4 py-8 sm:px-8 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
