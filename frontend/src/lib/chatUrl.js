// Each saved chat has its own address, /c/<id>, as in ChatGPT and Claude:
// refreshing keeps the chat open, Back and Forward move between chats, and
// the address opens the same chat on any device signed in to the account.
// A new chat, an incognito chat and a shared (read-only) chat live at "/".

const CHAT_PATH = /^\/c\/([^/?#]+)\/?$/;

// The chat id in an address's path, or null.
export function chatIdFromPath(pathname) {
  const m = CHAT_PATH.exec(String(pathname || ""));
  if (!m) return null;
  try { return decodeURIComponent(m[1]) || null; } catch { return null; }
}

// The path for a chat id ("/" for none).
export const chatPath = (id) => (id ? `/c/${encodeURIComponent(id)}` : "/");

// Only "/" and "/c/<id>" belong to the chat; any other page is left alone.
export const isChatPath = (pathname) => pathname === "/" || CHAT_PATH.test(String(pathname || ""));
