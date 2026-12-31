import { useCallback, useEffect, useState } from "react";
import { festivalById, festivalFor, festivalFromUrl, msToMidnight } from "../lib/festivals";

// Read once, before the app rewrites the address for the open chat.
const PREVIEW = typeof window === "undefined" ? null : festivalFromUrl(window.location.search);
const OFF_KEY = "vetroai_festival_off";

const readOff = () => { try { return localStorage.getItem(OFF_KEY); } catch { return null; } };
// "Off" is remembered for this one celebration only, so next year's shows again.
const celebration = (id) => `${id}-${new Date().getFullYear()}`;

/**
 * Today's festival for the home screen: { festival, on, toggle }. `festival` is
 * null on ordinary days; `on` is false once the person picked the plain look.
 */
export function useFestival() {
  // Only the id is kept: setting the same id again doesn't redraw the app.
  const [id, setId] = useState(() => (PREVIEW || festivalFor())?.id || null);
  const [off, setOff] = useState(readOff);

  useEffect(() => {
    if (PREVIEW) return undefined;
    let timer;
    const check = () => {
      clearTimeout(timer);
      setId(festivalFor()?.id || null);
      // Timers sleep with the laptop, so coming back to the tab checks as well.
      timer = setTimeout(check, msToMidnight() + 50);
    };
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
    };
  }, []);

  const on = Boolean(id) && off !== celebration(id);
  const toggle = useCallback(() => {
    const next = on ? celebration(id) : null;
    try { if (next) localStorage.setItem(OFF_KEY, next); else localStorage.removeItem(OFF_KEY); } catch { /* private mode: lasts until reload */ }
    setOff(next);
  }, [id, on]);

  return { festival: festivalById(id), on, toggle };
}
