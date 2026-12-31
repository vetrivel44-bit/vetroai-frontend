import React from "react";
import { Sparkles } from "lucide-react";

const SYMBOLS = {
  "new-year": "🎆",
  christmas: "🎄",
  pongal: "🌾",
  diwali: "🪔",
  halloween: "🎃",
  thanksgiving: "🦃",
  easter: "🐣",
};

const PARTICLES = [[16, 22], [82, 18], [10, 62], [88, 66], [28, 88], [74, 90]];

export default function SeasonalGreeting({ event }) {
  if (!event) return null;
  return (
    <div className="seasonal-greeting" data-season={event.id}>
      <span className="seasonal-kicker"><Sparkles size={13} aria-hidden="true" />{event.name}</span>
      <div className="seasonal-art" aria-hidden="true">
        <span className="seasonal-art-symbol">{SYMBOLS[event.id] || "✨"}</span>
        {PARTICLES.map(([left, top], index) => (
          <span
            key={`${left}-${top}`}
            className="seasonal-particle"
            style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${index * 0.45}s` }}
          />
        ))}
      </div>
      <h2 className="seasonal-title">{event.greeting}</h2>
      <p className="seasonal-subtitle">{event.subtitle}</p>
    </div>
  );
}
