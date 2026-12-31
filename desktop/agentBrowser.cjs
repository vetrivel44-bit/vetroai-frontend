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
//
// It has tabs, like any browser: something can be looked up in a second one
// while a half-filled form waits in the first. A site's pop-up window (a bank
// page, a seat picker) is a tab too, and still knows the page it came from.
const fs = require("node:fs");
const path = require("node:path");
const { BrowserWindow, WebContentsView, app, session } = require("electron");
const { PAGE_SCRIPT, safeFileName, MAX_ON_SCREEN, MAX_OFF_SCREEN, webAddress, browserUserAgent, browserKey, elementProblem } = require("./agentPage.cjs");

const PARTITION = "persist:vetro-browser";
const TITLE = "VetroAI's browser";
const VIEW = { width: 1280, height: 800 };
const WORLD = "vetro";
const MAX_TABS = 8;
const STRIP = 36; // the row of tabs, shown once there are two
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
  // { id, view, page, world: the page's isolated world, ignoring, from: the tab it was opened from, run }
  let tabs = [];
  let active = null;
  let nextTab = 1;
  let run = 0;
  let copied = "";
  let sessionReady = false;
  let downloads = []; // this run's: { name, state }

  const open = () => win && !win.isDestroyed();
  const contents = () => {
    if (!open()) throw new Error("VetroAI's browser window was closed.");
    if (!active) throw new Error("no tab is open");
    return active.page;
  };
  // The words the web app reads as "the person stopped it" (isControlStopped).
  const allowed = () => { if (!working || stopped) throw new Error("Computer control is disabled."); };
  const sendTo = (tab, method, params = {}) => tab.page.debugger.sendCommand(method, params);
  const send = async (method, params = {}) => {
    contents();
    const tab = active;
    await tab.ready;
    return sendTo(tab, method, params);
  };

  function showTitle() {
    if (!open()) return;
    win.setTitle(working ? `${TITLE} — ${status || "working…"}` : `${TITLE} — yours now`);
  }

  // While VetroAI works, the person's own mouse passing over this window does
  // nothing to the page. Lifted for the moment of each of its own actions, and
  // for good when it finishes, so they can pay, sign in or change something.
  async function ignorePerson(on, tab = active) {
    if (!open() || !tab || tab.ignoring === on) return;
    tab.ignoring = on;
    await tab.ready;
    await sendTo(tab, "Input.setIgnoreInputEvents", { ignore: on }).catch(() => {});
  }
  // Windows' "choose a file" box is the person's; while VetroAI works it stays shut.
  async function choosesFiles(may, tab) {
    await tab.ready.catch(() => {});
    if (!tab.page.isDestroyed()) await sendTo(tab, "Page.setInterceptFileChooserDialog", { enabled: !may }).catch(() => {});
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
    // A ticket or a receipt goes straight to Downloads: "Save as" is a window
    // VetroAI can't see. A program is never downloaded here.
    own.on("will-download", (event, item) => {
      if (!working) return;
      const name = safeFileName(item.getFilename());
      if (!name) {
        event.preventDefault();
        downloads.push({ name: String(item.getFilename()).slice(0, 80), state: "refused: a program" });
        return;
      }
      const folder = app.getPath("downloads");
      const { name: stem, ext } = path.parse(name);
      let file = path.join(folder, name);
      for (let n = 1; fs.existsSync(file) && n < 200; n++) file = path.join(folder, `${stem} (${n})${ext}`);
      item.setSavePath(file);
      const entry = { name: path.basename(file), state: "downloading" };
      downloads.push(entry);
      item.once("done", (_event, state) => { entry.state = state === "completed" ? "saved in Downloads" : "failed"; });
    });
    return own;
  }

  // ─── Tabs ────────────────────────────────────────────────────────────────

  function layout() {
    if (!open()) return;
    const [width, height] = win.getContentSize();
    const top = tabs.length > 1 ? STRIP : 0;
    for (const tab of tabs) {
      tab.view.setBounds({ x: 0, y: top, width, height: Math.max(1, height - top) });
      tab.view.setVisible(tab === active);
    }
    const row = tabs.map((tab) => ({ id: tab.id, on: tab === active, title: (tab.page.getTitle() || "New tab").slice(0, 60) }));
    win.webContents.executeJavaScript(`window.show && show(${JSON.stringify(row).replace(/</g, "\\u003c")})`).catch(() => {});
  }

  /** The tab in front, the one VetroAI works in. */
  function showTab(tab) {
    active = tab;
    layout();
    if (working && !stopped) { ignorePerson(true, tab); choosesFiles(false, tab); }
  }

  function dropTab(tab) {
    if (!tabs.includes(tab)) return;
    tabs = tabs.filter((t) => t !== tab);
    if (open()) { try { win.contentView.removeChildView(tab.view); } catch { /* gone with the window */ } }
    if (!tab.page.isDestroyed()) tab.page.close();
    if (!open()) return;
    if (active !== tab) return layout();
    // Back to the page it was opened from, where the work goes on.
    const back = tabs.find((t) => t === tab.from) || tabs.filter((t) => t.run === tab.run).pop() || tabs[tabs.length - 1];
    if (back) showTab(back);
    else { active = null; addTab(); }
  }

  async function setUp(tab, blank) {
    tab.page.debugger.attach("1.3");
    tab.page.debugger.on("message", (_event, method, params) => {
      // The page went somewhere else: its world went with it.
      if (method === "Page.fileChooserOpened") tab.fileAsked = true;
      if (method === "Runtime.executionContextsCleared" || (method === "Runtime.executionContextDestroyed" && params.executionContextId === tab.world?.id)) tab.world = null;
    });
    if (blank) await tab.page.loadURL("about:blank");
    await sendTo(tab, "Page.enable");
    await sendTo(tab, "Runtime.enable");
    // The page behaves as it would in front, with the caret and focus rings,
    // while the person's keyboard stays with the window they are using.
    await sendTo(tab, "Emulation.setFocusEmulationEnabled", { enabled: true });
  }

  /** A new tab, in front. `webContents`: a window the page itself opened. */
  function addTab({ webContents = null, from = null } = {}) {
    const webPreferences = {
      partition: PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
      backgroundThrottling: false, // it works while other windows cover it
      disableDialogs: true, // a page's alert() would hold everything up
    };
    const view = new WebContentsView(webContents ? { webContents } : { webPreferences });
    view.setBackgroundColor("#ffffff");
    const page = view.webContents;
    const tab = { id: nextTab++, view, page, world: null, ignoring: false, from, run };
    tabs.push(tab);
    win.contentView.addChildView(view);
    page.on("page-title-updated", layout);
    page.on("destroyed", () => dropTab(tab)); // a pop-up that closed itself
    page.on("will-navigate", (event, url) => { if (!webAddress(url)) event.preventDefault(); });
    page.setWindowOpenHandler(({ url }) => {
      if (url && url !== "about:blank" && !webAddress(url)) return { action: "deny" };
      if (tabs.length >= MAX_TABS) {
        if (webAddress(url)) page.loadURL(webAddress(url)).catch(() => {});
        return { action: "deny" };
      }
      return {
        action: "allow",
        overrideBrowserWindowOptions: { webPreferences },
        createWindow: (options) => addTab({ webContents: options.webContents, from: tab }).page,
      };
    });
    tab.ready = setUp(tab, !webContents).catch((error) => { if (!page.isDestroyed()) throw error; });
    tab.ready.catch(() => {});
    showTab(tab);
    return tab;
  }

  const STRIP_PAGE = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><style>body{margin:0;height:${STRIP}px;display:flex;gap:4px;padding:4px 6px 0;box-sizing:border-box;background:#e9e6df;font:13px system-ui,sans-serif;overflow:hidden}div{display:flex;align-items:center;gap:6px;max-width:220px;min-width:60px;flex:1 1 0;padding:0 8px;border-radius:8px 8px 0 0;cursor:default;color:#444}div.on{background:#fff;color:#111}span{flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}b{font-weight:400;padding:0 4px;border-radius:4px}b:hover{background:#0002}</style><body><script>let n=0;const say=(what,id)=>{document.title=what+"-"+id+"-"+n++};function show(list){document.body.replaceChildren(...list.map(t=>{const d=document.createElement("div");d.className=t.on?"on":"";const s=document.createElement("span");s.textContent=t.title;const x=document.createElement("b");x.textContent="\u00d7";d.append(s,x);d.onclick=()=>say("show",t.id);x.onclick=e=>{e.stopPropagation();say("close",t.id)};return d}))}</script>`)}`;

  async function ensure() {
    if (open()) return;
    prepareSession();
    win = new BrowserWindow({
      ...VIEW, useContentSize: true, minWidth: 700, minHeight: 500, show: false, title: TITLE, icon, backgroundColor: "#ffffff",
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.removeMenu();
    win.on("page-title-updated", (event) => { event.preventDefault(); showTitle(); });
    win.on("resize", layout);
    win.on("closed", () => {
      const wasWorking = working;
      const left = tabs;
      win = null; tabs = []; active = null; working = false;
      for (const tab of left) if (!tab.page.isDestroyed()) tab.page.close();
      if (wasWorking) onClosed();
    });
    // The row of tabs is the person's to click once VetroAI has finished.
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event) => event.preventDefault());
    win.webContents.on("page-title-updated", (_event, said) => {
      const [, what, id] = String(said).match(/^(show|close)-(\d+)-/) || [];
      const tab = tabs.find((t) => t.id === Number(id));
      if (!tab || (working && !stopped)) return;
      if (what === "show") showTab(tab); else dropTab(tab);
    });
    await win.loadURL(STRIP_PAGE);
    await addTab().ready;
  }

  const tabOf = (id) => {
    const tab = tabs.find((t) => t.id === Number(id) && t.run === run);
    if (!tab) throw new Error(`there is no tab ${id}. Open: ${tabs.filter((t) => t.run === run).map((t) => t.id).join(", ")}`);
    return tab;
  };

  async function worldId() {
    const tab = active;
    await tab?.ready;
    if (tab.world) return tab.world.id;
    const { frameTree } = await sendTo(tab, "Page.getFrameTree");
    const { executionContextId } = await sendTo(tab, "Page.createIsolatedWorld", { frameId: frameTree.frame.id, worldName: WORLD });
    await sendTo(tab, "Runtime.evaluate", { contextId: executionContextId, expression: PAGE_SCRIPT });
    tab.world = { id: executionContextId };
    return executionContextId;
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
        if (active) active.world = null;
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

  // The drawn pointer goes there first, so a click is seen where it happens.
  let pointerAt = null;
  async function pointTo(x, y, click) {
    const from = pointerAt;
    pointerAt = { x, y };
    const time = await inPage(`pointer(${x}, ${y}, ${click}, ${JSON.stringify(from)})`).catch(() => 0);
    if (time > 0) await sleep(Math.min(300, time));
  }

  async function mouseAt(x, y, { button = "left", clicks = 1 } = {}) {
    await pointTo(x, y, true);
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
    const { width, height } = active.view.getBounds();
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
      // In a tab of its own, the page it was on stays as it is.
      if (/^(?:new|true)$/i.test(String(action.tab ?? "")) && contents().getURL() !== "about:blank") {
        if (tabs.length >= MAX_TABS) throw new Error(`${MAX_TABS} tabs are open: close one first`);
        await addTab({ from: active }).ready;
      }
      const page = contents();
      // Not awaited to the last picture: a slow advert must not hold it up.
      let failed = "";
      // (A page that sends you on, or a download, also ends "aborted": that is fine.)
      page.loadURL(address).catch((error) => { if (/^ERR_(?:NAME|CONNECTION|ADDRESS|INTERNET|TIMED|SSL|CERT|EMPTY|TUNNEL|PROXY)/.test(error?.code || "")) failed = error.code; });
      await settle({ quiet: 250, max: 3000, load: 15000 });
      if (failed) throw new Error(`the website didn't open (${failed})`);
    },
    async tab(action) {
      showTab(tabOf(action.to ?? action.id));
      await settle({ quiet: 120, max: 1000 });
    },
    async close_tab(action) {
      if (tabs.filter((t) => t.run === run).length < 2) throw new Error("this is the only tab");
      dropTab(tabOf(action.to ?? action.id ?? active.id));
      await settle({ quiet: 120, max: 1000 });
    },
    async click(action) {
      const spot = await pointOf(action);
      const tab = active;
      tab.fileAsked = false;
      await mouseAt(spot.x, spot.y, { button: ["right", "middle"].includes(action.button) ? action.button : "left", clicks: action.double ? 2 : 1 });
      await settle();
      if (tab.fileAsked) throw new Error("this asks for a file, and only the person can choose one: fill in the rest, then ask for it in \"needs\"");
    },
    async move(action) {
      const spot = await pointOf(action);
      await pointTo(spot.x, spot.y, false);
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
      const { width, height } = active.view.getBounds();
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
      await pointTo(from.x, from.y, true);
      await asVetro(async () => {
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...from });
        await send("Input.dispatchMouseEvent", { type: "mousePressed", ...from, button: "left", clickCount: 1 });
        for (let i = 1; i <= 10; i++) {
          await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x + ((to.x - from.x) * i) / 10, y: from.y + ((to.y - from.y) * i) / 10, button: "left", buttons: 1 });
          await sleep(12);
        }
        await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...to, button: "left", clickCount: 1 });
      });
      await pointTo(to.x, to.y, false);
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
    // A new job gets a tab of its own: what an earlier one left (a payment page
    // still to be paid) stays there for the person.
    async start({ label = "", carryOn = false } = {}) {
      stopped = false;
      status = label;
      await ensure();
      if (carryOn) for (const tab of tabs) tab.run = run;
      else {
        run++;
        if (active && ["", "about:blank"].includes(active.page.getURL())) active.run = run;
        else {
          if (tabs.length >= MAX_TABS) dropTab(tabs.find((t) => t !== active));
          await addTab().ready;
        }
      }
      working = true;
      downloads = [];
      await Promise.all(tabs.map((tab) => choosesFiles(false, tab)));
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
      return {
        image: `data:image/jpeg;base64,${data}`, url: url === "about:blank" ? "" : url, title: page.getTitle(), items: items || [],
        tabs: tabs.filter((t) => t.run === run).map((t) => ({ id: t.id, title: t.page.getTitle().slice(0, 80), url: t.page.getURL(), on: t === active })),
        ...(downloads.length ? { downloads: downloads.slice(-5).map((d) => ({ ...d })) } : {}),
      };
    },
    async act(action = {}) {
      allowed();
      const does = Object.hasOwn(actions, action.action) ? actions[action.action] : null;
      if (!does) throw new Error(`"${action.action}" isn't an action VetroAI's browser can take`);
      const result = await does(action);
      allowed();
      return { ok: true, ...(result || {}) };
    },
    /** The run is over: the window is the person's, as VetroAI left it. */
    async finish({ show = false } = {}) {
      working = false;
      status = "";
      if (!open()) return;
      await Promise.all(tabs.flatMap((tab) => [ignorePerson(false, tab), choosesFiles(true, tab)]));
      await inPage("hidePointer(true)").catch(() => {});
      showTitle();
      if (show) { win.show(); win.focus(); active?.page.focus(); }
    },
    close() { working = false; if (open()) win.destroy(); },
    stop() {
      stopped = true;
      for (const tab of tabs) { ignorePerson(false, tab); choosesFiles(true, tab); }
    },
  };
}

module.exports = { createAgentBrowser, TITLE };
