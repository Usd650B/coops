import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/validation/auth";
import { audit } from "@/lib/audit";

/** OAuth (Google) PKCE callback: exchange the code for a session cookie. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  if (!code) return NextResponse.redirect(new URL("/login?error=oauth", origin));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    await audit({ action: "auth.sign_in_failed", actorId: null, metadata: { method: "google" } });
    return NextResponse.redirect(new URL("/login?error=oauth", origin));
  }

  await audit({ action: "auth.sign_in", actorId: data.user.id, metadata: { method: "google" } });
  return NextResponse.redirect(new URL(next, origin));
}
