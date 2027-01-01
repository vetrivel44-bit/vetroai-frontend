// Chess on any board on the screen, at the speed of a clock.
//
// Asking the AI for every move took 3 to 6 seconds each, and it plays chess
// badly: a 3 minute game was lost on time. Now the AI only finds the board
// once ("play_chess"). From there the board is read here, from the picture:
// which squares are empty, and which have a white or a black piece. With the
// position known before, that is enough to know the move that was played.
// Stockfish (the full one, as in Chess Arena's Master) finds the answer, and two clicks play it.
// It works on any site or app, in VetroAI's own browser and on the screen.

const FILES = "abcdefgh";
const EMPTY = ".";
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";

/**
 * TESTING ONLY (owner's choice while VetroAI has no real users): the engine
 * may also play people who don't know it is one. Set this to false before real
 * users come: chess sites close the accounts of people who do this.
 */
export const PLAYS_ANYONE = true;

/** For the step prompt, when the goal is a game of chess. */
const chessText = (WHO) => `CHESS. You don't choose or click the moves: a fast chess engine does. Your part is only to get to the board and hand it over.
${WHO}
- As soon as the board is on the screen and the game has begun, reply {"action": "play_chess", "board": [x1, y1, x2, y2], "me": "white", "turn": "white", "opponent": "computer", "fen": "${START}", "clock": 180}
  "board": the left, top, right and bottom edge of the 64 squares only (not the frame, the names or the clocks), on the 0-1000 grid, as exactly as you can. "me": the colour you play, the one at the bottom. "turn": whose move it is now. "opponent": "computer" or "person" (add "rated": true when the screen says the game is rated). "fen": where the pieces are now, from the 8th rank to the 1st, as in FEN. "clock": the seconds left on your own clock, or null when there is none.
- It plays on until the game ends or something is in the way, and tells you. Then look: close what is in the way and send "play_chess" again with the position as it is now, or finish when the result is shown.`;

const PLAY_BOT = `- Play the COMPUTER (a bot), not a person. Unless they named a level, take the one offered. Choose the time they asked for. Start the game.
- Never join the queue for a stranger: the other player wouldn't know they face an engine, and chess sites close accounts for it. If they asked for that, play the computer and say so in the summary.`;
const PLAY_THEM = `- This game is between YOU and the user, or a friend who knows it is you. Do NOT choose "play the computer", and never join the queue for a stranger. If they gave a link, open it and join. If a game with them is on the screen already, play your side.
- Otherwise use the site's "Challenge a friend" (or "Play a friend"): the time they asked for, unrated (casual). It gives a link for the other player. Then reply {"action": "done", "success": false, "summary": "The game is ready.", "needs": "open <the whole link, exactly as shown> on your phone or in another browser, then tell me: joined"}. When they have said they joined, look at the screen and play.`;
const PLAY_ANYONE = `- They want a game against a person online. Find one the site's usual way (lichess: "Create lobby game", then casual, any side), with the time they asked for, or 5 minutes. Only an unrated (casual) game: never a rated one, so nobody loses rating points to an engine. No account is needed on lichess; don't sign in or sign up. Wait until someone has joined and the board shows a game, then play. "opponent" is "person".`;
export const chessInstructions = (goal, anyone = PLAYS_ANYONE) => chessText(knowsItsVetro(goal) ? PLAY_THEM : anyone && wantsPerson(goal) ? PLAY_ANYONE : PLAY_BOT);

/** Asked to play a game, not about the game ("how to play chess", "make a chess game"). */
export const isChessRequest = (text = "") => /\b(?:play|win|join|start)\b[\s\S]{0,50}\bchess\b|\bchess\b[\s\S]{0,30}\b(?:with|against|vs\.?)\s/i.test(String(text))
  && !/\b(?:how (?:to|do|does|can|many)|rules?|tips|teach|explain|what|why|who|which|write|make|build|create|code|design|essay|notes|history|tournament|championship)\b/i.test(String(text));

export const isChessJob = (goal = "") => /\bchess\b/i.test(String(goal)) && /\b(?:play|win|beat|game|match|bot|against|move|minutes?|min|blitz|bullet|rapid)\b/i.test(String(goal));

