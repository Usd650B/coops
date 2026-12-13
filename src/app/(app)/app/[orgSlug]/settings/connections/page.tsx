import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { secretsConfigured } from "@/lib/security/secrets";
import { CONNECTOR_LABELS } from "@/lib/connectors";
import { Panel, PanelContent, PanelDescription, PanelHeader, PanelTitle, SettingsHeader } from "@/components/app/settings-panel";
import { Badge } from "@/components/ui/badge";
import {
  ConnectionActions,
  ConnectionForm,
  CopyBlock,
  NewApiKey,
  RevokeKeyButton,
} from "./connection-forms";

export const metadata = { title: "Phone systems" };

const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Dar_es_Salaam",
      }).format(new Date(iso))
    : "never";

const IAM_POLICY = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ListRecordings",
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::BUCKET",
      "Condition": { "StringLike": { "s3:prefix": "RECORDINGS_PATH/*" } }
    },
    {
      "Sid": "ReadRecordings",
      "Effect": "Allow",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::BUCKET/RECORDINGS_PATH/*"
    },
    {
      "Sid": "DecryptRecordings",
      "Effect": "Allow",
      "Action": "kms:Decrypt",
      "Resource": "arn:aws:kms:REGION:ACCOUNT_ID:key/RECORDINGS_KMS_KEY_ID"
    },
    {
      "Sid": "ContactDetails",
      "Effect": "Allow",
      "Action": ["connect:DescribeContact", "connect:DescribeUser", "connect:DescribeQueue", "connect:SearchUsers"],
      "Resource": [
        "arn:aws:connect:REGION:ACCOUNT_ID:instance/INSTANCE_ID",
        "arn:aws:connect:REGION:ACCOUNT_ID:instance/INSTANCE_ID/*"
      ]
    }
  ]
}`;

export default async function ConnectionsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { organization: org, role } = await requireOrg(orgSlug);
  if (!can(role, "integrations.manage")) notFound();

  const supabase = await createClient();
  const [{ data: connections }, { data: keys }] = await Promise.all([
    supabase
      .from("phone_connections")
      .select(
        "id, kind, name, status, last_synced_at, last_success_at, last_error, calls_received, created_at",
      )
      .eq("org_id", org.id)
      .order("created_at"),
    supabase
      .from("api_keys")
      .select("id, name, prefix, created_at, last_used_at, revoked_at")
      .eq("org_id", org.id)
      .order("created_at", { ascending: false }),
  ]);
  const activeKeys = (keys ?? []).filter((k) => !k.revoked_at);
  const base = publicEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const canStore = secretsConfigured();

  const curlUrl = `curl -X POST ${base}/api/v1/calls \\
  -H "Authorization: Bearer $COOPS_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "external_id": "CALL-20261201-0042",
    "recording_url": "https://recordings.example.com/0042.wav",
    "agent": "AG102",
    "direction": "inbound",
    "started_at": "2026-12-01T14:30:05+03:00",
    "duration_seconds": 312,
    "queue": "Cards",
    "customer_ref": "ACC-88812"
  }'`;
  const curlUpload = `# 1. Ask for an upload URL
curl -X POST ${base}/api/v1/calls \\
  -H "Authorization: Bearer $COOPS_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"external_id":"1701434005.42","upload":{"filename":"1701434005.42.wav","size":482044},"agent":"AG102"}'

# 2. PUT the file to upload.url with the headers in upload.headers
curl -X PUT "$UPLOAD_URL" -H "content-type: audio/wav" -H "x-upsert: true" \\
  -H "apikey: $UPLOAD_APIKEY_HEADER" --data-binary @1701434005.42.wav

# 3. Tell Coops the file is there
curl -X POST ${base}/api/v1/calls/$CALL_ID/complete \\
  -H "Authorization: Bearer $COOPS_API_KEY"`;

  return (
    <>
      <SettingsHeader title="Phone systems" description="Connect your contact-center platform so recordings arrive on their own." />
    <div className="grid min-w-0 gap-6">
      <div className="grid gap-1">
        <h2 className="text-lg font-medium">Connect your phone system</h2>
        <p className="text-muted-foreground max-w-2xl text-sm">
          Calls flow into Coops on their own once a phone system is connected,
          then are prepared and scored like uploaded calls. Agents are matched
          by the ID in{" "}
          <Link href={`/app/${org.slug}/settings/agents`} className="underline">
            Agents
          </Link>{" "}
          (the phone system&apos;s username, email or user ID) or by exact name.
        </p>
      </div>

      {!canStore && (
        <p
          role="alert"
          className="border-alert/30 bg-alert-soft text-alert rounded-md border px-3 py-2 text-sm"
        >
          This server has no CONNECTOR_SECRET_KEY, so Amazon Connect and Genesys
          Cloud connections can&apos;t be saved yet. API keys work.
        </p>
      )}

      {connections?.length ? (
        <section aria-labelledby="connected-heading" className="grid gap-3">
          <h3 id="connected-heading" className="font-medium">
            Connected
          </h3>
          <ul className="bg-card divide-y rounded-xl border">
            {connections.map((c) => (
              <li
                key={c.id}
                className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center"
              >
                <div className="grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{c.name}</span>
                    <Badge variant="outline">{CONNECTOR_LABELS[c.kind]}</Badge>
                    <Badge
                      variant="outline"
                      className={
                        c.status === "active"
                          ? "text-pass border-pass/30"
                          : c.status === "error"
                            ? "text-alert border-alert/30"
                            : ""
                      }
                    >
                      {c.status === "active"
                        ? "Active"
                        : c.status === "error"
                          ? "Error"
                          : "Paused"}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {c.calls_received.toLocaleString("en")} calls received ·
                    last sync {when(c.last_synced_at)}
                    {c.last_success_at && c.status === "error"
                      ? ` · last success ${when(c.last_success_at)}`
                      : ""}
                  </p>
                  {c.last_error && (
                    <p className="text-alert text-xs">{c.last_error}</p>
                  )}
                </div>
                <ConnectionActions
                  orgId={org.id}
                  id={c.id}
                  name={c.name}
                  paused={c.status === "paused"}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Panel>
        <PanelHeader>
          <PanelTitle>Amazon Connect</PanelTitle>
          <PanelDescription>
            Coops reads new call recordings from your Connect S3 bucket every 5
            minutes, and the contact details (agent, queue, direction) when
            allowed. Only audited calls are downloaded.
          </PanelDescription>
        </PanelHeader>
        <PanelContent className="grid gap-5">
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">
              How to set it up
            </summary>
            <ol className="text-muted-foreground mt-3 grid list-decimal gap-2 pl-5">
              <li>
                In the Amazon Connect console, open your instance →{" "}
                <em>Data storage</em> and note the S3 bucket and the call
                recordings path (and the KMS key, if one is set).
              </li>
              <li>
                In IAM, create a user for Coops with programmatic access and
                attach this policy, replacing the capitalised placeholders. Drop
                the KMS statement if recordings aren&apos;t KMS-encrypted.
              </li>
            </ol>
            <div className="mt-3">
              <CopyBlock text={IAM_POLICY} label="IAM policy" />
            </div>
            <p className="text-muted-foreground mt-3">
              The key can only read recordings and contact details. Revoke it in
              IAM at any time to disconnect.
            </p>
          </details>
          <ConnectionForm orgId={org.id} kind="amazon_connect" />
        </PanelContent>
      </Panel>

      <Panel>
        <PanelHeader>
          <PanelTitle>Genesys Cloud</PanelTitle>
          <PanelDescription>
            Coops lists finished voice conversations every 5 minutes and
            downloads the recording of each audited call.
          </PanelDescription>
        </PanelHeader>
        <PanelContent className="grid gap-5">
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">
              How to set it up
            </summary>
            <ol className="text-muted-foreground mt-3 grid list-decimal gap-2 pl-5">
              <li>
                In Genesys Cloud Admin → <em>Roles / Permissions</em>, create a
                role &ldquo;Coops QA&rdquo; with: Analytics › Conversation
                Detail › View; Recording › Recording › View; Recording ›
                Recording Segment › View; Directory › User › View.
              </li>
              <li>
                Admin → <em>Integrations › OAuth</em> → Add client. Grant type:{" "}
                <strong>Client Credentials</strong>. Assign the &ldquo;Coops
                QA&rdquo; role (with the divisions whose calls Coops should
                see).
              </li>
              <li>
                Paste the client ID and secret below and pick your region.
              </li>
            </ol>
          </details>
          <ConnectionForm orgId={org.id} kind="genesys_cloud" />
        </PanelContent>
      </Panel>

      <Panel>
        <PanelHeader>
          <PanelTitle>Any other phone system (API)</PanelTitle>
          <PanelDescription>
            For Asterisk, FreePBX, 3CX, Yeastar, Twilio, Africa&apos;s Talking
            and others: send each finished call to Coops from a script or
            webhook. Coops downloads the recording from an https link, or you
            upload the file directly.
          </PanelDescription>
        </PanelHeader>
        <PanelContent className="grid gap-5">
          <NewApiKey orgId={org.id} />
          {keys?.length ? (
            <ul className="divide-y rounded-lg border text-sm">
              {keys.map((k) => (
                <li
                  key={k.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="grid">
                    <span
                      className={
                        k.revoked_at
                          ? "text-muted-foreground line-through"
                          : "font-medium"
                      }
                    >
                      {k.name}
                    </span>
                    <span className="text-muted-foreground font-mono text-xs">
                      {k.prefix}… · created {when(k.created_at)} · last used{" "}
                      {when(k.last_used_at)}
                      {k.revoked_at ? ` · revoked ${when(k.revoked_at)}` : ""}
                    </span>
                  </div>
                  {!k.revoked_at && (
                    <RevokeKeyButton
                      orgId={org.id}
                      keyId={k.id}
                      name={k.name}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="grid gap-2 text-sm">
            <h3 className="font-medium">Send a call by link</h3>
            <p className="text-muted-foreground">
              The link must be https and reachable from the internet (a
              pre-signed link is fine). <code>external_id</code> stops the same
              call being added twice. <code>agent</code> is matched against
              agent IDs and names.
            </p>
            <CopyBlock text={curlUrl} label="example request" />
          </div>
          <div className="grid gap-2 text-sm">
            <h3 className="font-medium">Or upload the file (up to 200 MB)</h3>
            <CopyBlock text={curlUpload} label="upload example" />
            <p className="text-muted-foreground">
              Each response says whether the call will be audited (
              <code>audited</code>, <code>audit_reason</code>). Check progress
              with <code>GET /api/v1/calls/&#123;id&#125;</code>. Up to 600
              requests a minute per key.{" "}
              {activeKeys.length ? "" : "Create a key above to start."}
            </p>
          </div>
        </PanelContent>
      </Panel>
    </div>
    </>
  );
}
