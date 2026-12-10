"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { unzip } from "fflate";
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Copy,
  FolderOpen,
  Loader2,
  UploadCloud,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { publicEnv } from "@/lib/env";
import {
  completeUpload,
  prepareUpload,
  type PreparedFile,
} from "@/app/(app)/calls-actions";
import { inspectAudioHeader } from "@/lib/calls/audio-header";
import {
  ACCEPTED_EXTENSIONS,
  audioMimeFor,
  formatBytes,
  isJunkPath,
  isZip,
  MAX_FILE_BYTES,
  MAX_FILES_PER_BATCH,
} from "@/lib/calls/files";

type ItemState =
  | "waiting"
  | "hashing"
  | "uploading"
  | "done"
  | "duplicate"
  | "rejected"
  | "failed";
type Item = {
  key: string;
  file: File;
  path: string;
  state: ItemState;
  progress: number;
  reason?: string;
  callId?: string;
  sha256?: string;
  channels?: number | null;
  durationMs?: number | null;
};

const CHUNK = 20;
const HASH_CONCURRENCY = 2;
const UPLOAD_CONCURRENCY = 3;

async function pool<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]!);
    }),
  );
}

function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function unzipFile(zip: File): Promise<File[]> {
  const data = new Uint8Array(await zip.arrayBuffer());
  return new Promise((resolve, reject) => {
    unzip(
      data,
      { filter: (f) => !isJunkPath(f.name) && audioMimeFor(f.name) !== null },
      (err, entries) => {
        if (err) return reject(err);
        resolve(
          Object.entries(entries).map(([name, bytes]) => {
            const copy = new Uint8Array(bytes.byteLength);
            copy.set(bytes);
            return new File([copy], name, { type: audioMimeFor(name) ?? "" });
          }),
        );
      },
    );
  });
}

/** Files from a drop, walking folders (webkitGetAsEntry) when the browser supports it. */
async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const entries = [...dt.items]
    .map((i) => i.webkitGetAsEntry?.())
    .filter(Boolean) as FileSystemEntry[];
  if (entries.length === 0) return [...dt.files];
  const out: File[] = [];
  async function walk(entry: FileSystemEntry, prefix: string) {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) =>
        (entry as FileSystemFileEntry).file(res, rej),
      );
      out.push(
        prefix
          ? new File([file], `${prefix}${file.name}`, { type: file.type })
          : file,
      );
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) =>
          reader.readEntries(res, rej),
        );
        if (batch.length === 0) break;
        for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
      }
    }
  }
  for (const e of entries) await walk(e, "");
  return out;
}

function uploadWithProgress(
  url: string,
  file: File,
  contentType: string,
  onProgress: (p: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", contentType);
    xhr.setRequestHeader("x-upsert", "true");
    xhr.setRequestHeader("cache-control", "max-age=3600");
    xhr.setRequestHeader("apikey", publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(file);
  });
}

