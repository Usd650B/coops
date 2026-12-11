"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTheme } from "next-themes";
import {
  BookOpen,
  Building2,
  Headphones,
  Moon,
  Plus,
  Search,
  Sun,
  UserPlus,
  UsersRound,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { can } from "@/lib/orgs/roles";
import { ALL_NAV_ITEMS } from "./nav";
import type { ShellOrg } from "./app-shell";

export function CommandPalette({
  open,
  onOpenChange,
  current,
  orgs,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: ShellOrg;
  orgs: ShellOrg[];
}) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const go = (href: string) => {
    onOpenChange(false);
    setQuery("");
    router.push(href);
  };
  const q = query.trim();

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Search pages and actions"
    >
      <CommandInput
        placeholder="Search calls and agents, or jump to a page…"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        {q.length > 1 && (
          <CommandGroup heading="Search">
            <CommandItem
              value={`search calls ${q}`}
              onSelect={() =>
                go(`/app/${current.slug}/calls?q=${encodeURIComponent(q)}`)
              }
            >
              <Headphones aria-hidden="true" />
              <span>
                Calls matching <strong>{q}</strong>
              </span>
              <Search className="ml-auto opacity-50" aria-hidden="true" />
            </CommandItem>
            {can(current.role, "calls.view_all") && (
              <CommandItem
                value={`search agents ${q}`}
                onSelect={() =>
                  go(`/app/${current.slug}/agents?q=${encodeURIComponent(q)}`)
                }
              >
                <UsersRound aria-hidden="true" />
                <span>
                  Agents matching <strong>{q}</strong>
                </span>
                <Search className="ml-auto opacity-50" aria-hidden="true" />
              </CommandItem>
            )}
          </CommandGroup>
        )}
        <CommandGroup heading="Go to">
          {ALL_NAV_ITEMS.filter(
            (i) => !i.permission || can(current.role, i.permission),
          ).map((item) => (
            <CommandItem
              key={item.label}
              onSelect={() => go(item.href(current.slug))}
            >
              <item.icon aria-hidden="true" />
              {item.label}
              {item.shortcut && (
                <CommandShortcut>{item.shortcut}</CommandShortcut>
              )}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Actions">
          {can(current.role, "members.manage") && (
            <CommandItem
              onSelect={() => go(`/app/${current.slug}/settings/members`)}
            >
              <UserPlus aria-hidden="true" /> Invite teammates
            </CommandItem>
          )}
          <CommandItem onSelect={() => go(`/app/${current.slug}/help`)}>
            <BookOpen aria-hidden="true" /> How scores and rankings work
          </CommandItem>
          <CommandItem onSelect={() => go("/onboarding?new=1")}>
            <Plus aria-hidden="true" /> Create organization
          </CommandItem>
          <CommandItem
            onSelect={() => {
              setTheme(resolvedTheme === "dark" ? "light" : "dark");
              onOpenChange(false);
            }}
          >
            {resolvedTheme === "dark" ? (
              <Sun aria-hidden="true" />
            ) : (
              <Moon aria-hidden="true" />
            )}{" "}
            Toggle theme
          </CommandItem>
        </CommandGroup>
        {orgs.length > 1 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Switch organization">
              {orgs
                .filter((o) => o.id !== current.id)
                .map((org) => (
                  <CommandItem
                    key={org.id}
                    onSelect={() => go(`/app/${org.slug}`)}
                  >
                    <Building2 aria-hidden="true" /> {org.name}
                  </CommandItem>
                ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
