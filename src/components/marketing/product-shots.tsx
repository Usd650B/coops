/* Product stills rendered by next/og (Satori): flex layout only, every multi-child div is display:flex. */
import { svgDataUrl, symbolSvgString, wordmarkSvgString } from "@/components/brand/logo-geometry";
import type { ReactNode } from "react";

export const SHOT_SIZE = { width: 1200, height: 750 };
export const SHOTS = ["review", "dashboard", "scorecard", "coaching"] as const;
export type ShotKey = (typeof SHOTS)[number];

const C = {
  ink: "#0B0F1A",
  paper: "#F7F5F0",
  card: "#FFFFFF",
  line: "#E7E4DC",
  muted: "#6B7080",
  brand: "#D8F679",
  brandInk: "#4B5E0B",
  brandSoft: "#F1FBD2",
  pass: "#067647",
  passSoft: "#E3F5EC",
  alert: "#B42318",
  alertSoft: "#FDECEB",
  review: "#B54708",
  reviewSoft: "#FDF3E2",
};

/** Tiny SVG used as next/image blurDataURL for each still (matches its overall tones). */
export function shotBlurDataUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 10"><rect width="16" height="10" fill="${C.paper}"/><rect x="0" y="0" width="3" height="10" fill="${C.ink}"/><rect x="4" y="1.5" width="11" height="7.5" rx="0.6" fill="${C.card}"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

const SHOT_SYMBOL = svgDataUrl(symbolSvgString({ bg: C.brand, c1: C.ink, c2: C.ink }));
const SHOT_WORDMARK = svgDataUrl(wordmarkSvgString({ fg: "#FFFFFF", o2: C.brand }));

