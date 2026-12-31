import React from "react";
import pongalArt from "../assets/festivals/pongal.png";
import diwaliArt from "../assets/festivals/diwali.png";
import newYearArt from "../assets/festivals/new-year.png";
import tamilNewYearArt from "../assets/festivals/tamil-new-year.png";
import holiArt from "../assets/festivals/holi.png";

const ART_BY_THEME = {
  "new-year": newYearArt,
  pongal: pongalArt,
  diwali: diwaliArt,
  "tamil-new-year": tamilNewYearArt,
  holi: holiArt,
};

export default function FestiveScene({ theme }) {
  const artwork = ART_BY_THEME[theme];
  if (!artwork) return null;

  return (
    <div className={`festive-scene festive-scene--${theme}`} aria-hidden="true">
      <img src={artwork} alt="" draggable="false" />
    </div>
  );
}
