import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PAGE_SCRIPT, browserKey, browserUserAgent, elementProblem, webAddress } = require("../../desktop/agentPage.cjs");
const { clickBatch, createOwnMouse, giveBack, toAbsolute } = require("../../desktop/ownMouse.cjs");

test("its own browser opens web pages only", () => {
  assert.match(webAddress("redbus.in"), /^https:\/\/redbus\.in/);
  assert.match(webAddress("http://example.com/a?b=c"), /^http:\/\/example\.com/);
  for (const bad of ["file:///etc/passwd", "javascript:alert(1)", "data:text/html,x", "chrome://settings", "two words.com", ""]) assert.ok(!webAddress(bad), bad);
});

test("keys: back and reload work, the address bar isn't there", () => {
  assert.deepEqual(browserKey("LEFT", ["ALT"]), { go: "back" });
  assert.deepEqual(browserKey("F5"), { go: "reload" });
  assert.match(browserKey("L", ["CTRL"]).error, /"open"/);
  assert.ok(browserKey("ENTER").event);
});

test("sites see an ordinary browser, and a password box is refused in words the agent can use", () => {
  assert.equal(browserUserAgent("Mozilla/5.0 vetroai-desktop/1.5.0 Chrome/140.0 Electron/38.1.0 Safari/537.36"), "Mozilla/5.0 Chrome/140.0 Safari/537.36");
  assert.match(elementProblem("secret"), /filled in by the person/);
  assert.doesNotThrow(() => new Function(PAGE_SCRIPT));
});

// Taken from 0, 0 of the page, the picture was blank once a page was scrolled.
test("the picture is of the part of the page in view", () => {
  const source = readFileSync(new URL("../../desktop/agentBrowser.cjs", import.meta.url), "utf8");
  assert.match(source, /clip: \{ x: left, y: top,/);
  assert.match(PAGE_SCRIPT, /left: scrollX, top: scrollY/);
});

test("a ticket is downloaded, a program never", () => {
  const { safeFileName } = require("../../desktop/agentPage.cjs");
  assert.equal(safeFileName("Ticket 12.pdf"), "Ticket 12.pdf");
  assert.equal(safeFileName("../../a/b:c?.pdf"), "b_c_.pdf");
  for (const bad of ["setup.exe", "ticket.pdf.scr", "x.BAT", "app.apk", "", "..", "run.exe."]) assert.equal(safeFileName(bad), "", bad);
});

const SCREEN = { x: 0, y: 0, width: 1920, height: 1080 };
// What Windows does with an absolute position.
const lands = ({ dx, dy }, s) => ({ x: s.x + Math.floor((dx * s.width) / 65536), y: s.y + Math.floor((dy * s.height) / 65536) });

test("its own click lands on the very pixel, on any monitor", () => {
  for (const s of [SCREEN, { x: -1920, y: -200, width: 4480, height: 1640 }]) {
    for (const p of [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 733, y: 511 }, { x: 1919, y: 1079 }]) assert.deepEqual(lands(toAbsolute(p, s), s), p);
  }
  assert.equal(clickBatch({ x: 5, y: 5 }, SCREEN).length, 3);
  assert.equal(clickBatch({ x: 5, y: 5 }, SCREEN, { double: true }).length, 5);
});

test("the pointer goes back to where the person's hand has it by now", () => {
  assert.deepEqual(giveBack({ x: 100, y: 100 }, { x: 500, y: 500 }, { x: 503, y: 498 }), { x: 103, y: 98 });
});

test("it never clicks while the person is dragging", async () => {
  let checks = 0;
  const sent = [];
  let at = { x: 10, y: 20 };
  const mouse = createOwnMouse({
    position: () => at, screen: () => SCREEN, held: () => ++checks < 3,
    send: (batch) => { assert.ok(checks >= 3, "clicked during a drag"); sent.push(batch); at = { x: 700, y: 400 }; return true; },
    moveTo: (p) => { at = p; return true; },
  }, { settleMs: 0, holdLimitMs: 1000 });
  await mouse.click({ x: 700, y: 400 });
  assert.equal(sent.length, 1);
  assert.deepEqual(at, { x: 10, y: 20 });
});