function Frame({ active, title, children }: { active: string; title: string; children: ReactNode }) {
  const nav = ["Calls", "Scorecards", "Coaching", "Insights", "Exports"];
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", background: C.paper, color: C.ink, fontSize: 18 }}>
      <div style={{ display: "flex", flexDirection: "column", width: 210, background: C.ink, color: "#fff", padding: "28px 18px", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 22, fontWeight: 700, marginBottom: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders <img> only */}
          <img src={SHOT_SYMBOL} width={30} height={30} alt="" />
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders <img> only */}
          <img src={SHOT_WORDMARK} width={58} height={22} alt="Coops" style={{ marginTop: 4 }} />
        </div>
        {nav.map((n) => (
          <div
            key={n}
            style={{
              display: "flex",
              padding: "9px 12px",
              borderRadius: 8,
              fontSize: 17,
              background: n === active ? "rgba(255,255,255,.12)" : "transparent",
              color: n === active ? "#fff" : "rgba(255,255,255,.6)",
            }}
          >
            {n}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "26px 32px", gap: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 700 }}>{title}</div>
          <div style={{ display: "flex", fontSize: 14, color: C.muted, border: `1px solid ${C.line}`, borderRadius: 999, padding: "6px 12px" }}>
            Sample data
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

function Card({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", background: C.card, border: `1px solid ${C.line}`, borderRadius: 16, padding: 20, ...style }}>
      {children}
    </div>
  );
}

function Mark({ state }: { state: "pass" | "fail" | "review" }) {
  const map = { pass: [C.pass, C.passSoft, "Pass"], fail: [C.alert, C.alertSoft, "Fail"], review: [C.review, C.reviewSoft, "Review"] } as const;
  const [fg, bg, label] = map[state];
  return <div style={{ display: "flex", color: fg, background: bg, borderRadius: 999, padding: "4px 12px", fontSize: 15, fontWeight: 600 }}>{label}</div>;
}

function Review() {
  const lines = [
    ["00:02", "Agent", "Habari, karibu. Naitwa Neema — nikusaidie vipi leo?"],
    ["00:07", "Caller", "Nataka ku-transfer pesa to my brother, lakini app inakataa."],
    ["00:14", "Agent", "Pole sana. Before we continue, please confirm your date of birth."],
    ["00:19", "Caller", "Ni tarehe kumi na nne, March, 1990."],
    ["00:26", "Agent", "Asante. Note there is a transfer fee of 1,500 shillings."],
  ];
  const crit: Array<[string, "pass" | "fail" | "review", string]> = [
    ["Greeting & name", "pass", "00:02"],
    ["Identity verified (DOB)", "pass", "00:14"],
    ["Recording-consent notice", "fail", "—"],
    ["Fee disclosed before transfer", "pass", "00:26"],
    ["Empathy & ownership", "review", "00:14"],
  ];
  return (
    <Frame active="Calls" title="CALL-4821 · Retail banking">
      <div style={{ display: "flex", gap: 18, flex: 1 }}>
        <Card style={{ flex: 1.3, gap: 12 }}>
          <div style={{ display: "flex", gap: 3, height: 44, alignItems: "center", marginBottom: 6 }}>
            {Array.from({ length: 58 }, (_, i) => (
              <div key={i} style={{ display: "flex", flex: 1, borderRadius: 4, height: `${Math.round(25 + Math.abs(Math.sin(i * 0.9) * 50 + Math.sin(i * 2.3) * 20))}%`, background: i < 34 ? C.brandInk : "#D7D9E0" }} />
            ))}
          </div>
          {lines.map(([t, who, text]) => (
            <div key={t} style={{ display: "flex", gap: 14, fontSize: 16, fontFamily: "monospace", lineHeight: 1.35 }}>
              <div style={{ display: "flex", color: C.muted, width: 58 }}>{t}</div>
              <div style={{ display: "flex", color: who === "Agent" ? C.brandInk : C.review, width: 66 }}>{who}</div>
              <div style={{ display: "flex", flex: 1 }}>{text}</div>
            </div>
          ))}
        </Card>
        <Card style={{ flex: 1, gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <div style={{ display: "flex", fontSize: 18, fontWeight: 600 }}>Retail QA v7</div>
            <div style={{ display: "flex", color: C.alert, fontSize: 36, fontWeight: 700 }}>0/100</div>
          </div>
          <div style={{ display: "flex", background: C.alertSoft, color: C.alert, borderRadius: 10, padding: "10px 12px", fontSize: 15 }}>
            Auto-zero: recording notice missing (00:00–00:30)
          </div>
          {crit.map(([label, state, t]) => (
            <div key={label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: `1px solid ${C.line}`, paddingTop: 10 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <div style={{ display: "flex", fontSize: 16 }}>{label}</div>
                <div style={{ display: "flex", fontSize: 13, color: C.muted, fontFamily: "monospace" }}>{t}</div>
              </div>
              <Mark state={state} />
            </div>
          ))}
        </Card>
      </div>
    </Frame>
  );
}

function Dashboard() {
  const kpis: Array<[string, string, string]> = [
    ["Calls scored", "4,812", "this month"],
    ["Average score", "81", "out of 100"],
    ["Auto-zeros", "37", "need follow-up"],
    ["In review", "52", "disputes open"],
  ];
  const weeks = [68, 71, 70, 74, 77, 79, 81, 83];
  const agents: Array<[string, number]> = [
    ["Neema", 88],
    ["Juma", 84],
    ["Amina", 79],
    ["Baraka", 71],
  ];
  return (
    <Frame active="Insights" title="Team overview · November">
      <div style={{ display: "flex", gap: 14 }}>
        {kpis.map(([k, v, s]) => (
          <Card key={k} style={{ flex: 1, gap: 4 }}>
            <div style={{ display: "flex", fontSize: 15, color: C.muted }}>{k}</div>
            <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: k === "Auto-zeros" ? C.alert : C.ink }}>{v}</div>
            <div style={{ display: "flex", fontSize: 14, color: C.muted }}>{s}</div>
          </Card>
        ))}
      </div>
      <div style={{ display: "flex", gap: 14, flex: 1 }}>
        <Card style={{ flex: 1.6, gap: 10 }}>
          <div style={{ display: "flex", fontSize: 17, fontWeight: 600 }}>Average QA score by week</div>
          <div style={{ display: "flex", flex: 1, alignItems: "flex-end", gap: 14, paddingTop: 10 }}>
            {weeks.map((w, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1, gap: 6, height: "100%", justifyContent: "flex-end" }}>
                <div style={{ display: "flex", fontSize: 13, color: C.muted }}>{w}</div>
                <div style={{ display: "flex", width: "100%", height: `${(w - 50) * 9}px`, borderRadius: 8, background: i === weeks.length - 1 ? C.brandInk : C.brand }} />
              </div>
            ))}
          </div>
        </Card>
        <Card style={{ flex: 1, gap: 12 }}>
          <div style={{ display: "flex", fontSize: 17, fontWeight: 600 }}>Agents</div>
          {agents.map(([n, v]) => (
            <div key={n} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15 }}>
                <div style={{ display: "flex" }}>{n}</div>
                <div style={{ display: "flex", fontFamily: "monospace" }}>{v}</div>
              </div>
              <div style={{ display: "flex", height: 8, borderRadius: 8, background: "#EEECE6" }}>
                <div style={{ display: "flex", width: `${v}%`, borderRadius: 8, background: v < 75 ? C.review : C.pass }} />
              </div>
            </div>
          ))}
        </Card>
      </div>
    </Frame>
  );
}

