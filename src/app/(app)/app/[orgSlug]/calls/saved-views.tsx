"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bookmark, Check, ChevronDown, Trash2 } from "lucide-react";
import { deleteCallView, saveCallView } from "@/app/(app)/saved-views-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export type SavedView = { id: string; name: string; query: string };

/** The person's own named views of the table: open one, save the current one, or delete one. */
export function SavedViews({
  orgId,
  basePath,
  views,
  currentQuery,
}: {
  orgId: string;
  basePath: string;
  views: SavedView[];
  /** The current list, filters and sorting, as a saved view keeps them; empty for the standard view. */
  currentQuery: string;
}) {
  const [dialog, setDialog] = useState<"save" | "manage" | null>(null);
  const active = currentQuery
    ? views.find((v) => v.query === currentQuery)
    : undefined;
  const link = (query: string) => (query ? `${basePath}?${query}` : basePath);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="max-w-64">
            <Bookmark />
            <span className="truncate">{active?.name ?? "Saved views"}</span>
            <ChevronDown className="opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {views.length === 0 ? (
            <p className="text-muted-foreground px-2 py-1.5 text-xs">
              No saved views yet. Search, filter or sort the list, then save it
              here to come back to it in one click.
            </p>
          ) : (
            views.map((v) => (
              <DropdownMenuItem key={v.id} asChild>
                <Link href={link(v.query)}>
                  <Check
                    className={cn(v.id !== active?.id && "invisible")}
                    aria-hidden="true"
                  />
                  <span className="truncate">{v.name}</span>
                </Link>
              </DropdownMenuItem>
            ))
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!currentQuery || Boolean(active)}
            onSelect={() => setDialog("save")}
          >
            Save this view…
          </DropdownMenuItem>
          {views.length > 0 && (
            <DropdownMenuItem onSelect={() => setDialog("manage")}>
              Manage views…
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={dialog === "save"}
        onOpenChange={(o) => setDialog(o ? "save" : null)}
      >
        <DialogContent className="sm:max-w-md">
          <SaveViewForm
            orgId={orgId}
            query={currentQuery}
            onDone={() => setDialog(null)}
          />
        </DialogContent>
      </Dialog>
      <Dialog
        open={dialog === "manage"}
        onOpenChange={(o) => setDialog(o ? "manage" : null)}
      >
        <DialogContent className="sm:max-w-md">
          <ManageViews
            orgId={orgId}
            views={views}
            link={link}
            onDone={() => setDialog(null)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Lives inside the dialog's content, which unmounts on close: each opening starts empty. */
function SaveViewForm({
  orgId,
  query,
  onDone,
}: {
  orgId: string;
  query: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await saveCallView(orgId, name, query);
          if (!res.ok) {
            setError(res.message);
            return;
          }
          toast.success(res.message ?? "Saved.");
          onDone();
          router.refresh();
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>Save this view</DialogTitle>
        <DialogDescription>
          Keeps the list, search, filters and sorting you have now, so you can
          open them again in one click. Only you see your saved views.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="view-name">Name</Label>
        <Input
          id="view-name"
          value={name}
          maxLength={60}
          autoFocus
          placeholder="For example: Failed calls in Collections"
          onChange={(e) => setName(e.target.value)}
        />
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !name.trim()}>
          {pending ? "Saving…" : "Save view"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ManageViews({
  orgId,
  views,
  link,
  onDone,
}: {
  orgId: string;
  views: SavedView[];
  link: (query: string) => string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <>
      <DialogHeader>
        <DialogTitle>Your saved views</DialogTitle>
        <DialogDescription>
          Only you see these. Deleting a view doesn&apos;t change any calls.
        </DialogDescription>
      </DialogHeader>
      {views.length === 0 ? (
        <p className="text-muted-foreground text-sm">No saved views.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {views.map((v) => (
            <li
              key={v.id}
              className="flex items-center justify-between gap-3 py-1.5 pr-1.5 pl-3 text-sm"
            >
              <Link
                href={link(v.query)}
                onClick={onDone}
                className="min-w-0 truncate underline-offset-4 hover:underline"
              >
                {v.name}
              </Link>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete the view ${v.name}`}
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await deleteCallView(orgId, v.id);
                    if (!res.ok) toast.error(res.message);
                    else toast.success(res.message ?? "Deleted.");
                    router.refresh();
                  })
                }
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}
