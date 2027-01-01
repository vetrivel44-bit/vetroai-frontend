// The facts for a spreadsheet, looked up by the server in one go (backend
// tableFacts.js) while the spreadsheet opens: { rows, source, missing }, the
// heading row first, or null when they can't be looked up.

import { tidyRows } from "./sheetWork.js";

/** Weather asked for: a second look-up must not lose it ("all 38 districts of Tamil Nadu"). */
export const aboutWithWeather = (about, subject) => (/\bweather\b/i.test(subject) && !/\b(?:weather|temperature|forecast)\b/i.test(about) ? `${about}, weather` : about);

// A server that doesn't answer mustn't hold up the task: the agent looks for itself then.
const LOOK_UP_MS = 85_000;

export async function lookUpTable(api, about, { signal, zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "", fetchImpl = globalThis.fetch } = {}) {
  try {
    const res = await fetchImpl(`${api}/table-facts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ about, zone }), signal: signal && AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(LOOK_UP_MS)]) : signal });
    const data = res.ok ? (await res.json())?.data : null;
    const rows = tidyRows(data?.rows);
    return rows.length > 1 ? { rows, source: String(data.source || "").slice(0, 120), missing: Number(data.missing) || 0 } : null;
  } catch {
    signal?.throwIfAborted?.();
    return null;
  }
}
