"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { localePath, type MarketingDict } from "@/i18n/marketing";
import type { Locale } from "@/lib/marketing/data";
import { cn } from "@/lib/utils";

export function SiteNav({ dict, locale }: { dict: MarketingDict; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const home = localePath(locale);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const links = [
    { href: `${home}#product`, label: dict.nav.product },
    { href: `${home}#pricing`, label: dict.nav.pricing },
    { href: localePath(locale, "/security"), label: dict.nav.security },
  ];

  return (
    <header
      className={cn(
        "sticky top-0 z-50 transition-[background-color,border-color] duration-300",
        scrolled || open ? "bg-background/85 border-b backdrop-blur-md" : "border-b border-transparent",
      )}
    >
      <nav aria-label="Primary" className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-5 sm:px-8">
        <Link href={home} className="rounded-md" aria-label="Coops home">
          <Logo />
        </Link>
        <ul className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <li key={l.label}>
              <Link href={l.href} className="text-muted-foreground hover:text-foreground rounded-md px-3 py-2 text-sm transition-colors">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="ml-auto hidden items-center gap-2 md:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">{dict.nav.login}</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/signup">{dict.nav.cta}</Link>
          </Button>
        </div>
        <button
          type="button"
          className="hover:bg-muted ml-auto grid size-10 place-items-center rounded-md md:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? dict.nav.close : dict.nav.menu}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </nav>
      {open && (
        <div id="mobile-nav" className="border-t px-5 pt-2 pb-6 md:hidden">
          <ul className="grid gap-1">
            {links.map((l) => (
              <li key={l.label}>
                <Link href={l.href} onClick={() => setOpen(false)} className="block rounded-md px-2 py-3 text-base">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 grid gap-2">
            <Button asChild size="lg">
              <Link href="/signup">{dict.nav.cta}</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/login">{dict.nav.login}</Link>
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}
