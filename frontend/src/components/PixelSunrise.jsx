import React, { memo } from 'react';
import './PixelSunrise.css';

const SIZE = 40; // 40 × 40 cells of 24px = 960px

// Deterministic pseudo-random in [0, 1) so the scene is the same on every load.
const hash = (r, c) => {
  const x = Math.sin(r * 12.9898 + c * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

function buildCells() {
  const cells = [];
  const sky = ['#F4DFCB', '#EFD2BB', '#F7E8D9', '#F1D8C2'];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const back  = 28.5 + 2.2 * Math.sin(c * 0.28 + 1) + 1.2 * Math.sin(c * 0.71);
      const mid   = 32.5 + 1.8 * Math.sin(c * 0.22 + 3) + 0.9 * Math.sin(c * 0.9 + 1);
      const front = 36 + 1.3 * Math.sin(c * 0.4 + 0.5);
      const d = Math.hypot(c - 17.5, r - 28.5); // sun centre (col 17.5, row 28.5)
      let color = 'transparent';
      if (r >= front) color = r >= 38 ? '#231E1A' : '#2E2621';                 // front hill / ground
      else if (r >= mid)  color = hash(r, c) < 0.12 ? '#6B4332' : '#7A4E3A';   // mid hill
      else if (r >= back) color = hash(r, c) < 0.15 ? '#BE8E70' : '#C99A7C';   // back hill
      else if (d <= 7.2) {                                                      // sun, retro stripes in lower half
        if (!(r > 24 && r % 3 === 1)) color = r < 24 ? '#F2A36F' : (r < 27 ? '#E8854F' : '#D9653B');
      }
      else if (d <= 8.6) color = hash(r, c) < 0.5 ? sky[Math.floor(hash(c, r) * sky.length)] : 'transparent'; // sun halo
      // Sky: cream that dithers into peach toward the horizon.
      if (color === 'transparent' && r >= 12) {
        const t = (r - 12) / 18;
        if (hash(r + 7, c + 3) < Math.min(0.75, t * 0.8)) color = sky[Math.floor(hash(c + 5, r + 1) * sky.length)];
      }
      cells.push(color);
    }
  }
  return cells;
}

// Built once for the whole app, never per render.
const CELLS = buildCells();

/**
 * Pixel-art sunrise for the sign-in hero. Render it as the first child of a
 * `position: relative; overflow: hidden` panel; it anchors to the bottom-left
 * and the panel clips the rest. Hover is pure CSS (see PixelSunrise.css).
 */
const PixelSunrise = memo(function PixelSunrise() {
  return (
    <div className="pixel-sunrise" aria-hidden="true">
      {CELLS.map((color, i) => (
        <i key={i} style={{ '--c': color }} />
      ))}
    </div>
  );
});

export default PixelSunrise;
