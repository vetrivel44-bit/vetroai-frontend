import React, { useContext, useEffect, useState } from "react";
import { OpenBlockContext, isStillStreaming } from "../../../lib/visualStream";
import { fetchPhotos } from "../../../lib/photos";
import { parseCompare, parseRatings } from "../../../lib/compareBlock";

/**
 * A ```compare block: a real photo of each thing being compared, side by
 * side, each with its name under it ("Lion 🦁", "Tiger 🐅"), at the top of a
 * "difference between" answer.
 */
// A photo is shown only once it has really loaded and is big enough to be a
// photo: one that fails or comes back as a tiny icon is skipped for the
// next result, so no broken picture is ever on the screen.
function firstGoodPhoto(images = [], timeoutMs = 8000) {
  const candidates = images.filter((img) => /^https?:|^data:image\//.test(String(img?.url || ""))).slice(0, 4);
  return candidates.reduce((chain, img) => chain.then((found) => found || new Promise((resolve) => {
    const probe = new Image();
    probe.referrerPolicy = "no-referrer";
    const timer = setTimeout(() => resolve(null), timeoutMs);
    probe.onload = () => { clearTimeout(timer); resolve(probe.naturalWidth >= 80 && probe.naturalHeight >= 80 ? img : null); };
    probe.onerror = () => { clearTimeout(timer); resolve(null); };
    probe.src = img.url;
  })), Promise.resolve(null));
}

export default function CompareBlock({ code }) {
  const streaming = isStillStreaming(useContext(OpenBlockContext), code);
  const items = parseCompare(code);
  const key = items.map((i) => i.search).join("|");
  const [photos, setPhotos] = useState({});

  useEffect(() => {
    if (streaming || !items.length) return undefined;
    let live = true;
    for (const item of items) {
      fetchPhotos(item.search)
        .then((found) => firstGoodPhoto(found.images))
        .catch(() => null)
        .then((photo) => { if (live) setPhotos((prev) => ({ ...prev, [item.search]: photo })); });
    }
    return () => { live = false; };
  }, [streaming, key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!items.length) return null;
  const settled = !streaming && items.every((item) => photos[item.search] !== undefined);
  // All or nothing: a row with a gap in it reads as broken. Without a photo
  // for every one of them, the answer simply goes on without the row.
  if (settled && items.some((item) => !photos[item.search])) return null;
  return (
    <div className={`vai-compare vai-compare-${Math.min(items.length, 4)}`} data-testid="compare-photos">
      {items.map((item) => {
        const photo = settled ? photos[item.search] : null;
        return (
          <figure key={item.search} className="vai-compare-item">
            <div className={`vai-compare-frame${photo ? "" : " is-loading"}`}>
              {photo && <img src={photo.url} alt={item.name} referrerPolicy="no-referrer" />}
            </div>
            <figcaption>
              {item.name}{item.emoji ? <span aria-hidden="true"> {item.emoji}</span> : null}
              {item.note && <small>{item.note}</small>}
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

/** A ```verdict block: the short answer to a "who/which is …?" question, as a tag. */
export function VerdictTag({ code }) {
  const text = String(code || "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!text) return null;
  return <div className="vai-verdict-row"><span className="vai-verdict">{text}</span></div>;
}

const BAR_COLOURS = ["#3b82f6", "#22c55e", "#f59e0b", "#a855f7"];

/** A ```ratings block: each feature's scores as bars, one colour per thing. */
export function RatingsBlock({ code }) {
  const streaming = isStillStreaming(useContext(OpenBlockContext), code);
  const data = parseRatings(code);
  if (!data.rows.length) return null;
  return (
    <div className="vai-ratings" data-testid="ratings">
      {data.title && <div className="vai-ratings-title">{data.title}</div>}
      {data.note && <div className="vai-ratings-note">{data.note}</div>}
      {data.rows.map((row) => (
        <div key={row.label} className="vai-ratings-row">
          <div className="vai-ratings-label">{row.label}</div>
          {row.scores.map((score, i) => (
            <div key={i} className="vai-ratings-bar">
              <span className="vai-ratings-name" style={{ color: BAR_COLOURS[i] }}>{data.items[i] || ""}</span>
              <span className="vai-ratings-track">
                <span
                  className={`vai-ratings-fill${streaming ? "" : " is-in"}`}
                  style={{ width: `${Math.max(0, Math.min(100, (score / data.max) * 100))}%`, background: BAR_COLOURS[i] }}
                />
              </span>
              <span className="vai-ratings-score">{score}</span>
            </div>
          ))}
        </div>
      ))}
      <div className="vai-ratings-legend">
        {data.items.map((name, i) => (
          <span key={name}><i style={{ background: BAR_COLOURS[i] }} />{name}</span>
        ))}
      </div>
    </div>
  );
}
