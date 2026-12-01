// A diagram a model wrote as JSON instead of Mermaid: classes with their
// relationships (a UML class diagram), or nodes with edges (a flowchart).
// Shown as it was, the user got raw JSON for "draw the class diagram"; turned
// into Mermaid here, it is drawn like any other diagram. Returns Mermaid
// source, or null when the data isn't a diagram.

const list = (...values) => values.find((v) => Array.isArray(v) && v.length) || [];
const text = (v) => (v === null || v === undefined ? "" : typeof v === "object" ? "" : String(v)).replace(/[\r\n]+/g, " ").trim();
// Mermaid identifiers: letters, digits and underscores.
const ident = (v) => text(v).replace(/[^\w]/g, "_").replace(/^(\d)/, "_$1") || "";
const quote = (v) => text(v).replace(/"/g, "'");

const VISIBILITY = { public: "+", private: "-", protected: "#", package: "~" };
const vis = (v) => {
  const s = text(v).toLowerCase();
  return VISIBILITY[s] || (/^[+\-#~]$/.test(s) ? s : "");
};

function member(m, isMethod) {
  if (typeof m === "string") {
    const s = text(m);
    return isMethod && !/\(/.test(s) ? `${s}()` : s;
  }
  if (!m || typeof m !== "object") return "";
  const name = text(m.name ?? m.id);
  if (!name) return "";
  const v = vis(m.visibility ?? m.access ?? m.modifier);
  const type = text(m.type ?? m.returnType ?? m.dataType);
  if (isMethod) {
    const params = Array.isArray(m.params ?? m.parameters) ? (m.params ?? m.parameters).map((p) => (typeof p === "string" ? p : [text(p?.name), text(p?.type)].filter(Boolean).join(" "))).join(", ") : text(m.params ?? m.parameters);
    return `${v}${name.replace(/\(.*$/, "")}(${params})${type ? ` ${type}` : ""}`;
  }
  const def = m.default ?? m.defaultValue ?? m.value;
  return `${v}${name}${type ? ` : ${type}` : ""}${def !== undefined && def !== null && typeof def !== "object" ? ` = ${text(def)}` : ""}`;
}

// UML relationship kinds → Mermaid arrows (from the "from" side).
function arrow(kind) {
  const k = text(kind).toLowerCase();
  if (/inherit|generali[sz]|extends|is-?a|subclass/.test(k)) return { a: "<|--", flip: true };
  if (/realiz|implement|interface/.test(k)) return { a: "<|..", flip: true };
  if (/compos/.test(k)) return { a: "*--" };
  if (/aggreg/.test(k)) return { a: "o--" };
  if (/depend|uses/.test(k)) return { a: "..>" };
  return { a: "-->" };
}

function classDiagram(data) {
  const classes = list(data.classes, data.entities);
  const rels = list(data.relationships, data.relations, data.associations, data.links, data.edges);
  if (!classes.length || !classes.every((c) => c && (typeof c === "string" || text(c.name ?? c.id)))) return null;
  const lines = ["classDiagram"];
  const names = new Set();
  for (const c of classes) {
    const name = ident(typeof c === "string" ? c : c.name ?? c.id);
    if (!name) continue;
    names.add(name);
    const attrs = typeof c === "object" ? list(c.attributes, c.fields, c.properties) : [];
    const methods = typeof c === "object" ? list(c.methods, c.operations, c.functions) : [];
    const stereo = typeof c === "object" ? (c.abstract || /abstract/i.test(text(c.type ?? c.kind)) ? "abstract" : /interface/i.test(text(c.type ?? c.kind)) ? "interface" : text(c.stereotype)) : "";
    lines.push(`    class ${name} {`);
    if (stereo) lines.push(`        <<${stereo.replace(/[<>«»]/g, "")}>>`);
    for (const a of attrs) { const s = member(a, false); if (s) lines.push(`        ${s}`); }
    for (const m of methods) { const s = member(m, true); if (s) lines.push(`        ${s}`); }
    lines.push("    }");
    // "parent": "User" / "extends": "User" on the class itself.
    const parent = typeof c === "object" ? ident(c.parent ?? c.extends ?? c.inherits ?? c.superclass) : "";
    if (parent) lines.push(`    ${parent} <|-- ${name}`);
  }
  for (const r of rels) {
    if (!r || typeof r !== "object") continue;
    const { a, flip } = arrow(r.type ?? r.kind ?? r.relationship);
    const label = quote(r.label ?? r.name ?? r.description);
    if (flip) {
      // Inheritance / realisation: Mermaid writes the parent first
      // ("User <|-- Student"). {"parent", "child"} says so plainly; with
      // {"from", "to"}, "from" is the subclass ("Student" → "User").
      const parent = ident(r.parent ?? r.superclass ?? r.to ?? r.target ?? r.class2);
      const child = ident(r.child ?? r.subclass ?? r.from ?? r.source ?? r.class1);
      if (parent && child) lines.push(`    ${parent} ${a} ${child}${label ? ` : ${label}` : ""}`);
      continue;
    }
    const from = ident(r.from ?? r.source ?? r.class1);
    const to = ident(r.to ?? r.target ?? r.class2);
    if (!from || !to) continue;
    const fromMult = text(r.fromMultiplicity ?? r.sourceMultiplicity ?? r.multiplicityFrom ?? r.multiplicity?.from ?? r.cardinality?.from);
    const toMult = text(r.toMultiplicity ?? r.targetMultiplicity ?? r.multiplicityTo ?? r.multiplicity?.to ?? r.cardinality?.to);
    const lm = fromMult ? ` "${quote(fromMult)}"` : "";
    const rm = toMult ? ` "${quote(toMult)}"` : "";
    lines.push(`    ${from}${lm} ${a}${rm} ${to}${label ? ` : ${label}` : ""}`);
  }
  return names.size ? lines.join("\n") : null;
}

function flowchart(data) {
  const nodes = list(data.nodes, data.steps, data.states);
  const edges = list(data.edges, data.links, data.connections, data.transitions);
  if (!nodes.length || !edges.length) return null;
  const lines = [`flowchart ${/^(LR|RL|BT|TB|TD)$/i.test(text(data.direction)) ? text(data.direction).toUpperCase() : "TD"}`];
  for (const n of nodes) {
    const id = ident(typeof n === "string" ? n : n?.id ?? n?.name);
    if (!id) continue;
    const label = quote(typeof n === "string" ? n : n?.label ?? n?.name ?? n?.title ?? n?.id);
    lines.push(`    ${id}["${label}"]`);
  }
  for (const e of edges) {
    const from = ident(e?.from ?? e?.source);
    const to = ident(e?.to ?? e?.target);
    if (!from || !to) continue;
    const label = quote(e?.label ?? e?.name ?? e?.condition);
    lines.push(`    ${from} -->${label ? `|"${label}"|` : ""} ${to}`);
  }
  return lines.length > 1 ? lines.join("\n") : null;
}

/** Mermaid source for a diagram written as JSON, or null. */
export function diagramFromJson(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const inner = data.diagram && typeof data.diagram === "object" ? data.diagram : data;
  if (list(inner.classes, inner.entities).length) return classDiagram(inner);
  return flowchart(inner);
}
