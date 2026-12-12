// Coops brand generator: draws the symbol and the custom "coops" lettering from circles and
// round-capped strokes, then writes every brand asset. Run: npm run brand
//
// Outputs
//   src/components/brand/logo-geometry.ts   path data used by <Logo/>, OG image and stills
//   src/app/icon.svg, apple-icon.png, favicon.ico
//   public/brand/*.svg, *.png                downloadable logo files
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const f = (n) => +n.toFixed(2);
const INK = "#1D1B16", ACCENT = "#8F83F2", PAPER = "#FAF9F5";

/** Intersection of circle (a, ra) and (b, rb) on the requested side of y = cy. */
function meet(ax, ay, ra, bx, by, rb, wantTop) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
  const l = (ra * ra - rb * rb + d * d) / (2 * d), h = Math.sqrt(ra * ra - l * l);
  const mx = ax + (l * dx) / d, my = ay + (l * dy) / d;
  const p1 = [mx + (h * dy) / d, my - (h * dx) / d], p2 = [mx - (h * dy) / d, my + (h * dx) / d];
  return (p1[1] < p2[1]) === wantTop ? p1 : p2;
}
const ang = (cx, cy, p) => Math.atan2(p[1] - cy, p[0] - cx);
/** Arc command from p to q around (cx,cy); long = take the long way round. */
function arcTo(cx, cy, rad, p, q, long) {
  const cw = (((ang(cx, cy, q) - ang(cx, cy, p)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); // clockwise sweep
  const sweep = long ? (cw > Math.PI ? 1 : 0) : cw < Math.PI ? 1 : 0;
  return `A${f(rad)} ${f(rad)} 0 ${long ? 1 : 0} ${sweep} ${f(q[0])} ${f(q[1])}`;
}
/**
 * One ring of stroke w as a filled outline, cut where the other ring (centre ox) passes over it.
 * The cut follows the other ring's edges offset by `gap`, so gaps are even and concentric.
 */
function cutRing(cx, ox, cy, r, w, gap, top) {
  const ro = r + w / 2, ri = r - w / 2, Ro = r + w / 2 + gap, Ri = r - w / 2 - gap;
  const P1 = meet(cx, cy, ro, ox, cy, Ro, top), P2 = meet(cx, cy, ro, ox, cy, Ri, top);
  const P3 = meet(cx, cy, ri, ox, cy, Ri, top), P4 = meet(cx, cy, ri, ox, cy, Ro, top);
  return (
    `M${f(P1[0])} ${f(P1[1])}` +
    arcTo(cx, cy, ro, P1, P2, true) +
    arcTo(ox, cy, Ri, P2, P3, false) +
    arcTo(cx, cy, ri, P3, P4, true) +
    arcTo(ox, cy, Ro, P4, P1, false) +
    "Z"
  );
}
/**
 * Two interlocked rings (radius r, stroke w) centred d apart on y = cy, as two filled paths.
 * Left ring passes over at the top crossing, right ring passes over at the bottom crossing.
 */
function linkedRings({ x1, d, cy, r, w, gap }) {
  if (2 * r - d - w / 2 <= w / 2 + gap) throw new Error("rings overlap too little to interlock cleanly");
  const x2 = x1 + d;
  return { left: cutRing(x1, x2, cy, r, w, gap, false), right: cutRing(x2, x1, cy, r, w, gap, true) };
}

/* ---------- Symbol: the link ---------- */
const SYMBOL = { r: 12.5, w: 7.5, gap: 2.4, d: 14 };
function symbolPaths() {
  const { r, w, gap, d } = SYMBOL;
  return linkedRings({ x1: 32 - d / 2, d, cy: 32, r, w, gap });
}
/* ---------- Wordmark: custom monoline lettering ----------
   x-height 40 (y 10–50), stroke 9, round terminals, descender to 70.5. */
const W = 9, R = 15.5, CY = 30, GAP = 3, D_OO = 18.5;
function wordmarkGeometry() {
  const rad = (deg) => (deg * Math.PI) / 180;
  const cCx = 20, open = 40;
  const ce = (deg) => [f(cCx + R * Math.cos(rad(deg))), f(CY + R * Math.sin(rad(deg)))];
  const [c1x, c1y] = ce(-open), [c2x, c2y] = ce(open);
  const c = `M${c1x} ${c1y}A${R} ${R} 0 1 0 ${c2x} ${c2y}`;
  const o1 = c1x + W / 2 + 4.5 + 20;
  const o2x = o1 + D_OO;
  const p = o2x + 20 + 6 + 20;
  const stemX = p - R;
  const sx = p + 20 + 6 + 15.5;
  const rx = 11, ry = 7.75, t = 22.25, b = 37.75, sOpen = -36;
  const sA = [f(sx + rx * Math.cos(rad(sOpen))), f(t + ry * Math.sin(rad(sOpen)))];
  const sB = [f(sx - rx * Math.cos(rad(sOpen))), f(b - ry * Math.sin(rad(sOpen)))];
  const s = `M${sA[0]} ${sA[1]}A${rx} ${ry} 0 1 0 ${f(sx)} 30A${rx} ${ry} 0 1 1 ${sB[0]} ${sB[1]}`;
  const width = f(sx + 15.5), height = 71;
  const oo = linkedRings({ x1: o1, d: D_OO, cy: CY, r: R, w: W, gap: GAP });
  // Stroked letters (c, p bowl + stem, s) share one round-capped stroke; the p stem is a touch
  // wider into the counter so its edge never sits exactly on the bowl's edge.
  const strokes = `${c}M${f(p + R)} ${CY}A${R} ${R} 0 1 0 ${f(p - R)} ${CY}A${R} ${R} 0 1 0 ${f(p + R)} ${CY}${s}`;
  return { width, height, strokes, stem: { x: f(stemX + 0.5), y1: 14.5, y2: 66.5, w: W + 1 }, o1: oo.left, o2: oo.right, stroke: W };
}
/* ---------- Assets ---------- */
const sym = symbolPaths();
const wm = wordmarkGeometry();

const symbolSvg = ({ tile = true, bg = INK, c1 = ACCENT, c2 = PAPER, rx = 15 } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${tile ? `<rect width="64" height="64" rx="${rx}" fill="${bg}"/>` : ""}<path d="${sym.left}" fill="${c1}"/><path d="${sym.right}" fill="${c2}"/></svg>`;
const wordmarkInner = (fg, o2) =>
  `<g fill="none" stroke="${fg}" stroke-width="${wm.stroke}" stroke-linecap="round"><path d="${wm.strokes}"/><path d="M${wm.stem.x} ${wm.stem.y1}V${wm.stem.y2}" stroke-width="${wm.stem.w}"/></g><path d="${wm.o1}" fill="${fg}"/><path d="${wm.o2}" fill="${o2}"/>`;
const wordmarkSvg = ({ fg = INK, o2 = fg } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wm.width} ${wm.height}">${wordmarkInner(fg, o2)}</svg>`;
/** Symbol + wordmark; the wordmark's x-height is 62% of the symbol, centred on it. */
function lockupSvg({ fg = INK, o2 = fg, tile = INK, c1 = ACCENT, c2 = PAPER } = {}) {
  const s = 64, k = (s * 0.62) / 40, gapX = 18;
  const wy = s / 2 - 30 * k; // x-height centre (y=30) on the symbol centre
  const W = f(s + gapX + wm.width * k), H = f(Math.max(s, wy + wm.height * k));
  const symInner = symbolSvg({ bg: tile, c1, c2 }).replace(/^<svg[^>]*>|<\/svg>$/g, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${symInner}<g transform="translate(${s + gapX} ${f(wy)}) scale(${f(k)})">${wordmarkInner(fg, o2)}</g></svg>`;
}

const w = (rel, data) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, data);
  console.log("wrote", rel);
};

const files = {
  "public/brand/coops-symbol.svg": symbolSvg(),
  "public/brand/coops-symbol-on-accent.svg": symbolSvg({ bg: ACCENT, c1: INK, c2: INK }),
  "public/brand/coops-symbol-mono.svg": symbolSvg({ tile: false, c1: INK, c2: INK }),
  "public/brand/coops-wordmark.svg": wordmarkSvg(),
  "public/brand/coops-wordmark-on-dark.svg": wordmarkSvg({ fg: PAPER, o2: ACCENT }),
  "public/brand/coops-lockup.svg": lockupSvg(),
  "public/brand/coops-lockup-on-dark.svg": lockupSvg({ fg: PAPER, o2: ACCENT, tile: ACCENT, c1: INK, c2: INK }),
  "src/app/icon.svg": symbolSvg(),
};
for (const [rel, svg] of Object.entries(files)) w(rel, svg);

const png = (svg, size) => sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png().toBuffer();
// Apple applies its own corner mask, so the touch icon is full-bleed.
w("src/app/apple-icon.png", await png(symbolSvg({ rx: 0 }), 180));
w("public/brand/coops-symbol-512.png", await png(symbolSvg(), 512));
// favicon.ico with 16/32/48 PNG frames (PNG-in-ICO).
const frames = await Promise.all([16, 32, 48].map((s) => png(symbolSvg({ rx: s <= 16 ? 12 : 15 }), s)));
const header = Buffer.alloc(6 + 16 * frames.length);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(frames.length, 4);
let offset = header.length;
frames.forEach((buf, i) => {
  const s = [16, 32, 48][i], e = 6 + 16 * i;
  header.writeUInt8(s, e); header.writeUInt8(s, e + 1); header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
  header.writeUInt32LE(buf.length, e + 8); header.writeUInt32LE(offset, e + 12);
  offset += buf.length;
});
w("src/app/favicon.ico", Buffer.concat([header, ...frames]));

// Brand sheet: every approved variant on one page.
{
  const inner = (svg) => svg.replace(/^<svg[^>]*viewBox="([^"]*)"[^>]*>/, "").replace(/<\/svg>$/, "");
  const vb = (svg) => svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
  const place = (svg, x, y, h) => { const [vw, vh] = vb(svg); return `<svg x="${x}" y="${y}" height="${h}" width="${f((h * vw) / vh)}" viewBox="0 0 ${vw} ${vh}">${inner(svg)}</svg>`; };
  const lk = lockupSvg(), lkDark = lockupSvg({ fg: PAPER, o2: ACCENT, tile: ACCENT, c1: INK, c2: INK });
  const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">
<rect width="1600" height="1000" fill="${PAPER}"/><rect x="800" width="800" height="560" fill="${INK}"/>
${place(lk, 90, 200, 150)}${place(lkDark, 890, 200, 150)}
<rect y="560" width="1600" height="440" fill="#ECEBE5"/>
${place(symbolSvg(), 90, 640, 200)}${place(symbolSvg({ bg: ACCENT, c1: INK, c2: INK }), 330, 640, 200)}${place(symbolSvg({ tile: false, c1: INK, c2: INK }), 570, 640, 200)}
${place(symbolSvg(), 840, 700, 64)}${place(symbolSvg(), 930, 716, 32)}${place(symbolSvg(), 990, 724, 16)}
${place(wordmarkSvg(), 1060, 690, 110)}
</svg>`;
  w("public/brand/coops-brand-sheet.png", await sharp(Buffer.from(sheet)).png().toBuffer());
}

w(
  "src/components/brand/logo-geometry.ts",
  `// Generated by scripts/brand/generate.mjs (npm run brand). Do not edit by hand.

/** Interlocked-rings symbol on a 64×64 grid: left ring passes over at the top, right ring at the bottom. */
export const SYMBOL = { viewBox: "0 0 64 64", tileRadius: 15, left: ${JSON.stringify(sym.left)}, right: ${JSON.stringify(sym.right)} } as const;

/** Custom "coops" lettering. x-height 40 (y 10–50), descender to ${wm.height}. */
export const WORDMARK = {
  width: ${wm.width},
  height: ${wm.height},
  stroke: ${wm.stroke},
  strokes: ${JSON.stringify(wm.strokes)},
  stem: ${JSON.stringify(wm.stem)},
  o1: ${JSON.stringify(wm.o1)},
  o2: ${JSON.stringify(wm.o2)},
} as const;

export const BRAND_COLORS = { ink: "${INK}", accent: "${ACCENT}", paper: "${PAPER}" } as const;

/** Standalone SVG strings, for places that need an image (OG cards, generated stills). */
export function symbolSvgString({ bg = "${INK}", c1 = "${ACCENT}", c2 = "${PAPER}" }: { bg?: string; c1?: string; c2?: string } = {}) {
  return \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="\${bg}"/><path d="\${SYMBOL.left}" fill="\${c1}"/><path d="\${SYMBOL.right}" fill="\${c2}"/></svg>\`;
}
export function wordmarkSvgString({ fg = "${INK}", o2 = fg }: { fg?: string; o2?: string } = {}) {
  const s = WORDMARK;
  return \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 \${s.width} \${s.height}"><g fill="none" stroke="\${fg}" stroke-width="\${s.stroke}" stroke-linecap="round"><path d="\${s.strokes}"/><path d="M\${s.stem.x} \${s.stem.y1}V\${s.stem.y2}" stroke-width="\${s.stem.w}"/></g><path d="\${s.o1}" fill="\${fg}"/><path d="\${s.o2}" fill="\${o2}"/></svg>\`;
}
export const svgDataUrl = (svg: string) => \`data:image/svg+xml;base64,\${Buffer.from(svg).toString("base64")}\`;
`,
);
