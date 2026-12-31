// The parts of VetroAI's own browser that need no Electron: what is read off a
// page, what may not be typed into, and how keys are named. agentBrowser.cjs
// uses them; frontend/test/agentBrowser.test.js checks them.

const { POINTER_CSS, POINTER_DRIVER, POINTER_MARKUP } = require("./pointerArt.cjs");

const GRID = 1000;
const MAX_ON_SCREEN = 110;
const MAX_OFF_SCREEN = 50;

// Everything below runs inside the page, in a world of its own (the page's own
// scripts can't see or change it).
//
// `list` is the whole trick to being fast and exact: the agent picks "5: button
// View seats" instead of guessing where on a picture to point, and can use a
// field further down the page without scrolling to it first.
const PAGE_SCRIPT = `(() => {
  if (window.__vetro) return;
  const state = { byId: new Map(), next: 1, ids: new WeakMap() };
  const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim();
  const FIELD = new Set(["INPUT", "TEXTAREA", "SELECT"]);
  const editable = (el) => (el.tagName === "INPUT" && !["button", "submit", "reset", "checkbox", "radio", "image", "file", "range", "color", "hidden"].includes(el.type)) || el.tagName === "TEXTAREA" || el.isContentEditable;
  const label = (el) => {
    const by = el.getAttribute("aria-labelledby");
    const named = by ? by.split(/\\s+/).map((id) => el.ownerDocument.getElementById(id)?.innerText || "").join(" ") : "";
    const own = clean(el.getAttribute("aria-label")) || clean(named);
    if (FIELD.has(el.tagName)) {
      const lab = own || clean([...(el.labels || [])].map((l) => l.innerText).join(" "));
      const beside = !lab && (el.type === "radio" || el.type === "checkbox") ? clean(el.parentElement?.innerText).slice(0, 120) : "";
      return lab || beside || clean(el.placeholder) || clean(el.title) || clean(el.name) || clean(el.id);
    }
    return own || clean(el.innerText) || clean(el.getAttribute("title")) || clean(el.querySelector("img[alt]")?.alt) || clean(el.value) || "";
  };
  // A password, card, UPI PIN or one-time code: the person's to fill in, never VetroAI's.
  const secret = (el) => {
    if (!el || !FIELD.has(el.tagName)) return false;
    if (el.type === "password") return true;
    const auto = clean(el.getAttribute("autocomplete")).toLowerCase();
    if (/^cc-|one-time-code|(?:current|new)-password/.test(auto)) return true;
    const words = [el.name, el.id, el.placeholder, el.getAttribute("aria-label"), ...[...(el.labels || [])].map((l) => l.innerText)].join(" ").toLowerCase();
    return /\\b(?:cvv|cvc|otp|one.?time (?:password|code)|card ?(?:number|no)|cardnumber|debit card|credit card|atm pin|upi pin|m-?pin|passcode|password)\\b/.test(words.replace(/[_-]/g, " "));
  };
  const seen = (el, r) => {
    if (r.width < 4 || r.height < 4) return false;
    const st = getComputedStyle(el);
    return st.visibility !== "hidden" && st.display !== "none" && Number(st.opacity) > 0.05 && st.pointerEvents !== "none";
  };
  // A radio or check box drawn by the site hides the real one; its label is what is clicked.
  const boxOf = (el) => {
    let r = el.getBoundingClientRect();
    if (el.tagName === "INPUT" && (el.type === "radio" || el.type === "checkbox") && !seen(el, r)) {
      const l = (el.labels || [])[0];
      if (l && seen(l, l.getBoundingClientRect())) return { target: l, r: l.getBoundingClientRect() };
      return null;
    }
    return seen(el, r) ? { target: el, r } : null;
  };
  const inView = (r) => r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  // Covered by something else (a dialog over the page): not clickable now.
  const covered = (el, r) => {
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
    const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    let top = document.elementFromPoint(x, y);
    while (top?.shadowRoot && top.shadowRoot.elementFromPoint(x, y) && top.shadowRoot.elementFromPoint(x, y) !== top) top = top.shadowRoot.elementFromPoint(x, y);
    if (!top) return false;
    if (el.contains(top) || top.contains(el)) return false;
    return !(top.closest("label")?.control === el);
  };
  const NATIVE = "a[href],button,input,select,textarea,summary,[contenteditable=''],[contenteditable=true],[role=button],[role=link],[role=radio],[role=checkbox],[role=tab],[role=option],[role=menuitem],[role=combobox],[role=switch],[role=gridcell],[role=textbox],[role=searchbox],[onclick],[tabindex]:not([tabindex='-1'])";
  const collect = (root, out) => {
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) collect(el.shadowRoot, out);
      if (el.matches(NATIVE)) { out.push(el); continue; }
      // Sites that make a <div> or <li> a button: the hand cursor gives it away,
      // counted once, at the outermost element that has it.
      if (["HTML", "BODY", "LABEL", "SVG", "PATH"].includes(el.tagName.toUpperCase())) continue;
      if (getComputedStyle(el).cursor === "pointer" && (!el.parentElement || getComputedStyle(el.parentElement).cursor !== "pointer")) out.push(el);
    }
    return out;
  };
  const idOf = (el) => {
    let id = state.ids.get(el);
    if (!id) { id = state.next++; state.ids.set(el, id); state.byId.set(id, el); }
    return id;
  };
  state.list = (maxIn, maxOff) => {
    const shown = [];
    const off = [];
    for (const el of collect(document, [])) {
      if (el.disabled || el.getAttribute("aria-disabled") === "true" || el.type === "hidden") continue;
      const box = boxOf(el);
      if (!box) continue;
      const visible = inView(box.r);
      if (visible ? shown.length >= maxIn : off.length >= maxOff) continue;
      if (visible && covered(box.target, box.r)) continue;
      const name = label(el).slice(0, 110);
      const field = FIELD.has(el.tagName) || el.isContentEditable;
      if (!name && !field) continue;
      const item = {
        id: idOf(el), kind: el.getAttribute("role") || (el.tagName === "A" ? "link" : el.tagName === "INPUT" ? el.type : el.tagName === "SELECT" ? "select" : el.tagName === "TEXTAREA" ? "text" : el.isContentEditable ? "text" : "button"),
        name, x: Math.round(((box.r.left + box.r.width / 2) / innerWidth) * ${GRID}), y: Math.round(((box.r.top + box.r.height / 2) / innerHeight) * ${GRID}),
      };
      if (secret(el)) item.secret = true;
      else if (el.tagName === "SELECT") { item.value = clean(el.selectedOptions[0]?.text); item.options = [...el.options].slice(0, 40).map((o) => clean(o.text).slice(0, 60)); }
      else if (editable(el)) item.value = clean(el.isContentEditable ? el.innerText : el.value).slice(0, 80);
      if (el.checked || el.getAttribute("aria-checked") === "true" || el.getAttribute("aria-selected") === "true") item.on = true;
      if (!visible) item.off = box.r.top >= innerHeight ? "below" : box.r.bottom <= 0 ? "above" : "side";
      (visible ? shown : off).push(item);
    }
    return [...shown, ...off];
  };
  const alive = (id) => {
    const el = state.byId.get(Number(id));
    return el && el.isConnected ? el : null;
  };
  // Where to click element \`id\`, scrolled into view if it has to be.
  state.point = (id) => {
    const el = alive(id);
    if (!el) return { error: "gone" };
    let box = boxOf(el);
    if (!box) return { error: "hidden" };
    if (!inView(box.r) || covered(box.target, box.r)) { box.target.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }); box = boxOf(el); }
    if (!box) return { error: "hidden" };
    if (covered(box.target, box.r)) return { error: "covered" };
    const left = Math.max(0, box.r.left), right = Math.min(innerWidth, box.r.right);
    const top = Math.max(0, box.r.top), bottom = Math.min(innerHeight, box.r.bottom);
    return { x: (left + right) / 2, y: (top + bottom) / 2, secret: secret(el), text: editable(el) };
  };
  const setNative = (el, value) => {
    const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  // A date or time box takes its value in one go; typing into it goes a part at a time.
  state.setPicker = (id, text) => {
    const el = alive(id);
    if (!el || el.tagName !== "INPUT" || !["date", "time", "month", "week", "datetime-local", "range", "color"].includes(el.type)) return false;
    setNative(el, text);
    return el.value === text || { error: "Give the value as " + ({ date: "YYYY-MM-DD", time: "HH:MM", month: "YYYY-MM", "datetime-local": "YYYY-MM-DDTHH:MM" }[el.type] || "a number") };
  };
  state.select = (id, wanted) => {
    const el = alive(id);
    if (!el) return { error: "gone" };
    if (el.tagName !== "SELECT") return { error: "not a list" };
    if (secret(el)) return { error: "secret" };
    const want = clean(wanted).toLowerCase();
    const options = [...el.options].filter((o) => !o.disabled);
    const text = (o) => clean(o.text).toLowerCase();
    const found = options.find((o) => text(o) === want) || options.find((o) => o.value.toLowerCase() === want) || options.find((o) => want && text(o).startsWith(want)) || options.find((o) => want && text(o).includes(want));
    if (!found) return { error: "no option", options: options.slice(0, 40).map((o) => clean(o.text)) };
    el.focus();
    setNative(el, found.value);
    return { ok: true, chosen: clean(found.text) };
  };
  // The field the keyboard is in, for the check before anything is typed.
  state.focus = () => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return { field: Boolean(el && editable(el)), secret: secret(el), frame: el?.tagName === "IFRAME" };
  };
  state.selection = () => {
    const el = document.activeElement;
    if (el && editable(el) && typeof el.selectionStart === "number" && !secret(el)) return el.value.slice(el.selectionStart, el.selectionEnd);
    return String(getSelection() || "");
  };
  // Resolves once the page has stopped changing for \`quiet\` ms (at most \`max\`).
  state.settled = (quiet, max) => new Promise((resolve) => {
    const started = performance.now();
    let last = started;
    const seen = new MutationObserver((list) => { if (list.some((m) => m.target?.id !== "vetro-pointer")) last = performance.now(); });
    seen.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    const tick = setInterval(() => {
      const now = performance.now();
      if ((document.readyState !== "loading" && now - last >= quiet) || now - started >= max) { clearInterval(tick); seen.disconnect(); resolve(true); }
    }, 25);
  });
  // VetroAI's own pointer: drawn in its window, so it is there to watch, and
  // the person's real one is never touched.
  // Gives the ms until it is there; \`from\`: where it was on the page before.
  state.pointer = (x, y, click, from) => {
    let p = document.getElementById("vetro-pointer");
    if (!p) {
      p = document.createElement("div");
      p.id = "vetro-pointer";
      p.setAttribute("aria-hidden", "true");
      p.style.cssText = "all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none";
      const root = p.attachShadow({ mode: "closed" });
      const look = new CSSStyleSheet();
      look.replaceSync(${JSON.stringify(POINTER_CSS)});
      root.adoptedStyleSheets = [look];
      const box = document.createElement("div");
      box.className = "vp";
      box.innerHTML = ${JSON.stringify(POINTER_MARKUP)};
      root.append(box);
      state.drive = (${POINTER_DRIVER})(box);
      document.documentElement.append(p);
    }
    p.style.display = "block";
    return state.drive.go(x, y, { click, from });
  };
  // Scrolls what is under the point (a list inside the page, or the page);
  // false when nothing there can move that way.
  state.scroll = (x, y, amount) => {
    let el = document.elementFromPoint(x, y);
    while (el?.shadowRoot?.elementFromPoint(x, y) && el.shadowRoot.elementFromPoint(x, y) !== el) el = el.shadowRoot.elementFromPoint(x, y);
    const moves = (box) => { const was = box.scrollTop; box.scrollBy({ top: amount, behavior: "instant" }); return Math.abs(box.scrollTop - was) >= 1; };
    for (; el; el = el.parentElement || el.getRootNode()?.host) {
      if (el.scrollHeight > el.clientHeight + 2 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY) && moves(el)) return true;
    }
    return document.scrollingElement ? moves(document.scrollingElement) : false;
  };
  state.size = () => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio || 1, left: scrollX, top: scrollY });
  // Out of the way for a screenshot: moving it must not look like the page changed.
  state.hidePointer = (hide) => { const p = document.getElementById("vetro-pointer"); if (p) p.style.display = hide ? "none" : "block"; };
  window.__vetro = state;
})()`;

