import React, { useRef, useState } from "react";
import { isChunkLoadError, friendlyError, showUpdateBanner } from "../../lib/staleDeploy";
import { Check, Download, FileCode2, FileText, GraduationCap, Loader2, X } from "lucide-react";
import { withAuthor } from "../../lib/paper";
import "./CourseCard.css";

// The author's details, kept on this device so every paper gets them.
const AUTHOR_KEY = "vetroai.paperAuthor";
function savedAuthor() {
  try { return JSON.parse(localStorage.getItem(AUTHOR_KEY) || "{}") || {}; } catch { return {}; }
}

const KINDS = {
  pdf: { label: "Download PDF", name: "PDF", icon: Download },
  docx: { label: "Word", name: "Word file", icon: FileText },
  tex: { label: "LaTeX", name: "LaTeX file", icon: FileCode2 },
  bib: { label: "BibTeX", name: "BibTeX file", icon: FileCode2 },
  md: { label: "Markdown", name: "Markdown file", icon: FileText },
};

// A research paper being written (lib/paper.js): its sections ticking off,
// then the paper in a proper academic format as PDF, Word, LaTeX, BibTeX or
// Markdown (lib/paperExport.js).
export default function PaperCard(props) {
  const { paper } = props;
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState("");
  const [author, setAuthor] = useState(savedAuthor);
  // A paper without the author's name would carry a placeholder: the first
  // download asks for it; a second one goes ahead without it.
  const [askedName, setAskedName] = useState(false);
  const nameInput = useRef(null);
  const setField = (key) => (e) => {
    const next = { ...author, [key]: e.target.value };
    setAuthor(next);
    try { localStorage.setItem(AUTHOR_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const sections = paper.sections || [];
  const done = sections.filter((s) => s.state === "done").length;
  const finished = paper.phase === "done";
  const percent = sections.length ? Math.round((done / sections.length) * 100) : 0;
  const refs = paper.references?.length || 0;

  const download = async (kind) => {
    if (!String(author.name || "").trim() && !askedName && kind !== "bib") {
      setAskedName(true);
      nameInput.current?.focus();
      return;
    }
    setBusy(kind);
    setFailed("");
    try {
      const files = await import("../../lib/paperExport");
      // The downloads carry the author's own name, not the placeholder.
      const paper = { ...props.paper, markdown: withAuthor(props.paper.markdown, author) };
      if (kind === "pdf") await files.exportPaperPdf(paper);
      else if (kind === "docx") await files.exportPaperDocx(paper);
      else if (kind === "tex") files.exportPaperLatex(paper);
      else if (kind === "bib") files.exportPaperBibtex(paper);
      else files.exportPaperMarkdown(paper);
    } catch (err) {
      if (isChunkLoadError(err)) showUpdateBanner("VetroAI was updated and this download needs the new version. Reload, then download again.");
      setFailed(`Couldn't make the ${KINDS[kind].name}: ${friendlyError(err)}`);
    } finally {
      setBusy("");
    }
  };

  const subtitle = [
    paper.styleName && `${paper.styleName} format`,
    paper.sources?.count ? `${paper.sources.count} real sources${paper.sources.attached ? ` (${paper.sources.attached} attached)` : ""}` : "",
  ].filter(Boolean).join(" · ");

  return (
    <div className="vai-course not-prose">
      <div className="vai-course-head">
        <GraduationCap size={18} />
        <div className="vai-course-titles">
          <strong>{paper.title || "Planning your research paper…"}</strong>
          {subtitle && <small>{subtitle}</small>}
        </div>
      </div>

      {paper.phase === "error" ? (
        <div className="vai-course-error">{paper.error}</div>
      ) : (
        <>
          <div className="vai-course-progress" aria-label={`${done} of ${sections.length} sections written`}>
            <span style={{ width: `${finished ? 100 : percent}%` }} />
          </div>
          <div className="vai-course-status">
            {finished
              ? `Your paper is ready: abstract, ${done} sections and ${refs} reference${refs === 1 ? "" : "s"}.`
              : paper.status || "Starting…"}
          </div>
        </>
      )}

      {sections.length > 0 && (
        <ol className="vai-course-chapters">
          <li className={finished ? "is-done" : "is-pending"}>
            <span className="vai-course-mark">{finished ? <Check size={13} /> : <Loader2 size={13} className="vai-course-spin" />}</span>
            <span>Abstract</span>
          </li>
          {sections.map((s, i) => (
            <li key={i} className={`is-${s.state}`}>
              <span className="vai-course-mark">
                {s.state === "done" ? <Check size={13} /> : s.state === "failed" ? <X size={13} /> : finished ? null : <Loader2 size={13} className="vai-course-spin" />}
              </span>
              <span>{i + 1}. {s.heading}</span>
            </li>
          ))}
          <li className={finished ? "is-done" : "is-pending"}>
            <span className="vai-course-mark">{finished ? <Check size={13} /> : null}</span>
            <span>References</span>
          </li>
        </ol>
      )}

      {finished && paper.markdown && (
        <div className="vai-paper-author">
          <small>Your details for the title page</small>
          <input ref={nameInput} type="text" placeholder="Your name" value={author.name || ""} onChange={setField("name")} aria-label="Author name" />
          <input type="text" placeholder="Department, institution" value={author.affiliation || ""} onChange={setField("affiliation")} aria-label="Department and institution" />
          <input type="email" placeholder="Email (optional)" value={author.email || ""} onChange={setField("email")} aria-label="Email" />
          {askedName && !String(author.name || "").trim() && (
            <p className="vai-paper-note is-ask" role="status">Add your name for the title page, or tap a download again to leave a placeholder.</p>
          )}
          <p className="vai-paper-note">Read and check the paper before you use it, and check your journal's policy on AI-assisted writing; the paper's Declarations already state how AI was used.</p>
        </div>
      )}
      {finished && paper.markdown && (
        <div className="vai-course-actions">
          {Object.entries(KINDS).map(([kind, { label, icon: Icon }]) => (
            <button key={kind} type="button" onClick={() => download(kind)} disabled={!!busy}>
              {busy === kind ? <Loader2 size={15} className="vai-course-spin" /> : <Icon size={15} />} {label}
            </button>
          ))}
        </div>
      )}
      {failed && <div className="vai-course-error">{failed}</div>}
    </div>
  );
}
