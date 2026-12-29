// A picture opened full screen from a reply (the photo gallery, a generated
// image).
//
// It has to be drawn on the page itself, not inside the reply: a reply is
// animated, and a "fixed" full-screen layer inside an animated box is pinned
// to that box instead of the screen. On a phone that left the photo stuck
// over the chat, its close button pushed off the top, with no way back.
//
// While it's open: Escape and the phone's Back gesture close it (Back closes
// the picture, not the chat), and the chat behind doesn't scroll.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const MARK = "vaiFullView";

export function useFullscreenView(open, onClose) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  const liveRef = useRef(false);
  useEffect(() => {
    if (!open) return undefined;
    liveRef.current = true;
    // One Back step for the open picture. (React's development mode mounts
    // twice; the step is only added once.)
    if (!window.history.state?.[MARK]) window.history.pushState({ ...(window.history.state || {}), [MARK]: true }, "");
    const onKey = (e) => { if (e.key === "Escape") closeRef.current?.(); };
    const onBack = () => closeRef.current?.();
    window.addEventListener("keydown", onKey);
    window.addEventListener("popstate", onBack);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      liveRef.current = false;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onBack);
      document.body.style.overflow = overflow;
      // Closed with the button, a tap or Escape: take the Back step away
      // again, so the next Back goes where it would have gone.
      setTimeout(() => {
        if (!liveRef.current && window.history.state?.[MARK]) window.history.back();
      }, 0);
    };
  }, [open]);
}

// Draws `node` on the page itself, above everything.
export const onPage = (node) => (typeof document === "undefined" ? node : createPortal(node, document.body));