// The person who knows it is VetroAI: the user, or someone they name.
const KNOWN = /\b(?:with|against|vs\.?|versus|beat|challenge|invite|play)\s+(?:me|myself|us|(?:my|a|the|one of my)\s+(?:own\s+)?(?:best\s+)?(?:friends?|brother|sister|dad|father|mom|mum|mother|son|daughter|cousin|uncle|aunt|wife|husband|teacher|coach|student|classmate|colleague|family|other (?:account|phone|laptop)))\b|\bfriends?\b|\b(?:it'?s|it is|that'?s|i'?m|i am|i'?ll be) (?:just |only )?(?:me|playing|the other (?:player|side|person))\b|\b(?:they|he|she|both|we)(?: all| both)? (?:already )?(?:know|knows|agreed|agree)\b/i;
const NOT_KNOWN = /\b(?:strangers?|random(?:ly)?|anyone|anybody|someone online|online (?:players?|opponents?|people)|(?:they|he|she) (?:don'?t|doesn'?t|do not|does not) know|not (?:a |my )?friend|(?:isn'?t|not) me|without (?:them|him|her) knowing)\b/i;

/** May the engine play this person? The last thing they said about it counts. */
export function knowsItsVetro(goal = "") {
  const parts = String(goal).split("(They have since said:").reverse();
  for (const part of parts) {
    if (NOT_KNOWN.test(part)) return false;
    if (KNOWN.test(part)) return true;
  }
  return false;
}

/** Did they ask for a game against a person, whoever it is? */
export const wantsPerson = (goal = "") => /\b(?:humans?|(?:real|random|other|online|unknown) (?:person|people|players?|users?|opponents?|humans?)|strangers?|everyone|anyone|anybody|someone|somebody|online)\b/i.test(String(goal));

/** Why a game isn't played, as { summary, needs }, or null when it may be. */
export function chessRefusal(action, goal, anyone = PLAYS_ANYONE) {
  if (!/person|human|player|friend|user/i.test(String(action?.opponent || ""))) return null;
  if (!anyone && !knowsItsVetro(goal)) return { summary: "This game is against a real person, and I don't know whether they know they're playing an AI.", needs: "if it's you, or a friend who knows, tell me “it's me” or “they know” and I'll play" };
  if (action.rated === true || action.rated === "true") return { summary: "This is a rated game. Chess sites close accounts when a chess engine plays rated games against people.", needs: "start an unrated (casual) game instead, then say “go on”" };
  return null;
}

// ─── Reading the board ──────────────────────────────────────────────────────

const light = (img, x, y) => {
  const i = (Math.min(img.height - 1, Math.max(0, y | 0)) * img.width + Math.min(img.width - 1, Math.max(0, x | 0))) * 4;
  return 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
};

/** How well a frame fits: the corners of the squares have to alternate light and dark. */
function fit(img, x, y, size, inset) {
  const near = inset, far = 1 - inset;
  const s = size / 8;
  const kinds = [[], []];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    for (const [u, v] of [[near, near], [far, near], [near, far], [far, far]]) kinds[(r + c) % 2].push(light(img, x + (c + u) * s, y + (r + v) * s));
  }
  const stat = kinds.map((list) => {
    const sorted = [...list].sort((a, b) => a - b);
    const mid = sorted[sorted.length >> 1];
    return { mid, off: list.reduce((n, v) => n + Math.min(60, Math.abs(v - mid)), 0) / list.length };
  });
  return Math.abs(stat[0].mid - stat[1].mid) - 1.6 * (stat[0].off + stat[1].off);
}

/** The board's exact place near where the AI said it is: { x, y, size } in the picture's pixels, or null. */
export function findBoard(img, [x1, y1, x2, y2]) {
  const guess = { size: ((x2 - x1) + (y2 - y1)) / 2, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
  if (!(guess.size > 80)) return null;
  let best = null;
  const search = (centre, reach, sizes, step, inset) => {
    best = null;
    for (let size = centre.size - sizes; size <= centre.size + sizes; size += step) {
      for (let cx = centre.cx - reach; cx <= centre.cx + reach; cx += step) for (let cy = centre.cy - reach; cy <= centre.cy + reach; cy += step) {
        const score = fit(img, cx - size / 2, cy - size / 2, size, inset);
        if (!best || score > best.score) best = { score, size, cx, cy };
      }
    }
  };
  const unit = guess.size / 8;
  search(guess, unit * 0.6, unit * 0.9, Math.max(2, unit / 9), 0.07);
  if (best.score <= 8) return null;
  // Then closer to the lines between the squares, where a pixel off shows.
  search({ ...best }, unit / 7, unit / 5, Math.max(1, unit / 32), 0.045);
  return { x: best.cx - best.size / 2, y: best.cy - best.size / 2, size: best.size };
}

/** For each square, from the top left as shown: how uneven its middle is, and how bright. */
export function readSquares(img, board) {
  const s = board.size / 8;
  const out = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const at = (u, v) => light(img, board.x + (c + u) * s, board.y + (r + v) * s);
    const part = (from, to) => {
      const vals = [];
      for (let v = from; v < to; v += 0.05) for (let u = from; u < to; u += 0.05) vals.push(at(u, v));
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      return { mean, dev: Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) };
    };
    out.push({ dev: part(0.18, 0.84).dev, core: part(0.34, 0.72).mean });
  }
  return out;
}

