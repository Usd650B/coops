"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * Small single-series charts in the app's series colour: a score trend line and a
 * call-volume column chart. Both share the same buckets, have a hover/keyboard tooltip
 * and a table view, and never put two scales on one axis.
 */

/** How long each point of a chart covers. */
export type Bucket = "day" | "week" | "month";

export type TrendPoint = {
  /** Bucket start, YYYY-MM-DD. */
  date: string;
  value: number | null;
  calls: number;
};

const H = 200;
const PAD = { top: 16, right: 44, bottom: 26, left: 36 };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  // Unknown until measured: drawing at a guessed width would stretch the layout around it.
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setWidth(Math.max(240, Math.floor(e!.contentRect.width))),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function dayLabel(date: string, bucket: Bucket, long = false) {
  const d = new Date(`${date}T00:00:00Z`);
  if (bucket === "month")
    return d.toLocaleDateString("en-GB", {
      month: long ? "long" : "short",
      year: "numeric",
      timeZone: "UTC",
    });
  const s = d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    ...(long ? { weekday: bucket === "day" ? "short" : undefined } : {}),
  });
  return bucket === "week" && long ? `Week of ${s}` : s;
}

/**
 * Evenly spaced tick indexes, always including the last: up to five, fewer on a narrow chart so
 * date labels keep about 64px each. A regular tick too close to the last one is dropped.
 */
function ticks(n: number, innerWidth: number) {
  const max = Math.max(2, Math.min(5, Math.floor(innerWidth / 64)));
  if (n <= max) return [...Array(n).keys()];
  const step = Math.ceil((n - 1) / (max - 1));
  const out: number[] = [];
  for (let i = 0; i < n; i += step) out.push(i);
  if (out[out.length - 1] !== n - 1) {
    if (n - 1 - out[out.length - 1]! < step * 0.75) out.pop();
    out.push(n - 1);
  }
  return out;
}

function niceMax(v: number) {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
}

function Tooltip({
  x,
  width,
  children,
}: {
  x: number;
  width: number;
  children: React.ReactNode;
}) {
  const left = Math.min(Math.max(x, 70), width - 70);
  return (
    <div
      role="status"
      className="bg-popover text-popover-foreground pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-md border px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md"
      style={{ left }}
    >
      {children}
    </div>
  );
}

function useHover(n: number) {
  const [i, setI] = useState<number | null>(null);
  const onKey = (e: React.KeyboardEvent) => {
    if (!n) return;
    if (e.key === "ArrowRight") setI((v) => Math.min(n - 1, (v ?? -1) + 1));
    else if (e.key === "ArrowLeft") setI((v) => Math.max(0, (v ?? n) - 1));
    else if (e.key === "Escape") setI(null);
    else return;
    e.preventDefault();
  };
  return { i, setI, onKey };
}

