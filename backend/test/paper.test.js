const test = require("node:test");
const assert = require("node:assert/strict");

const { config } = require("../src/config/env");
const providerManager = require("../src/services/ProviderManager");
const paper = require("../src/services/paperService");
const checks = require("../src/services/paperChecks");
const { tierFor } = require("../src/config/usageLimits");

/** Text as OpenAlex stores an abstract: word -> positions. */
function invert(text) {
  const index = {};
  text.split(" ").forEach((w, i) => { (index[w] = index[w] || []).push(i); });
  return index;
}

const abstractOf = (i) => `Microplastics were found in drinking water. This study measured particles in bottled and tap water across sites and compared counting methods in detail, including spectroscopy and visual inspection. Sensitivity was 0.9${i} and ${80 + i} particles per litre were found on average.`;

const work = (i, extra = {}) => ({
  id: `https://openalex.org/W${i}`,
  doi: `https://doi.org/10.1000/test.${i}`,
  title: `Study number ${i} on microplastics`,
  publication_year: 2015 + i,
  type: "article",
  authorships: [{ author: { display_name: `Alice ${String.fromCharCode(64 + i)}. Smith${i}` } }, { author: { display_name: "Ravi Kumar" } }, { author: { display_name: "Jan van der Berg" } }],
  primary_location: { source: { display_name: "Environmental Science Journal" } },
  biblio: { volume: "12", issue: "3", first_page: "100", last_page: "120" },
  abstract_inverted_index: invert(abstractOf(i)),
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

test("screening accounts for every record and keeps only works it can check", () => {
  const { sources, counts } = paper.screenOpenAlex([
    work(1), work(1), work(2, { authorships: [] }), work(3, { is_retracted: true }), work(4, { type: "editorial" }),
    work(5, { abstract_inverted_index: invert("Too short.") }), work(6, { biblio: { issue: "10suppl" } }),
  ]);
  assert.deepEqual(counts, { retrieved: 7, duplicates: 1, retracted: 1, type: 1, incomplete: 1, noAbstract: 1 });
  assert.deepEqual(sources.map((s) => s.title), ["Study number 1 on microplastics", "Study number 6 on microplastics"]);
  assert.match(sources[0].abstract, /^Microplastics were found in drinking water\./);
  assert.deepEqual(sources[0].authors[2], { given: "Jan", family: "van der Berg" });
  assert.equal(sources[1].issue, "10 Suppl.");
});

test("primary studies are read before reviews, and preprints last", () => {
  const picked = paper.pickSources([{ type: "preprint", title: "p" }, { type: "review", title: "r" }, { type: "article", title: "a" }], 3);
  assert.deepEqual(picked.map((s) => s.title), ["a", "r", "p"]);
});

test("a figure the cited source doesn't give is caught; one it gives is not", () => {
  const sources = [{ title: "A", abstract: "Sensitivity was 0.91 in 1,200 scans; accuracy rose by 15%." }, { title: "B", abstract: "A review of methods." }];
  const flagged = checks.unsupported([
    "Sensitivity reached 0.91 in 1200 scans [1].",
    "Accuracy rose by 15 % [1].",
    "The AUC was 0.85 versus 0.71 [2].",
    "About 10 million people die of cancer each year.",
    "In 2023, three studies agreed [1, 2].",
    "This review pooled sensitivity across studies.",
    "As Li et al. (2026) showed, it works.",
  ].join(" "), sources);
  assert.deepEqual(flagged.map((f) => f.text), [
    "The AUC was 0.85 versus 0.71 [2].",
    "About 10 million people die of cancer each year.",
    "This review pooled sensitivity across studies.",
    "As Li et al. (2026) showed, it works.",
  ]);
  assert.match(flagged[0].reasons[0], /0\.85, 0\.71, which the cited source doesn't give/);
});

test("author-year citations become source numbers; unknown ones go", () => {
  const sources = [{ authors: [{ family: "Li" }], year: 2026 }, { authors: [{ family: "Smith" }, { family: "Jones" }], year: 2020 }];
  assert.equal(checks.authorYearToCites("Shown (Li et al., 2026; Smith & Jones, 2020). Li et al. (2026) found more. Unknown (Doe, 2019).", sources),
    "Shown [1, 2]. Li et al. [1] found more. Unknown.");
});

test("one spelling, one percent style, numbered sub-headings and captions", () => {
  assert.equal(checks.oneSpelling("Tumours were analysed after standardisation in paediatric programmes; synthesis and advice."), "Tumors were analyzed after standardization in pediatric programs; synthesis and advice.");
  assert.equal(checks.oneSpelling("Tumors were randomized.", "uk"), "Tumours were randomised.");
  assert.equal(checks.tidyPercent("15 % and 20%"), "15% and 20%");
  assert.equal(checks.numberSubsections("### Scope\n#### Detail\n### 1.4 Aims", 3), "### 3.1 Scope\n#### 3.1.1 Detail\n### 3.2 Aims");
  assert.match(checks.numberCaptions("**Table:a** First\n\n|x|\n|-|\n|1|\n\nSee Table @a.\n\n|y|\n|-|\n|2|"), /\*\*Table 1\.\*\* First[\s\S]*See Table 1\.[\s\S]*\*\*Table 2\.\*\* Summary\n\n\|y\|/);
});

test("IEEE: sources are numbered in the order first cited, unknown numbers dropped", () => {
  const sources = paper.parseOpenAlex({ results: [work(1), work(2), work(3)] });
  const { texts, references } = paper.citeAndList(["Rivers carry plastic [3]. Seas too [1, 3].", "Bad cite [9]. Range [1-2]."], sources, "ieee");
  assert.equal(texts[0], "Rivers carry plastic [1]. Seas too [1], [2].");
  assert.equal(texts[1], "Bad cite. Range [2], [3].");
  assert.match(references[0].text, /^\[1\] A\. C\. Smith3, R\. Kumar, and J\. van der Berg, "Study number 3 on microplastics," \*Environmental Science Journal\*, vol\. 12, no\. 3, pp\. 100–120, 2018, doi: 10\.1000\/test\.3\.$/);
});

test("APA: [n] becomes (Author et al., Year), a named author just the year", () => {
  const sources = paper.parseOpenAlex({ results: [work(2), work(1)] });
  const { texts, references } = paper.citeAndList(["Found widely [1, 2]. Smith1 et al. [2] counted more."], sources, "apa");
  assert.equal(texts[0], "Found widely (Smith2 et al., 2017; Smith1 et al., 2016). Smith1 et al. (2016) counted more.");
  assert.match(references[0].text, /^Smith1, A\. A\., Kumar, R\., & van der Berg, J\. \(2016\)\. Study number 1 on microplastics\. \*Environmental Science Journal\*, \*12\*\(3\), 100–120\. https:\/\/doi\.org\/10\.1000\/test\.1$/);
});

test("the plan gives every work one theme, and never a duplicate section", () => {
  const plan = paper.parsePlan(JSON.stringify({ title: "T", themes: [
    { heading: "Imaging", sources: [1, 2] }, { heading: "Results and Analysis", sources: [3] }, { heading: "Biomarkers", sources: [2, 3] },
  ] }), "x", 4);
  assert.deepEqual(plan.themes.map((t) => [t.heading, t.sources]), [["Imaging", [1, 2]], ["Biomarkers", [3, 4]]]);
  const sections = paper.sectionsFor(plan).map((s) => s.heading);
  assert.deepEqual(sections, ["Introduction", "Methods", "Imaging", "Biomarkers", "Discussion", "Conclusion"]);
  assert.equal(paper.parsePlan("not json", "write a research paper on solar cells", 3).themes[0].sources.length, 3);
});

test("the Methods section states exactly what was done", () => {
  const sel = { database: "OpenAlex", date: "2026-12-15", query: "ai cancer", retrieved: 75, duplicates: 20, noAbstract: 10, incomplete: 1, type: 3, retracted: 0, autoExcluded: 14, ranked: 41, screened: 24, notRead: 17, offTopic: 2, included: 22, attached: 0 };
  const md = paper.methodsSection(sel, [{ title: "A", year: 2020, authors: [{ family: "Li" }], row: { design: "Cohort", population: "Lung", approach: "CNN", sample: "1,000 CTs", finding: "AUC 0.9" } }], "us");
  assert.match(md, /narrative review\. It was not designed or conducted as a systematic review or meta-analysis/);
  assert.match(md, /searched on 2026-12-15 with the query "ai cancer"/);
  assert.match(md, /Records identified in OpenAlex \(n = 75\)/);
  assert.match(md, /Works included in the review \(n = 22\)/);
  assert.match(md, /\| Li \(2020\) \[1\] \| Cohort \| Lung \| CNN \| 1,000 CTs \| AUC 0\.9 \|/);
});

test("the abstract and its keywords are read from the reply", () => {
  const { abstract, keywords } = paper.parseAbstract("**Abstract:** This paper reviews plastics [2].\n\nKeywords: microplastics, water, health.");
  assert.equal(abstract, "This paper reviews plastics.");
  assert.deepEqual(keywords, ["microplastics", "water", "health"]);
});

test("a research paper counts as one premium message", () => {
  assert.equal(tierFor("VetroAI Research Paper").tier, "premium");
});

test("/api/paper writes a checked narrative review from real sources", async (t) => {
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
  const queries = [];
  config.sarvamApiKey = "test-key";
  global.fetch = async (url, init) => {
    const href = String(url);
    if (href.startsWith("http://127.0.0.1")) return realFetch(url, init);
    if (href.startsWith("https://api.openalex.org/")) {
      queries.push(new URL(href).searchParams.get("search"));
      // Work 4 is about something else; the extractor says so.
      return new Response(JSON.stringify({ results: [work(1), work(2), work(3), work(4), work(5, { type: "erratum" })] }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (!href.startsWith("https://api.sarvam.ai/")) throw new Error("offline");
    const body = JSON.parse(init.body);
    const system = body.messages[0].content;
    const ask = body.messages[body.messages.length - 1].content;
    asks.push({ system, ask });
    const section = /Write section (\d+), "([^"]+)"/.exec(ask);
    let content;
    if (/reading one academic paper/.test(system)) {
      content = JSON.stringify({ title: "My Attached Study", authors: ["Priya Raman"], year: 2023, venue: "Water Research", doi: "", notes: "It measured 83 particles per litre in tap water from 12 cities." });
    } else if (/extract data from research abstracts/.test(system)) {
      const ids = [...ask.matchAll(/--- WORK (\d+) ---\nTitle: ([^\n]+)/g)];
      content = JSON.stringify({ rows: ids.map(([, id, title]) => ({ id: Number(id), relevant: !/number 4/.test(title), design: "Cross-sectional study", population: "Drinking water", approach: "Spectroscopy", sample: /number 1/.test(title) ? "9,999 samples" : "Not reported", finding: "Particles were found in most samples." })) });
    } else if (/plan academic narrative reviews/.test(system)) {
      content = JSON.stringify({ title: "Microplastics in Drinking Water: A Narrative Review", keywords: ["microplastics"], themes: [{ heading: "Sources of Contamination", points: ["where it comes from"], sources: [1, 2] }, { heading: "Measurement Methods", points: ["how it is counted"], sources: [3, 4] }] });
    } else if (/correct sentences/.test(system)) {
      // The fixer uses the figure source [2] really gives.
      const figure = /\[2\][^\n]*\n[^\n]*Sensitivity was (0\.9\d)/.exec(ask)?.[1];
      content = JSON.stringify({ fixes: [{ find: "The pooled AUC was 0.99 [2].", replace: `Sensitivity was ${figure} [2].` }] });
    } else if (/handling editor/.test(system)) {
      content = JSON.stringify({ fixes: [{ find: "clearly outperforms every other method", replace: "performed well in these samples" }] });
    } else if (/abstract of a narrative review/.test(system)) {
      content = "This narrative review of 4 works examines microplastics. Particles reached 83 per litre. A made-up 47% rise was seen.\n\nKeywords: microplastics, drinking water";
    } else if (section) {
      content = `## ${section[1]}. ${section[2]}\n\nThe attached study found 83 particles per litre [1]. Spectroscopy clearly outperforms every other method [3]. The pooled AUC was 0.99 [2]. Others agree [4, 3]. A made-up one [42]. Raman (2023) agrees.\n\n### Tumour burden\n\nRates rose by 15 % [3].`;
    }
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
      papers: [{ name: "[PDF: study.pdf]", text: "Microplastics in tap water. ".repeat(40) + "We found 83 particles per litre in 12 cities." }],
      provider: "Sarvam 105B",
      modelLabel: "Sarvam 105B",
    }),
  });
  const events = (await res.text()).split("\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
  const of = (type) => events.filter((e) => e.type === type).map((e) => e.data);
  const done = of("done")[0];
  assert.ok(done, JSON.stringify(events.filter((e) => e.type === "error")));

  assert.deepEqual(queries, ["microplastics in drinking water", "microplastics in drinking water"], "by relevance and by citations");
  const sel = done.selection;
  assert.equal(sel.retrieved, 10);
  assert.equal(sel.duplicates, 5);
  assert.equal(sel.type, 1, "the erratum");
  assert.equal(sel.offTopic, 1, "work 4");
  assert.equal(sel.included, 4, "the attached paper and works 1-3");
  assert.equal(of("sources")[0].count, 4);
  assert.deepEqual(of("plan")[0].sections.map((s) => s.heading), ["Introduction", "Methods", "Sources of Contamination", "Measurement Methods", "Discussion", "Conclusion"]);

  const md = done.markdown;
  assert.match(md, /^# Microplastics in Drinking Water: A Narrative Review/);
  // Methods are the facts, with the selection diagram and the table of works.
  assert.match(md, /## 2\. Methods\n\n### 2\.1 Design\n\nThis article is a narrative review\./);
  assert.match(md, /Records identified in OpenAlex \(n = 10\)/);
  assert.match(md, /\*Figure 1\.\* Selection of the works included in this review\./);
  assert.match(md, /\*\*Table 1\.\*\* Characteristics of the included works/);
  assert.match(md, /into Table 1\./);
  // The extractor's sample size the abstract doesn't give was refused.
  assert.doesNotMatch(md, /9,999/);
  // Each section: figures checked, the fixer's correction in, the editor's
  // softening in, author-year turned into a number, one spelling, 15%.
  const intro = /## 1\. Introduction\n\n([\s\S]*?)\n\n## 2\./.exec(md)[1];
  assert.match(intro, /The attached study found 83 particles per liter \[1\]\./, "American spelling");
  assert.match(intro, /Spectroscopy performed well in these samples \[\d\]\./);
  assert.match(intro, /Sensitivity was 0\.9\d \[\d\]\./);
  assert.doesNotMatch(intro, /pooled|0\.99|made-up one \[/);
  assert.match(intro, /Raman \[1\] agrees\./);
  assert.match(intro, /### 1\.1 Tumor burden/);
  assert.doesNotMatch(intro, /Rates rose by 15/, "15% is not in source 3");
  assert.match(md, /### \d\.\d Limitations of This Review/);
  assert.match(md, /## Declarations[\s\S]*### Use of Generative AI/);
  // The abstract keeps only figures the paper states.
  assert.match(md, /\*\*Abstract\*\* — This narrative review of 4 works examines microplastics\. Particles reached 83 per liter\.\n/);
  assert.match(md, /## References\n\n\[1\] P\. Raman, "My Attached Study," \*Water Research\*, 2023\./);
  assert.equal(done.references.length, 4);
  // A theme reads its own works in full.
  const theme = asks.find((a) => /Write section 3,/.test(a.ask)).ask;
  assert.match(theme, /SOURCES:\n\[1\] Raman \(2023\)\. My Attached Study\. Water Research\. Type: Cross-sectional study \(supplied by the author\)\./);
  assert.match(theme, /Other works in the review/);
});
