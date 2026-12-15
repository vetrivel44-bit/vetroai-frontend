import React, { useEffect, useRef } from "react";

/**
 * The sign-in hero: a horizon of glowing dust under a rising sun, drawn on one
 * canvas. Particles near the pointer scatter and brighten, then drift home; a
 * click or tap sends a ripple through them; the sun leans towards the
 * pointer. The horizon always sits below the headline, so text stays
 * readable. Still (one frame) for reduced motion; paused while hidden.
 */

const BG = "#120E0B";
const PALETTE = ["#FFE7C2", "#FFD49A", "#F6B57C", "#F29A62", "#FFF4E4", "#E8855A"];

function build(width, height, rimY) {
  const parts = [];
  const radius = width * 1.25;
  const cx = width * 0.5;
  const cy = rimY + radius;
  const area = width * height;
  const count = Math.round(Math.min(6500, Math.max(2200, area / 140)));
  for (let i = 0; i < count; i++) {
    let x;
    let y;
    let size;
    let alpha;
    let color;
    if (i < count * 0.1) {
      // Faint stars above the horizon.
      x = Math.random() * width;
      y = Math.random() * rimY * 0.95;
      size = Math.random() < 0.9 ? 1 : 1.6;
      alpha = 0.15 + Math.random() * 0.45;
      color = Math.random() < 0.7 ? "#FFF4E4" : "#FFD49A";
    } else {
      // The horizon: dense on the rim, thinning with depth.
      const span = Math.asin(Math.min(1, (width * 0.62) / radius));
      const angle = -Math.PI / 2 + (Math.random() * 2 - 1) * span;
      const depth = -Math.log(1 - Math.random() * 0.995) * (height * 0.11);
      const r = radius - depth;
      x = cx + Math.cos(angle) * r;
      y = cy + Math.sin(angle) * r;
      if (x < -10 || x > width + 10 || y > height + 10) { i--; continue; }
      const near = Math.max(0, 1 - depth / (height * 0.34));
      size = Math.random() < 0.18 * near + 0.04 ? 2 : Math.random() < 0.5 ? 1.4 : 1;
      alpha = 0.18 + near * (0.45 + 0.5 * Math.random());
      color = PALETTE[Math.floor(Math.random() * (near > 0.6 ? 3 : PALETTE.length))];
    }
    parts.push({ hx: x, hy: y, x, y, vx: 0, vy: 0, size, alpha, color, phase: Math.random() * Math.PI * 2, speed: 0.6 + Math.random() * 1.6, glow: 0 });
  }
  return { parts, sun: { x: cx, y: rimY - 4 } };
}