/** "e4" for a square counted from the top left as shown. */
export const squareAt = (i, me) => (me === "black" ? FILES[7 - (i % 8)] + (1 + (i >> 3)) : FILES[i % 8] + (8 - (i >> 3)));
export const indexOf = (square, me) => {
  const f = FILES.indexOf(square[0]);
  const r = Number(square[1]);
  return me === "black" ? (r - 1) * 8 + (7 - f) : (8 - r) * 8 + f;
};

/** What a position looks like: 64 of ".", "w" and "b", as shown. */
export function looks(chess, me) {
  const out = [];
  for (let i = 0; i < 64; i++) out.push(chess.get(squareAt(i, me))?.color || EMPTY);
  return out.join("");
}

/**
 * What empty squares and pieces look like in this board's style, learnt from
 * a position that is known. { ok, limit, bright, wrong }: `wrong` are the
 * squares that don't look like the position given.
 */
export function learn(squares, shape) {
  const pick = (kind) => squares.filter((_q, i) => shape[i] === kind);
  const mid = (list) => { const s = [...list].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };
  const pieces = [...pick("w"), ...pick("b")].map((q) => q.dev);
  const full = mid(pieces);
  const bare = mid(pick(EMPTY).map((q) => q.dev));
  // Between the two groups where they are apart (a white queen on a light
  // square is far less uneven than a black one on it), else between their middles.
  const between = (low, high, lowMid, highMid, part) => (high - low > (highMid - lowMid) * 0.1 ? low + (high - low) * part : lowMid + (highMid - lowMid) * part);
  const limit = between(Math.max(...pick(EMPTY).map((q) => q.dev), 0), Math.min(...pieces), bare, full, 0.45);
  const cores = (kind) => pick(kind).map((q) => q.core);
  const bright = between(Math.max(...cores("b")), Math.min(...cores("w")), mid(cores("b")), mid(cores("w")), 0.5);
  const model = { limit, bright };
  const seen = see(squares, model);
  const wrong = [...seen].map((k, i) => (k === shape[i] ? -1 : i)).filter((i) => i >= 0);
  const apart = full - bare > 8 && mid(pick("w").map((q) => q.core)) - mid(pick("b").map((q) => q.core)) > 25;
  return { ...model, wrong, ok: apart && wrong.length === 0 };
}

/** The board moved by a pixel or a few until the position that is known reads as it should. */
export function settleOn(img, board, shape) {
  const s = board.size / 8;
  let best = { board, known: learn(readSquares(img, board), shape) };
  if (best.known.ok) return best;
  for (const by of [0.03, 0.06, 0.1]) for (const dz of [0, -1, 1]) for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) {
    const near = { x: board.x + (dx - dz * 4) * by * s, y: board.y + (dy - dz * 4) * by * s, size: board.size + dz * 8 * by * s };
    const known = learn(readSquares(img, near), shape);
    if (known.wrong.length < best.known.wrong.length || known.ok) best = { board: near, known };
    if (known.ok) return best;
  }
  return best;
}

export const see = (squares, { limit, bright }) => squares.map((q) => (q.dev < limit ? EMPTY : q.core > bright ? "w" : "b")).join("");

