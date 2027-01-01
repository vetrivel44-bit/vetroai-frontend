// Lists that were looked up, kept: in the server's memory, and in the database
// so that they outlive a restart. What was asked is stored only as a hash.

const crypto = require("crypto");
const mongoose = require("mongoose");

const MAX = 300;
const DB_MS = 1500;
const memory = new Map(); // key -> { value, until }
const KeptList = mongoose.models.KeptList || mongoose.model("KeptList", new mongoose.Schema({
  _id: String,
  value: mongoose.Schema.Types.Mixed,
  until: { type: Date, expires: 0 },
}, { versionKey: false }));
const ready = () => mongoose.connection.readyState === 1;
const idOf = (key) => crypto.createHash("sha256").update(`1|${key}`).digest("hex");

function remember(key, value, until) {
  if (memory.size >= MAX) memory.delete(memory.keys().next().value);
  memory.set(key, { value, until });
}

async function kept(key) {
  const hit = memory.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  if (!ready()) return null;
  const row = await KeptList.findById(idOf(key)).maxTimeMS(DB_MS).lean().catch(() => null);
  if (!row?.value || !(row.until > new Date())) return null;
  remember(key, row.value, row.until.getTime());
  return row.value;
}

/** `lasting`: also in the database. */
function keep(key, value, ms, { lasting = false } = {}) {
  const until = Date.now() + ms;
  remember(key, value, until);
  if (lasting && ready()) KeptList.updateOne({ _id: idOf(key) }, { value, until: new Date(until) }, { upsert: true }).catch(() => {});
}

module.exports = { kept, keep, clearKept: () => memory.clear() };
