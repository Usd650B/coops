"use client";

import { useEffect, useRef } from "react";

/**
 * Hero art: a halftone particle portrait of a call-centre agent in a headset (head and
 * shoulders), drawn procedurally — no photo, no real person. The particles gather into the
 * portrait, then idle: she breathes, blinks, talks (her lips move and voice waves leave the
 * microphone), and the dots part around the pointer. Static under prefers-reduced-motion,
 * paused while off screen.
 */

/** Logical drawing space; the canvas scales it to fit. */
const W = 300;
const H = 360;
const STEP = 3.1;
const PIVOT = { x: 150, y: 232 }; // the head turns about the base of the neck
const MIC = { x: 127, y: 199 };
const EYES = [
  { x: 131, y: 142 },
  { x: 169, y: 142 },
];
const MOUTH = { x: 150, y: 188 };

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

function drawScene(ctx: CanvasRenderingContext2D, headset: boolean) {
  const tone = (d: number) => {
    const v = Math.round(255 * (1 - d));
    return `rgb(${v},${v},${v})`;
  };
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (headset) {
    ctx.strokeStyle = "#000";
    ctx.fillStyle = "#000";
    // Band over the head
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(150, 138, 79, 84, 0, Math.PI * 1.06, Math.PI * 1.94);
    ctx.stroke();
    // Ear cups
    for (const x of [79, 221]) {
      ctx.beginPath();
      ctx.ellipse(x, 148, 14, 23, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Microphone boom and capsule
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(84, 166);
    ctx.quadraticCurveTo(92, 204, MIC.x - 6, MIC.y + 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(MIC.x, MIC.y, 8, 5.5, -0.15, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Shoulders and top
  const shirt = ctx.createLinearGradient(0, 0, W, 0);
  shirt.addColorStop(0, tone(0.55));
  shirt.addColorStop(0.45, tone(0.3));
  shirt.addColorStop(1, tone(0.62));
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.moveTo(6, H);
  ctx.bezierCurveTo(10, 300, 40, 276, 100, 262);
  ctx.quadraticCurveTo(150, 252, 200, 262);
  ctx.bezierCurveTo(260, 276, 290, 300, 294, H);
  ctx.closePath();
  ctx.fill();

  // Neck, shaded under the jaw
  const neck = ctx.createLinearGradient(0, 196, 0, 268);
  neck.addColorStop(0, tone(0.82));
  neck.addColorStop(0.45, tone(0.46));
  neck.addColorStop(1, tone(0.36));
  ctx.fillStyle = neck;
  ctx.beginPath();
  ctx.moveTo(127, 196);
  ctx.lineTo(126, 252);
  ctx.quadraticCurveTo(150, 300, 174, 252);
  ctx.lineTo(173, 196);
  ctx.closePath();
  ctx.fill();

  // Collar edges of the V-neck
  ctx.strokeStyle = tone(0.85);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(112, 259);
  ctx.quadraticCurveTo(132, 268, 150, 300);
  ctx.quadraticCurveTo(168, 268, 188, 259);
  ctx.stroke();

  // Hair: volume behind the head and a high bun
  ctx.fillStyle = tone(0.93);
  ctx.beginPath();
  ctx.ellipse(150, 126, 74, 80, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(150, 44, 33, 27, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ears
  ctx.fillStyle = tone(0.62);
  for (const x of [96, 204]) {
    ctx.beginPath();
    ctx.ellipse(x, 152, 8, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Face, lit from the upper left
  const face = ctx.createRadialGradient(132, 128, 6, 150, 150, 76);
  face.addColorStop(0, tone(0.2));
  face.addColorStop(0.6, tone(0.34));
  face.addColorStop(1, tone(0.62));
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.moveTo(98, 140);
  ctx.bezierCurveTo(98, 90, 202, 90, 202, 140);
  ctx.bezierCurveTo(202, 182, 178, 214, 150, 216);
  ctx.bezierCurveTo(122, 214, 98, 182, 98, 140);
  ctx.fill();

  // Hairline, swept to one side
  ctx.fillStyle = tone(0.93);
  ctx.beginPath();
  ctx.moveTo(96, 136);
  ctx.bezierCurveTo(96, 84, 160, 70, 204, 112);
  ctx.lineTo(204, 132);
  ctx.bezierCurveTo(186, 112, 160, 106, 140, 108);
  ctx.bezierCurveTo(118, 110, 104, 120, 100, 140);
  ctx.closePath();
  ctx.fill();

  // Brows
  ctx.strokeStyle = tone(0.95);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(119, 130);
  ctx.quadraticCurveTo(130, 122, 142, 128);
  ctx.moveTo(158, 128);
  ctx.quadraticCurveTo(170, 122, 181, 130);
  ctx.stroke();

  // Eyes
  ctx.fillStyle = tone(0.97);
  for (const e of EYES) {
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, 9, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Upper lids
  ctx.strokeStyle = tone(0.97);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (const e of EYES) {
    ctx.moveTo(e.x - 11, e.y + 1);
    ctx.quadraticCurveTo(e.x, e.y - 8, e.x + 11, e.y);
  }
  ctx.stroke();

  // Nose
  ctx.strokeStyle = tone(0.72);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(152, 148);
  ctx.quadraticCurveTo(156, 162, 151, 168);
  ctx.moveTo(142, 170);
  ctx.quadraticCurveTo(150, 175, 158, 170);
  ctx.stroke();

  // Lips, a slight smile
  ctx.fillStyle = tone(0.86);
  ctx.beginPath();
  ctx.ellipse(MOUTH.x, MOUTH.y, 15, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = tone(0.98);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(135, 186);
  ctx.quadraticCurveTo(150, 193, 165, 186);
  ctx.stroke();
}

function sample(): P[] {
  const make = () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    return c.getContext("2d", { willReadFrequently: true })!;
  };
  const tone = make();
  const set = make();
  drawScene(tone, false);
  drawScene(set, true);
  const td = tone.getImageData(0, 0, W, H).data;
  const sd = set.getImageData(0, 0, W, H).data;

  const out: P[] = [];
  let row = 0;
  for (let y = STEP / 2; y < H; y += STEP * 0.866, row++) {
    for (let x = row % 2 ? STEP : STEP / 2; x < W; x += STEP) {
      const jx = x + (Math.random() - 0.5) * 0.7;
      const jy = y + (Math.random() - 0.5) * 0.7;
      const i = (Math.floor(jy) * W + Math.floor(jx)) * 4;
      const isSet = sd[i]! < 128;
      const d = isSet ? 1 : 1 - td[i]! / 255;
      if (d < 0.14) continue;

      let group: Group = jy < 222 ? "head" : "body";
      let eye = -1;
      EYES.forEach((e, k) => {
        if (Math.abs(jx - e.x) < 11 && Math.abs(jy - e.y) < 5.5) {
          group = "eye";
          eye = k;
        }
      });
      if (!isSet && Math.abs(jx - MOUTH.x) < 17 && Math.abs(jy - MOUTH.y) < 8)
        group = "mouth";

      const ang = Math.random() * Math.PI * 2;
      const dist = 160 + Math.random() * 220;
      out.push({
        bx: jx,
        by: jy,
        r: STEP * (isSet ? 0.6 : 0.56 * Math.sqrt(d)),
        a: isSet ? 1 : 0.35 + 0.65 * d,
        kind: isSet ? 1 : 0,
        group,
        eye,
        phase: Math.random() * Math.PI * 2,
        sx: W / 2 + Math.cos(ang) * dist,
        sy: H / 2 + Math.sin(ang) * dist,
        delay: Math.random() * 0.45 + (jy / H) * 0.25,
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
    const parts = sample();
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
          y = MOUTH.y + (y - MOUTH.y) * (1 + talk * 0.55);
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

      // Waves: dotted arcs travelling out to the left of the microphone
      if (waves.length) {
        const mx = PIVOT.x + (MIC.x - PIVOT.x) * cos - (MIC.y - PIVOT.y) * sin;
        const my = PIVOT.y + (MIC.x - PIVOT.x) * sin + (MIC.y - PIVOT.y) * cos;
        ctx.fillStyle = colors.brand;
        for (const w of waves) {
          const age = (t - w.born) / 2.4;
          const rad = 34 + age * 120;
          const fade = Math.min(1, age * 5) * (1 - age);
          const spread = 0.42 + age * 0.12;
          const dots = Math.round(7 + age * 12);
          ctx.globalAlpha = fade * 0.85 * w.amp;
          const path = new Path2D();
          for (let k = 0; k < dots; k++) {
            const ang = Math.PI * (0.94 + spread * (k / (dots - 1) - 0.5));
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
      {/* Lime disc behind the portrait */}
      <div className="bg-brand/55 dark:bg-brand/15 absolute top-[8%] left-1/2 aspect-square w-[78%] -translate-x-1/2 rounded-full blur-[1px]" />
      <div ref={wrap} className="relative aspect-[5/6] w-full">
        <canvas ref={canvas} className="block w-full" />
      </div>
    </div>
  );
}
