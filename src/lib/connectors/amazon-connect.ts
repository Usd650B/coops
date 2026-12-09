import "server-only";
import {
  GetObjectCommand,
  ListObjectsV2Command,
  S3Client,
  type _Object,
} from "@aws-sdk/client-s3";
import {
  ConnectClient,
  DescribeContactCommand,
  DescribeQueueCommand,
  DescribeUserCommand,
  SearchUsersCommand,
} from "@aws-sdk/client-connect";
import {
  ConnectorError,
  FIRST_SYNC_LOOKBACK_MS,
  MAX_CALLS_PER_POLL,
  MAX_PLATFORM_AGENTS,
  OVERLAP_MS,
  type Connector,
  type DiscoveredCall,
  type PlatformAgent,
} from "./types";

/**
 * Amazon Connect stores call recordings in the customer's own S3 bucket, in daily folders
 * (…/CallRecordings/YYYY/MM/DD/), with file names that usually start with the contact ID.
 * Coops lists new files with read-only credentials and, when allowed, looks up the contact
 * (agent, queue, direction, times) with DescribeContact.
 */

export type AmazonConnectConfig = {
  region: string;
  instanceId: string;
  bucket: string;
  /** Path to the call recordings folder, e.g. "connect/acme-bank/CallRecordings". */
  prefix: string;
};
export type AmazonConnectSecret = {
  accessKeyId: string;
  secretAccessKey: string;
};

const CONTACT_ID =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const AUDIO_EXT = /\.(wav|mp3|ogg|opus|flac|m4a)$/i;

export function contactIdFromKey(key: string): string | null {
  const file = key.split("/").pop() ?? "";
  return CONTACT_ID.exec(file)?.[1]?.toLowerCase() ?? null;
}

