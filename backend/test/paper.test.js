const test = require("node:test");
const assert = require("node:assert/strict");

const { config } = require("../src/config/env");
const providerManager = require("../src/services/ProviderManager");
const paper = require("../src/services/paperService");
const { tierFor } = require("../src/config/usageLimits");

const work = (i, extra = {}) => ({
  id: `https://openalex.org/W${i}`,
  doi: `https://doi.org/10.1000/test.${i}`,
  title: `Study number ${i} on microplastics`,
  publication_year: 2015 + i,
  authorships: [{ author: { display_name: `Alice ${String.fromCharCode(64 + i)}. Smith${i}` } }, { author: { display_name: "Ravi Kumar" } }, { author: { display_name: "Jan van der Berg" } }],
  primary_location: { source: { display_name: "Environmental Science Journal" } },
  biblio: { volume: "12", issue: "3", first_page: "100", last_page: "120" },
  abstract_inverted_index: { Microplastics: [0], were: [1], found: [2], in: [3], "water.": [4] },
  cited_by_count: 10 * i,
  ...extra,
});

test("the citation style is the one asked for, APA when none is named", () => {
  assert.equal(paper.citationStyle("write a research paper on AI in IEEE format"), "ieee");
  assert.equal(paper.citationStyle("research paper on climate, harvard referencing"), "harvard");
  assert.equal(paper.citationStyle("write a research paper on microplastics"), "apa");
  assert.equal(paper.citationStyle("make a paper in MLA style"), "mla");
});

test("the subject is pulled out of the request", () => {
  assert.equal(paper.paperSubject("Write a research paper on microplastics in drinking water in IEEE format as pdf and word"), "microplastics in drinking water");
  assert.equal(paper.paperSubject("can you make me a complete research paper about the impact of AI on healthcare"), "the impact of AI on healthcare");
  assert.equal(paper.paperSubject("make a research paper using these 3 papers"), "");
});

test("OpenAlex works become sources: abstract rebuilt, names split, DOI kept", () => {
  const sources = paper.parseOpenAlex({ results: [work(1), work(1), work(2, { authorships: [] }), work(3, { is_retracted: true }), work(4, { title: "" })] });
  assert.equal(sources.length, 1, "duplicates, author-less, retracted and untitled works are dropped");
  const [s] = sources;
  assert.equal(s.abstract, "Microplastics were found in water.");
  assert.deepEqual(s.authors[2], { given: "Jan", family: "van der Berg" });
  assert.equal(s.doi, "10.1000/test.1");
  assert.equal(s.pages, "100–120");
});

test("IEEE: sources are numbered in the order first cited, unknown numbers dropped", () => {
  const sources = paper.parseOpenAlex({ results: [work(1), work(2), work(3)] });
  const { texts, references } = paper.citeAndList(["Rivers carry plastic [3]. Seas too [1, 3].", "Bad cite [9]. Range [1-2]."], sources, "ieee");
  assert.equal(texts[0], "Rivers carry plastic [1]. Seas too [1], [2].");
  assert.equal(texts[1], "Bad cite. Range [2], [3].");
  assert.deepEqual(references.map((r) => r.title), [sources[2].title, sources[0].title, sources[1].title]);
  assert.match(references[0].text, /^\[1\] A\. C\. Smith3, R\. Kumar, and J\. van der Berg, "Study number 3 on microplastics," \*Environmental Science Journal\*, vol\. 12, no\. 3, pp\. 100–120, 2018, doi: 10\.1000\/test\.3\.$/);
});

test("APA: [n] becomes (Author et al., Year) and the list is alphabetical", () => {
  const sources = paper.parseOpenAlex({ results: [work(2), work(1)] });
  const { texts, references } = paper.citeAndList(["Found widely [1, 2]."], sources, "apa");
  assert.equal(texts[0], "Found widely (Smith2 et al., 2017; Smith1 et al., 2016).");
  assert.deepEqual(references.map((r) => r.n), [1, 2]);
  assert.match(references[0].text, /^Smith1, A\. A\., Kumar, R\., & van der Berg, J\. \(2016\)\. Study number 1 on microplastics\. \*Environmental Science Journal\*, \*12\*\(3\), 100–120\. https:\/\/doi\.org\/10\.1000\/test\.1$/);
});

test("a section loses its repeated heading and any references list it wrote", () => {
  const text = "## 2. Literature Review\n\nStudies agree [1].\n\n## Themes\nMore.\n\n### References\n[1] Made up, 2020.";
  assert.equal(paper.cleanSection(text, "Literature Review"), "Studies agree [1].\n\n### Themes\nMore.");
});

test("an unreadable plan falls back to the standard research-paper sections", () => {
  const plan = paper.parsePlan("not json", "write a research paper on solar cells");
  assert.equal(plan.title, "solar cells");
  assert.deepEqual(plan.sections.map((s) => s.heading), paper.DEFAULT_SECTIONS.map((s) => s.heading));
  const custom = paper.parsePlan(JSON.stringify({ title: "T", sections: [{ heading: "Abstract" }, { heading: "1. Introduction" }, { heading: "Methods" }, { heading: "Results" }, { heading: "Conclusion" }] }), "x");
  assert.deepEqual(custom.sections.map((s) => s.heading), ["Introduction", "Methods", "Results", "Conclusion"]);
});

