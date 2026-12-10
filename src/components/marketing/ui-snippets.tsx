/**
 * Small, static product-UI fragments used in "How it works" and the feature bento.
 * Illustrative sample content only (no real customers, people or results).
 */
import { AlertTriangle, Check, FileSpreadsheet, FileText, Languages, Scale, UploadCloud, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function Pill({ tone, children }: { tone: "pass" | "alert" | "review" | "muted"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px]",
        tone === "pass" && "bg-pass-soft text-pass",
        tone === "alert" && "bg-alert-soft text-alert",
        tone === "review" && "bg-review-soft text-review",
        tone === "muted" && "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

export function UploadSnippet() {
  const files = [
    { name: "2026-12-08_ext214_neema.wav", pct: 100, status: "Scored" },
    { name: "2026-12-08_ext219_juma.mp3", pct: 100, status: "Grading" },
    { name: "2026-12-08_ext231_rehema.m4a", pct: 64, status: "Transcribing" },
    { name: "2026-12-08_ext214_neema (1).wav", pct: 0, status: "Duplicate" },
  ];
  return (
    <div className="grid gap-3">
      <div className="border-muted-foreground/30 text-muted-foreground flex items-center gap-3 rounded-xl border-2 border-dashed p-4 text-sm">
        <UploadCloud className="size-5" aria-hidden="true" /> calls_dec08.zip · 214 files
      </div>
      {files.map((f) => (
        <div key={f.name} className="grid min-w-0 gap-1.5">
          <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate font-mono">{f.name}</span>
            <Pill tone={f.status === "Scored" ? "pass" : f.status === "Duplicate" ? "muted" : "review"}>{f.status}</Pill>
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full">
            <div className={cn("h-full rounded-full", f.status === "Duplicate" ? "bg-muted-foreground/30" : "bg-brand-ink")} style={{ width: `${f.pct}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TranscriptSnippet() {
  const segs = [
    { who: "A", lang: "sw", t: "00:41", text: "Sawa, nimeona muamala wako wa jana." },
    { who: "C", lang: "en", t: "00:44", text: "But the money haikufika kwa mpokeaji." },
    { who: "A", lang: "en", t: "00:49", text: "I'll raise a reversal — reference ni TX-58201." },
  ];
  return (
    <div className="grid gap-2.5 font-mono text-[12px]">
      <div className="text-muted-foreground flex items-center gap-2 text-[11px]">
        <Languages className="size-3.5" aria-hidden="true" /> Stereo · 2 speakers · sw 54% / en 46%
      </div>
      {segs.map((s) => (
        <div key={s.t} className="grid grid-cols-[2.75rem_1.25rem_1fr_auto] items-start gap-2">
          <span className="text-muted-foreground">{s.t}</span>
          <span className={s.who === "A" ? "text-brand-ink" : "text-review"}>{s.who}</span>
          <span>{s.text}</span>
          <Pill tone="muted">{s.lang}</Pill>
        </div>
      ))}
    </div>
  );
}

export function ScoreSnippet() {
  const rows = [
    { label: "Identity verified", score: "5/5", tone: "pass" as const },
    { label: "Reversal process explained", score: "8/10", tone: "pass" as const },
    { label: "Reference number given", score: "5/5", tone: "pass" as const },
    { label: "PIN never requested", score: "KO", tone: "alert" as const },
  ];
  return (
    <div className="grid gap-2">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
          <span className="flex items-center gap-2">
            {r.tone === "pass" ? <Check className="text-pass size-4" aria-hidden="true" /> : <X className="text-alert size-4" aria-hidden="true" />}
            {r.label}
          </span>
          <span className={cn("font-mono text-xs", r.tone === "alert" && "text-alert font-semibold")}>{r.score}</span>
        </div>
      ))}
      <div className="border-alert/30 bg-alert-soft text-alert flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        Auto-zero · agent asked for PIN at <span className="font-mono">01:12</span>
      </div>
    </div>
  );
}

export function ImportSnippet() {
  return (
    <div className="grid gap-2 text-xs">
      <div className="flex items-center gap-2">
        <FileSpreadsheet className="text-pass size-4" aria-hidden="true" />
        <span className="font-mono">QA_Form_v7.xlsx</span>
        <span className="text-muted-foreground">→</span>
        <Pill tone="pass">4 sections · 18 criteria</Pill>
      </div>
      {[
        ["Opening", "10%", "Yes / No / N/A"],
        ["Verification", "25%", "Knockout"],
        ["Resolution", "40%", "0–5 scale"],
      ].map(([s, w, t]) => (
        <div key={s} className="bg-background grid grid-cols-[1fr_auto_auto] items-center gap-3 rounded-md border px-2.5 py-1.5">
          <span>{s}</span>
          <span className="text-muted-foreground font-mono">{w}</span>
          <Pill tone={t === "Knockout" ? "alert" : "muted"}>{t}</Pill>
        </div>
      ))}
    </div>
  );
}

export function EvidenceSnippet() {
  return (
    <div className="grid gap-2 text-sm">
      <p className="text-muted-foreground text-xs">Fee disclosed before transfer · 0/5</p>
      <blockquote className="border-alert bg-background rounded-md border-l-2 px-3 py-2 font-mono text-xs">
        “Nimeshatuma, utaona SMS sasa hivi.”
      </blockquote>
      <div className="flex flex-wrap gap-1.5">
        <Pill tone="alert">▶ 02:14.6</Pill>
        <Pill tone="muted">confidence 0.91</Pill>
      </div>
    </div>
  );
}

export function CalibrationSnippet() {
  const rows = [
    ["Greeting", 96],
    ["Verification", 92],
    ["Empathy", 71],
  ] as const;
  return (
    <div className="grid gap-2.5 text-xs">
      <p className="text-muted-foreground flex items-center gap-1.5">
        <Scale className="size-3.5" aria-hidden="true" /> AI ↔ QA lead agreement, per criterion (example layout)
      </p>
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[5.5rem_1fr] items-center gap-2">
          <span>{k}</span>
          <div className="bg-muted h-1.5 rounded-full" aria-hidden="true">
            <div className={cn("h-full rounded-full", v > 85 ? "bg-pass" : "bg-review")} style={{ width: `${v}%` }} />
          </div>
        </div>
      ))}
      <div className="bg-background flex items-center justify-between rounded-md border px-2.5 py-1.5">
        <span>Dispute · “Empathy”</span>
        <Pill tone="review">Awaiting supervisor</Pill>
      </div>
    </div>
  );
}

export function CoachingSnippet() {
  return (
    <div className="grid gap-2 text-xs">
      <p className="font-medium">Huddle brief · Tue 08:00</p>
      <ul className="grid gap-1.5">
        <li className="flex gap-2">
          <Pill tone="alert">3</Pill> consent notices missed on night shift
        </li>
        <li className="flex gap-2">
          <Pill tone="pass">★</Pill> best call: reversal resolved first contact
        </li>
        <li className="flex gap-2">
          <Pill tone="review">Focus</Pill> read back reference numbers
        </li>
      </ul>
    </div>
  );
}

export function InsightsSnippet() {
  const topics = [
    ["Failed transfers", 34],
    ["PIN reset", 22],
    ["Bundle balance", 18],
    ["Agent network", 11],
  ] as const;
  return (
    <div className="grid gap-1.5 text-xs">
      {topics.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[7rem_1fr] items-center gap-2">
          <span className="truncate">{k}</span>
          <div className="bg-brand-ink/80 h-3 rounded-sm" style={{ width: `${v * 2.4}%` }} />
        </div>
      ))}
      <p className="text-muted-foreground mt-1">Sample topic clusters</p>
    </div>
  );
}

export function ExportsSnippet() {
  return (
    <div className="flex flex-wrap gap-2 text-xs">
      <span className="bg-background inline-flex items-center gap-1.5 rounded-md border px-2.5 py-2">
        <FileText className="text-alert size-4" aria-hidden="true" /> Coaching_brief_Neema.pdf
      </span>
      <span className="bg-background inline-flex items-center gap-1.5 rounded-md border px-2.5 py-2">
        <FileSpreadsheet className="text-pass size-4" aria-hidden="true" /> Audit_Dec_2026.xlsx
      </span>
    </div>
  );
}

export function LanguageSnippet() {
  return (
    <p className="font-mono text-xs leading-relaxed">
      <span className="bg-accent text-accent-foreground rounded px-1">sw</span> Nimekutumia token ya{" "}
      <span className="bg-review-soft text-review rounded px-1">LUKU</span>,{" "}
      <span className="bg-accent text-accent-foreground rounded px-1">en</span> please check your SMS.{" "}
      <span className="bg-accent text-accent-foreground rounded px-1">sheng</span> Poa, nimeipata.
    </p>
  );
}
