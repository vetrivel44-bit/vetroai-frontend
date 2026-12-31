const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("vetroDesktop", Object.freeze({
  platform: process.platform,
  version: "1.5.1",
  // Its pointer is separate: a click is put back where the person left the
  // mouse, so their moving it does not move VetroAI's click.
  ownMouse: true,
  getStatus: () => ipcRenderer.invoke("computer:status"),
  requestControl: () => ipcRenderer.invoke("computer:request-control"),
  allowForDispatch: (text) => ipcRenderer.invoke("computer:allow-for-dispatch", { text }),
  disableControl: () => ipcRenderer.invoke("computer:disable"),
  stepAside: () => ipcRenderer.invoke("computer:step-aside"),
  comeBack: () => ipcRenderer.invoke("computer:come-back"),
  // A run starts or ends, and what it is doing now: the glow and the pill.
  setWorking: (on, label = "") => ipcRenderer.invoke("computer:working", { on, label }),
  screenshot: () => ipcRenderer.invoke("computer:screenshot"),
  // Whether the person moved the mouse since the last screenshot or action.
  handsOn: () => ipcRenderer.invoke("computer:hands-on"),
  moveMouse: (x, y, duration = 250) => ipcRenderer.invoke("computer:move", { x, y, duration }),
  // With (x, y), moves there and clicks as one action.
  click: (button = "left", double = false, x, y) => ipcRenderer.invoke("computer:click", { button, double, x, y }),
  typeText: (text) => ipcRenderer.invoke("computer:type", { text }),
  pressKey: (key, modifiers = []) => ipcRenderer.invoke("computer:key", { key, modifiers }),
  // Scrolls at (x, y) when given: a page scrolls only under the cursor.
  scroll: (amount, x, y) => ipcRenderer.invoke("computer:scroll", { amount, x, y }),
  drag: (fromX, fromY, toX, toY, duration = 400) => ipcRenderer.invoke("computer:drag", { fromX, fromY, toX, toY, duration }),
  readClipboard: () => ipcRenderer.invoke("computer:clipboard-read"),
  writeClipboard: (text) => ipcRenderer.invoke("computer:clipboard-write", { text }),
  copy: () => ipcRenderer.invoke("computer:copy"),
  paste: (text = "") => ipcRenderer.invoke("computer:paste", { text }),
  // Opens a Start menu app by name, or a web address in the default browser.
  openApp: (app = "", url = "") => ipcRenderer.invoke("computer:open", { app, url }),
  playYouTube: (query) => ipcRenderer.invoke("computer:youtube-play", { query }),
  // VetroAI's own browser window: its own mouse and keyboard, never the person's.
  browser: Object.freeze({
    start: (label = "", { carryOn = false } = {}) => ipcRenderer.invoke("agent-browser:start", { label, carryOn }),
    look: () => ipcRenderer.invoke("agent-browser:look"),
    act: (action) => ipcRenderer.invoke("agent-browser:act", action),
    label: (label = "") => ipcRenderer.invoke("agent-browser:label", { label }),
    finish: (show = false) => ipcRenderer.invoke("agent-browser:finish", { show }),
  }),
  onStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on("computer:status-changed", handler);
    return () => ipcRenderer.removeListener("computer:status-changed", handler);
  }
}));
