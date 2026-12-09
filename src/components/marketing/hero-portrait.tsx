"use client";

import { useEffect, useRef } from "react";
import { PORTRAIT } from "./portrait-data";

/**
 * Hero art: a halftone particle portrait of a call-centre agent in a headset (head and
 * shoulders). The dot sizes are baked from a photo by scripts/portrait/generate.mjs; the
 * photo itself is never shipped. The particles gather into the portrait, then idle: she
 * breathes, blinks, talks (her lips move), the caller's voice ripples out of her headset, and
 * the dots part around the pointer. Static under prefers-reduced-motion, paused off screen.
 */

/** Logical drawing space; the canvas scales it to fit. */
const W = 300;
const H = 360;
const PIVOT = { x: 172, y: 236 }; // the head turns about the base of the neck
const EAR = { x: 228, y: 152 }; // right ear cup: where the voice waves come from
const EYES = [
  { x: 136, y: 118 },
  { x: 190, y: 131 },
];
const MOUTH = { x: 155, y: 172 };
const HEAD = { x: 162, y: 118, rx: 84, ry: 108 };

type Kind = 0 | 1; // 0 ink, 1 brand (headset)
type Group = "head" | "body" | "eye" | "mouth";

type P = {
  bx: number;
  by: number;
  r: number;
  a: number;
  kind: Kind;
  group: Group;
  eye: number;
  phase: number;
  sx: number;
  sy: number;
  delay: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
};

/** Small deterministic hash so the jitter is the same on every load. */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Light pages get dark dots; dark pages get light dots sized by brightness. */
const isDark = () => document.documentElement.classList.contains("dark");

function decode(dark: boolean): P[] {
  const { cols, rows } = PORTRAIT;
  const cells = dark ? PORTRAIT.cellsDark : PORTRAIT.cells;
  const sx = W / cols;
  const sy = H / rows;
  const out: P[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const v = parseInt(cells[i]!, 32);
      if (!v) continue;
      const isSet = v > 15;
      const d = (isSet ? v - 15 : v) / 15;
      const x = (c + 0.5 + (r % 2 ? 0.25 : -0.25)) * sx + (hash(i) - 0.5) * 0.5;
      const y = (r + 0.5) * sy + (hash(i + 7e4) - 0.5) * 0.5;

      let group: Group = "body";
      const hx = (x - HEAD.x) / HEAD.rx;
      const hy = (y - HEAD.y) / HEAD.ry;
      if (hx * hx + hy * hy < 1 && y < 222) group = "head";
      let eye = -1;
      EYES.forEach((e, k) => {
        if (Math.abs(x - e.x) < 15 && Math.abs(y - e.y) < 7) {
          group = "eye";
          eye = k;
        }
      });
      if (!isSet && Math.abs(x - MOUTH.x) < 26 && Math.abs(y - MOUTH.y) < 11)
        group = "mouth";

      const ang = hash(i + 1e5) * Math.PI * 2;
      const dist = 170 + hash(i + 2e5) * 220;
      out.push({
        bx: x,
        by: y,
        r: sx * (isSet ? 0.62 : 0.58 * Math.sqrt(d)),
        a: isSet ? 1 : 0.35 + 0.65 * d,
        kind: isSet ? 1 : 0,
        group,
        eye,
        phase: hash(i + 3e5) * Math.PI * 2,
        sx: W / 2 + Math.cos(ang) * dist,
        sy: H / 2 + Math.sin(ang) * dist,
        delay: hash(i + 4e5) * 0.45 + (y / H) * 0.25,
        ox: 0,
        oy: 0,
        vx: 0,
        vy: 0,
      });
    }
  }
  return out;
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

