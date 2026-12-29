import React from "react";
import "./ThinkSpin.css";

// A ring of dots that turns while work is in progress. The brighter dots
// lead, so the spin reads even at a small size.
export default function ThinkSpin({ label = "Working" }) {
  return (
    <span className="think-spin" role="status" aria-label={label}>
      {Array.from({ length: 8 }, (_, i) => (
        <i
          key={i}
          style={{
            transform: `rotate(${i * 45}deg) translateY(-6.5px)`,
            opacity: 0.22 + (i / 7) * 0.78,
          }}
        />
      ))}
    </span>
  );
}