test("the abstract and its keywords are read from the reply", () => {
  const { abstract, keywords } = paper.parseAbstract("**Abstract:** This paper reviews plastics [2].\n\nKeywords: microplastics, water, health.");
  assert.equal(abstract, "This paper reviews plastics.");
  assert.deepEqual(keywords, ["microplastics", "water", "health"]);
});

test("a research paper counts as one premium message", () => {
  assert.equal(tierFor("VetroAI Research Paper").tier, "premium");
});

test("/api/paper reads attached papers, finds real sources and writes a cited paper", async (t) => {
  const { setCourseDelays } = require("../src/services/courseService");
  setCourseDelays({ retry: 1, cooldown: 1, afterFailure: 1, secondPass: 1 });
  const app = require("../src/app");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const saved = config.sarvamApiKey;
  const realFetch = global.fetch;
  const asks = [];
  let openAlexQuery = "";
  config.sarvamApiKey = "test-key";
  global.fetch = async (url, init) => {
    const href = String(url);
    if (href.startsWith("http://127.0.0.1")) return realFetch(url, init);
    if (href.startsWith("https://api.openalex.org/")) {
      openAlexQuery = new URL(href).searchParams.get("search");
      return new Response(JSON.stringify({ results: [work(1), work(2), work(3), work(4)] }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (!href.startsWith("https://api.sarvam.ai/")) throw new Error("offline");
    const body = JSON.parse(init.body);
    const system = body.messages[0].content;
    const ask = body.messages[body.messages.length - 1].content;
    asks.push(ask);
    const section = /Write section (\d+), "([^"]+)"/.exec(ask);
    const content = /reading one academic paper/.test(system)
      ? JSON.stringify({ title: "My Attached Study", authors: ["Priya Raman"], year: 2023, venue: "Water Research", doi: "", notes: "It measured 83 particles per litre." })
      : /plan academic papers/.test(system)
      ? JSON.stringify({ title: "Microplastics in Drinking Water: A Review", keywords: ["microplastics"], sections: ["Introduction", "Literature Review", "Methodology", "Results and Analysis", "Discussion", "Conclusion"].map((heading) => ({ heading, points: ["a point"], words: 500 })) })
      : section
      ? `## ${section[1]}. ${section[2]}\n\nThe attached study found 83 particles per litre [1]. Others agree [3, 2]. A made-up one [42].`
      : "This review examines microplastics [1].\n\nKeywords: microplastics, drinking water, health";
    const frames = [{ choices: [{ delta: { content } }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }];
    return new Response(frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join("") + "data: [DONE]\n\n", { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  t.after(() => {
    global.fetch = realFetch;
    config.sarvamApiKey = saved;
    const s = providerManager.providers.sarvam;
    s.isSuspended = false;
    s.consecutiveErrors = 0;
  });

  const res = await realFetch(`${baseUrl}/api/paper`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: "Write a research paper on microplastics in drinking water in IEEE format",
      papers: [{ name: "[PDF: study.pdf]", text: "Microplastics in tap water. ".repeat(40) }],
      provider: "Sarvam 105B",
      modelLabel: "Sarvam 105B",
    }),
  });
  const events = (await res.text()).split("\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
  const of = (type) => events.filter((e) => e.type === type).map((e) => e.data);

  assert.equal(openAlexQuery, "microplastics in drinking water");
  assert.equal(of("sources")[0].attached, 1);
  assert.equal(of("sources")[0].count, 5);
  assert.equal(of("plan")[0].sections.length, 6);
  assert.equal(of("section").length, 6);
  const done = of("done")[0];
  assert.ok(done, JSON.stringify(events.filter((e) => e.type === "error")));
  assert.equal(done.style, "ieee");
  assert.equal(done.written, 6);
  assert.match(done.markdown, /^# Microplastics in Drinking Water: A Review/);
  assert.match(done.markdown, /\*\*Abstract\*\* — This review examines microplastics\./);
  assert.match(done.markdown, /## 1\. Introduction\n\nThe attached study found 83 particles per litre \[1\]\. Others agree \[2\], \[3\]\. A made-up one\./);
  assert.match(done.markdown, /## References\n\n\[1\] P\. Raman, "My Attached Study," \*Water Research\*, 2023\./);
  // Only the cited sources are listed: the attached paper and OpenAlex works 2 and 1.
  assert.deepEqual(done.references.map((r) => r.title), ["My Attached Study", "Study number 2 on microplastics", "Study number 1 on microplastics"]);
  // Every section is given the real sources to cite.
  assert.match(asks.find((a) => /Write section 2,/.test(a)), /SOURCES \(cite as \[n\]\):\n\[1\] Raman \(2023\)\. My Attached Study\. Water Research\. \(attached by the user\)/);
});