/** The legal move that makes the position look like `seen`, or null. */
export function moveSeen(chess, seen, me) {
  for (const m of chess.moves({ verbose: true })) {
    if (m.promotion && m.promotion !== "q") continue;
    chess.move(m);
    const same = looks(chess, me) === seen;
    chess.undo();
    if (same) return m;
  }
  return null;
}

/** The position the AI read, made whole: castling where the king and rook still stand at home. */
export function fullFen(fen, turn) {
  const place = String(fen || "").trim().split(/\s+/)[0] || START;
  const rows = place.split("/").map((row) => row.replace(/\d/g, (n) => ".".repeat(Number(n))));
  if (rows.length !== 8 || rows.some((r) => r.length !== 8)) return null;
  const at = (sq) => rows[8 - Number(sq[1])][FILES.indexOf(sq[0])];
  const castling = `${at("e1") === "K" ? `${at("h1") === "R" ? "K" : ""}${at("a1") === "R" ? "Q" : ""}` : ""}${at("e8") === "k" ? `${at("h8") === "r" ? "k" : ""}${at("a8") === "r" ? "q" : ""}` : ""}`;
  return `${place} ${turn === "black" ? "b" : "w"} ${castling || "-"} - 0 1`;
}

/**
 * A game that has just begun, whatever the AI took the position for (it once
 * gave white three knights, twice): the start, or up to two moves after it,
 * whichever these squares show. { fen, board, known } or null.
 */
export function justBegun(img, board, me, turn, make) {
  const game = make();
  if (turn !== "black") {
    const at = settleOn(img, board, looks(game, me));
    if (at.known.ok) return { fen: game.fen(), ...at };
  }
  const squares = readSquares(img, board);
  const fits = () => {
    const known = learn(squares, looks(game, me));
    return known.ok ? { fen: game.fen(), board, known } : null;
  };
  for (const first of game.moves()) {
    game.move(first);
    if (turn === "black") {
      const hit = fits();
      if (hit) return hit;
    } else {
      for (const second of game.moves()) {
        game.move(second);
        const hit = fits();
        if (hit) return hit;
        game.undo();
      }
    }
    game.undo();
  }
  return null;
}

/** How long to think, in ms: never so long that the clock could run out. */
export function thinkFor(secondsLeft) {
  if (secondsLeft === null || !Number.isFinite(secondsLeft)) return 1000;
  return Math.round(Math.max(40, Math.min(700, (secondsLeft * 1000) / 150 - 100)));
}

// ─── Playing ────────────────────────────────────────────────────────────────

const CLICK_TRIES = 4;
const NO_REPLY_MS = 60000; // the other side may think this long
const ODD_FOR_MS = 7000; // a board that fits no move: something is in the way

/**
 * Plays from the position given until the game ends or it can't go on.
 *   chess    chess.js game (from fullFen)
 *   look     () => picture as { data, width, height }
 *   click    (x, y, last) => click at a point of that picture; nothing to wait for after the last
 *   think    (chess, ms) => { uci } from the engine
 * Resolves to { end: "over" | "lost_sight" | "no_reply" | "not_moving" | "unclear", moves, note }.
 */
