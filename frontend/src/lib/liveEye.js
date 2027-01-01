// Watching instead of looking once. Skydive follows the screen like a video;
// the models VetroAI can use read one picture at a time. So the watching is
// done here, in the app, many times a second and without a model:
//  - while an action is carried out: the next one starts the moment this one
//    shows, on a page that never stands still too (a moving advert kept every
//    single step waiting for two and a half seconds);
//  - while the model thinks: when the screen turns into something else, the
//    model is stopped and begins again with the new picture, instead of
//    finishing an answer about a screen that is gone.

const itemsOf = (page) => (page?.items || []).map((i) => `${i.kind}|${i.name}`);
export const pageSign = (page) => JSON.stringify([page?.url, page?.title, (page?.items || []).map((i) => [i.id, i.name, i.on ? 1 : 0])]);

/** Is this another page, or one with other things on it? A changing offer or a clock isn't. */
export function pageChanged(before, now) {
  if (!before || !now) return false;
  if (before.url !== now.url) return true;
  const a = new Set(itemsOf(before));
  const b = new Set(itemsOf(now));
  const other = [...b].filter((x) => !a.has(x)).length + [...a].filter((x) => !b.has(x)).length;
  return other >= Math.max(3, Math.round(Math.max(a.size, b.size) * 0.15));
}

const FIRST_LOOK_MS = 450; // (on a page that stands still the action itself is over by then)
const LOOK_MS = 150;
const same = (a, b) => String(a ?? "").replace(/\s+/g, " ").trim().toLowerCase() === String(b ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** Does `page` show that the action did what it should? For a click: "changed", which has to hold still a moment. */
function shows(action, before, page) {
  const item = (page.items || []).find((i) => i.id === action.id);
  if (action.action === "type" && action.id !== undefined && !(action.enter === true || action.enter === "true")) return item && same(item.value, String(action.text || "").slice(0, 80)) ? "done" : "";
  if (action.action === "select") return item && same(item.value, action.option) ? "done" : "";
  if (["click", "key", "type"].includes(action.action)) {
    const was = (before?.items || []).find((i) => i.id === action.id);
    if (action.action === "click" && item?.on && !was?.on) return "done";
    if (!before) return "";
    // A suggestion taken: its words stand in the field. A notice closed: its button is gone.
    const values = new Map(before.items?.map((i) => [i.id, i.value]));
    if (action.action === "click" && before.url === page.url && (page.items || []).some((i) => i.value && values.has(i.id) && !same(values.get(i.id), i.value))) return "done";
    return before.url !== page.url || pageChanged(before, page) || (action.action === "click" && was && !item) ? "changed" : "";
  }
  return "";
}

/**
 * Carries out an action and is back as soon as it shows on the page, or when
 * the browser says the page is still, whichever is first. `last`: the model
 * looks next, so the page gets a little longer to fill.
 * Gives { result, page }: `page` when it was seen here, else null.
 */
export async function actWatching(action, { act, look, before, last = false, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now() }) {
  let over = false;
  const acting = act(action).then((result) => { over = true; return { result: result ?? null, page: null }; }, (error) => { over = true; throw error; });
  acting.catch(() => {});
  const watching = (async () => {
    await sleep(FIRST_LOOK_MS);
    let seen = null;
    let since = 0;
    while (!over) {
      const page = await look().catch(() => null);
      if (over || !page) break;
      const shown = shows(action, before, page);
      if (shown === "done") return { result: null, page };
      if (shown && seen && pageSign(seen) === pageSign(page)) {
        if (now() - since >= (last ? 600 : 100)) return { result: null, page };
      } else since = now();
      seen = page;
      await sleep(LOOK_MS);
    }
    return acting;
  })();
  watching.catch(() => {});
  return Promise.race([acting, watching]);
}

/**
 * Watches while the model thinks. `look()` gives a frame, `changed(frame)`
 * says whether it is another screen than the one the model was given, and
 * `still(a, b)` whether two frames are the same. Calls onChange() once, when it
 * has changed and come to rest. Gives a function that ends the watching.
 */
export function watchWhileThinking({ look, changed, still, onFrame = () => {}, onChange, everyMs = 300, forMs = 4000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now() }) {
  let ended = false;
  (async () => {
    const until = now() + forMs;
    let before = null;
    while (!ended && now() < until) {
      await sleep(everyMs);
      if (ended) return;
      const frame = await look().catch(() => null);
      if (ended || !frame) continue;
      onFrame(frame);
      const other = await changed(frame);
      if (ended) return;
      if (other && before && await still(before, frame)) {
        if (ended) return;
        ended = true;
        onChange(frame);
        return;
      }
      before = other ? frame : null;
    }
  })().catch(() => {});
  return () => { ended = true; };
}
/** At most this often in a row, and in one run: a screen that always moves is taken as it is. */
export const MAX_FRESH_LOOKS = 2;
export const MAX_FRESH_LOOKS_IN_ALL = 12;
