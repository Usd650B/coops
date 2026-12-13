"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/*
 * Settings building blocks, after the Supabase dashboard: each group of settings is a bordered
 * panel with a header strip, rows with the label on the left and the control on the right, and
 * a footer whose Save and Cancel only wake up once something has changed.
 */

/** Page title at the top of each settings page. */
export function SettingsHeader({
  title,
  description,
}: {
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="mb-8 grid gap-1.5">
      <h1 className="font-serif text-[2rem] leading-[1.1] tracking-[-0.035em]">
        {title}
      </h1>
      {description && (
        <p className="text-muted-foreground max-w-2xl text-[0.9375rem]">
          {description}
        </p>
      )}
    </div>
  );
}

export function Panel({
  className,
  tone,
  ...props
}: React.ComponentProps<"section"> & { tone?: "danger" }) {
  return (
    <section
      data-slot="panel"
      className={cn(
        "bg-card text-card-foreground overflow-hidden rounded-lg border",
        tone === "danger" && "border-alert/35",
        className,
      )}
      {...props}
    />
  );
}

export function PanelHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="panel-header"
      className={cn(
        "grid gap-1 border-b px-6 py-4 has-data-[slot=panel-action]:grid-cols-[1fr_auto] has-data-[slot=panel-action]:items-center",
        className,
      )}
      {...props}
    />
  );
}

export function PanelTitle({
  className,
  ...props
}: React.ComponentProps<"h2">) {
  return (
    <h2
      data-slot="panel-title"
      className={cn("text-[0.9375rem] leading-snug font-medium", className)}
      {...props}
    />
  );
}

export function PanelDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="panel-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

export function PanelAction({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="panel-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 justify-self-end",
        className,
      )}
      {...props}
    />
  );
}

export function PanelContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="panel-content"
      className={cn("px-6 py-5", className)}
      {...props}
    />
  );
}

export function PanelFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="panel-footer"
      className={cn(
        "bg-muted/40 flex items-center justify-end gap-2 border-t px-6 py-3",
        className,
      )}
      {...props}
    />
  );
}

/** Rows inside a panel, separated by rules. */
export function PanelRows({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return <div className={cn("divide-y", className)} {...props} />;
}

/** One setting: what it is on the left, the control on the right (stacked on small screens). */
export function SettingRow({
  label,
  description,
  htmlFor,
  error,
  children,
}: {
  label: string;
  description?: React.ReactNode;
  /** The control's id; omit for a group of controls, which then needs its own legend. */
  htmlFor?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-3 px-6 py-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-10">
      <div className="grid content-start gap-1">
        {htmlFor ? (
          <Label htmlFor={htmlFor} className="text-sm font-medium">
            {label}
          </Label>
        ) : (
          <p className="text-sm font-medium">{label}</p>
        )}
        {description && (
          <p className="text-muted-foreground text-[0.8125rem] leading-relaxed">
            {description}
          </p>
        )}
      </div>
      <div className="grid min-w-0 content-start gap-2">
        {children}
        {error && (
          <p
            id={htmlFor ? `${htmlFor}-error` : undefined}
            className="text-destructive text-sm"
            role="alert"
          >
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

/** Two-state switch built on a checkbox, so it submits with the form like any other field. */
export function Toggle({
  name,
  id,
  defaultChecked,
  label,
}: {
  name: string;
  id?: string;
  defaultChecked?: boolean;
  /** Accessible name when no visible <label> points at it. */
  label?: string;
}) {
  return (
    <span className="relative inline-flex h-6 w-11 shrink-0">
      <input
        type="checkbox"
        role="switch"
        name={name}
        id={id ?? name}
        defaultChecked={defaultChecked}
        aria-label={label}
        className="peer bg-input checked:bg-brand focus-visible:ring-ring/50 absolute inset-0 cursor-pointer appearance-none rounded-full transition-colors outline-none focus-visible:ring-[3px]"
      />
      <span
        aria-hidden="true"
        className="bg-card pointer-events-none absolute top-0.5 left-0.5 size-5 rounded-full shadow-sm transition-transform peer-checked:translate-x-5"
      />
    </span>
  );
}

function snapshot(form: HTMLFormElement | null) {
  if (!form) return "";
  return JSON.stringify(
    [...new FormData(form).entries()].map(([k, v]) => [k, String(v)]),
  );
}

/**
 * Tracks whether a settings form differs from what was loaded. Spread `formProps` on the form,
 * call `saved()` after a successful save, and give `dirty` and `cancel` to the footer.
 */
export function useDirtyForm() {
  const ref = useRef<HTMLFormElement>(null);
  const initial = useRef("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    initial.current = snapshot(ref.current);
  }, []);
  const update = useCallback(
    () => setDirty(snapshot(ref.current) !== initial.current),
    [],
  );
  const cancel = useCallback(() => {
    ref.current?.reset();
    setDirty(false);
  }, []);
  const saved = useCallback(() => {
    initial.current = snapshot(ref.current);
    setDirty(false);
  }, []);
  return {
    formProps: { ref, onChange: update, onInput: update },
    dirty,
    cancel,
    saved,
  };
}

/** Footer for a settings form: Cancel and Save, idle until the form changes. */
export function PanelFormFooter({
  dirty,
  onCancel,
  saveLabel = "Save",
  note,
}: {
  dirty: boolean;
  onCancel: () => void;
  saveLabel?: string;
  note?: React.ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <PanelFooter>
      {note && (
        <p className="text-muted-foreground mr-auto text-[0.8125rem]">{note}</p>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onCancel}
        disabled={!dirty || pending}
      >
        Cancel
      </Button>
      <Button
        type="submit"
        size="sm"
        disabled={!dirty || pending}
        aria-busy={pending}
      >
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
        {saveLabel}
      </Button>
    </PanelFooter>
  );
}
