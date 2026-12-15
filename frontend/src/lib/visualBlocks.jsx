import React, { Suspense, useContext, useMemo } from "react";
import { Atom, ChartSpline, CircuitBoard, Telescope, Triangle, Sparkles } from "lucide-react";
import { VisualPending } from "../components/chat/visuals/VisualCard";
import { OpenBlockContext, isStillStreaming } from "./visualStream";
import { detectVisual, mightBeVisual } from "./visualDetect";
import MermaidDiagram from "../components/chat/MermaidDiagram";
import ChartBlock from "../components/chat/visuals/ChartBlock";
import WidgetBlock from "../components/chat/visuals/WidgetBlock";
import MapBlock from "../components/chat/visuals/MapBlock";
import QuizBlock from "../components/chat/visuals/QuizBlock";
import FlashcardsBlock from "../components/chat/visuals/FlashcardsBlock";
import ChoiceBlock from "../components/chat/visuals/ChoiceBlock";
import ThreeBlock from "../components/chat/visuals/ThreeBlock";
import SlidesBlock from "../components/chat/visuals/SlidesBlock";
import SketchBlock from "../components/chat/visuals/SketchBlock";
import ImageRequestBlock from "../components/chat/visuals/ImageRequestBlock";
import PhotosBlock from "../components/chat/visuals/PhotosBlock";
import CompareBlock, { RatingsBlock, VerdictTag } from "../components/chat/visuals/CompareBlock";
import OrthoBlock from "../components/chat/visuals/OrthoBlock";
import ExactBlock from "../components/chat/visuals/ExactBlock";
import MoleculeBlock from "../components/chat/visuals/MoleculeBlock";
import { renderOptics } from "./exact/optics.js";
import { renderCircuit } from "./exact/circuit.js";
import { renderGeometry } from "./exact/geometry.js";
import { renderPlot } from "./exact/plot.js";

