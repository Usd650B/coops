"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Check,
  Copy,
  KeyRound,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  createApiKey,
  createConnection,
  deleteConnection,
  revokeApiKey,
  setConnectionPaused,
  syncConnectionNow,
} from "@/app/(app)/connections-actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-bits";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AWS_REGIONS, GENESYS_ENVIRONMENTS } from "@/lib/connectors/options";
import { cn } from "@/lib/utils";

export function CopyBlock({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative min-w-0">
      <pre className="bg-muted max-h-80 w-0 min-w-full overflow-auto rounded-lg p-3 pr-12 text-xs leading-relaxed">
        <code>{text}</code>
      </pre>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="absolute top-1.5 right-1.5 size-8"
        aria-label={`Copy ${label}`}
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

export function ConnectionForm({
  orgId,
  kind,
}: {
  orgId: string;
  kind: "amazon_connect" | "genesys_cloud";
}) {
  const [state, action] = useActionState(createConnection, undefined);
  const [formKey, setFormKey] = useState(0);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      toast.success("Phone system connected.");
      setFormKey((k) => k + 1);
      router.refresh();
    }
  }, [state, router]);
  const id = (n: string) => `${kind}-${n}`;
  const v = state?.ok ? undefined : state?.values;
  const e = state?.errors;

  return (
    <form key={formKey} action={action} className="grid gap-4" noValidate>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="kind" value={kind} />
      <FormMessage message={state?.message} ok={state?.ok} />
      <Field
        id={id("name")}
        name="name"
        label="Name"
        placeholder={
          kind === "amazon_connect"
            ? "Main contact center"
            : "Genesys – Dar es Salaam"
        }
        defaultValue={v?.name}
        error={e?.name}
      />
      {kind === "amazon_connect" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <NativeSelect
              id={id("region")}
              name="region"
              label="AWS region"
              defaultValue={v?.region ?? "af-south-1"}
              error={e?.region}
            >
              {AWS_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </NativeSelect>
            <Field
              id={id("instanceId")}
              name="instanceId"
              label="Instance ID or ARN"
              defaultValue={v?.instanceId}
              error={e?.instanceId}
              autoComplete="off"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id={id("bucket")}
              name="bucket"
              label="S3 bucket"
              placeholder="amazon-connect-1a2b3c"
              defaultValue={v?.bucket}
              error={e?.bucket}
              autoComplete="off"
            />
            <Field
              id={id("prefix")}
              name="prefix"
              label="Call recordings path"
              placeholder="connect/acme/CallRecordings"
              defaultValue={v?.prefix}
              error={e?.prefix}
              autoComplete="off"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id={id("accessKeyId")}
              name="accessKeyId"
              label="Access key ID"
              defaultValue={v?.accessKeyId}
              error={e?.accessKeyId}
              autoComplete="off"
              spellCheck={false}
            />
            <Field
              id={id("secretAccessKey")}
              name="secretAccessKey"
              label="Secret access key"
              type="password"
              error={e?.secretAccessKey}
              autoComplete="new-password"
            />
          </div>
        </>
      ) : (
        <>
          <NativeSelect
            id={id("environment")}
            name="environment"
            label="Genesys Cloud region"
            defaultValue={v?.environment ?? "mypurecloud.ie"}
            error={e?.environment}
          >
            {GENESYS_ENVIRONMENTS.map((g) => (
              <option key={g.domain} value={g.domain}>
                {g.label} — {g.domain}
              </option>
            ))}
          </NativeSelect>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id={id("clientId")}
              name="clientId"
              label="OAuth client ID"
              defaultValue={v?.clientId}
              error={e?.clientId}
              autoComplete="off"
              spellCheck={false}
            />
            <Field
              id={id("clientSecret")}
              name="clientSecret"
              label="Client secret"
              type="password"
              error={e?.clientSecret}
              autoComplete="new-password"
            />
          </div>
        </>
      )}
      <p className="text-muted-foreground text-xs">
        Coops tests the connection before saving. Credentials are stored
        encrypted and are never shown again.
      </p>
      <SubmitButton className="w-fit">Test and connect</SubmitButton>
    </form>
  );
}

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.message ?? "Something went wrong.");
      else {
        if (res.message) toast.success(res.message);
        router.refresh();
      }
    });
  return { pending, run };
}

export function ConnectionActions({
  orgId,
  id,
  paused,
  name,
}: {
  orgId: string;
  id: string;
  paused: boolean;
  name: string;
}) {
  const { pending, run } = useAction();
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button
        size="sm"
        variant="outline"
        disabled={pending || paused}
        onClick={() => run(() => syncConnectionNow(orgId, id))}
      >
        <RefreshCw className={cn(pending && "animate-spin")} /> Sync now
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => run(() => setConnectionPaused(orgId, id, !paused))}
      >
        {paused ? <Play /> : <Pause />} {paused ? "Resume" : "Pause"}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="text-alert hover:text-alert"
        disabled={pending}
        onClick={() => {
          if (
            !window.confirm(
              `Remove "${name}"? Coops stops collecting calls from it. Calls already received stay.`,
            )
          )
            return;
          run(() => deleteConnection(orgId, id));
        }}
      >
        <Trash2 /> Remove
      </Button>
    </div>
  );
}

export function NewApiKey({ orgId }: { orgId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          start(async () => {
            const res = await createApiKey(orgId, name);
            if (!res.ok) return void toast.error(res.message);
            setCreated(res.key);
            setName("");
            router.refresh();
          });
        }}
      >
        <div className="grid min-w-56 flex-1 gap-2">
          <Label htmlFor="api-key-name">Key name</Label>
          <Input
            id="api-key-name"
            value={name}
            onChange={(ev) => setName(ev.target.value)}
            placeholder="e.g. Asterisk PBX, Twilio"
            maxLength={60}
          />
        </div>
        <Button type="submit" disabled={pending || !name.trim()}>
          <KeyRound /> Create key
        </Button>
      </form>
      {created && (
        <div
          role="status"
          className="border-pass/30 bg-pass-soft grid gap-2 rounded-lg border p-3"
        >
          <p className="text-pass text-sm font-medium">
            Copy this key now. It won&apos;t be shown again.
          </p>
          <CopyBlock text={created} label="API key" />
          <Button
            size="sm"
            variant="ghost"
            className="w-fit"
            onClick={() => setCreated(null)}
          >
            I&apos;ve saved it
          </Button>
        </div>
      )}
    </div>
  );
}

export function RevokeKeyButton({
  orgId,
  keyId,
  name,
}: {
  orgId: string;
  keyId: string;
  name: string;
}) {
  const { pending, run } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      className="text-alert hover:text-alert"
      disabled={pending}
      onClick={() => {
        if (
          !window.confirm(
            `Revoke "${name}"? Anything still using it will stop sending calls.`,
          )
        )
          return;
        run(() => revokeApiKey(orgId, keyId));
      }}
    >
      Revoke
    </Button>
  );
}
