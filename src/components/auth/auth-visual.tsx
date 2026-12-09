/**
 * Product visual for the auth split-screen. Illustrative UI only (no customer names,
 * quotes or statistics). Swap for a real UGC clip from `ugc_assets` once one is published.
 */
const LINES = [
  { who: "Agent", t: "00:04", text: "Habari, karibu Benki. Naitwa Neema, nikusaidie vipi leo?" },
  { who: "Caller", t: "00:09", text: "Nataka ku-check balance yangu, the app is not loading." },
  { who: "Agent", t: "00:15", text: "Sawa. Before we continue, can you confirm your date of birth?" },
  { who: "Caller", t: "00:21", text: "Ni 14 March, 1990." },
];

const CRITERIA = [
  { label: "Greeting & introduction", state: "pass" },
  { label: "Identity verification", state: "pass" },
  { label: "Recording-consent notice", state: "alert" },
  { label: "Empathy & ownership", state: "review" },
] as const;

const dot = { pass: "bg-pass", alert: "bg-alert", review: "bg-review" } as const;

export function AuthVisual() {
  return (
    <div className="absolute inset-0 flex flex-col justify-between p-12 xl:p-16">
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{ background: "radial-gradient(60% 50% at 70% 20%, rgba(59,91,255,.35), transparent 70%)" }}
      />
      <p className="relative font-serif text-[clamp(2rem,1.2rem+2vw,3.25rem)] leading-[1.05]">
        Every call heard. <em className="text-[#d8f679]">Every</em> score explained.
      </p>

      <div className="relative space-y-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur">
          <div className="mb-4 flex h-10 items-end gap-[3px]" aria-hidden="true">
            {Array.from({ length: 56 }, (_, i) => (
              <span
                key={i}
                className="w-1 rounded-full bg-white/30"
                style={{ height: `${Math.round(20 + Math.abs(Math.sin(i * 1.7) * 70))}%`, opacity: i < 22 ? 1 : 0.45 }}
              />
            ))}
          </div>
          <ul className="space-y-2.5 font-mono text-[13px] leading-snug">
            {LINES.map((l) => (
              <li key={l.t} className="grid grid-cols-[3rem_4rem_1fr] gap-2">
                <span className="text-white/40">{l.t}</span>
                <span className={l.who === "Agent" ? "text-[#d8f679]" : "text-[#fdb022]"}>{l.who}</span>
                <span className="text-white/85">{l.text}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {CRITERIA.map((c) => (
            <div key={c.label} className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm">
              <span className={`size-2 rounded-full ${dot[c.state]}`} />
              <span className="text-white/85">{c.label}</span>
            </div>
          ))}
        </div>

        <div className="border-alert/40 bg-alert/10 flex items-center justify-between rounded-lg border px-4 py-3 text-sm">
          <span>Compliance alert · consent notice missing</span>
          <span className="font-mono text-white/60">00:00–00:30</span>
        </div>
      </div>
      <p className="relative text-xs text-white/40">Illustrative interface. Sample dialogue, not a real customer.</p>
    </div>
  );
}
