import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
import { isHiddenAppPath, onTheWayPath } from "@/lib/app/hidden";

const PROTECTED_PREFIXES = [
  "/app",
  "/onboarding",
  "/admin",
  "/settings",
  "/billing",
];
const AUTH_PAGES = ["/login", "/signup"];

/** Refreshes the Supabase session cookie on every request and guards app routes. */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response; // not configured yet: public pages still render

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet)
          request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, {
            ...options,
            httpOnly: true,
            sameSite: "lax",
          });
        }
      },
    },
  });

  // Do not put code between createServerClient and getUser(): it refreshes the token.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isProtected = PROTECTED_PREFIXES.some(
    (p) => path === p || path.startsWith(`${p}/`),
  );

  if (!user && isProtected) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = "/login";
    redirect.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(redirect);
  }

  // Areas hidden while the product is kept simple go to the organization's dashboard, except
  // the sidebar pages being rebuilt, which show their placeholder at the same address.
  if (user && isHiddenAppPath(path)) {
    const placeholder = onTheWayPath(path);
    if (placeholder) {
      const target = request.nextUrl.clone();
      target.pathname = placeholder;
      const rewrite = NextResponse.rewrite(target, { request });
      for (const cookie of response.cookies.getAll())
        rewrite.cookies.set(cookie);
      return rewrite;
    }
    const redirect = request.nextUrl.clone();
    redirect.pathname = path.split("/").slice(0, 3).join("/");
    redirect.search = "";
    return NextResponse.redirect(redirect);
  }

  if (user && AUTH_PAGES.includes(path)) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = "/app";
    redirect.search = "";
    return NextResponse.redirect(redirect);
  }

  return response;
}
