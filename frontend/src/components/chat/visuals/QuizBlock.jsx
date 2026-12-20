import React, { useContext, useMemo, useRef, useState } from "react";
import { HelpCircle, RotateCcw, Trophy } from "lucide-react";
import { VisualFallback, VisualPending } from "./VisualCard";
import { OpenBlockContext, isStillStreaming } from "../../../lib/visualStream";
import "./visuals.css";
import { LETTERS, checkBlank, isBlank, parseQuiz, questionsSoFar, scoreQuiz, verdict } from "../../../lib/quiz";

// A ```quiz block: a KBC-style multiple-choice test, one question at a time.
// Pick an option, lock it in, see if it was right, move on. The last screen
// shows the score and walks through every mistake in simple words with an
// example. It sits in the chat reply as a plain card — no Code/Copy toolbar,
// since the source would give the answers away.

function Results({ quiz, picks, onRetry }) {
  const { score, total, percent, mistakes, marks, totalMarks } = scoreQuiz(quiz, picks);
  return (
    <div className="vetro-quiz-results">
      <div className="vetro-quiz-score">
        <Trophy size={28} />
        <div>
          <strong>{totalMarks ? `${marks} / ${totalMarks} marks` : `${score} / ${total}`}</strong>
          <span>{totalMarks ? `${score} of ${total} right · ` : ""}{percent}% · {verdict(percent)}</span>
        </div>
      </div>
      {mistakes.length > 0 && (
        <>
          <h4 className="vetro-quiz-subhead">Let’s fix your mistakes</h4>
          <ol className="vetro-quiz-mistakes">
            {mistakes.map((m) => (
              <li key={m.index}>
                <p className="vetro-quiz-mq">Q{m.index + 1}. {m.question}{m.marks ? ` (${m.marks} mark${m.marks === 1 ? "" : "s"})` : ""}</p>
                <p className="vetro-quiz-wrong">
                  Your answer: {m.picked == null || m.picked === "" ? "—" : isBlank(m) ? m.picked : `${LETTERS[m.picked]}. ${m.options[m.picked]}`}
                  {m.spelling && <span className="vetro-quiz-spell"> · spelling mistake</span>}
                </p>
                <p className="vetro-quiz-right">
                  {isBlank(m) ? <>{m.spelling ? "Correct spelling" : "Correct answer"}: <strong>{m.answer}</strong></> : <>Correct answer: {LETTERS[m.answer]}. {m.options[m.answer]}</>}
                </p>
                {m.explanation && <p><strong>In simple words:</strong> {m.explanation}</p>}
                {m.example && <p className="vetro-quiz-example"><strong>Example:</strong> {m.example}</p>}
                {m.remember && <p className="vetro-quiz-remember"><strong>🧠 Easy way to remember:</strong> {m.remember}</p>}
              </li>
            ))}
          </ol>
        </>
      )}
      <button type="button" className="vetro-quiz-btn" onClick={onRetry}><RotateCcw size={14} /> Try again</button>
    </div>
  );
}