export function ScoreTrendChart({
  points,
  bucket,
  threshold,
  label,
  measure = "score",
  hrefs,
  empty,
}: {
  points: TrendPoint[];
  /** Shown over the empty axes when no bucket has a value. */
  empty?: string;
  bucket: Bucket;
  /** Pass mark, drawn as a reference line. */
  threshold?: number | null;
  label: string;
  /** What the line measures, for the tooltip: the average score or the compliance rate. */
  measure?: "score" | "compliance";
  /** Per point, the page listing its calls: a click (or Enter) on the point opens it. */
  hrefs?: (string | null)[];
}) {
  const router = useRouter();
  const [ref, measured] = useWidth<HTMLDivElement>();
  const width = measured ?? 0;
  const { i, setI, onKey } = useHover(points.length);
  const target = i != null ? (hrefs?.[i] ?? null) : null;
  const gid = useId();
  const n = points.length;
  const iw = width - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const x = (k: number) => PAD.left + (n <= 1 ? iw / 2 : (k / (n - 1)) * iw);
  const y = (v: number) => PAD.top + ih - (v / 100) * ih;

  // Line segments, broken where a bucket has no scored calls.
  const segments: { k: number; v: number }[][] = [];
  let cur: { k: number; v: number }[] = [];
  points.forEach((p, k) => {
    if (p.value == null) {
      if (cur.length) segments.push(cur);
      cur = [];
    } else cur.push({ k, v: p.value });
  });
  if (cur.length) segments.push(cur);
  const lastIdx = points.findLastIndex((p) => p.value != null);
  const last = lastIdx >= 0 ? points[lastIdx]! : null;
  const hovered = i != null ? points[i] : null;
  // "Pass" sits at the right edge and the latest value's label beside its point: when that point
  // is near enough the edge for the two to meet (a label is up to ~30px wide), keep them 12px apart.
  let passY = threshold != null ? y(threshold) : 0;
  if (threshold != null && last && PAD.left + iw - x(lastIdx) < 34) {
    const valueY = y(last.value!);
    if (Math.abs(valueY - passY) < 12) {
      const above = valueY - 12;
      const below = valueY + 12;
      passY =
        valueY >= passY
          ? above >= PAD.top - 4
            ? above
            : below
          : below <= PAD.top + ih + 4
            ? below
            : above;
    }
  }

  return (
    <div ref={ref} className="relative w-full min-w-0" style={{ height: H }}>
      {measured != null && (
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={label}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" && target) {
              e.preventDefault();
              router.push(target);
            } else onKey(e);
          }}
          onClick={() => {
            if (target) router.push(target);
          }}
          onBlur={() => setI(null)}
          onMouseLeave={() => setI(null)}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const px = e.clientX - r.left - PAD.left;
            setI(
              n <= 1
                ? 0
                : Math.round(Math.min(Math.max(px / iw, 0), 1) * (n - 1)),
            );
          }}
          className={cn(
            "focus-visible:ring-ring block rounded-md outline-none focus-visible:ring-2",
            target && "cursor-pointer",
          )}
        >
          {[0, 25, 50, 75, 100].map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={PAD.left + iw}
                y1={y(t)}
                y2={y(t)}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted-foreground text-xs"
              >
                {t}%
              </text>
            </g>
          ))}
          {threshold != null && (
            <g>
              <line
                x1={PAD.left}
                x2={PAD.left + iw}
                y1={y(threshold)}
                y2={y(threshold)}
                className="stroke-muted-foreground"
                strokeWidth={1}
                strokeOpacity={0.6}
              />
              <text
                x={PAD.left + iw + 6}
                y={passY}
                dy="0.32em"
                className="fill-muted-foreground text-xs"
              >
                Pass
              </text>
            </g>
          )}
          {ticks(n, iw).map((k) => (
            <text
              key={k}
              x={x(k)}
              y={H - 6}
              textAnchor={
                k === 0 && n > 1
                  ? "start"
                  : k === n - 1 && n > 1
                    ? "end"
                    : "middle"
              }
              className="fill-muted-foreground text-xs"
            >
              {dayLabel(points[k]!.date, bucket)}
            </text>
          ))}
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--series)" stopOpacity={0.14} />
              <stop offset="1" stopColor="var(--series)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          {segments.map((seg, s) =>
            seg.length > 1 ? (
              <g key={s}>
                <path
                  d={`M${seg.map((p) => `${x(p.k)},${y(p.v)}`).join("L")}L${x(seg.at(-1)!.k)},${y(0)}L${x(seg[0]!.k)},${y(0)}Z`}
                  fill={`url(#${gid})`}
                />
                <path
                  d={`M${seg.map((p) => `${x(p.k)},${y(p.v)}`).join("L")}`}
                  fill="none"
                  stroke="var(--series)"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
            ) : (
              <circle
                key={s}
                cx={x(seg[0]!.k)}
                cy={y(seg[0]!.v)}
                r={4}
                fill="var(--series)"
                stroke="var(--card)"
                strokeWidth={2}
              />
            ),
          )}
          {last && i == null && (
            <g>
              <circle
                cx={x(lastIdx)}
                cy={y(last.value!)}
                r={4.5}
                fill="var(--series)"
                stroke="var(--card)"
                strokeWidth={2}
              />
              <text
                x={x(lastIdx) + 8}
                y={y(last.value!)}
                dy="0.32em"
                className="fill-foreground text-xs font-medium"
              >
                {Math.round(last.value!)}%
              </text>
            </g>
          )}
          {hovered && i != null && (
            <g>
              <line
                x1={x(i)}
                x2={x(i)}
                y1={PAD.top}
                y2={PAD.top + ih}
                className="stroke-muted-foreground"
                strokeWidth={1}
              />
              {hovered.value != null && (
                <circle
                  cx={x(i)}
                  cy={y(hovered.value)}
                  r={5}
                  fill="var(--series)"
                  stroke="var(--card)"
                  strokeWidth={2}
                />
              )}
            </g>
          )}
        </svg>
      )}
      {empty && !last && (
        <p className="text-muted-foreground pointer-events-none absolute inset-x-0 top-[40%] text-center text-sm">
          {empty}
        </p>
      )}
      {hovered && i != null && (
        <Tooltip x={x(i)} width={width}>
          <p className="text-muted-foreground">
            {dayLabel(hovered.date, bucket, true)}
          </p>
          <p className="font-medium">
            {hovered.value == null
              ? measure === "score"
                ? "No scored calls"
                : "No calls checked"
              : measure === "score"
                ? `Average ${Math.round(hovered.value)}%`
                : `${Math.round(hovered.value)}% compliant`}
          </p>
          {hovered.calls > 0 && (
            <p className="text-muted-foreground">
              {hovered.calls} call{hovered.calls === 1 ? "" : "s"}
              {measure === "compliance" ? " checked" : ""}
            </p>
          )}
          {target && (
            <p className="text-brand-ink mt-0.5">
              Click or press Enter to open these calls
            </p>
          )}
        </Tooltip>
      )}
    </div>
  );
}

