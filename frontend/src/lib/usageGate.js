// Stops a message before it is sent when a usage limit is already used up.
//
// The server refuses such a message anyway (backend usageService.js), but the
// app used to send it first: the person saw "Thinking… Done" and only then the
// limit notice. The app now knows the limit from the usage summary (GET
// /api/usage, refreshed after each reply) and from any refusal, and keeps the
// message in the box instead.

/**
 * The limit a summary from GET /api/usage says is used up, if any:
 * { window: "session" | "weekly", resetsAt }. The session and weekly limits
 * apply to every model; the premium one is only known from a refusal.
 */
export function blockFromSummary(summary, now = Date.now()) {
  if (!summary) return null;
  const hit = (w, name) => w && Number.isFinite(w.used) && Number.isFinite(w.limit) && w.limit > 0
    && w.used >= w.limit && Number(w.resetsAt) > now && { window: name, resetsAt: Number(w.resetsAt) };
  const hits = [hit(summary.session, "session"), hit(summary.weekly, "weekly")].filter(Boolean);
  // The one that lifts last is when a message can go again.
  return hits.sort((a, b) => b.resetsAt - a.resetsAt)[0] || null;
}

/** The block that stops a message to `model` now, or null. */
export function activeBlock(block, model, now = Date.now()) {
  if (!block || !Number(block.resetsAt) || now >= Number(block.resetsAt)) return null;
  // The premium cap stops only the model that ran into it: lighter ones still work.
  if (block.window === "premium" && block.model && block.model !== model) return null;
  return block;
}