export default function AuthDawn() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const panel = canvas?.parentElement;
    if (!canvas || !panel) return undefined;
    const ctx = canvas.getContext("2d");
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let scene = { parts: [], sun: { x: 0, y: 0 } };
    const pointer = { x: -9999, y: -9999, active: false };
    const lean = { x: 0, y: 0 };
    const ripples = [];
    let frame = 0;
    let raf = 0;

    const layout = () => {
      const rect = panel.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // The horizon starts below the text block.
      const main = panel.querySelector(".ahs-main");
      const textBottom = main ? main.getBoundingClientRect().bottom - rect.top : height * 0.5;
      const rimY = Math.min(height - 150, Math.max(textBottom + 48, height * 0.5));
      scene = build(width, height, rimY);
      draw(0);
    };

    const draw = (t) => {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, width, height);
      // The sun, leaning a little towards the pointer.
      const tx = pointer.active ? (pointer.x - scene.sun.x) * 0.06 : 0;
      const ty = pointer.active ? (pointer.y - scene.sun.y) * 0.03 : 0;
      lean.x += (tx - lean.x) * 0.05;
      lean.y += (ty - lean.y) * 0.05;
      const sx = scene.sun.x + lean.x;
      const sy = scene.sun.y + lean.y;
      const pulse = 1 + Math.sin(t / 1400) * 0.04;
      const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.max(width, height) * 0.55 * pulse);
      halo.addColorStop(0, "rgba(255, 214, 160, 0.62)");
      halo.addColorStop(0.08, "rgba(248, 168, 104, 0.32)");
      halo.addColorStop(0.35, "rgba(200, 98, 52, 0.14)");
      halo.addColorStop(1, "rgba(18, 14, 11, 0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);

      ctx.globalCompositeOperation = "lighter";
      for (const p of scene.parts) {
        // Breathing home position.
        const bx = p.hx + Math.sin(t / 2600 + p.phase) * 1.4;
        const by = p.hy + Math.cos(t / 3100 + p.phase) * 1.1;
        if (!still) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const d2 = dx * dx + dy * dy;
          const reach = 120;
          if (pointer.active && d2 < reach * reach) {
            const d = Math.sqrt(d2) || 1;
            const f = (1 - d / reach) ** 2;
            p.vx += (dx / d) * f * 3.2;
            p.vy += (dy / d) * f * 3.2;
            p.glow = Math.min(1, p.glow + f * 0.25);
          }
          for (const r of ripples) {
            const rx = p.x - r.x;
            const ry = p.y - r.y;
            const d = Math.sqrt(rx * rx + ry * ry) || 1;
            const band = Math.abs(d - r.radius);
            if (band < 26) {
              const f = (1 - band / 26) * r.power;
              p.vx += (rx / d) * f * 1.5;
              p.vy += (ry / d) * f * 1.5;
              p.glow = Math.min(1, p.glow + f * 0.35);
            }
          }
          p.vx += (bx - p.x) * 0.018;
          p.vy += (by - p.y) * 0.018;
          p.vx *= 0.88;
          p.vy *= 0.88;
          p.x += p.vx;
          p.y += p.vy;
          p.glow *= 0.965;
        } else {
          p.x = bx;
          p.y = by;
        }
        const twinkle = 0.75 + 0.25 * Math.sin(t / 900 * p.speed + p.phase);
        ctx.globalAlpha = Math.min(0.9, p.alpha * twinkle + p.glow * 0.35);
        ctx.fillStyle = p.glow > 0.45 ? "#FFC27A" : p.color;
        const s = p.size + p.glow * 0.3;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
      // A bright core on the rim.
      const core = ctx.createRadialGradient(sx, sy, 0, sx, sy, 26 * pulse);
      core.addColorStop(0, "rgba(255, 250, 238, 0.95)");
      core.addColorStop(0.4, "rgba(255, 214, 160, 0.45)");
      core.addColorStop(1, "rgba(255, 190, 130, 0)");
      ctx.fillStyle = core;
      ctx.fillRect(sx - 30, sy - 30, 60, 60);
      ctx.globalCompositeOperation = "source-over";
    };

    const loop = (t) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || !canvas.offsetParent) return;
      frame++;
      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].radius += 7;
        ripples[i].power *= 0.975;
        if (ripples[i].power < 0.05 || ripples[i].radius > Math.max(width, height) * 1.2) ripples.splice(i, 1);
      }
      draw(t);
    };

    const at = (e) => {
      const rect = panel.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const move = (e) => { Object.assign(pointer, at(e), { active: true }); };
    const leave = () => { pointer.active = false; pointer.x = -9999; pointer.y = -9999; };
    const down = (e) => {
      if (e.target.closest?.("a, button, input")) return;
      const p = at(e);
      ripples.push({ x: p.x, y: p.y, radius: 0, power: 1 });
    };

    layout();
    const observer = new ResizeObserver(() => layout());
    observer.observe(panel);
    if (!still) {
      panel.addEventListener("pointermove", move);
      panel.addEventListener("pointerleave", leave);
      panel.addEventListener("pointerdown", down);
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      panel.removeEventListener("pointermove", move);
      panel.removeEventListener("pointerleave", leave);
      panel.removeEventListener("pointerdown", down);
      void frame;
    };
  }, []);

  return <canvas ref={canvasRef} className="ahs-dawn" aria-hidden="true" />;
}
