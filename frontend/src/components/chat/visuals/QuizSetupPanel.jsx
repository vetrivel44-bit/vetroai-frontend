import React, { useState } from "react";
import { HelpCircle, Send, X } from "lucide-react";
import { DIFFICULTIES, MARK_CHOICES, MAX_MARKS, marksPlan } from "../../../lib/quizSetup";
import "./visuals.css";

// Before a quiz is made from photos or files: how hard, and out of how many
// marks. Docked above the input box, like a clarifying question; the message
// and its attachments wait in the box until "Make quiz" is pressed.
export default function QuizSetupPanel({ onMake, onClose }) {
  const [difficulty, setDifficulty] = useState("medium");
  const [marks, setMarks] = useState(10);
  const [custom, setCustom] = useState("");
  const typed = Math.round(Number(custom));
  const chosen = custom ? (typed >= 1 && typed <= MAX_MARKS ? typed : null) : marks;
  const plan = chosen ? marksPlan(chosen) : null;

  return (
    <div className="vetro-choice-panel vetro-quiz-setup" role="dialog" aria-label="Quiz settings">
      <div className="vetro-choice-q">
        <HelpCircle size={18} /> <span>Before I make your quiz</span>
        <button type="button" className="vetro-choice-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
      </div>

      <div className="vetro-qs-label" id="qs-level">How tough should it be?</div>
      <div className="vetro-qs-row" role="radiogroup" aria-labelledby="qs-level">
        {DIFFICULTIES.map((d) => (
          <button key={d.id} type="button" role="radio" aria-checked={difficulty === d.id}
            className={`vetro-qs-chip${difficulty === d.id ? " is-picked" : ""}`} onClick={() => setDifficulty(d.id)}>
            <strong>{d.label}</strong><span>{d.hint}</span>
          </button>
        ))}
      </div>

      <div className="vetro-qs-label" id="qs-marks">How many marks?</div>
      <div className="vetro-qs-row" role="radiogroup" aria-labelledby="qs-marks">
        {MARK_CHOICES.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={!custom && marks === m}
            className={`vetro-qs-chip is-small${!custom && marks === m ? " is-picked" : ""}`}
            onClick={() => { setMarks(m); setCustom(""); }}>
            <strong>{m}</strong>
          </button>
        ))}
        <input className={`vetro-qs-custom${custom ? " is-picked" : ""}`} type="number" inputMode="numeric" min="1" max={MAX_MARKS}
          placeholder="Other" aria-label="Other number of marks" value={custom} onChange={(e) => setCustom(e.target.value.slice(0, 3))} />
      </div>

      <div className="vetro-qs-foot">
        <span className="vetro-qs-plan">
          {plan
            ? `${plan.questions} question${plan.questions === 1 ? "" : "s"} · ${plan.each} mark${plan.each === 1 ? "" : "s"} each${plan.rest ? ` (last one ${plan.rest})` : ""}`
            : `Enter 1 to ${MAX_MARKS} marks`}
        </span>
        <button type="button" className="vetro-choice-send" disabled={!plan} onClick={() => onMake({ difficulty, marks: chosen })}>
          <Send size={14} /> Make quiz
        </button>
      </div>
    </div>
  );
}