// Which fenced code blocks are drawn as visuals instead of shown as code.
// Only these exact tags — ordinary code the user asked for (a Python script,
// a SQL query, a plain ```html or ```json snippet) always stays code:
//   ```mermaid        diagrams (flowchart, UML, ER, sequence…)
//   ```mermaid sketch the same, drawn by hand (study notes, exam answers)
//   ```chartjs        Chart.js config JSON
//   ```html widget    a self-contained interactive widget / mockup
//   ```json map       [{ name, lat, lng, notes }]
//   ```quiz           multiple-choice test (see lib/quiz.js)
//   ```flashcards     flip-card study deck (see lib/chatFlashcards.js)
//   ```choices        clarifying question with tappable answers (lib/choices.js)
//   ```3d             interactive Three.js model (lib/threeStage.js)
//   ```slides         presentation, previewed and downloaded as .pptx (lib/slides.js)
//   ```sketch         a hand-drawn picture of the thing asked for (lib/sketchSvg.js)
//   ```image          a picture to be made by the image model (lib/imageRequest.js)
//   ```photos         real photos of a person or thing, by name (lib/photos.js)
//   ```compare        a photo of each thing compared, side by side (lib/compareBlock.js)
//   ```ratings        scores out of 10 per feature, as paired bars (lib/compareBlock.js)
//   ```verdict        the short answer to a "who/which is …?" as a tag
//   ```ortho          an engineering drawing (orthographic views) of a solid (lib/ortho/)
//   ```optics         a ray diagram for a lens or mirror, worked out (lib/exact/optics.js)
//   ```circuit        a circuit diagram laid out from its connections (lib/exact/circuit.js)
//   ```geometry       a geometry figure built from the question's facts (lib/exact/geometry.js)
//   ```plot           graphs of functions from their formulas (lib/exact/plot.js)
//   ```molecule       chemical structures from SMILES (lib/exact/molecule.js)
export function renderVisualBlock({ lang, meta, code, fallback }) {
  const language = String(lang || "").toLowerCase();
  const tags = String(meta || "").toLowerCase().split(/\s+/);
  if (language === "mermaid") return <MermaidDiagram code={code} fallback={fallback} sketch={tags.some((t) => /^(sketch|hand-?drawn|handwritten)$/.test(t))} />;
  if (language === "chartjs") return <ChartBlock code={code} fallback={fallback} />;
  if (language === "html" && tags.includes("widget")) return <WidgetBlock code={code} fallback={fallback} />;
  if (language === "json" && tags.includes("map")) return <MapBlock code={code} fallback={fallback} />;
  if (language === "choices") return <ChoiceBlock code={code} fallback={fallback} />;
  if (language === "quiz") return <QuizBlock code={code} fallback={fallback} />;
  if (language === "flashcards" || language === "flashcard" || language === "cards") return <FlashcardsBlock code={code} fallback={fallback} />;
  if (language === "3d" || language === "threejs") return <ThreeBlock code={code} fallback={fallback} />;
  if (language === "sketch" || (language === "svg" && tags.includes("sketch"))) return <SketchBlock code={code} fallback={fallback} />;
  if (language === "slides" || language === "pptx" || language === "presentation") return <SlidesBlock code={code} fallback={fallback} />;
  if (language === "image") return <ImageRequestBlock code={code} />;
  if (language === "photos") return <PhotosBlock code={code} />;
  if (language === "compare") return <CompareBlock code={code} />;
  if (language === "verdict") return <VerdictTag code={code} />;
  if (language === "ratings") return <RatingsBlock code={code} />;
  if (language === "ortho" || language === "orthographic") return <OrthoBlock code={code} fallback={fallback} />;
  if (language === "optics" || language === "raydiagram") return <ExactBlock code={code} fallback={fallback} render={renderOptics} icon={Telescope} kind="ray diagram" what="ray diagram" />;
  if (language === "circuit") return <ExactBlock code={code} fallback={fallback} render={renderCircuit} icon={CircuitBoard} kind="circuit diagram" what="circuit" />;
  if (language === "geometry") return <ExactBlock code={code} fallback={fallback} render={renderGeometry} icon={Triangle} kind="figure" what="figure" />;
  if (language === "plot") return <ExactBlock code={code} fallback={fallback} render={renderPlot} icon={ChartSpline} kind="graph" what="graph" />;
  if (language === "molecule" || language === "smiles") return <MoleculeBlock code={code} fallback={fallback} />;
  // Any other tag (```chart, ```graph, untagged…): drawn when its content is
  // a visual, so the user never sees a chart's or map's raw JSON.
  if (mightBeVisual(language, code)) return <AutoVisual lang={language} code={code} fallback={fallback} />;
  return null;
}

// Loaded on first use: it renders blocks that themselves use this module.
const StructuredResponseRenderer = React.lazy(() => import("../components/structured/StructuredResponseRenderer"));

function AutoVisual({ lang, code, fallback }) {
  const pending = isStillStreaming(useContext(OpenBlockContext), code);
  const found = useMemo(() => (pending ? null : detectVisual(lang, code)), [lang, code, pending]);
  if (pending) return <VisualPending icon={Sparkles} label="Preparing visual…" />;
  if (!found) return fallback;
  const json = found.data ? JSON.stringify(found.data, null, 2) : "";
  switch (found.kind) {
    case "structured":
      return <Suspense fallback={null}><StructuredResponseRenderer response={"```json\n" + json + "\n```"} /></Suspense>;
    case "chartjs": return <ChartBlock code={json} fallback={fallback} />;
    case "map": return <MapBlock code={json} fallback={fallback} />;
    case "quiz": return <QuizBlock code={json} fallback={fallback} />;
    case "flashcards": return <FlashcardsBlock code={json} fallback={fallback} />;
    case "choices": return <ChoiceBlock code={json} fallback={fallback} />;
    case "mermaid": return <MermaidDiagram code={found.code} fallback={fallback} />;
    default: return fallback;
  }
}
