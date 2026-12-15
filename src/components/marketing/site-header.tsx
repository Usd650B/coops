"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { localePath, type MarketingDict } from "@/i18n/marketing";
import type { Locale } from "@/lib/marketing/data";
import { cn } from "@/lib/utils";
import { WRAP } from "./primitives";

export type NavPage = "security" | "pricing" | "demo" | "legal";

/**
 * The public site's top bar: logo, three destinations, and the two ways in. It gains a
 * hairline once the page scrolls. Below `md` the links fold into a menu under the bar.
 */
export function SiteHeader({
  dict,
  locale,
  current,
}: {
  dict: MarketingDict["nav"];
  locale: Locale;
  current?: NavPage;
}) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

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
    {
      href: `${localePath(locale)}#product`,
      label: dict.product,
      key: undefined,
    },
    {
      href: localePath(locale, "/pricing"),
      label: dict.pricing,
      key: "pricing" as const,
    },
    {
      href: localePath(locale, "/security"),
      label: dict.security,
      key: "security" as const,
    },
    { href: "/contact-sales", label: dict.sales, key: "demo" as const },
  ];

  return (
    <header
      className={cn(
        "bg-background/85 sticky top-0 z-50 border-b backdrop-blur-md transition-colors",
        scrolled || open ? "border-border" : "border-transparent",
      )}
    >
      <div className={cn(WRAP, "flex h-16 items-center gap-8")}>
        <Link
          href={localePath(locale)}
          aria-label="Coops home"
          className="shrink-0 rounded-md"
        >
          <Logo />
        </Link>
        <nav aria-label={dict.menu} className="hidden md:block">
          <ul className="flex items-center gap-1 text-sm">
            {links.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={l.key && l.key === current ? "page" : undefined}
                  className="text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground rounded-md px-3 py-2 transition-colors"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="hidden sm:inline-flex"
          >
            <Link href="/login">{dict.login}</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/signup">{dict.cta}</Link>
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="md:hidden"
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={open ? dict.close : dict.menu}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X /> : <Menu />}
          </Button>
        </div>
      </div>
      {open && (
        <nav
          id="site-menu"
          aria-label={dict.menu}
          className="border-t md:hidden"
        >
          <ul className={cn(WRAP, "grid py-3")}>
            {[
              ...links,
              { href: "/login", label: dict.login, key: undefined },
            ].map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="hover:bg-muted -mx-3 block rounded-md px-3 py-3 text-base"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
