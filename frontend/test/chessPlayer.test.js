import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { chessInstructions, PLAYS_ANYONE, wantsPerson, chessNote, chessRefusal, engineFor, findBoard, fullFen, isChessJob, isChessRequest, knowsItsVetro, learn, looks, moveSeen, playChess, readSquares, settleOn, squareAt, indexOf, thinkFor } from "../src/lib/chessPlayer.js";
import { parseAgentAction } from "../src/lib/screenAgent.js";
import { isOwnBrowserJob, startPage } from "../src/lib/ownBrowser.js";

// A board drawn in memory: outlined pieces on two colours, with a frame around it.
function draw(chess, me, { x = 137, y = 61, size = 448, marks = [], theme = [238, 128], dots = [] } = {}) {
  const width = 900, height = 620;
  const data = new Uint8ClampedArray(width * height * 4).fill(40);
  const s = size / 8;
  const put = (px, py, v) => { const i = ((py | 0) * width + (px | 0)) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; };
  for (let i = 0; i < 64; i++) {
    const r = i >> 3, c = i % 8, sq = squareAt(i, me);
    const piece = chess.get(sq);
    const back = theme[(r + c) % 2] - (marks.includes(sq) ? 22 : 0);
    const R = piece ? { p: 0.24, n: 0.3, b: 0.29, r: 0.3, q: 0.36, k: 0.36 }[piece.type] : 0;
    for (let v = 0; v < s; v++) for (let u = 0; u < s; u++) {
      const d = Math.hypot(u / s - 0.5, v / s - 0.52);
      const colour = d < R - 0.05 ? (piece.color === "w" ? 250 : 45) : d < R ? (piece.color === "w" ? 30 : 15) : dots.includes(sq) && d < 0.13 ? back - 25 : back;
      put(x + c * s + u, y + r * s + v, colour + ((u * 7 + v * 13) % 5) - 2);
    }
  }
  return { data, width, height };
}

test("finds the board although its edges were given roughly", () => {
  const board = findBoard(draw(new Chess(), "white"), [128, 70, 598, 520]);
  assert.ok(Math.abs(board.x - 137) < 5 && Math.abs(board.y - 61) < 5 && Math.abs(board.size - 448) < 8, JSON.stringify(board));
  assert.equal(findBoard({ data: new Uint8ClampedArray(900 * 620 * 4).fill(90), width: 900, height: 620 }, [128, 70, 598, 520]), null);
});

test("a board a few pixels off is moved until it reads right", () => {
  const img = draw(new Chess(), "white");
  const shape = looks(new Chess(), "white");
  // The first place, further and further off, where it can't be read as it is.
  const off = [...Array(12)].map((_x, i) => ({ x: 137 - 8 - i, y: 61 + 8 + i, size: 448 })).find((b) => !learn(readSquares(img, b), shape).ok);
  assert.ok(off);
  assert.ok(settleOn(img, off, shape).known.ok);
});

test("a game just begun is recognised though the AI gave the pieces wrongly", async () => {
  for (const [me, line] of [["black", ["Nc3"]], ["white", []], ["white", ["e4", "c5"]]]) {
    const page = new Chess();
    for (const m of line) page.move(m);
    const chess = new Chess(fullFen("rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/RNBQKBNR", me));
    let n = 0;
    const r = await playChess({ chess, me, board: edges, ...site(page, me), think, onMove: () => { n++; }, stopped: () => n >= 2 });
    assert.ok(r.moves.length >= 2, `${me} ${line}: ${r.end} ${r.note}`);
  }
});

