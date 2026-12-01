import React, { useContext, useEffect, useState } from "react";
import { Atom } from "lucide-react";
import VisualCard, { VisualFallback, VisualPending } from "./VisualCard";
import { DrawingBody } from "./ExactBlock";
import { saveBlob } from "../../../lib/exact/download.js";
import { OpenBlockContext, isStillStreaming } from "../../../lib/visualStream";
import { parseMolecules } from "../../../lib/exact/molecule.js";
import { drawMolecules } from "../../../lib/exact/moleculeDraw.js";

// ```molecule: chemical structures laid out from SMILES by smiles-drawer
// (loaded the first time one is shown), side by side with their names, and
// arrows between them for a reaction.

const CACHE = new Map();
export default function MoleculeBlock({ code, fallback }) {
  const pending = isStillStreaming(useContext(OpenBlockContext), code);
  const [done, setDone] = useState(null);
  useEffect(() => {
    if (pending || CACHE.has(code)) return undefined;
    let live = true;
    const { spec, error } = parseMolecules(code);
    const job = error ? Promise.resolve({ error }) : drawMolecules(spec).catch((err) => ({ error: `The SMILES couldn't be read (${err?.message || err}).` }));
    job.then((result) => {
      CACHE.set(code, result);
      if (live) setDone({ code, result });
    });
    return () => { live = false; };
  }, [code, pending]);
  const result = pending ? null : CACHE.get(code) || (done?.code === code ? done.result : null);
  if (!result) return <VisualPending icon={Atom} label="Drawing the structure…" sketch="diagram" />;
  if (result.error) return <VisualFallback what="structure" error={result.error} fallback={fallback} />;
  return (
    <VisualCard icon={Atom} title={`${result.title} · structure`} code={code} onDownload={() => saveBlob(new Blob([result.svg], { type: "image/svg+xml" }), "structure.svg")} downloadLabel="Download SVG" bodyClassName="vor-body">
      <DrawingBody result={result} kind="structure" />
    </VisualCard>
  );
}