export function HeroPortrait() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const box = wrap.current;
    if (!el || !box) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dark = isDark();
    let parts = decode(dark);
    const colors = { ink: "#0b0f1a", brand: "#4b5e0b", lime: "#d8f679" };
    const readColors = () => {
      const cs = getComputedStyle(box);
      colors.ink = cs.getPropertyValue("--foreground").trim() || colors.ink;
      colors.brand = cs.getPropertyValue("--brand-ink").trim() || colors.brand;
      colors.lime = cs.getPropertyValue("--accent-brand").trim() || colors.lime;
    };
    readColors();

    let scale = 1;
    let dpr = 1;
    const resize = () => {
      const w = box.clientWidth;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      scale = w / W;
      el.width = Math.round(w * dpr);
      el.height = Math.round(H * scale * dpr);
      el.style.height = `${H * scale}px`;
    };
    resize();

    const pointer = { x: -999, y: -999, on: false };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.x = (e.clientX - r.left) / scale;
      pointer.y = (e.clientY - r.top) / scale;
      pointer.on = true;
    };
    const onLeave = () => {
      pointer.on = false;
    };

    // Voice waves leaving the microphone
    type Wave = { born: number; amp: number };
    let waves: Wave[] = [];
    let nextWave = 0;

    const start = performance.now();
    let last = start;
    let raf = 0;
    let running = false;

    const frame = (now: number) => {
      raf = 0;
      const t = (now - start) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      // Speech envelope: phrases with pauses between them
      const phrase = Math.sin(t * 0.55) > -0.25 ? 1 : 0;
      const talk = still
        ? 0
        : phrase *
          Math.max(
            0,
            Math.sin(t * 9.1) * 0.5 + Math.sin(t * 13.7 + 1) * 0.35 + 0.25,
          );
      const nod = still
        ? 0
        : 0.022 * Math.sin(t * 0.7) + 0.008 * Math.sin(t * 1.9);
      const breathe = still ? 0 : Math.sin(t * 1.1);
      const blinkT = t % 4.6;
      const blink =
        !still && blinkT > 4.42
          ? Math.abs(Math.cos(((blinkT - 4.42) / 0.18) * Math.PI))
          : 1;
      const intro = still ? 1 : Math.min(1, t / 1.9);

      if (!still && t > 1.6 && phrase && t > nextWave) {
        waves.push({ born: t, amp: 0.6 + talk * 0.6 });
        nextWave = t + 0.42 + Math.random() * 0.25;
      }
      waves = waves.filter((w) => t - w.born < 2.4);

      const cos = Math.cos(nod);
      const sin = Math.sin(nod);

      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // Bucket by colour and quantised alpha so each bucket is one fill.
      const buckets: Path2D[] = Array.from({ length: 8 }, () => new Path2D());

      for (const p of parts) {
        let x = p.bx;
        let y = p.by;
        if (p.group === "eye") {
          const e = EYES[p.eye]!;
          y = e.y + (y - e.y) * blink;
        } else if (p.group === "mouth") {
          y = MOUTH.y + (y - MOUTH.y) * (1 + talk * 0.35);
        }
        if (p.group !== "body") {
          const dx = x - PIVOT.x;
          const dy = y - PIVOT.y;
          x = PIVOT.x + dx * cos - dy * sin;
          y = PIVOT.y + dx * sin + dy * cos;
        } else {
          y -= breathe * 1.1 * Math.max(0, 1 - Math.abs(x - 150) / 170);
        }
        if (!still) {
          x += Math.sin(t * 1.3 + p.phase) * 0.28;
          y += Math.cos(t * 1.1 + p.phase) * 0.28;

          // Pointer: push dots away, spring back
          if (pointer.on) {
            const dx = x + p.ox - pointer.x;
            const dy = y + p.oy - pointer.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < 1600 && d2 > 0.01) {
              const d = Math.sqrt(d2);
              const f = (1 - d / 40) * 900;
              p.vx += (dx / d) * f * dt;
              p.vy += (dy / d) * f * dt;
            }
          }
          p.vx += -p.ox * 60 * dt;
          p.vy += -p.oy * 60 * dt;
          p.vx *= 1 - 7 * dt;
          p.vy *= 1 - 7 * dt;
          p.ox += p.vx * dt;
          p.oy += p.vy * dt;
          x += p.ox;
          y += p.oy;
        }
        let a = p.a;
        if (intro < 1) {
          const k = ease(
            Math.min(1, Math.max(0, (intro - p.delay) / (1 - p.delay * 0.9))),
          );
          x = p.sx + (x - p.sx) * k;
          y = p.sy + (y - p.sy) * k;
          a *= 0.25 + 0.75 * k;
        }
        const b = p.kind * 4 + Math.min(3, Math.floor(a * 4));
        const path = buckets[b]!;
        path.moveTo(x + p.r, y);
        path.arc(x, y, p.r, 0, Math.PI * 2);
      }

      for (let b = 0; b < 8; b++) {
        ctx.globalAlpha = ((b % 4) + 1) / 4;
        ctx.fillStyle = b < 4 ? colors.ink : colors.brand;
        ctx.fill(buckets[b]!);
      }

      // Waves: the caller's voice, dotted arcs rippling out of the right ear cup
      if (waves.length) {
        const mx = PIVOT.x + (EAR.x - PIVOT.x) * cos - (EAR.y - PIVOT.y) * sin;
        const my = PIVOT.y + (EAR.x - PIVOT.x) * sin + (EAR.y - PIVOT.y) * cos;
        ctx.fillStyle = colors.brand;
        for (const w of waves) {
          const age = (t - w.born) / 2.4;
          const rad = 16 + age * 70;
          const fade = Math.min(1, age * 5) * (1 - age);
          const spread = 0.42 + age * 0.12;
          const dots = Math.round(7 + age * 12);
          ctx.globalAlpha = fade * 0.85 * w.amp;
          const path = new Path2D();
          for (let k = 0; k < dots; k++) {
            const ang = Math.PI * (-0.03 + spread * (k / (dots - 1) - 0.5));
            const x = mx + Math.cos(ang) * rad;
            const y = my + Math.sin(ang) * rad;
            const r = 1.5 * (1 - age * 0.5);
            path.moveTo(x + r, y);
            path.arc(x, y, r, 0, Math.PI * 2);
          }
          ctx.fill(path);
        }
      }
      ctx.globalAlpha = 1;

      if (running && !still) raf = requestAnimationFrame(frame);
    };

    const play = () => {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const pause = () => {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const io = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !document.hidden) play();
      else pause();
    });
    io.observe(box);
    const onVis = () => {
      if (document.hidden) pause();
      else if (box.getBoundingClientRect().bottom > 0) play();
    };
    document.addEventListener("visibilitychange", onVis);

    const ro = new ResizeObserver(() => {
      resize();
      if (!running || still) requestAnimationFrame(frame);
    });
    ro.observe(box);

    const mo = new MutationObserver(() => {
      readColors();
      if (isDark() !== dark) {
        dark = isDark();
        parts = decode(dark);
      }
      if (!running || still) requestAnimationFrame(frame);
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });

    box.addEventListener("pointermove", onMove);
    box.addEventListener("pointerleave", onLeave);
    if (still) requestAnimationFrame(frame);

    return () => {
      pause();
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      box.removeEventListener("pointermove", onMove);
      box.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div className="relative mx-auto w-full max-w-[560px]" aria-hidden="true">
      <div ref={wrap} className="relative aspect-[5/6] w-full">
        <canvas ref={canvas} className="block w-full" />
      </div>
    </div>
  );
}
