// What a web search does at each effort, in the order the person sees it.
// Quick looks once and reads the best page. Higher efforts search more widely,
// read more, and check which sources actually hold up before the answer.
// frontend/src/lib/searchProcedure.js is the same list for the moment before
// the server's first update arrives. Keep the two in step.

const PROCEDURES = {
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

const searchProcedure = (effort) => PROCEDURES[effort] || PROCEDURES.balanced;

module.exports = { searchProcedure, SEARCH_PROCEDURES: PROCEDURES };
