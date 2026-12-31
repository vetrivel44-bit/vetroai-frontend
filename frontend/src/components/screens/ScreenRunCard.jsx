import React, { useState } from "react";
import { CheckCircle2, CircleAlert, CircleStop, Loader2, MessageCircleQuestion, Monitor, RotateCcw } from "lucide-react";

// What a screen run did, as a card: how it ended, in a sentence, and the
// steps in plain words. It replaced a markdown list of grid positions
// ("Click left at (500, 300) — nothing on the screen changed").

const HEAD = {
  running: { icon: Loader2, title: "Working on your screen", tone: "run", spin: true },
  done: { icon: CheckCircle2, title: "Done", tone: "done" },
  failed: { icon: CircleAlert, title: "Couldn't finish", tone: "fail" },
  stopped: { icon: CircleStop, title: "Stopped", tone: "stop" },
};

const NEEDS = { icon: MessageCircleQuestion, title: "Needs something from you", tone: "stop" };

const SHOWN = 6;

const sentence = (text = "") => {
  const t = String(text).trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
};

export default function ScreenRunCard({ run, live, canRetry, onRetry }) {
  const [open, setOpen] = useState(false);
  const outcome = live ? "running" : run.outcome in HEAD ? run.outcome : "failed";
  const needs = !live && run.needs;
  const { icon: Icon, title, tone, spin } = needs ? NEEDS : HEAD[outcome];
  // What was added in later messages is in the chat already.
  const goal = String(run.goal || "").split("\n")[0];
  const steps = run.steps || [];
  const hidden = !live && !open && steps.length > SHOWN ? steps.length - SHOWN : 0;
  // While it works the newest steps matter; afterwards, the start reads in order.
  const visible = live ? steps.slice(-SHOWN) : hidden ? steps.slice(0, SHOWN) : steps;
  const firstNumber = live ? Math.max(0, steps.length - SHOWN) + 1 : 1;
  const summary = outcome === "running" ? "" : sentence(run.summary)
    || (outcome === "done" ? "The goal is reached." : outcome === "stopped" ? "You stopped it." : "");

  return (
    <div className={`srun srun-${tone}`} data-testid="screen-run">
      <div className="srun-head">
        <span className="srun-badge"><Icon size={16} className={spin ? "animate-spin" : ""} /></span>
        <div className="srun-titles">
          <div className="srun-title">{title}</div>
          {goal && <div className="srun-goal"><Monitor size={12} /> <span>{goal}</span></div>}
        </div>
      </div>
      {needs && <p className="srun-summary"><strong>{sentence(run.needs)}</strong><br />Reply here and it carries on from where it stopped.</p>}
      {summary && <p className="srun-summary">{summary}</p>}
      {steps.length > 0 && (
        <ol className="srun-steps" start={firstNumber}>
          {visible.map((step, i) => {
            const missed = /\((?:nothing changed|didn't work)\)$/.test(step);
            const last = live && i === visible.length - 1;
            return (
              <li key={`${firstNumber + i}-${step}`} className={`${missed ? "is-missed" : ""} ${last ? "is-now" : ""}`}>
                <span className="srun-dot" />
                <span className="srun-text">{step}</span>
              </li>
            );
          })}
        </ol>
      )}
      {(hidden > 0 || (open && steps.length > SHOWN)) && (
        <button type="button" className="srun-more" onClick={() => setOpen(v => !v)}>
          {open ? "Show fewer steps" : `Show all ${steps.length} steps`}
        </button>
      )}
      {!live && canRetry && outcome !== "done" && (
        <div className="srun-actions">
          <button type="button" onClick={onRetry}><RotateCcw size={14} /> Try again</button>
        </div>
      )}
    </div>
  );
}