test("reads which move was played, from either side, with squares marked", () => {
  for (const me of ["white", "black"]) for (const fen of [undefined, "r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1", "8/2P3k1/8/3pP3/8/8/6K1/8 w - d6 0 1"]) {
    const chess = new Chess(fen);
    const img = draw(chess, me);
    const board = findBoard(img, [130, 66, 590, 515]);
    const known = learn(readSquares(img, board), looks(chess, me));
    assert.ok(known.ok, `${me} ${fen} ${known.wrong}`);
    for (const m of chess.moves({ verbose: true }).filter((o) => !o.promotion || o.promotion === "q")) {
      const after = new Chess(m.after);
      const squares = readSquares(draw(after, me, { marks: [m.from, m.to], dots: ["d4", "d6"].filter((q) => !after.get(q)) }), board);
      const seen = squares.map((q) => (q.dev < known.limit ? "." : q.core > known.bright ? "w" : "b")).join("");
      assert.equal(moveSeen(chess, seen, me)?.lan, m.lan, `${me} ${m.san}`);
    }
  }
  assert.equal(indexOf(squareAt(37, "black"), "black"), 37);
});

/** A chess site: takes clicks, answers with a bot's move after a moment. */
function site(chess, me, { misses = 0, bot = 30 } = {}) {
  let picked = null;
  let clicks = 0;
  return {
    get clicks() { return clicks; },
    look: async () => { await new Promise((r) => setTimeout(r, 1)); return draw(chess, me, { marks: picked ? [picked] : [] }); },
    click: async (x, y) => {
      if (++clicks <= misses) return;
      const sq = squareAt(Math.floor((y - 61) / 56) * 8 + Math.floor((x - 137) / 56), me);
      const piece = chess.get(sq);
      if (chess.turn() !== me[0]) return;
      if (piece?.color === me[0]) { picked = sq; return; }
      try { chess.move({ from: picked, to: sq, promotion: "q" }); } catch { return; }
      picked = null;
      setTimeout(() => { const all = chess.moves(); if (all.length) chess.move(all[(all.length * 7) % all.length]); }, bot);
    },
  };
}
const edges = () => [128, 70, 598, 520];
// Takes the mate, else the best capture, else the first move.
const think = async (chess) => {
  const all = chess.moves({ verbose: true });
  const best = all.find((m) => m.san.endsWith("#")) || all.filter((m) => m.captured || m.promotion).sort((a, b) => "pnbrqk".indexOf(b.captured || "p") - "pnbrqk".indexOf(a.captured || "p"))[0] || all[0];
  return { uci: best.lan };
};

test("plays on by itself to the end, without the AI", async () => {
  const start = "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1";
  const page = new Chess(start);
  const chess = new Chess(start);
  const mateFirst = await playChess({ chess, me: "white", board: edges, ...site(page, "white", { misses: 2 }), think });
  assert.equal(mateFirst.end, "over");
  assert.deepEqual(mateFirst.moves, ["Ra8#"], "a click that missed is made again");
  assert.match(chessNote(mateFirst, chess, "white"), /YOU WON/);

  const longPage = new Chess();
  const long = new Chess();
  let steps = 0;
  const seen = await playChess({ chess: long, me: "white", board: edges, ...site(longPage, "white"), think, onMove: () => { steps++; }, stopped: () => steps >= 16 });
  assert.ok(seen.moves.length >= 16);
  assert.ok(longPage.fen().startsWith(long.fen().split(" ")[0]) || longPage.history().length >= long.history().length, "it saw the same game as the page");
});