export default function QuizBlock({ code, fallback }) {
  const pending = isStillStreaming(useContext(OpenBlockContext), code);
  const parsed = useMemo(() => {
    if (pending) return null;
    try { return { quiz: parseQuiz(code) }; } catch (err) { return { error: String(err.message || err).split("\n")[0] }; }
  }, [code, pending]);

  const [step, setStep] = useState(0);
  const [picks, setPicks] = useState([]);
  const [choice, setChoice] = useState(null);
  const [locked, setLocked] = useState(false);
  const inputRef = useRef(null);

  // A long quiz takes a while to write: the count shows it is moving.
  if (pending) {
    const n = questionsSoFar(code);
    return <VisualPending icon={HelpCircle} label={n ? `Preparing your quiz… ${n} question${n === 1 ? "" : "s"} written` : "Preparing your quiz…"} />;
  }
  if (parsed?.error) return <VisualFallback what="quiz" error={parsed.error} fallback={fallback} />;

  const { quiz } = parsed;
  const total = quiz.questions.length;
  const done = step >= total;
  const q = quiz.questions[step];

  const blank = isBlank(q);
  const typedEmpty = blank && !String(choice ?? "").trim();
  const result = blank && locked ? checkBlank(q, choice) : null;
  const right = locked && (blank ? result.correct : choice === q.answer);

  const lock = () => {
    if (choice == null || typedEmpty) return;
    setLocked(true);
    setPicks((p) => { const n = [...p]; n[step] = choice; return n; });
  };
  const next = () => {
    if (step + 1 === total) {
      // Finished: the score goes to the person's study progress (App.jsx
      // listens), where weak topics and the streak come from.
      const { score } = scoreQuiz(quiz, picks);
      window.dispatchEvent(new CustomEvent("vetro:quiz-result", { detail: { title: quiz.title, score, total } }));
    }
    setStep((s) => s + 1); setChoice(null); setLocked(false);
    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0);
  };
  const retry = () => { setStep(0); setPicks([]); setChoice(null); setLocked(false); };

  const optionClass = (i) => {
    if (!locked) return i === choice ? "is-picked" : "";
    if (i === q.answer) return "is-correct";
    return i === choice ? "is-wrong" : "is-dim";
  };

  return (
    <div className="vetro-quiz not-prose">
      <div className="vetro-quiz-title"><HelpCircle size={18} /> {quiz.title}</div>
      {done ? <Results quiz={quiz} picks={picks} onRetry={retry} /> : (
        <>
          <div className="vetro-quiz-progress">
            <span>Question {step + 1} of {total}{q.marks ? ` · ${q.marks} mark${q.marks === 1 ? "" : "s"}` : ""}</span>
            <span className="vetro-quiz-bar"><span style={{ width: `${(step / total) * 100}%` }} /></span>
          </div>
          <div className="vetro-quiz-question">{q.question}</div>
          {blank ? (
            <form className="vetro-quiz-blank" onSubmit={(e) => { e.preventDefault(); if (locked) next(); else lock(); }}>
              <input
                ref={inputRef}
                className={`vetro-quiz-input${locked ? (right ? " is-correct" : " is-wrong") : ""}`}
                value={choice ?? ""}
                onChange={(e) => setChoice(e.target.value)}
                disabled={locked}
                placeholder="Type your answer — spelling counts"
                aria-label="Your answer"
                autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
                enterKeyHint="done"
              />
            </form>
          ) : (
          <div className="vetro-quiz-options" role="radiogroup" aria-label="Answer options">
            {q.options.map((opt, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={choice === i}
                disabled={locked}
                className={`vetro-quiz-option ${optionClass(i)}`}
                onClick={() => setChoice(i)}
              >
                <span className="vetro-quiz-letter">{LETTERS[i]}</span>
                <span>{opt}</span>
              </button>
            ))}
          </div>
          )}
          {locked && (
            <p className={`vetro-quiz-feedback ${right ? "is-correct" : "is-wrong"}`}>
              {right ? "Correct! 🎉"
                : blank && result.spelling ? <>Spelling mistake — it is spelt <strong>{q.answer}</strong>.</>
                : blank ? <>Not quite — the answer is <strong>{q.answer}</strong>. We’ll explain it at the end.</>
                : `Not quite — the answer is ${LETTERS[q.answer]}. We’ll explain it at the end.`}
            </p>
          )}
          <div className="vetro-quiz-actions">
            {locked
              ? <button type="button" className="vetro-quiz-btn is-primary" onClick={next}>{step + 1 === total ? "See my score" : "Next question"}</button>
              : <button type="button" className="vetro-quiz-btn is-primary" disabled={choice == null || typedEmpty} onClick={lock}>Lock answer</button>}
          </div>
        </>
      )}
    </div>
  );
}
