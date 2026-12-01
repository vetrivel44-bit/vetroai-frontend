const test = require("node:test");
const assert = require("node:assert/strict");

const orchestrator = require("../src/services/AIOrchestrator");

// A document for download (the app's [FILE REQUEST] for a PDF or Word file)
// is the reply itself: the model is not told to write ```run_code first. A
// model given both wrote the code block as text and then its working-out,
// and never the document.
test("a PDF or Word request leaves out the run_code instruction; a chat keeps it", async () => {
  const doc = await orchestrator.buildSystemPrompt("chat", {
    userQuery: "Answer all the questions in this paper as a PDF",
    customInstructions: "[FILE REQUEST] The user wants this as a downloadable PDF file. VetroAI converts your reply…",
  });
  assert.doesNotMatch(doc, /write a run_code block/);
  const chat = await orchestrator.buildSystemPrompt("chat", { userQuery: "What is 17% of 2,340 compounded over 3 years?" });
  assert.match(chat, /write a run_code block/);
  const sheet = await orchestrator.buildSystemPrompt("chat", {
    userQuery: "make this an excel sheet",
    customInstructions: "[FILE REQUEST] The user wants this as a downloadable Excel file.",
  });
  assert.match(sheet, /write a run_code block/);
});
