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
import { cn, initials } from "@/lib/utils";
import type { ShellOrg } from "./app-shell";

export function OrgSwitcher({
  current,
  orgs,
  folded = false,
}: {
  current: ShellOrg;
  orgs: ShellOrg[];
  /** The sidebar is folded to icons: show only the organization's tile. */
  folded?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent focus-visible:ring-ring/50 flex min-w-0 items-center gap-2.5 rounded-lg text-left transition-colors outline-none focus-visible:ring-2",
          folded ? "size-10 justify-center" : "h-12 flex-1 px-2",
        )}
      >
        <span className="bg-brand text-brand-foreground grid size-7 shrink-0 place-items-center rounded-md text-[11px] font-semibold">
          {initials(current.name)}
        </span>
        {!folded && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm leading-5 font-medium">
                {current.name}
              </span>
              <span className="text-muted-foreground block truncate text-xs leading-4">
                {ROLE_LABELS[current.role]}
              </span>
            </span>
            <ChevronsUpDown
              className="text-muted-foreground size-4 shrink-0"
              aria-hidden="true"
            />
          </>
        )}
        <span className="sr-only">Switch organization</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={folded ? "right" : "top"}
        align="start"
        sideOffset={8}
        collisionPadding={8}
        className="w-64"
      >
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
                <span className="bg-muted grid size-7 place-items-center rounded-md text-[11px] font-semibold">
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