export async function playChess({ chess, me, board: guess, clock = null, look, click, think, onMove = () => {}, stopped = () => false, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now }) {
  const mine = me === "black" ? "b" : "w";
  const moves = [];
  const end = (how, note = "") => ({ end: how, moves, note });
  let img = await look();
  const found = findBoard(img, guess(img));
  if (!found) return end("unclear", "the board wasn't where you said: give its edges again, only the 64 squares");
  let { board, known } = settleOn(img, found, looks(chess, me));
  const begun = () => {
    const hit = known.ok || known.wrong.length > 24 ? null : justBegun(img, found, me, chess.turn() === "b" ? "black" : "white", () => new chess.constructor());
    if (hit) { chess.load(hit.fen); ({ board, known } = hit); }
  };
  begun();
  if (!known.ok) {
    // A piece may still have been sliding.
    await sleep(500);
    img = await look();
    ({ board, known } = settleOn(img, found, looks(chess, me)));
    begun();
    if (!known.ok) return end("unclear", known.wrong.length > 20 ? "the board can't be read there: check its edges and which colour is at the bottom" : `the position you gave doesn't match these squares: ${known.wrong.slice(0, 12).map((i) => squareAt(i, me)).join(", ")}. Look at them again`);
  }
  const read = async () => see(readSquares(await look(), board), known);
  const place = (square) => {
    const i = indexOf(square, me);
    return [board.x + ((i % 8) + 0.5) * (board.size / 8), board.y + ((i >> 3) + 0.5) * (board.size / 8)];
  };
  let used = 0; // ms of our own time
  const add = (m, spent) => { chess.move(m); moves.push(m.san); onMove({ san: m.san, mine: m.color === mine, spent, moves }); };

  while (!stopped()) {
    if (chess.isGameOver()) return end("over");
    const began = now();
    if (chess.turn() === mine) {
      const left = clock === null ? null : clock - used / 1000;
      const best = await think(chess, thinkFor(left));
      if (stopped()) break;
      const move = best && chess.moves({ verbose: true }).find((m) => m.lan === best.uci);
      if (!move) return end("unclear", "the engine gave no move");
      const before = looks(chess, me);
      chess.move(move);
      const after = looks(chess, me);
      let reply = null;
      let there = false;
      for (let n = 0; n < CLICK_TRIES && !there && !stopped(); n++) {
        await click(...place(move.from));
        await click(...place(move.to), true);
        const until = now() + 1500 + n * 500;
        let asked = false;
        let was = "";
        while (now() < until && !there && !stopped()) {
          const seen = await read();
          there = seen === after;
          // A bot may answer before the next look. Twice the same: not a piece on its way.
          if (!there && seen === was) { reply = moveSeen(chess, seen, me); there = Boolean(reply); }
          was = seen;
          // The choice of a new piece: the queen is on the square itself.
          if (!there && move.promotion && !asked && now() > until - 1200) { asked = true; await click(...place(move.to)); }
          if (!there) await sleep(40);
        }
        if (!there && was !== before && !move.promotion && n > 0) break; // moved something, but not this
      }
      chess.undo();
      if (!there) return stopped() ? end("stopped") : end("not_moving", `${move.san} was clicked but isn't on the board`);
      used += now() - began;
      add(move, now() - began);
      if (reply) add(reply, 0);
      continue;
    }
    // Their move: watched until the board fits one.
    let was = "";
    let odd = 0;
    let reply = null;
    const still = looks(chess, me);
    while (!reply && !stopped()) {
      const seen = await read();
      if (seen === still) odd = 0;
      else if (seen === was) {
        reply = moveSeen(chess, seen, me);
        if (!reply && !odd) odd = now();
        if (!reply && now() - odd > ODD_FOR_MS) return end("lost_sight", "the board fits no move now: something may be in front of it, or the game has ended");
      }
      was = seen;
      if (!reply && now() - began > NO_REPLY_MS) return end("no_reply", "the other side hasn't moved for a minute: see whether the game has ended");
      if (!reply) await sleep(seen === still ? 50 : 70);
    }
    if (reply) add(reply, now() - began);
  }
  return end("stopped");
}

/**
 * The engine for the next move: the full Stockfish (its big network, 95 MB,
 * kept after the first download) once it is loaded. Until then the small one
 * plays, so a running clock never waits for a download.
 */
export const engineFor = (fullState) => (fullState === "ready" ? "full" : "lite");

/** What the AI is told afterwards, for its next look. */
export function chessNote(result, chess, me) {
  const mine = me === "black" ? "b" : "w";
  const n = Math.ceil(result.moves.length / 2);
  const played = result.moves.length ? `Played ${n} move${n > 1 ? "s" : ""} (last: ${result.moves.slice(-2).join(" ")}). ` : "";
  if (result.end === "over") {
    const how = chess.isCheckmate() ? (chess.turn() === mine ? "Checkmate: the other side won" : "Checkmate: YOU WON") : chess.isStalemate() ? "Stalemate: a draw" : "A draw";
    return `${played}${how}. Say done, with this result`;
  }
  return `${played}Stopped playing: ${result.note}. The position now, as far as it is known: ${chess.fen().split(" ")[0]}, ${chess.turn() === "w" ? "white" : "black"} to move`;
}
