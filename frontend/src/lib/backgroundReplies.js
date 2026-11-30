// A reply keeps being written when the user opens another chat or starts a
// new one. Until then it updates the chat on screen; after that it writes
// into its own saved chat instead (App.jsx: detachReply / triggerAI), and
// opening that chat again picks the live reply back up.

/**
 * The saved chats with one chat's messages changed by `update`, the same
 * kind of value React's setMessages takes: the new messages, or a function
 * from the old ones to the new ones.
 * Returns `list` itself when nothing changed (no such chat, or the update
 * returned the same messages), so React and storage can skip the write.
 */
export function applyToSession(list, sessionId, update) {
  if (!Array.isArray(list) || !sessionId) return list;
  const i = list.findIndex((s) => s?.id === sessionId);
  if (i === -1) return list;
  const current = Array.isArray(list[i].messages) ? list[i].messages : [];
  const next = typeof update === "function" ? update(current) : update;
  if (next === current || !Array.isArray(next)) return list;
  const copy = list.slice();
  copy[i] = { ...list[i], messages: next };
  return copy;
}

/**
 * Can the reply that is running now go on in the background when the user
 * leaves its chat? Only a reply that has started streaming, isn't finished
 * or stopped, and belongs to a saved chat (not incognito, not voice).
 */
export function canContinueInBackground(reply, sessionId) {
  return Boolean(reply && sessionId && reply.started && !reply.finished && reply.canRunInBackground && !reply.ctrl?.signal?.aborted);
}
