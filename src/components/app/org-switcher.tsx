"use client";

import Link from "next/link";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { switchOrganization } from "@/app/(app)/org-actions";
import { ROLE_LABELS } from "@/lib/orgs/roles";
import { initials } from "@/lib/utils";
import type { ShellOrg } from "./app-shell";

export function OrgSwitcher({
  current,
  orgs,
}: {
  current: ShellOrg;
  orgs: ShellOrg[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="border-sidebar-border bg-background hover:border-foreground/20 data-[state=open]:border-foreground/20 focus-visible:ring-ring/50 flex w-full items-center gap-2.5 rounded-xl border p-2 text-left shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-colors outline-none focus-visible:ring-2">
        <span className="bg-brand text-brand-foreground grid size-8 shrink-0 place-items-center rounded-lg text-xs font-semibold">
          {initials(current.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm leading-tight font-semibold">
            {current.name}
          </span>
          <span className="text-muted-foreground block text-xs leading-tight">
            {ROLE_LABELS[current.role]}
          </span>
        </span>
        <ChevronsUpDown
          className="text-muted-foreground size-4"
          aria-hidden="true"
        />
        <span className="sr-only">Switch organization</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
          Organizations
        </DropdownMenuLabel>
        {orgs.map((org) => (
          <DropdownMenuItem key={org.id} asChild>
            <form action={switchOrganization} className="w-full">
              <input type="hidden" name="orgId" value={org.id} />
              <input type="hidden" name="slug" value={org.slug} />
              <button
                type="submit"
                className="flex w-full items-center gap-2 text-left"
              >
                <span className="bg-muted grid size-6 place-items-center rounded text-[10px] font-semibold">
                  {initials(org.name)}
                </span>
                <span className="flex-1 truncate">{org.name}</span>
                {org.id === current.id && (
                  <Check className="size-4" aria-label="Current" />
                )}
              </button>
            </form>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/onboarding?new=1">
            <Plus aria-hidden="true" /> New organization
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
