"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

let pausedUntil = 0;

/**
 * Hold off refreshing while the page moves on (a refresh would cancel the navigation): call it
 * right before an action that ends in `router.push`.
 */
export function pauseAutoRefresh(ms = 20_000) {
  pausedUntil = Date.now() + ms;
}

/** Re-renders the server page every `seconds` while `active` (e.g. calls still transcribing). */
export function AutoRefresh({
  active,
  seconds = 8,
}: {
  active: boolean;
  seconds?: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() > pausedUntil)
        router.refresh();
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [active, seconds, router]);
  return null;
}
