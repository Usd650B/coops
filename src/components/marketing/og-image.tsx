import { ImageResponse } from "next/og";
import { marketingDict } from "@/i18n/marketing";
import type { Locale } from "@/lib/marketing/data";
import { svgDataUrl, symbolSvgString, WORDMARK, wordmarkSvgString } from "@/components/brand/logo-geometry";

const SYMBOL_IMG = svgDataUrl(symbolSvgString({ bg: "#D8F679", c1: "#0B0F1A", c2: "#0B0F1A" }));
const WORDMARK_IMG = svgDataUrl(wordmarkSvgString({ fg: "#F7F5F0", o2: "#D8F679" }));
const WM_H = 50;

export const ogSize = { width: 1200, height: 630 };

/** Branded Open Graph card. System fonts only, so it renders without network font fetches. */
export function renderOgImage(locale: Locale) {
  const d = marketingDict[locale];
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", background: "#0B0F1A", color: "#F7F5F0", padding: 72 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 18 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders <img> only */}
          <img src={SYMBOL_IMG} width={64} height={64} alt="" />
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders <img> only */}
          <img src={WORDMARK_IMG} width={Math.round((WM_H * WORDMARK.width) / WORDMARK.height)} height={WM_H} alt="Coops" style={{ marginTop: 32 - (30 / WORDMARK.height) * WM_H }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 76, lineHeight: 1.05, fontFamily: "serif", letterSpacing: -1 }}>
            {`${d.hero.titleA} ${d.hero.titleEm} ${d.hero.titleB}`}
          </div>
          <div style={{ fontSize: 30, color: "rgba(247,245,240,0.65)" }}>{d.hero.eyebrow}</div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 12, height: 96 }}>
          {[48, 80, 36, 96, 60, 72, 40, 88, 52].map((h, i) => (
            <div key={i} style={{ width: 14, height: h, borderRadius: 7, background: i < 5 ? "#D8F679" : "rgba(247,245,240,0.25)" }} />
          ))}
        </div>
      </div>
    ),
    ogSize,
  );
}
