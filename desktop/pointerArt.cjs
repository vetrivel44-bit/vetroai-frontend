// VetroAI's own pointer: a rounded coral arrow with a soft light around it. It
// glides in a gentle curve, leans into the way it goes, presses down and sends
// out a ripple where it clicks, and breathes quietly while VetroAI is thinking.
// The same one in its own browser (agentPage.cjs) and over the person's screen
// (the glow window in main.cjs). frontend/src/components/screens/AgentPointer.jsx
// draws it on the live picture in the app.
//
// It is only a drawing: the person's real mouse is never this one.

const POINTER_CSS = `:host,.vp{all:initial}.vp{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none}
.vp *{pointer-events:none}
.halo{position:absolute;left:-17px;top:-16px;width:54px;height:54px;border-radius:50%;background:radial-gradient(circle,rgba(240,132,92,.42),rgba(217,119,87,.16) 46%,transparent 70%);animation:vp-breathe 2.4s ease-in-out infinite}
.arrow{position:absolute;left:-3px;top:-3px;width:30px;height:30px;transform-origin:3px 3px;filter:drop-shadow(0 2px 3px rgba(60,20,5,.38))}
.arrow svg{display:block;transform-origin:3px 3px;animation:vp-sway 2.4s ease-in-out infinite}
.ring{position:absolute;left:-22px;top:-22px;width:44px;height:44px;border-radius:50%;box-sizing:border-box;border:2.5px solid rgba(217,119,87,.95);opacity:0}
.dot{position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;background:rgba(240,132,92,.6);opacity:0}
@keyframes vp-breathe{0%,100%{opacity:.55;transform:scale(.9)}50%{opacity:1;transform:scale(1.08)}}
@keyframes vp-sway{0%,100%{transform:rotate(0)}50%{transform:rotate(-3deg)}}
@media (prefers-reduced-motion:reduce){.halo,.arrow svg{animation:none}}`;
const POINTER_MARKUP = '<div class="halo"></div><div class="ring"></div><div class="dot"></div><div class="arrow"><svg width="30" height="30" viewBox="0 0 30 30"><defs><linearGradient id="vpg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb48e"/><stop offset=".5" stop-color="#e07a55"/><stop offset="1" stop-color="#b9502f"/></linearGradient></defs><path d="M3.3 5.3C2.9 4 4 2.9 5.3 3.3L24.4 10.2C26 10.8 25.9 13 24.3 13.5L16.6 15.9C16.2 16 15.9 16.3 15.8 16.7L13.4 24.4C12.9 26 10.7 26.1 10.1 24.5Z" fill="url(#vpg)" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/></svg></div>';

/** How long a glide takes, in ms: quick, and a little longer for a longer way. */
const glideMs = (distance) => (distance < 2 ? 0 : Math.round(Math.max(120, Math.min(300, 90 + distance * 0.24))));

// Runs where the pointer is drawn. `box` is a .vp element holding POINTER_MARKUP.
// go(x, y, { click, from }) moves it and gives the ms until it is there.
const POINTER_DRIVER = `(box) => {
  let at = null;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const part = (n) => box.querySelector(n);
  const ms = ${glideMs.toString()};
  return {
    go(x, y, { click = false, from = null } = {}) {
      const start = at || from || { x: x + 70, y: y + 90 };
      const dx = x - start.x, dy = y - start.y, way = Math.hypot(dx, dy);
      const time = calm ? 0 : ms(way);
      at = { x, y };
      box.style.transform = "translate(" + x + "px," + y + "px)";
      if (time) {
        // Off the straight line by a little, like a hand; more on a long way.
        const bend = Math.min(46, way * 0.12) * (dx < 0 ? -1 : 1);
        const mx = (start.x + x) / 2 + (dy / way) * bend, my = (start.y + y) / 2 - (dx / way) * bend;
        const steps = 14, path = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps, s = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, r = 1 - s;
          path.push({ transform: "translate(" + (r * r * start.x + 2 * r * s * mx + s * s * x) + "px," + (r * r * start.y + 2 * r * s * my + s * s * y) + "px)" });
        }
        box.animate(path, { duration: time });
        const lean = Math.max(-14, Math.min(14, dx * 0.05));
        part(".arrow").animate([{ transform: "rotate(0)" }, { transform: "rotate(" + lean + "deg)", offset: .45 }, { transform: "rotate(0)" }], { duration: time + 60, easing: "ease-out" });
      }
      if (click) {
        part(".arrow").animate([{ transform: "scale(1)" }, { transform: "scale(.8)", offset: .35 }, { transform: "scale(1)" }], { duration: 230, delay: time, easing: "ease-out" });
        part(".ring").animate([{ opacity: .95, transform: "scale(.25)" }, { opacity: 0, transform: "scale(1.35)" }], { duration: 520, delay: time, easing: "cubic-bezier(.2,.7,.3,1)" });
        part(".dot").animate([{ opacity: .8, transform: "scale(.5)" }, { opacity: 0, transform: "scale(1.7)" }], { duration: 340, delay: time, easing: "ease-out" });
      }
      return time;
    },
  };
}`;

module.exports = { POINTER_CSS, POINTER_MARKUP, POINTER_DRIVER, glideMs };