/** The UTC day folders that overlap [from, to], as "YYYY/MM/DD". */
export function dayFolders(from: Date, to: Date): string[] {
  const out: string[] = [];
  const d = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()),
  );
  while (d <= to && out.length < 40) {
    out.push(
      `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`,
    );
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export function normalizePrefix(prefix: string): string {
  return prefix.trim().replace(/^\/+|\/+$/g, "");
}

function explain(err: unknown, what: string): ConnectorError {
  const e = err as {
    name?: string;
    message?: string;
    $metadata?: { httpStatusCode?: number };
  };
  const name = e?.name ?? "";
  if (/InvalidAccessKeyId|SignatureDoesNotMatch|UnrecognizedClient/i.test(name))
    return new ConnectorError(
      "AWS rejected the access key. Check the access key ID and secret.",
    );
  if (
    /AccessDenied|Forbidden/i.test(name) ||
    e?.$metadata?.httpStatusCode === 403
  )
    return new ConnectorError(
      `AWS denied access while ${what}. Check the IAM policy for this key.`,
    );
  if (/NoSuchBucket/i.test(name))
    return new ConnectorError("That S3 bucket doesn't exist in this account.");
  if (/PermanentRedirect|AuthorizationHeaderMalformed/i.test(name))
    return new ConnectorError(
      "The bucket is in a different AWS region from the one selected.",
    );
  if (
    /Throttl|TooManyRequests|SlowDown|ServiceUnavailable|InternalError/i.test(
      name,
    )
  )
    return new ConnectorError(`AWS is busy (${name}); will retry.`, false);
  return new ConnectorError(
    `AWS error while ${what}: ${e?.message ?? String(err)}`.slice(0, 300),
    false,
  );
}

export function createAmazonConnectConnector(
  config: AmazonConnectConfig,
  secret: AmazonConnectSecret,
): Connector {
  const credentials = {
    accessKeyId: secret.accessKeyId,
    secretAccessKey: secret.secretAccessKey,
  };
  const s3 = new S3Client({ region: config.region, credentials });
  const connect = new ConnectClient({ region: config.region, credentials });
  const prefix = normalizePrefix(config.prefix);

  const users = new Map<string, string[]>();
  const queues = new Map<string, string | null>();

  async function agentIdentities(userId: string): Promise<string[]> {
    if (users.has(userId)) return users.get(userId)!;
    let ids = [userId];
    try {
      const { User } = await connect.send(
        new DescribeUserCommand({
          InstanceId: config.instanceId,
          UserId: userId,
        }),
      );
      const first = User?.IdentityInfo?.FirstName ?? "";
      const last = User?.IdentityInfo?.LastName ?? "";
      ids = [
        userId,
        User?.Username ?? "",
        User?.IdentityInfo?.Email ?? "",
        `${first} ${last}`.trim(),
      ].filter(Boolean);
    } catch {
      // Without connect:DescribeUser the agent can still match by user ID.
    }
    users.set(userId, ids);
    return ids;
  }

  async function queueName(queueId: string): Promise<string | null> {
    if (queues.has(queueId)) return queues.get(queueId)!;
    let name: string | null = null;
    try {
      const { Queue } = await connect.send(
        new DescribeQueueCommand({
          InstanceId: config.instanceId,
          QueueId: queueId,
        }),
      );
      name = Queue?.Name ?? null;
    } catch {
      name = null;
    }
    queues.set(queueId, name);
    return name;
  }

  async function describe(key: string, obj: _Object): Promise<DiscoveredCall> {
    const contactId = contactIdFromKey(key);
    const filename = key.split("/").pop() ?? "recording.wav";
    const call: DiscoveredCall = {
      externalRef: contactId ?? key.slice(-200), // must match refOf() in poll
      filename,
      occurredAt: obj.LastModified?.toISOString() ?? null,
      durationMs: null,
      direction: null,
      queue: null,
      agentIdentities: [],
      sourceRef: { bucket: config.bucket, key },
    };
    if (!contactId) return call;
    try {
      const { Contact } = await connect.send(
        new DescribeContactCommand({
          InstanceId: config.instanceId,
          ContactId: contactId,
        }),
      );
      if (!Contact) return call;
      const start =
        Contact.AgentInfo?.ConnectedToAgentTimestamp ??
        Contact.InitiationTimestamp;
      if (Contact.InitiationTimestamp)
        call.occurredAt = Contact.InitiationTimestamp.toISOString();
      if (start && Contact.DisconnectTimestamp)
        call.durationMs = Math.max(
          0,
          Contact.DisconnectTimestamp.getTime() - start.getTime(),
        );
      const method = Contact.InitiationMethod ?? "";
      call.direction =
        method === "INBOUND" ||
        method === "TRANSFER" ||
        method === "QUEUE_TRANSFER"
          ? "inbound"
          : method === "OUTBOUND" || method === "CALLBACK" || method === "API"
            ? "outbound"
            : null;
      if (Contact.AgentInfo?.Id)
        call.agentIdentities = await agentIdentities(Contact.AgentInfo.Id);
      if (Contact.QueueInfo?.Id)
        call.queue = await queueName(Contact.QueueInfo.Id);
    } catch {
      // Metadata is optional (connect:DescribeContact may not be granted).
    }
    return call;
  }

  return {
    async test() {
      const notes: string[] = [];
      let sample: string | undefined;
      try {
        const res = await s3.send(
          new ListObjectsV2Command({
            Bucket: config.bucket,
            Prefix: `${prefix}/`,
            MaxKeys: 20,
          }),
        );
        sample = res.Contents?.find((o) => o.Key && AUDIO_EXT.test(o.Key))?.Key;
        if (!res.KeyCount)
          notes.push(
            "No files were found under that path yet. Check it matches the call recordings folder in your Amazon Connect data storage settings.",
          );
      } catch (err) {
        throw explain(err, "listing the recordings folder");
      }
      if (sample) {
        try {
          await s3.send(
            new GetObjectCommand({
              Bucket: config.bucket,
              Key: sample,
              Range: "bytes=0-15",
            }),
          );
        } catch (err) {
          throw explain(
            err,
            "reading a recording (s3:GetObject, and kms:Decrypt if the bucket uses a KMS key)",
          );
        }
        const contactId = contactIdFromKey(sample);
        if (contactId) {
          try {
            await connect.send(
              new DescribeContactCommand({
                InstanceId: config.instanceId,
                ContactId: contactId,
              }),
            );
          } catch {
            notes.push(
              "Contact details couldn't be read (connect:DescribeContact), so calls will arrive without agent, queue and direction.",
            );
          }
        }
      }
      return { notes };
    },

    async poll(cursor, now, known) {
      const since = cursor.since
        ? new Date(cursor.since)
        : new Date(now.getTime() - FIRST_SYNC_LOOKBACK_MS);
      const from = new Date(since.getTime() - OVERLAP_MS);
      const found: { key: string; obj: _Object }[] = [];
      try {
        for (const day of dayFolders(from, now)) {
          let token: string | undefined;
          do {
            const res = await s3.send(
              new ListObjectsV2Command({
                Bucket: config.bucket,
                Prefix: `${prefix}/${day}/`,
                ContinuationToken: token,
              }),
            );
            for (const obj of res.Contents ?? []) {
              if (!obj.Key || !AUDIO_EXT.test(obj.Key)) continue;
              if (obj.LastModified && obj.LastModified < from) continue;
              found.push({ key: obj.Key, obj });
            }
            token = res.IsTruncated ? res.NextContinuationToken : undefined;
          } while (token);
        }
      } catch (err) {
        throw explain(err, "listing new recordings");
      }
      found.sort(
        (a, b) =>
          (a.obj.LastModified?.getTime() ?? 0) -
          (b.obj.LastModified?.getTime() ?? 0),
      );
      const refOf = (key: string) => contactIdFromKey(key) ?? key.slice(-200);
      const have = await known(found.map((f) => refOf(f.key)));
      const fresh = found.filter((f) => !have.has(refOf(f.key)));
      const batch = fresh.slice(0, MAX_CALLS_PER_POLL);
      const calls: DiscoveredCall[] = [];
      for (const f of batch) calls.push(await describe(f.key, f.obj));
      const newest =
        batch.length === fresh.length
          ? now
          : (batch.at(-1)?.obj.LastModified ?? since);
      return { calls, cursor: { since: newest.toISOString() } };
    },

    async fetchAudio(ref) {
      if (!ref.key)
        throw new ConnectorError("This call has no recording reference.");
      try {
        const res = await s3.send(
          new GetObjectCommand({
            Bucket: ref.bucket ?? config.bucket,
            Key: ref.key,
          }),
        );
        if (!res.Body) throw new ConnectorError("The recording was empty.");
        const bytes = Buffer.from(await res.Body.transformToByteArray());
        return { bytes, contentType: res.ContentType ?? null };
      } catch (err) {
        if (err instanceof ConnectorError) throw err;
        if ((err as { name?: string }).name === "NoSuchKey")
          throw new ConnectorError(
            "The recording is no longer in the S3 bucket (it may have been deleted).",
          );
        throw explain(err, "downloading the recording");
      }
    },

    async listAgents() {
      const out: PlatformAgent[] = [];
      let token: string | undefined;
      try {
        do {
          const res = await connect.send(
            new SearchUsersCommand({
              InstanceId: config.instanceId,
              MaxResults: 100,
              NextToken: token,
            }),
          );
          for (const u of res.Users ?? []) {
            if (!u.Id) continue;
            const name = [u.IdentityInfo?.FirstName, u.IdentityInfo?.LastName]
              .filter(Boolean)
              .join(" ")
              .trim();
            out.push({
              platformUserId: u.Id,
              name: name || u.Username || u.Id,
              username: u.Username ?? null,
              email: null,
            });
          }
          token = res.NextToken;
        } while (token && out.length < MAX_PLATFORM_AGENTS);
      } catch (err) {
        throw explain(err, "listing users (connect:SearchUsers)");
      }
      return out.slice(0, MAX_PLATFORM_AGENTS);
    },
  };
}
