// Clicking in the person's own apps without their mouse getting in the way.
//
// Windows has one pointer, so a click in WhatsApp or Excel has to borrow it.
// It used to be moved, clicked and put back in separate steps, and a hand on
// the mouse in between moved the click. Windows can take a move and a click as
// one batch, with a promise that nothing the person does lands between them
// (SendInput). That is what this does; then the pointer goes back to where the
// person's hand has it by now, not to where it was.
//
// Only on Windows, and only when the system library can be reached: main.cjs
// falls back to nut-js otherwise.

const FLAGS = {
  MOVE: 0x0001, WHEEL: 0x0800, VIRTUAL_DESK: 0x4000, ABSOLUTE: 0x8000,
  left: [0x0002, 0x0004], right: [0x0008, 0x0010], middle: [0x0020, 0x0040],
};
const JUMP = FLAGS.MOVE | FLAGS.ABSOLUTE | FLAGS.VIRTUAL_DESK;

/** A pixel on the whole desktop (`screen`: x, y, width, height of all displays) as SendInput's 0-65535. */
function toAbsolute(point, screen) {
  const part = (v, from, size) => Math.max(0, Math.min(65535, Math.ceil(((v - from) * 65536) / size)));
  return { dx: part(point.x, screen.x, screen.width), dy: part(point.y, screen.y, screen.height) };
}

/** The batch for one click: there, press, release (twice for a double-click). */
function clickBatch(point, screen, { button = "left", double = false } = {}) {
  const [down, up] = FLAGS[button] || FLAGS.left;
  const press = [{ flags: down }, { flags: up }];
  return [{ ...toAbsolute(point, screen), flags: JUMP }, ...press, ...(double ? press : [])];
}

/** Where to put the pointer back: where it was, plus whatever the person moved it meanwhile. */
function giveBack(before, target, now) {
  return { x: before.x + (now.x - target.x), y: before.y + (now.y - target.y) };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Some apps look at where the pointer is when they get to the click, a little later.
const SETTLE_MS = 45;
// Never click while the person is holding a button (dragging, selecting).
const HOLD_LIMIT_MS = 4000;

/** `os`: { position, screen, send, moveTo, held } — the Windows calls; tests stand in for them. */
function createOwnMouse(os, { settleMs = SETTLE_MS, holdLimitMs = HOLD_LIMIT_MS } = {}) {
  async function borrow(target, batch) {
    const until = Date.now() + holdLimitMs;
    while (os.held() && Date.now() < until) await sleep(30);
    const before = os.position();
    os.send(batch);
    await sleep(settleMs);
    const back = giveBack(before, target, os.position());
    os.moveTo(back);
  }
  return {
    click: (point, options) => borrow(point, clickBatch(point, os.screen(), options)),
    // amount: positive scrolls down, as everywhere in the app.
    scroll: (point, amount) => borrow(point, [{ ...toAbsolute(point, os.screen()), flags: JUMP }, { flags: FLAGS.WHEEL, data: -Math.round(amount) }]),
  };
}

/** The real thing, or null where it can't be had. */
function windowsMouse(platform = process.platform) {
  if (platform !== "win32") return null;
  try {
    const koffi = require("koffi");
    const user32 = koffi.load("user32.dll");
    koffi.struct("VETRO_POINT", { x: "int32", y: "int32" });
    koffi.struct("VETRO_MOUSEINPUT", { dx: "int32", dy: "int32", mouseData: "uint32", dwFlags: "uint32", time: "uint32", dwExtraInfo: "uintptr" });
    koffi.struct("VETRO_INPUT", { type: "uint32", mi: "VETRO_MOUSEINPUT" });
    const SendInput = user32.func("uint32 __stdcall SendInput(uint32 cInputs, const VETRO_INPUT *pInputs, int cbSize)");
    const GetCursorPos = user32.func("bool __stdcall GetCursorPos(_Out_ VETRO_POINT *point)");
    const SetCursorPos = user32.func("bool __stdcall SetCursorPos(int x, int y)");
    const GetSystemMetrics = user32.func("int __stdcall GetSystemMetrics(int index)");
    const GetAsyncKeyState = user32.func("int16 __stdcall GetAsyncKeyState(int key)");
    const size = koffi.sizeof("VETRO_INPUT");
    return createOwnMouse({
      position: () => { const p = {}; if (!GetCursorPos(p)) throw new Error("The pointer's position can't be read."); return p; },
      screen: () => ({ x: GetSystemMetrics(76), y: GetSystemMetrics(77), width: GetSystemMetrics(78), height: GetSystemMetrics(79) }),
      send: (batch) => {
        const inputs = batch.map((e) => ({ type: 0, mi: { dx: e.dx || 0, dy: e.dy || 0, mouseData: (e.data || 0) >>> 0, dwFlags: e.flags, time: 0, dwExtraInfo: 0 } }));
        if (SendInput(inputs.length, inputs, size) !== inputs.length) throw new Error("Windows didn't let the click through (an app running as administrator is in front).");
      },
      moveTo: (p) => { SetCursorPos(Math.round(p.x), Math.round(p.y)); },
      held: () => [1, 2, 4].some((key) => GetAsyncKeyState(key) & 0x8000),
    });
  } catch (error) {
    console.warn("ownMouse.unavailable", error.message);
    return null;
  }
}

module.exports = { toAbsolute, clickBatch, giveBack, createOwnMouse, windowsMouse };
