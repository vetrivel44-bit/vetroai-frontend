// Subjects the chat draws itself, as a real diagram, instead of the model's
// freehand sketch. A sketch of a brain came out as a pile of overlapping
// circles; these are the parts in their real places.

const BRAIN = /\bbrains?\b/i;
const NOT_BRAIN = /brainstorm|brain\s*teaser|brain\s*dump|brainwash/i;

/**
 * Which built-in diagram a drawing is, or "" if the app should keep the sketch.
 * `text` is the sketch title plus its labels.
 */
export function textbookFor(text) {
  const t = String(text || "");
  if (BRAIN.test(t) && !NOT_BRAIN.test(t)) return "brain";
  if (/\bcerebellum\b/i.test(t) && /\b(lobe|brainstem|cerebrum)\b/i.test(t)) return "brain";
  if (/\b(atrium|atria)\b/i.test(t) && /\bventricl/i.test(t)) return "heart";
  if (/\bhearts?\b/i.test(t) && !/\bheartfelt\b/i.test(t)) return "heart";
  if (/\b(retina|cornea)\b/i.test(t) && /\b(lens|iris|optic)\b/i.test(t)) return "eye";
  if (/\beyes?\b/i.test(t) && /\b(diagram|section|structure|draw|sketch|label)/i.test(t)) return "eye";
  if (/\b(axon|dendrites?)\b/i.test(t)) return "neuron";
  if (/\bneurons?\b/i.test(t)) return "neuron";
  if (/\b(chloroplast|cell wall)\b/i.test(t) || /\bplant cells?\b/i.test(t)) return "cell";
  if (/\b(petal|sepal)s?\b/i.test(t) && /\b(stamen|carpel|pistil)\b/i.test(t)) return "flower";
  if (/\bflowers?\b/i.test(t) && !/\bflowering\b/i.test(t)) return "flower";
  return "";
}

export const TEXTBOOK_TITLES = {
  brain: "Human brain",
  heart: "Human heart",
  eye: "Human eye",
  neuron: "Neuron",
  cell: "Plant cell",
  flower: "Flower",
};