test("says so when the position was read wrongly or the board is covered", async () => {
  const wrong = new Chess("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
  const r = await playChess({ chess: wrong, me: "white", board: edges, ...site(new Chess(), "white"), think, sleep: async () => {} });
  assert.equal(r.end, "unclear");
  assert.match(r.note, /e2/);
});

test("never thinks so long that the clock runs out", () => {
  assert.equal(thinkFor(null), 1000);
  assert.equal(thinkFor(600), 700);
  assert.ok(thinkFor(60) <= 300);
  assert.equal(engineFor("downloading"), "lite");
  assert.equal(engineFor("ready"), "full");
  assert.equal(thinkFor(30), 100);
  assert.equal(thinkFor(5), 40);
});

test("a position the AI read is made whole", () => {
  assert.equal(fullFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR", "white"), "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  assert.equal(fullFen("4k2r/8/8/8/8/8/8/R3K3 w - - 0 1", "black"), "4k2r/8/8/8/8/8/8/R3K3 b Qk - 0 1");
  assert.equal(fullFen("nonsense", "white"), null);
});

test("a game of chess goes to VetroAI's own browser, against the computer", () => {
  assert.equal(isChessJob("play chess with a 3 min timer and win"), true);
  assert.equal(isChessJob("who invented chess"), false);
  assert.equal(isOwnBrowserJob("play chess and win, 5 minutes"), true);
  assert.match(startPage("play chess and win, 5 minutes"), /chess\.com\/play\/computer/);
  assert.match(startPage("play chess on lichess"), /lichess\.org/);
});

test("an action written as tags is still an action", () => {
  assert.deepEqual(parseAgentAction('<invoke_root> <parameter name="action">play_chess</parameter> <parameter name="board">[47, 70, 578, 920]</parameter> <parameter name="me">black</parameter></invoke>'), { action: "play_chess", board: [47, 70, 578, 920], me: "black" });
  assert.equal(parseAgentAction("I would click the button"), null);
});

test("with PLAYS_ANYONE off, plays the user or a friend who knows, never a stranger; never a rated game", () => {
  for (const goal of ["play chess with me, 5 minutes", "play a chess game against my friend", "play chess against a human\n(They have since said: \"it's me\". Carry on from where it stopped.)", "play chess against someone online\n(They have since said: \"they know\". Carry on from where it stopped.)"]) {
    assert.equal(knowsItsVetro(goal), true, goal);
    assert.equal(chessRefusal({ opponent: "person" }, goal, false), null);
    assert.match(chessRefusal({ opponent: "person", rated: true }, goal).summary, /rated/);
  }
  for (const goal of ["play chess for me and win", "win this chess game for me against a human", "play chess with random people online", "play chess with my friend\n(They have since said: \"no, a stranger\". Carry on from where it stopped.)", "play chess against a guy, he doesn't know"]) {
    assert.equal(knowsItsVetro(goal), false, goal);
    assert.match(chessRefusal({ opponent: "person" }, goal, false).needs, /it's me/);
  }
  assert.equal(chessRefusal({ opponent: "computer" }, "play chess and win"), null);
  assert.match(chessInstructions("play chess with me"), /Challenge a friend/);
  assert.match(chessInstructions("play chess and win"), /Play the COMPUTER/);
  assert.equal(isOwnBrowserJob("play chess with my friend"), true);
  assert.match(startPage("play chess with me"), /lichess\.org\/\?any#friend/);
  assert.match(startPage("play chess and win for me"), /play\/computer/);
});

test("only a game to play is a chess request, not a question about chess", () => {
  for (const q of ["play chess with me", "vetro join my friend's chess game", "chess against my friend 10 min"]) assert.equal(isChessRequest(q), true, q);
  for (const q of ["how to play chess", "explain the rules of chess", "make a chess game in html", "who won the chess world cup", "write an essay about chess with examples", "play music"]) assert.equal(isChessRequest(q), false, q);
});

test("while testing, it plays anyone they ask for, but still no rated game", () => {
  assert.equal(PLAYS_ANYONE, true);
  for (const goal of ["play chess against a human online", "play chess with random people", "play chess with anyone and win"]) {
    assert.equal(wantsPerson(goal), true, goal);
    assert.match(chessInstructions(goal), /against a person online/);
    assert.match(chessInstructions(goal, false), /Play the COMPUTER/);
    assert.match(startPage(goal), /lichess\.org\/\?any#hook/);
    assert.equal(chessRefusal({ opponent: "person" }, goal), null);
    assert.match(chessRefusal({ opponent: "person", rated: true }, goal).summary, /rated/);
  }
  assert.match(chessInstructions("play chess and win, 3 minutes"), /Play the COMPUTER/);
});