export function CallUploader({
  orgId,
  orgSlug,
  compact = false,
}: {
  orgId: string;
  orgSlug: string;
  compact?: boolean;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const keySeq = useRef(0);

  const patch = useCallback((key: string, p: Partial<Item>) => {
    setItems((all) => all.map((it) => (it.key === key ? { ...it, ...p } : it)));
  }, []);

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  async function run(queue: Item[]) {
    let batchId: string | null = null;
    for (let c = 0; c < queue.length; c += CHUNK) {
      const chunk = queue.slice(c, c + CHUNK);

      await pool(chunk, HASH_CONCURRENCY, async (it) => {
        patch(it.key, { state: "hashing" });
        try {
          const buf = await it.file.arrayBuffer();
          const digest = await crypto.subtle.digest("SHA-256", buf);
          const header = inspectAudioHeader(
            new Uint8Array(buf, 0, Math.min(buf.byteLength, 256 * 1024)),
            buf.byteLength,
          );
          Object.assign(it, {
            sha256: hex(digest),
            channels: header.channels,
            durationMs: header.durationMs,
          });
          patch(it.key, { state: "waiting" });
        } catch {
          it.state = "failed";
          patch(it.key, { state: "failed", reason: "Couldn't read the file." });
        }
      });

      const ready = chunk.filter((it) => it.sha256 && it.state !== "failed");
      if (ready.length === 0) continue;
      const res: Awaited<ReturnType<typeof prepareUpload>> =
        await prepareUpload({
          orgId,
          batchId,
          files: ready.map((it) => ({
            key: it.key,
            name: it.path,
            size: it.file.size,
            sha256: it.sha256!,
            channels: it.channels ?? null,
            durationMs: it.durationMs ?? null,
          })),
        }).catch(() => ({
          ok: false as const,
          message: "Couldn't reach the server.",
        }));
      if (!res.ok) {
        ready.forEach((it) =>
          patch(it.key, { state: "failed", reason: res.message }),
        );
        continue;
      }
      batchId = res.batchId;
      const id = res.batchId;
      setBatchIds((all) => (all.includes(id) ? all : [...all, id]));

      const toUpload: {
        it: Item;
        prep: Extract<PreparedFile, { status: "upload" }>;
      }[] = [];
      for (const prep of res.files) {
        const it = ready.find((r) => r.key === prep.key)!;
        if (prep.status === "upload") toUpload.push({ it, prep });
        else if (prep.status === "duplicate")
          patch(it.key, {
            state: "duplicate",
            callId: prep.callId,
            reason: "Already uploaded",
          });
        else patch(it.key, { state: "rejected", reason: prep.reason });
      }

      const uploaded: { it: Item; callId: string }[] = [];
      await pool(toUpload, UPLOAD_CONCURRENCY, async ({ it, prep }) => {
        patch(it.key, { state: "uploading", progress: 0, callId: prep.callId });
        try {
          await uploadWithProgress(
            prep.signedUrl,
            it.file,
            prep.contentType,
            (p) => patch(it.key, { progress: p }),
          );
          uploaded.push({ it, callId: prep.callId });
        } catch (e) {
          patch(it.key, { state: "failed", reason: (e as Error).message });
        }
      });

      if (uploaded.length && batchId) {
        const done: Awaited<ReturnType<typeof completeUpload>> =
          await completeUpload({
            orgId,
            batchId,
            callIds: uploaded.map((u) => u.callId),
          }).catch(() => ({
            ok: false as const,
            message: "Couldn't confirm the upload.",
          }));
        for (const u of uploaded) {
          if (!done.ok)
            patch(u.it.key, { state: "failed", reason: done.message });
          else if (done.missing.includes(u.callId))
            patch(u.it.key, {
              state: "failed",
              reason: "The file didn't arrive in storage.",
            });
          else patch(u.it.key, { state: "done", progress: 1 });
        }
      }
    }
  }

  async function addFiles(input: File[]) {
    if (busy) return;
    setNotice(null);
    setBusy(true);
    try {
      const audio: { file: File; path: string }[] = [];
      let skip = 0;
      for (const f of input) {
        const path =
          (f as File & { webkitRelativePath?: string }).webkitRelativePath ||
          f.name;
        if (isJunkPath(path)) continue;
        if (isZip(f.name)) {
          try {
            const inner = await unzipFile(f);
            if (inner.length === 0) skip++;
            inner.forEach((file) =>
              audio.push({ file, path: `${f.name}/${file.name}` }),
            );
          } catch {
            setNotice(`Couldn't open ${f.name}. Is it a valid ZIP file?`);
          }
        } else if (audioMimeFor(f.name)) audio.push({ file: f, path });
        else skip++;
      }
      setSkipped((s) => s + skip);
      const room = MAX_FILES_PER_BATCH - items.length;
      if (audio.length > room)
        setNotice(
          `Up to ${MAX_FILES_PER_BATCH} files per upload. The first ${Math.max(room, 0)} were added.`,
        );
      const queue: Item[] = audio
        .slice(0, Math.max(room, 0))
        .map(({ file, path }) => ({
          key: `f${keySeq.current++}`,
          file,
          path,
          state: file.size > MAX_FILE_BYTES ? "rejected" : "waiting",
          reason: file.size > MAX_FILE_BYTES ? "Larger than 200 MB" : undefined,
          progress: 0,
        }));
      setItems((all) => [...queue, ...all]);
      await run(queue.filter((q) => q.state === "waiting"));
    } finally {
      setBusy(false);
    }
  }

  const counts = items.reduce<Record<ItemState, number>>(
    (acc, it) => ({ ...acc, [it.state]: acc[it.state] + 1 }),
    {
      waiting: 0,
      hashing: 0,
      uploading: 0,
      done: 0,
      duplicate: 0,
      rejected: 0,
      failed: 0,
    },
  );
  const finished = items.length > 0 && !busy;

  return (
    <div className="grid gap-5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDragging(false);
          await addFiles(await filesFromDrop(e.dataTransfer));
        }}
        className={cn(
          "bg-card relative flex flex-col items-center rounded-xl border-2 border-dashed px-6 text-center transition-colors",
          compact ? "py-10" : "py-14",
          dragging ? "border-brand-ink bg-accent" : "border-border",
        )}
      >
        <span className="bg-accent text-accent-foreground mb-4 grid size-12 place-items-center rounded-full">
          <UploadCloud className="size-6" />
        </span>
        <h2 className="font-medium">Drop recordings, folders or ZIP files</h2>
        <p className="text-muted-foreground prose-measure mt-1 text-sm">
          WAV, MP3, M4A, OGG, FLAC, AMR and more, up to 200 MB each. Recordings
          you&apos;ve already uploaded are skipped automatically.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
          >
            <UploadCloud /> Choose files
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => folderInput.current?.click()}
            disabled={busy}
          >
            <FolderOpen /> Choose folder
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={[
            "audio/*",
            ".zip",
            ...ACCEPTED_EXTENSIONS.map((e) => `.${e}`),
          ].join(",")}
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            await addFiles(files);
          }}
        />
        <input
          ref={folderInput}
          type="file"
          multiple
          hidden
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            await addFiles(files);
          }}
        />
      </div>

      {notice && (
        <p
          role="status"
          className="bg-review-soft text-review rounded-md px-3 py-2 text-sm"
        >
          {notice}
        </p>
      )}

      {items.length > 0 && (
        <section
          aria-label="Upload progress"
          className="bg-card rounded-xl border"
        >
          <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <p className="text-sm" aria-live="polite">
              {busy ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" /> Uploading{" "}
                  {counts.done} of{" "}
                  {items.length - counts.duplicate - counts.rejected}…
                </span>
              ) : (
                <>
                  <strong className="font-medium">
                    {counts.done} uploaded
                    {counts.done > 0 ? ". Next: preparation" : ""}
                  </strong>
                  {counts.duplicate > 0 && (
                    <span className="text-muted-foreground">
                      {" "}
                      · {counts.duplicate} already uploaded
                    </span>
                  )}
                  {counts.rejected + counts.failed > 0 && (
                    <span className="text-alert">
                      {" "}
                      · {counts.rejected + counts.failed} not uploaded
                    </span>
                  )}
                  {skipped > 0 && (
                    <span className="text-muted-foreground">
                      {" "}
                      · {skipped} non-audio {skipped === 1 ? "file" : "files"}{" "}
                      skipped
                    </span>
                  )}
                </>
              )}
            </p>
            {finished && (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setItems([]);
                    setSkipped(0);
                    setBatchIds([]);
                  }}
                >
                  <X /> Clear
                </Button>
                {counts.done > 0 ? (
                  <Button size="sm" asChild>
                    <Link
                      href={`/app/${orgSlug}/calls/upload?step=prepare${
                        batchIds.length === 1 ? `&batch=${batchIds[0]}` : ""
                      }`}
                    >
                      Go to preparation <ArrowRight />
                    </Link>
                  </Button>
                ) : (
                  counts.duplicate > 0 && (
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/app/${orgSlug}/calls`}>View calls</Link>
                    </Button>
                  )
                )}
              </div>
            )}
          </header>
          <ul className="max-h-[420px] divide-y overflow-y-auto">
            {items.map((it) => (
              <li
                key={it.key}
                className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm"
              >
                <span className="truncate" title={it.path}>
                  {it.path}
                </span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {formatBytes(it.file.size)}
                </span>
                <ItemStatus item={it} orgSlug={orgSlug} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ItemStatus({ item, orgSlug }: { item: Item; orgSlug: string }) {
  const base = "col-span-2 flex items-center gap-1.5 text-xs";
  switch (item.state) {
    case "waiting":
      return <span className={cn(base, "text-muted-foreground")}>Waiting</span>;
    case "hashing":
      return (
        <span className={cn(base, "text-muted-foreground")}>
          <Loader2 className="size-3 animate-spin" /> Checking for duplicates
        </span>
      );
    case "uploading":
      return (
        <span className={cn(base, "gap-3")}>
          <span
            className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full"
            role="progressbar"
            aria-valuenow={Math.round(item.progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Uploading ${item.path}`}
          >
            <span
              className="bg-brand-ink block h-full rounded-full transition-[width]"
              style={{ width: `${item.progress * 100}%` }}
            />
          </span>
          <span className="tabular-nums">
            {Math.round(item.progress * 100)}%
          </span>
        </span>
      );
    case "done":
      return (
        <span className={cn(base, "text-pass")}>
          <CheckCircle2 className="size-3.5" /> Uploaded
        </span>
      );
    case "duplicate":
      return (
        <span className={cn(base, "text-muted-foreground")}>
          <Copy className="size-3.5" /> Already uploaded,{" "}
          <Link
            className="text-brand-ink underline-offset-2 hover:underline"
            href={`/app/${orgSlug}/calls/${item.callId}`}
          >
            view call
          </Link>
        </span>
      );
    default:
      return (
        <span className={cn(base, "text-alert")}>
          <CircleAlert className="size-3.5" /> {item.reason ?? "Failed"}
        </span>
      );
  }
}
