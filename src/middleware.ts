import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static assets, images, the Inngest endpoint, the key-authenticated API
    // and payment-provider webhooks.
    "/((?!_next/static|_next/image|favicon.ico|api/inngest|api/v1|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|mp4|vtt)$).*)",
  ],
};
