// VetroAI's own browser: a window it works in with its own mouse and its own
// keyboard.
//
// Windows gives a computer one mouse pointer and one keyboard. Used for a
// ticket booking, VetroAI's clicks and the person's got in each other's way:
// the pointer jumped to the click and back, and typing went wherever the
// person had just clicked. Here nothing goes through the computer's mouse or
// keyboard at all. Clicks and keys are handed straight to the page (the
// browser's own developer protocol), so the person can go on using the
// computer, with this window behind others, and neither disturbs the other.
//
// It is also quicker and surer than pointing at a picture: the page's buttons
// and fields are read as a list, and used by number.
const { BrowserWindow, session } = require("electron");
const { PAGE_SCRIPT, MAX_ON_SCREEN, MAX_OFF_SCREEN, webAddress, browserUserAgent, browserKey, elementProblem } = require("./agentPage.cjs");

const PARTITION = "persist:vetro-browser";
const TITLE = "VetroAI's browser";
const VIEW = { width: 1280, height: 800 };
const WORLD = "vetro";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function withLimit(promise, ms, message) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })]).finally(() => clearTimeout(timer));
}

/**
 * `onClosed`: the person closed the window while VetroAI was working in it.
 * `icon`: the app's icon.
 */
function createAgentBrowser({ onClosed = () => {}, icon } = {}) {
  let win = null;
  let working = false;
  let stopped = false;
  let status = "";
  let world = null; // the page's isolated world: { id } once made
  let copied = "";
  let sessionReady = false;

  const open = () => win && !win.isDestroyed();
  const contents = () => {
    if (!open()) throw new Error("VetroAI's browser window was closed.");
    return win.webContents;
  };
  // The words the web app reads as "the person stopped it" (isControlStopped).
  const allowed = () => { if (!working || stopped) throw new Error("Computer control is disabled."); };
  const send = (method, params = {}) => contents().debugger.sendCommand(method, params);

  function showTitle() {
    if (!open()) return;
    win.setTitle(working ? `${TITLE} — ${status || "working…"}` : `${TITLE} — yours now`);
  }

  // While VetroAI works, the person's own mouse passing over this window does
  // nothing to the page. Lifted for the moment of each of its own actions, and
  // for good when it finishes, so they can pay, sign in or change something.
  let ignoring = false;
  async function ignorePerson(on) {
    if (ignoring === on || !open()) return;
    ignoring = on;
    await send("Input.setIgnoreInputEvents", { ignore: on }).catch(() => {});
  }
  async function asVetro(act) {
    await ignorePerson(false);
    try { return await act(); } finally { if (working && !stopped) await ignorePerson(true); }
  }

  function prepareSession() {
    const own = session.fromPartition(PARTITION);
    if (sessionReady) return own;
    sessionReady = true;
    own.setUserAgent(browserUserAgent(own.getUserAgent()));
    // A site gets no microphone, camera, location or notifications here.
    own.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    own.setPermissionCheckHandler(() => false);
    return own;
  }

  async function ensure() {
    if (open()) return;
    prepareSession();
    win = new BrowserWindow({
      ...VIEW, useContentSize: true, minWidth: 700, minHeight: 500, show: false, title: TITLE, icon, backgroundColor: "#ffffff",
      webPreferences: {
        partition: PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
        backgroundThrottling: false, // it works while other windows cover it
        disableDialogs: true, // a page's alert() would hold everything up
      },
    });
    win.removeMenu();
    const page = win.webContents;
    win.on("page-title-updated", (event) => { event.preventDefault(); showTitle(); });
    win.on("closed", () => {
      const wasWorking = working;
      win = null; world = null; working = false; ignoring = false;
      if (wasWorking) onClosed();
    });
    // A link that opens a new window opens here instead: one window to follow.
    page.setWindowOpenHandler(({ url }) => {
      const address = webAddress(url);
      if (address) page.loadURL(address).catch(() => {});
      return { action: "deny" };
    });
    page.on("will-navigate", (event, url) => { if (!webAddress(url)) event.preventDefault(); });
    page.debugger.attach("1.3");
    page.debugger.on("message", (_event, method, params) => {
      // The page went somewhere else: its world went with it.
      if (method === "Runtime.executionContextsCleared" || (method === "Runtime.executionContextDestroyed" && params.executionContextId === world?.id)) world = null;
    });
    await page.loadURL("about:blank");
    await send("Page.enable");
    await send("Runtime.enable");
    // The page behaves as it would in front, with the caret and focus rings,
    // while the person's keyboard stays with the window they are using.
    await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  }

  async function worldId() {
    if (world) return world.id;
    const { frameTree } = await send("Page.getFrameTree");
    const { executionContextId } = await send("Page.createIsolatedWorld", { frameId: frameTree.frame.id, worldName: WORLD });
    const made = { id: executionContextId };
    await send("Runtime.evaluate", { contextId: made.id, expression: PAGE_SCRIPT });
    world = made;
    return made.id;
  }
  // Runs one of the page script's functions. Tried again once on a page that
  // was just replaced by the next one.
  async function inPage(expression, { awaitPromise = false } = {}) {
    for (let attempt = 0; ; attempt++) {
      try {
        const { result, exceptionDetails } = await send("Runtime.evaluate", { contextId: await worldId(), expression: `window.__vetro.${expression}`, returnByValue: true, awaitPromise });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
        return result.value;
      } catch (error) {
        if (attempt >= 2 || !open()) throw error;
        world = null;
        await sleep(60);
      }
    }
  }

  /** Waits for the page to finish what an action started: a load, then no more changes. */
  async function settle({ quiet = 180, max = 2500, load = 9000 } = {}) {
    const until = Date.now() + load;
    await sleep(60); // a click's navigation has begun by now
    while (open() && contents().isLoadingMainFrame() && Date.now() < until) {
      if (stopped) return;
      await sleep(40);
    }
    if (!open() || stopped) return;
    await withLimit(inPage(`settled(${quiet}, ${max})`, { awaitPromise: true }), max + 1500, "slow").catch(() => {});
  }

  async function mouseAt(x, y, { button = "left", clicks = 1 } = {}) {
    await inPage(`pointer(${x}, ${y}, true)`).catch(() => {});
    await asVetro(async () => {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      for (let n = 1; n <= clicks; n++) {
        await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, clickCount: n });
        await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, clickCount: n });
      }
    });
  }

  // Screenshot pixels are the page's own: the picture is taken at that size.
  const at = (action, nx = "x", ny = "y") => {
    const x = Number(action[nx]);
    const y = Number(action[ny]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Say which item to use: give its id, or x and y.");
    const [width, height] = win.getContentSize();
    return { x: Math.max(0, Math.min(width - 1, x)), y: Math.max(0, Math.min(height - 1, y)) };
  };
  async function pointOf(action) {
    if (action.id === undefined || action.id === null || action.id === "") return at(action);
    const found = await inPage(`point(${Number(action.id) || 0})`);
    if (found.error) throw new Error(elementProblem(found.error));
    return found;
  }

  async function typeInto(action) {
    const text = String(action.text ?? "");
    if (text.length > 5000) throw new Error("Typing is limited to 5,000 characters per action.");
    const picked = action.id !== undefined && action.id !== null && action.id !== "";
    if (picked || (action.x !== undefined && action.y !== undefined)) {
      const spot = await pointOf(action);
      if (spot.secret) throw new Error(elementProblem("secret"));
      if (picked) {
        const set = await inPage(`setPicker(${Number(action.id)}, ${JSON.stringify(text)})`);
        if (set?.error) throw new Error(set.error);
        if (set === true) return;
      }
      await mouseAt(spot.x, spot.y);
      await sleep(40);
    }
    const focus = await inPage("focus()");
    if (focus.secret) throw new Error(elementProblem("secret"));
    if (!focus.field && !focus.frame) throw new Error("the cursor isn't in a text box: give the id of the box to type in");
    await asVetro(async () => {
      if (action.clear) await key("A", ["CTRL"]);
      if (text) await send("Input.insertText", { text });
      else if (action.clear) await key("BACKSPACE");
      // Boxes that suggest as you type listen for a key, not for text arriving.
      if (text) await send("Input.dispatchKeyEvent", { type: "keyUp", key: text.slice(-1) });
    });
  }

  async function key(name, modifiers = []) {
    const pressed = browserKey(name, modifiers);
    if (pressed.error) throw new Error(pressed.error);
    if (pressed.go) {
      const page = contents();
      if (pressed.go === "reload") page.reload();
      else if (pressed.go === "back" && page.navigationHistory.canGoBack()) page.navigationHistory.goBack();
      else if (pressed.go === "forward" && page.navigationHistory.canGoForward()) page.navigationHistory.goForward();
      else throw new Error(`there is no page to go ${pressed.go} to`);
      return;
    }
    const { text, commands, ...event } = pressed.event;
    // One character typed as a key is still typing.
    if (text && text !== "\r" && (await inPage("focus()")).secret) throw new Error(elementProblem("secret"));
    await asVetro(async () => {
      await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...event, ...(text ? { text, unmodifiedText: text } : {}), ...(commands ? { commands } : {}) });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    });
  }

  const actions = {
    async open(action) {
      const address = webAddress(action.url);
      if (!address) throw new Error("only web addresses (https://…) can be opened in VetroAI's browser");
      const page = contents();
      // Not awaited to the last picture: a slow advert must not hold it up.
      page.loadURL(address).catch(() => {});
      await settle({ quiet: 250, max: 3000, load: 15000 });
    },
    async click(action) {
      const spot = await pointOf(action);
      await mouseAt(spot.x, spot.y, { button: ["right", "middle"].includes(action.button) ? action.button : "left", clicks: action.double ? 2 : 1 });
      await settle();
    },
    async move(action) {
      const spot = await pointOf(action);
      await inPage(`pointer(${spot.x}, ${spot.y}, false)`).catch(() => {});
      await asVetro(() => send("Input.dispatchMouseEvent", { type: "mouseMoved", x: spot.x, y: spot.y }));
      await settle({ quiet: 120, max: 800 });
    },
    async type(action) {
      await typeInto(action);
      if (action.enter === true || action.enter === "true") await key("ENTER");
      await settle();
    },
    async select(action) {
      const result = await inPage(`select(${Number(action.id) || 0}, ${JSON.stringify(String(action.option ?? action.text ?? ""))})`);
      if (result.error === "no option") throw new Error(`that list has no "${action.option}". It has: ${result.options.join(", ")}`);
      if (result.error) throw new Error(elementProblem(result.error));
      await settle();
    },
    async key(action) {
      await key(action.key, action.modifiers);
      await settle();
    },
    async scroll(action) {
      const amount = Math.max(-3000, Math.min(3000, Number(action.amount) || 0));
      const [width, height] = win.getContentSize();
      const spot = action.id != null || (action.x !== undefined && action.y !== undefined) ? await pointOf(action) : { x: width / 2, y: height / 2 };
      // A wheel turn for what only listens to the wheel (a map, a carousel).
      if (!await inPage(`scroll(${spot.x}, ${spot.y}, ${amount})`)) {
        await asVetro(async () => {
          await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: spot.x, y: spot.y, deltaX: 0, deltaY: amount });
          await sleep(80);
        });
      }
      await settle({ quiet: 150, max: 1200 });
    },
    async drag(action) {
      const from = at(action, "fromX", "fromY");
      const to = at(action, "toX", "toY");
      await inPage(`pointer(${from.x}, ${from.y}, true)`).catch(() => {});
      await asVetro(async () => {
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...from });
        await send("Input.dispatchMouseEvent", { type: "mousePressed", ...from, button: "left", clickCount: 1 });
        for (let i = 1; i <= 10; i++) {
          await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x + ((to.x - from.x) * i) / 10, y: from.y + ((to.y - from.y) * i) / 10, button: "left", buttons: 1 });
          await sleep(12);
        }
        await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...to, button: "left", clickCount: 1 });
      });
      await inPage(`pointer(${to.x}, ${to.y}, false)`).catch(() => {});
      await settle();
    },
    // Its own clipboard: what the person copied is left alone.
    async copy() {
      copied = String(await inPage("selection()") || "").slice(0, 5000);
      return { text: copied };
    },
    async paste(action) {
      await typeInto({ ...action, text: action.text ? String(action.text) : copied });
      await settle();
    },
  };

  return {
    isOpen: open,
    /** A run begins: the window appears without taking the keyboard from the person. */
    async start({ label = "" } = {}) {
      stopped = false;
      status = label;
      await ensure();
      working = true;
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.showInactive();
      showTitle();
      await ignorePerson(true);
    },
    label(text) {
      status = String(text || "").replace(/\s+/g, " ").trim().slice(0, 90);
      showTitle();
    },
    /** What is on the page now: a picture, and the items that can be used. */
    async look() {
      allowed();
      const page = contents();
      await inPage("hidePointer(true)").catch(() => {});
      let data;
      try {
        // The clip is measured from the top of the page, not of the window: at
        // 0, 0 a page scrolled down gave a picture of its top, or a blank one.
        // One picture pixel for each of the page's own, whatever the display's scaling.
        const { width, height, dpr, left, top } = await inPage("size()");
        ({ data } = await withLimit(send("Page.captureScreenshot", { format: "jpeg", quality: 72, clip: { x: left, y: top, width, height, scale: 1 / dpr }, captureBeyondViewport: false }), 8000, "The page took too long to show."));
      } finally {
        await inPage("hidePointer(false)").catch(() => {});
      }
      const items = await inPage(`list(${MAX_ON_SCREEN}, ${MAX_OFF_SCREEN})`).catch(() => []);
      allowed();
      const url = page.getURL();
      return { image: `data:image/jpeg;base64,${data}`, url: url === "about:blank" ? "" : url, title: page.getTitle(), items: items || [] };
    },
    async act(action = {}) {
      allowed();
      const run = Object.hasOwn(actions, action.action) ? actions[action.action] : null;
      if (!run) throw new Error(`"${action.action}" isn't an action VetroAI's browser can take`);
      const result = await run(action);
      allowed();
      return { ok: true, ...(result || {}) };
    },
    /** The run is over: the window is the person's, as VetroAI left it. */
    async finish({ show = false } = {}) {
      working = false;
      status = "";
      if (!open()) return;
      await ignorePerson(false);
      await inPage("hidePointer(true)").catch(() => {});
      showTitle();
      if (show) { win.show(); win.focus(); }
    },
    close() { working = false; if (open()) win.destroy(); },
    stop() {
      stopped = true;
      ignorePerson(false);
    },
  };
}

module.exports = { createAgentBrowser, TITLE };