function Scorecard() {
  const sections: Array<[string, string, Array<[string, string]>]> = [
    ["Opening", "10%", [["Greeting & agent name", "Yes / No"], ["Recording-consent notice", "Auto-zero"]]],
    ["Verification", "25%", [["Identity verified (2 factors)", "Knockout"], ["PIN never requested", "Auto-zero"]]],
    ["Resolution", "40%", [["Fee disclosed before transfer", "Yes / No / N/A"], ["Correct process followed", "0–5 scale"]]],
    ["Soft skills", "25%", [["Empathy & ownership", "0–5 scale"], ["Language matched to caller", "Yes / No"]]],
  ];
  return (
    <Frame active="Scorecards" title="Retail QA v7 · from QA_Form_v7.xlsx">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
        {sections.map(([name, w, items]) => (
          <Card key={name} style={{ width: 448, gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <div style={{ display: "flex", fontSize: 18, fontWeight: 600 }}>{name}</div>
              <div style={{ display: "flex", fontSize: 15, color: C.brandInk, background: C.brandSoft, borderRadius: 999, padding: "3px 10px" }}>{w}</div>
            </div>
            {items.map(([label, kind]) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `1px solid ${C.line}`, paddingTop: 10, fontSize: 15 }}>
                <div style={{ display: "flex" }}>{label}</div>
                <div
                  style={{
                    display: "flex",
                    fontSize: 13,
                    borderRadius: 8,
                    padding: "3px 9px",
                    fontFamily: "monospace",
                    color: kind === "Auto-zero" || kind === "Knockout" ? C.alert : C.muted,
                    background: kind === "Auto-zero" || kind === "Knockout" ? C.alertSoft : "#F1EFEA",
                  }}
                >
                  {kind}
                </div>
              </div>
            ))}
          </Card>
        ))}
      </div>
      <Card style={{ flexDirection: "row", gap: 28, alignItems: "center" }}>
        {(
          [
            ["8 / 8", "lines confirmed"],
            ["80", "pass mark"],
            ["3", "auto-zero rules"],
            ["1", "knockout"],
          ] as Array<[string, string]>
        ).map(([v, l]) => (
          <div key={l} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700 }}>{v}</div>
            <div style={{ display: "flex", fontSize: 14, color: C.muted }}>{l}</div>
          </div>
        ))}
        <div style={{ display: "flex", marginLeft: "auto", background: C.ink, color: "#fff", borderRadius: 10, padding: "12px 18px", fontSize: 16 }}>
          Publish scorecard
        </div>
      </Card>
      <Card style={{ gap: 10, flex: 1 }}>
        <div style={{ display: "flex", fontSize: 17, fontWeight: 600 }}>Test on a scored call</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, borderTop: `1px solid ${C.line}`, paddingTop: 10 }}>
          <div style={{ display: "flex" }}>CALL-4821 · Retail banking · 02:41</div>
          <div style={{ display: "flex", color: C.alert }}>0 / 100 · auto-zero</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, borderTop: `1px solid ${C.line}`, paddingTop: 10 }}>
          <div style={{ display: "flex" }}>CALL-4790 · Card services · 04:12</div>
          <div style={{ display: "flex", color: C.pass }}>88 / 100</div>
        </div>
      </Card>
    </Frame>
  );
}

function Coaching() {
  return (
    <Frame active="Coaching" title="Coaching · Neema">
      <div style={{ display: "flex", gap: 14, flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, flex: 1.3 }}>
          <Card style={{ gap: 8 }}>
            <div style={{ display: "flex", fontSize: 14, color: C.alert, fontFamily: "monospace" }}>CALL-4821 · 00:00–00:30 · Auto-zero</div>
            <div style={{ display: "flex", fontSize: 19 }}>“Habari, karibu. Naitwa Neema — nikusaidie vipi leo?”</div>
            <div style={{ display: "flex", fontSize: 15, color: C.muted }}>The recording-consent notice was not read before the caller shared personal details.</div>
          </Card>
          <Card style={{ gap: 8, background: C.brandSoft, border: `1px solid #DDEFA3` }}>
            <div style={{ display: "flex", fontSize: 16, fontWeight: 600, color: C.brandInk }}>Goal for this week</div>
            <div style={{ display: "flex", fontSize: 18 }}>Read the notice in the first 15 seconds, in the caller’s language.</div>
            <div style={{ display: "flex", fontSize: 16, fontFamily: "monospace", color: C.muted }}>“Simu hii inarekodiwa kwa ajili ya ubora wa huduma.”</div>
          </Card>
        </div>
        <Card style={{ flex: 1, gap: 12 }}>
          <div style={{ display: "flex", fontSize: 17, fontWeight: 600 }}>Last 30 days</div>
          {(
            [
              ["Recording notice", 64, C.alert],
              ["Identity verified", 96, C.pass],
              ["Fee disclosed", 91, C.pass],
              ["Empathy", 78, C.review],
            ] as Array<[string, number, string]>
          ).map(([l, v, col]) => (
            <div key={l} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15 }}>
                <div style={{ display: "flex" }}>{l}</div>
                <div style={{ display: "flex", fontFamily: "monospace" }}>{v}%</div>
              </div>
              <div style={{ display: "flex", height: 8, borderRadius: 8, background: "#EEECE6" }}>
                <div style={{ display: "flex", width: `${v}%`, borderRadius: 8, background: col }} />
              </div>
            </div>
          ))}
          <div style={{ display: "flex", marginTop: "auto", fontSize: 15, color: C.pass, background: C.passSoft, borderRadius: 10, padding: "10px 12px" }}>
            Acknowledged by agent · huddle Thursday
          </div>
        </Card>
      </div>
    </Frame>
  );
}

export function renderShot(key: ShotKey) {
  return { review: <Review />, dashboard: <Dashboard />, scorecard: <Scorecard />, coaching: <Coaching /> }[key];
}
