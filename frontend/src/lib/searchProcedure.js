// The same steps as backend/src/services/searchProcedure.js, so the search
// card can open the moment a question is sent. The server then moves the
// current step. Keep the two lists in step.

export const SEARCH_PROCEDURES = {
  quick: [
    { id: "aim", label: "Focusing the question" },
    { id: "search", label: "Searching the sites meant for this" },
    { id: "read", label: "Reading the best page" },
    { id: "answer", label: "Writing a short answer" },
  ],
  balanced: [
    { id: "aim", label: "Working out what to look up" },
    { id: "search", label: "Searching the sites meant for this" },
    { id: "read", label: "Opening the strongest pages" },
    { id: "check", label: "Checking the sources agree" },
    { id: "answer", label: "Writing the answer" },
  ],
  deep: [
    { id: "plan", label: "Breaking the question into parts" },
    { id: "search", label: "Searching each part on trusted sites" },
    { id: "read", label: "Reading the pages, official sources first" },
    { id: "weigh", label: "Dropping anything that is not a trusted site" },
    { id: "check", label: "Keeping only what the sources support" },
    { id: "answer", label: "Writing from the sources that hold up" },
  ],
  max: [
    { id: "plan", label: "Planning the research" },
    { id: "search", label: "Searching each angle on trusted sites" },
    { id: "read", label: "Reading primary and official sources first" },
    { id: "weigh", label: "Keeping only official and established sources" },
    { id: "verify", label: "Checking the key claims against each other" },
    { id: "answer", label: "Writing the answer, and what is still uncertain" },
  ],
};

export const searchProcedure = (effort) => SEARCH_PROCEDURES[effort] || SEARCH_PROCEDURES.balanced;

export const searchPlanFor = (effort) => {
  const steps = searchProcedure(effort);
  return { effort: SEARCH_PROCEDURES[effort] ? effort : "balanced", steps, step: steps[0].id };
};
