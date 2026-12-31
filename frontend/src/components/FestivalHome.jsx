import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { untilNewYear } from "../lib/festivals";
import "./FestivalHome.css";

// The home screen's festival look: the painting behind the whole chat area,
// the greeting on it, and the small icon in the top bar that switches between
// it and the plain look. Which day gets which one: lib/festivals.js.

// Only addresses are bundled here; a painting is downloaded when it's shown.
const ART = import.meta.glob("../assets/festivals/*.webp", { eager: true, query: "?url", import: "default" });
const art = (id, shape) => ART[`../assets/festivals/${id}-${shape}.webp`];

// By the chat area's own size, not the screen's: a tablet with the sidebar open
// has a narrow chat, a phone held sideways a wide one.
const shapeOf = ({ width, height }) => {
  const ratio = width / (height || 1);
  return ratio < 0.66 ? "tall" : ratio < 1.25 ? "square" : "wide";
};

export function FestivalScene({ festival }) {
  const box = useRef(null);
  const [shape, setShape] = useState(null);
  const [shown, setShown] = useState(null);
  useLayoutEffect(() => {
    const measure = () => { const size = box.current?.getBoundingClientRect(); if (size?.width && size.height) setShape(shapeOf(size)); };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const src = shape && art(festival.id, shape);
  return (
    <div ref={box} className={`fest-scene${shown ? " is-ready" : ""}`} data-shape={shape || undefined} aria-hidden="true">
      {src && <img src={src} alt="" draggable="false" decoding="async" onLoad={() => setShown(src)} />}
    </div>
  );
}

const two = (n) => String(n).padStart(2, "0");

function Countdown() {
  const [left, setLeft] = useState(() => untilNewYear());
  useEffect(() => {
    const timer = setInterval(() => setLeft(untilNewYear()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="fest-count" role="timer" aria-live="off">
      <span className="fest-count-time">{two(left.hours)}<i>:</i>{two(left.minutes)}<i>:</i>{two(left.seconds)}</span>
      <span className="fest-count-label">until {left.year}</span>
    </p>
  );
}

export function FestivalGreeting({ festival }) {
  return (
    <div className="fest-greeting">
      <h2 className="fest-title">{festival.title}</h2>
      {festival.native && <p className="fest-native" lang={festival.lang}>{festival.native}</p>}
      <Ornament id={festival.id} />
      {festival.countdown && <Countdown />}
      <p className="fest-message">{festival.message} <span aria-hidden="true">✨</span></p>
    </div>
  );
}

export function FestivalButton({ festival, on, onToggle }) {
  const label = on ? `${festival.title} Switch to the normal look` : `${festival.title} Show the festival look`;
  return (
    <button type="button" className="claude-sb-item claude-sb-icon-btn fest-toggle flex items-center justify-center rounded-md" onClick={onToggle} title={label} aria-label={label} aria-pressed={on}>
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">{ICONS[festival.id]}</svg>
    </button>
  );
}

// ── Small drawings ──────────────────────────────────────────────────────────

const Flame = ({ x = 0, y = 0, s = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M0-7C2.6-3.6 3.2-1.8 3.2 0A3.2 3.2 0 0 1-3.2 0C-3.2-1.8-2.4-3.8 0-7Z" fill="#ffb52e" />
    <path d="M0-3.4C1.3-1.7 1.5-.8 1.5.3a1.5 1.5 0 0 1-3 0C-1.5-.8-1.2-1.8 0-3.4Z" fill="#fff3bf" />
  </g>
);
const Diya = <><Flame x={12} y={9} /><path d="M2.5 12.6h19c-.7 4.6-4.2 7.6-9.5 7.6s-8.8-3-9.5-7.6Z" fill="#c4622d" /><path d="M2.5 12.6h19l-.4 1.8H2.9Z" fill="#e8913f" /></>;
const Lights = <><path d="M12 11V2.5M12 11l6-6M12 11l8.5 0M12 11l6 6M12 11v8.5M12 11l-6 6M12 11H3.5M12 11L6 5" stroke="#f7b733" strokeWidth="1.7" strokeLinecap="round" fill="none" /><circle cx="12" cy="11" r="2" fill="#fff1c2" /><g fill="#ff8a5c"><circle cx="15.6" cy="2.9" r="1" /><circle cx="20" cy="7.6" r="1" /><circle cx="8.4" cy="2.9" r="1" /><circle cx="4" cy="7.6" r="1" /><circle cx="15.6" cy="19" r="1" /><circle cx="8.4" cy="19" r="1" /></g></>;

const ICONS = {
  diwali: Diya,
  "tamil-new-year": <><path d="M12 11.5V20M7.5 21.2h9" stroke="#b9791f" strokeWidth="2.2" strokeLinecap="round" /><path d="M4 9.5h16c-.8 3-3.8 4.6-8 4.6S4.8 12.5 4 9.5Z" fill="#dba037" /><Flame x={12} y={6.8} s={0.85} /><Flame x={5.5} y={7.6} s={0.55} /><Flame x={18.5} y={7.6} s={0.55} /></>,
  "new-year": Lights,
  "new-year-eve": <><circle cx="12" cy="13" r="8.5" fill="#fff6de" stroke="#d9a441" strokeWidth="1.9" /><path d="M12 13V7.6M12 13L9.4 8.8" stroke="#5b4320" strokeWidth="1.7" strokeLinecap="round" /><path d="M10 2.3h4" stroke="#d9a441" strokeWidth="2.2" strokeLinecap="round" /></>,
  pongal: <><path d="M6.5 8.2C5 6 7.2 4.2 8.8 5.2 9.6 3 13 2.8 13.8 4.8c2-1 4.4.9 3.7 3.4Z" fill="#fff" stroke="#d8c7a6" strokeWidth=".7" /><path d="M6 8.2h12l-1 2.2c2.3 1.4 3 3.2 3 5 0 3.6-3.4 5.8-8 5.8s-8-2.2-8-5.8c0-1.8.7-3.6 3-5Z" fill="#bf5b2c" /><path d="M4.5 14.5l1.9 1.5 1.9-1.5 1.9 1.5 1.8-1.5 1.9 1.5 1.9-1.5 1.9 1.5 1.8-1.5" stroke="#ffe3b0" strokeWidth="1.1" fill="none" /></>,
  holi: <><path d="M5 11.2C6 7 9 5.2 12 4.4c3 .8 6 2.6 7 6.8Z" fill="#ec4f8f" /><circle cx="5.5" cy="5" r="1.7" fill="#f8b62b" /><circle cx="18.8" cy="4.4" r="1.5" fill="#3f9fe0" /><circle cx="12" cy="1.9" r="1.2" fill="#5cb85c" /><path d="M3 11.2h18c-.4 5.4-4 9-9 9s-8.6-3.6-9-9Z" fill="#b9692f" /><path d="M3 11.2h18l-.2 1.9H3.2Z" fill="#e0a052" /></>,
  christmas: <><path d="M12 7.2c3.6 0 4.9 2.7 5.2 5.8.2 2.3.9 3.5 2.3 4.7h-15c1.4-1.2 2.1-2.4 2.3-4.7.3-3.1 1.6-5.8 5.2-5.8Z" fill="#e9ad35" stroke="#a86f12" strokeWidth="1" strokeLinejoin="round" /><path d="M5.9 15.5h12.2" stroke="#a86f12" strokeWidth="1" /><path d="M10 18.7a2 2 0 0 0 4 0Z" fill="#a86f12" /><path d="M12 6.3C10 2.5 6.3 1.7 5.3 3.2 4.4 5 8.5 7.3 12 6.3Zm0 0c2-3.8 5.7-4.6 6.7-3.1.9 1.8-3.2 4.1-6.7 3.1Z" fill="#cf3434" /><circle cx="12" cy="5.9" r="1.5" fill="#9e2020" /></>,
};

// The line under the title: a pair of vines with the festival's own mark
// between them. The vines take the title's colour.
const MARKS = {
  diwali: <g transform="translate(-13 -15.5) scale(1.08)">{Diya}</g>,
  holi: <g>{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} rx="4" ry="6" cy="-6.4" transform={`rotate(${a})`} fill={a % 144 ? "#f08a4b" : "#ec5f8e"} />)}<circle r="3.2" fill="#f8c53a" /></g>,
  christmas: <g><path d="M-1 1C-5-9-13-9-17-7c2 1.5 2 2.6 1.5 4 2 .2 2.7 1 3 2.4C-8-1.5-5 0-1 1ZM1 1C5-9 13-9 17-7c-2 1.5-2 2.6-1.5 4-2 .2-2.7 1-3 2.4C8-1.5 5 0 1 1Z" fill="#3f7a4a" /><g fill="#d13a3a"><circle cx="-3" cy="3" r="3" /><circle cx="3.2" cy="3" r="3" /><circle cy="-1.6" r="3" /></g></g>,
  "new-year": <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><circle r="11" /><path d="M0 0V-7M0 0V-4.5M0-9.3v-.4M9.3 0h.4M0 9.3v.4M-9.3 0h-.4" /></g>,
  "new-year-eve": <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><circle r="11" /><path d="M0 0V-4.5M0 0L-3.4-6M0-9.3v-.4M9.3 0h.4M0 9.3v.4M-9.3 0h-.4" /></g>,
};
// A sikku kolam knot, for the two Tamil festivals.
const Kolam = <g fill="none" stroke="currentColor" strokeWidth="1.3"><ellipse rx="13.5" ry="5" transform="rotate(45)" /><ellipse rx="13.5" ry="5" transform="rotate(-45)" /><rect x="-6.6" y="-6.6" width="13.2" height="13.2" rx="2.5" transform="rotate(45)" /><g fill="currentColor" stroke="none"><circle r="1.3" /><circle cx="7.6" cy="-7.6" r="1" /><circle cx="-7.6" cy="-7.6" r="1" /><circle cx="7.6" cy="7.6" r="1" /><circle cx="-7.6" cy="7.6" r="1" /></g></g>;

function Ornament({ id }) {
  const vine = (
    <g>
      <path d="M18 2C34 12 50 8 60 1s24-11 34-4c6 4 3 12-3 10-4-1.3-3-6 .5-5.5M46 7C46 0 40-5 33-7M66-3C70-10 78-12 84-10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M33-7c4-3 8-1 9 2-4 1.5-7 .5-9-2ZM84-10c-4-3-8-2-10 1 4 2 8 1.5 10-1ZM52 6c1-4 5-6 8-5-1 4-4 6-8 5Z" fill="currentColor" opacity=".75" />
      <path d="M108-6l1.3 4.7L114 0l-4.7 1.3L108 6l-1.3-4.7L102 0l4.7-1.3Z" fill="currentColor" />
    </g>
  );
  return (
    <svg className="fest-ornament" viewBox="-118 -17 236 34" aria-hidden="true">
      {vine}
      <g transform="scale(-1 1)">{vine}</g>
      {MARKS[id] || Kolam}
    </svg>
  );
}