export function VolumeChart({
  points,
  bucket,
  label,
  height = 120,
  empty,
}: {
  points: TrendPoint[];
  bucket: Bucket;
  label: string;
  height?: number;
  /** Shown over the empty axes when every bucket is zero. */
  empty?: string;
}) {
  const [ref, measured] = useWidth<HTMLDivElement>();
  const width = measured ?? 0;
  const { i, setI, onKey } = useHover(points.length);
  const h = height;
  const pad = { top: 18, right: 8, bottom: 22, left: 36 };
  const none = points.every((p) => !p.calls);
  const n = points.length;
  const iw = width - pad.left - pad.right;
  const ih = h - pad.top - pad.bottom;
  const max = niceMax(Math.max(1, ...points.map((p) => p.calls)));
  const band = iw / Math.max(1, n);
  const bw = Math.max(2, Math.min(28, band * 0.62));
  const cx = (k: number) => pad.left + band * k + band / 2;
  const y = (v: number) => pad.top + ih - (v / max) * ih;
  const peak = points.reduce(
    (b, p, k) => (p.calls > (points[b]?.calls ?? -1) ? k : b),
    0,
  );
  const hovered = i != null ? points[i] : null;

  return (
    <div ref={ref} className="relative w-full min-w-0" style={{ height: h }}>
      {measured != null && (
        <svg
          width={width}
          height={h}
          role="img"
          aria-label={label}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setI(null)}
          onMouseLeave={() => setI(null)}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const k = Math.floor((e.clientX - r.left - pad.left) / band);
            setI(k >= 0 && k < n ? k : null);
          }}
          className="focus-visible:ring-ring block rounded-md outline-none focus-visible:ring-2"
        >
          {[0, max].map((t) => (
            <g key={t}>
              <line
                x1={pad.left}
                x2={pad.left + iw}
                y1={y(t)}
                y2={y(t)}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={pad.left - 8}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted-foreground text-xs"
              >
                {t.toLocaleString("en")}
              </text>
            </g>
          ))}
          {points.map((p, k) => {
            if (!p.calls) return null;
            const top = y(p.calls);
            const hgt = Math.max(1, y(0) - top);
            const r = Math.min(4, hgt, bw / 2);
            const x0 = cx(k) - bw / 2;
            return (
              <path
                key={p.date}
                d={`M${x0},${y(0)}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + bw - r}Q${x0 + bw},${top} ${x0 + bw},${top + r}V${y(0)}Z`}
                fill="var(--series)"
                fillOpacity={i == null || i === k ? 1 : 0.45}
              />
            );
          })}
          {i == null && points[peak]?.calls ? (
            <text
              x={cx(peak)}
              y={y(points[peak]!.calls) - 5}
              textAnchor="middle"
              className="fill-foreground text-xs font-medium"
            >
              {points[peak]!.calls}
            </text>
          ) : null}
          {ticks(n, iw).map((k) => (
            <text
              key={k}
              x={cx(k)}
              y={h - 6}
              textAnchor="middle"
              className="fill-muted-foreground text-xs"
            >
              {dayLabel(points[k]!.date, bucket)}
            </text>
          ))}
        </svg>
      )}
      {none && empty && (
        <p className="text-muted-foreground pointer-events-none absolute inset-x-0 top-[38%] text-center text-sm">
          {empty}
        </p>
      )}
      {hovered && i != null && (
        <Tooltip x={cx(i)} width={width}>
          <p className="text-muted-foreground">
            {dayLabel(hovered.date, bucket, true)}
          </p>
          <p className="font-medium">
            {hovered.calls} scored call{hovered.calls === 1 ? "" : "s"}
          </p>
        </Tooltip>
      )}
    </div>
  );
}

/** A horizontal meter for a 0–100 share, with the value printed at its end. */
export function ShareBar({
  value,
  className,
  tone = "series",
}: {
  value: number | null;
  className?: string;
  /** series for neutral shares, review for shortfalls worth a look, alert for failures. */
  tone?: "series" | "review" | "alert";
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
        {value != null && value > 0 && (
          <div
            className={cn(
              "h-full rounded-full",
              tone === "alert"
                ? "bg-alert"
                : tone === "review"
                  ? "bg-review"
                  : "bg-series",
            )}
            style={{ width: `${Math.min(100, value)}%` }}
          />
        )}
      </div>
      <span className="w-11 text-right text-xs tabular-nums">
        {value == null ? "—" : `${Math.round(value)}%`}
      </span>
    </div>
  );
}