/** The name a download is saved under, or "" for a program, which isn't downloaded. */
function safeFileName(value) {
  const name = String(value || "").split(/[\\/]/).pop().replace(/[<>:"|?*\u0000-\u001f]/g, "_").replace(/^[.\s]+|[.\s]+$/g, "").slice(-120);
  return !name || /\.(?:exe|msi|msix|appx|bat|cmd|com|scr|pif|ps1|vbs|vbe|js|jse|wsf|hta|jar|apk|dmg|pkg|deb|rpm|sh|lnk|reg|dll|iso|img|cpl|gadget|url)$/i.test(name) ? "" : name;
}

/** Only web pages are opened: never a file, a script or a browser's own page. */
function webAddress(value) {
  const text = String(value || "").trim();
  if (!text || text.length > 4000 || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    return ["http:", "https:"].includes(url.protocol) && url.hostname.includes(".") || ["localhost", "127.0.0.1"].includes(url.hostname) && ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** Without Electron's own names in it, sites treat the window as the Chrome it is. */
const browserUserAgent = (ua) => String(ua || "").replace(/\s(?:Electron|vetroai-desktop|VetroAI)\/\S+/gi, "").trim();

const KEYS = {
  ENTER: ["Enter", "Enter", 13, "\r"], RETURN: ["Enter", "Enter", 13, "\r"], TAB: ["Tab", "Tab", 9], ESCAPE: ["Escape", "Escape", 27], ESC: ["Escape", "Escape", 27],
  BACKSPACE: ["Backspace", "Backspace", 8], DELETE: ["Delete", "Delete", 46], DEL: ["Delete", "Delete", 46], SPACE: [" ", "Space", 32, " "],
  UP: ["ArrowUp", "ArrowUp", 38], DOWN: ["ArrowDown", "ArrowDown", 40], LEFT: ["ArrowLeft", "ArrowLeft", 37], RIGHT: ["ArrowRight", "ArrowRight", 39],
  ARROWUP: ["ArrowUp", "ArrowUp", 38], ARROWDOWN: ["ArrowDown", "ArrowDown", 40], ARROWLEFT: ["ArrowLeft", "ArrowLeft", 37], ARROWRIGHT: ["ArrowRight", "ArrowRight", 39],
  HOME: ["Home", "Home", 36], END: ["End", "End", 35], PAGEUP: ["PageUp", "PageUp", 33], PAGEDOWN: ["PageDown", "PageDown", 34],
};
const EDITING = { A: "selectAll", C: "copy", V: "paste", X: "cut", Z: "undo", Y: "redo" };

/**
 * What a key does in VetroAI's browser: { go: "back" | "forward" | "reload" },
 * { event } for the page, or { error } saying what to do instead.
 */
function browserKey(key, modifiers = []) {
  const name = String(key || "").trim().toUpperCase();
  const held = (Array.isArray(modifiers) ? modifiers : []).map((m) => String(m).toUpperCase());
  const ctrl = held.includes("CTRL") || held.includes("CONTROL");
  const alt = held.includes("ALT");
  const shift = held.includes("SHIFT");
  if (alt && /^(?:ARROW)?LEFT$/.test(name)) return { go: "back" };
  if (alt && /^(?:ARROW)?RIGHT$/.test(name)) return { go: "forward" };
  if (name === "F5" || (ctrl && name === "R")) return { go: "reload" };
  if ((ctrl && ["L", "T", "W", "N", "TAB", "F"].includes(name)) || ["META", "WIN", "CMD", "START"].includes(name)) {
    return { error: 'this is VetroAI\'s own browser window, with no address bar, tabs or Start menu: use {"action":"open","url":"…"} to go to an address' };
  }
  const bits = (alt ? 1 : 0) | (ctrl ? 2 : 0) | (shift ? 8 : 0);
  const known = KEYS[name];
  if (known) return { event: { key: known[0], code: known[1], windowsVirtualKeyCode: known[2], modifiers: bits, ...(known[3] && !ctrl && !alt ? { text: known[3] } : {}) } };
  if (/^[A-Z0-9]$/.test(name)) {
    const letter = /[A-Z]/.test(name);
    const text = shift || !letter ? name : name.toLowerCase();
    return { event: { key: text, code: letter ? `Key${name}` : `Digit${name}`, windowsVirtualKeyCode: name.charCodeAt(0), modifiers: bits, ...(ctrl || alt ? {} : { text }), ...(ctrl && EDITING[name] ? { commands: [EDITING[name]] } : {}) } };
  }
  return { error: `"${key}" isn't a key VetroAI can press here` };
}

/** Why an element couldn't be used, in words the agent can act on. */
function elementProblem(error) {
  switch (error) {
    case "gone": return "that item is no longer on the page: choose from the new list";
    case "hidden": return "that item can't be seen now: choose from the new list";
    case "covered": return "something is on top of that item: close it first";
    case "secret": return "a password, card, PIN or OTP box is filled in by the person, never by VetroAI: stop with done and success false, and say so in \"needs\"";
    case "not a list": return 'that item isn\'t a drop-down list: use "click"';
    default: return String(error || "it didn't work");
  }
}

module.exports = { safeFileName, PAGE_SCRIPT, GRID, MAX_ON_SCREEN, MAX_OFF_SCREEN, webAddress, browserUserAgent, browserKey, elementProblem };
