import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(name: string | null | undefined, fallback = "?") {
  if (!name) return fallback;
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || fallback;
}

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "5 minutes ago", "yesterday", "3 months ago". */
export function timeAgo(iso: string, now = Date.now()): string {
  const sec = (Date.parse(iso) - now) / 1000;
  const abs = Math.abs(sec);
  if (abs < 45) return "just now";
  if (abs < 45 * 60) return RELATIVE.format(Math.round(sec / 60), "minute");
  if (abs < 22 * 3600) return RELATIVE.format(Math.round(sec / 3600), "hour");
  if (abs < 26 * 86400) return RELATIVE.format(Math.round(sec / 86400), "day");
  if (abs < 320 * 86400)
    return RELATIVE.format(Math.round(sec / (30 * 86400)), "month");
  return RELATIVE.format(Math.round(sec / (365 * 86400)), "year");
}
