import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CalendarDays, Check, ChevronDown, Flame, Layers, Pause, Play, Plus, Target, Timer, Trash2, X } from "lucide-react";
import { dueCards } from "../../lib/flashcards";
import {
  SESSION_MODES, addDays, buildPlan, dayKey, daysBetween, nextSession, parseTopics, planProgress,
  recentDays, sessionPrompt, setTaskDone, streak, studyDays, tasksForToday, topicMastery,
} from "../../lib/studyPlan";
import "./Flashcards.css";
import "./StudyPanel.css";

const KIND_LABEL = { learn: "Learn", review: "Review", mock: "Mock test" };
const WORK_S = 25 * 60;
const BREAK_S = 5 * 60;

const prettyDay = (key, today) => {
  const diff = daysBetween(today, key);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  const d = new Date(`${key}T12:00:00`);
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
};

const untilExam = (examDate, today) => {
  const n = daysBetween(today, examDate);
  if (n < 0) return "Exam done";
  if (n === 0) return "Exam today";
  if (n === 1) return "Exam tomorrow";
  return `${n} days to go`;
};

const clock = (seconds) => {
  const s = Math.max(0, seconds);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Study desk. Today's plan, a streak and weak topics were already here; they
 * only opened a generic "teach me" chat. The desk picks one session, runs it
 * as recall, an exam answer, a trap drill, a sheet or a mock, and keeps a
 * 25-minute focus clock on the same screen.
 */
export default function StudyPanel({ plans = [], results = [], cards = [], onSavePlans, onStart, onOpenFlashcards, onClose }) {
  const [now, setNow] = useState(() => Date.now());
  const [creating, setCreating] = useState(() => plans.length === 0);
  const [openPlan, setOpenPlan] = useState(null);
  const [form, setForm] = useState({ subject: "", examDate: "", topics: "" });
  const [error, setError] = useState("");
  const [mode, setMode] = useState("recall");
  const [phase, setPhase] = useState("work");
  const [left, setLeft] = useState(WORK_S);
  const [running, setRunning] = useState(false);
  const [rounds, setRounds] = useState(0);
  const panelRef = useRef(null);
  const modeLock = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    panelRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape" && !e.target?.closest?.("input, textarea")) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => setLeft((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(timer);
  }, [running]);
  useEffect(() => {
    if (!running || left > 0) return;
    if (phase === "work") {
      setRounds((n) => n + 1);
      setPhase("break");
      setLeft(BREAK_S);
    } else {
      setPhase("work");
      setLeft(WORK_S);
      setRunning(false);
    }
  }, [left, running, phase]);

  const today = dayKey(now);
  const days = useMemo(() => studyDays({ results, cards, plans }), [results, cards, plans]);
  const currentStreak = streak(days, now);
  const strip = recentDays(days, 14, now);
  const todo = tasksForToday(plans, now);
  const mastery = useMemo(() => topicMastery(results), [results]);
  const due = dueCards(cards, now).length;
  const studiedToday = days.has(today);
  const recent = [...results].sort((a, b) => b.at - a.at).slice(0, 5);
  const sortedPlans = [...plans].sort((a, b) => a.examDate.localeCompare(b.examDate));
  const suggestion = useMemo(() => nextSession({ plans, results, now }), [plans, results, now]);
  const chosen = SESSION_MODES.find((m) => m.id === mode) || SESSION_MODES[0];

  useEffect(() => {
    if (!modeLock.current && suggestion?.mode) setMode(suggestion.mode);
  }, [suggestion?.mode, suggestion?.title]);

  const savePlan = (plan) => onSavePlans(plans.map((p) => (p.id === plan.id ? plan : p)));
  const toggleTask = (plan, task) => savePlan(setTaskDone(plan, task.id, !task.done));
  const removePlan = (plan) => {
    if (window.confirm(`Delete the plan for "${plan.subject}"?`)) onSavePlans(plans.filter((p) => p.id !== plan.id));
  };
  const create = (e) => {
    e.preventDefault();
    try {
      const plan = buildPlan({ subject: form.subject, examDate: form.examDate, topics: parseTopics(form.topics) }, Date.now());
      onSavePlans([...plans, plan]);
      setForm({ subject: "", examDate: "", topics: "" });
      setError("");
      setCreating(false);
      setOpenPlan(plan.id);
    } catch (err) {
      setError(err.message);
    }
  };
  const begin = (subject, topics, sessionMode = mode) => {
    onStart(sessionPrompt({ subject, topics, mode: sessionMode }));
  };
  const markSuggested = () => {
    if (!suggestion?.planId) return;
    const plan = plans.find((p) => p.id === suggestion.planId);
    if (!plan) return;
    savePlan(setTaskDone(plan, suggestion.taskId, true));
  };
  const total = phase === "work" ? WORK_S : BREAK_S;
  const progress = Math.min(1, Math.max(0, (total - left) / total));

  const taskRow = (plan, task, overdue = false, showPlan = false) => (
    <li key={`${plan.id}:${task.id}`} className={`sp-task${task.done ? " is-done" : ""}`}>
      <button
        type="button"
        className="sp-tick"
        onClick={() => toggleTask(plan, task)}
        aria-pressed={task.done}
        aria-label={task.done ? "Mark as not done" : "Mark as done"}
      >
        {task.done && <Check size={14} strokeWidth={3} />}
      </button>
      <div className="sp-task-text">
        <span className="sp-task-title">
          <span className={`sp-kind is-${task.kind}`}>{KIND_LABEL[task.kind]}</span>
          {task.topics.join(", ")}
        </span>
        <span className="sp-task-meta">
          {showPlan && <>{plan.subject} · </>}
          {overdue ? <span className="sp-overdue">From {prettyDay(task.date, today).toLowerCase()}</span> : prettyDay(task.date, today)}
        </span>
      </div>
      {!task.done && (
        <button type="button" className="sp-start" onClick={() => begin(plan.subject, task.topics)}>
          <Play size={13} /> {chosen.label}
        </button>
      )}
    </li>
  );

  return (
    <div className="fc-screen sp-screen" role="dialog" aria-label="Study" tabIndex={-1} ref={panelRef}>
      <header className="fc-bar">
        <span className="sp-bar-spacer" />
        <div className="fc-bar-title">Study</div>
        <button type="button" className="fc-icon-btn" onClick={onClose} aria-label="Close study"><X size={19} /></button>
      </header>

      <div className="fc-body sp-body">
        <section className={`sp-hero${suggestion?.urgent ? " is-urgent" : ""}`}>
          <div className="sp-kicker">{suggestion?.urgent ? "Do this first" : suggestion ? "Next session" : "Study desk"}</div>
          <h2>{suggestion ? suggestion.title : "Nothing is queued"}</h2>
          <p>{suggestion ? suggestion.reason : "Add an exam and its topics. Until then, run a 25-minute focus or open the cards that are due."}</p>
          <div className="sp-modes" role="radiogroup" aria-label="How to study">
            {SESSION_MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={item.id === chosen.id}
                className={`sp-mode${item.id === chosen.id ? " is-on" : ""}`}
                onClick={() => { modeLock.current = true; setMode(item.id); }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="sp-mode-hint">{chosen.hint}</p>
          <button
            type="button"
            className="sp-go"
            disabled={!suggestion}
            onClick={() => suggestion && begin(suggestion.subject, suggestion.topics, chosen.id)}
          >
            <Play size={15} /> {suggestion ? `Start ${chosen.label.toLowerCase()}` : "Add a plan below"}
          </button>
        </section>

        <section className="sp-card sp-focus">
          <div className="sp-ring" style={{ "--p": progress }} aria-hidden="true">
            <span>{clock(left)}</span>
          </div>
          <div className="sp-focus-copy">
            <div className="sp-kicker sp-kicker-ink"><Timer size={13} /> {phase === "work" ? "Focus" : "Break"}</div>
            <strong>{phase === "work" ? "25 minutes on one topic" : "5 minutes off"}</strong>
            <p>{rounds ? `${rounds} focus block${rounds === 1 ? "" : "s"} done this visit.` : "One block. No second topic until it ends."}</p>
            <div className="sp-focus-actions">
              <button type="button" className="sp-start" onClick={() => setRunning((v) => !v)}>
                {running ? <Pause size={13} /> : <Play size={13} />} {running ? "Pause" : "Start"}
              </button>
              <button
                type="button"
                className="sp-link"
                onClick={() => { setRunning(false); setPhase("work"); setLeft(WORK_S); }}
              >
                Reset
              </button>
              {rounds > 0 && suggestion?.taskId && (
                <button type="button" className="sp-link" onClick={markSuggested}>Mark session done</button>
              )}
            </div>
          </div>
        </section>

        <section className="sp-card sp-streak">
          <div className="sp-streak-top">
            <div className={`sp-flame${currentStreak ? " is-on" : ""}`} aria-hidden="true"><Flame size={22} /></div>
            <div>
              <div className="sp-streak-num">{currentStreak} day{currentStreak === 1 ? "" : "s"}</div>
              <div className="sp-muted">
                {currentStreak === 0 ? "Study today to start a streak." : studiedToday ? "Studied today. Keep it going tomorrow." : "Study today to keep your streak."}
              </div>
            </div>
          </div>
          <div className="sp-strip" aria-label="The last 14 days">
            {strip.map((d) => (
              <span key={d.day} className={`sp-dot${d.studied ? " is-on" : ""}${d.day === today ? " is-today" : ""}`} title={`${prettyDay(d.day, today)}${d.studied ? ": studied" : ""}`} />
            ))}
          </div>
          <div className="sp-stats">
            <button type="button" className="sp-stat" onClick={onOpenFlashcards}>
              <Layers size={16} /><strong>{due}</strong><span>card{due === 1 ? "" : "s"} due</span>
            </button>
            <div className="sp-stat">
              <Target size={16} /><strong>{results.length}</strong><span>quiz{results.length === 1 ? "" : "zes"}</span>
            </div>
          </div>
        </section>

        <section className="sp-section">
          <h2 className="sp-h">Today</h2>
          {todo.length ? (
            <ul className="sp-tasks">{todo.map(({ plan, task, overdue }) => taskRow(plan, task, overdue, plans.length > 1))}</ul>
          ) : (
            <p className="sp-empty">{plans.length ? "Nothing planned for today. Use the session above, or review the cards that are due." : "Make a plan for your next exam and the day-by-day work shows up here."}</p>
          )}
        </section>

        {mastery.length > 0 && (
          <section className="sp-section">
            <h2 className="sp-h">Mastery</h2>
            <ul className="sp-master">
              {mastery.map((topic) => (
                <li key={topic.topic} className={`is-${topic.level}`}>
                  <div className="sp-master-text">
                    <span>{topic.topic}</span>
                    <span className="sp-bar"><span style={{ width: `${topic.percent}%` }} /></span>
                  </div>
                  <span className="sp-level">{topic.label}</span>
                  <span className="sp-weak-pct">{topic.percent}%</span>
                  <button type="button" className="sp-start" onClick={() => begin(topic.topic, [topic.topic], topic.percent < 70 ? "traps" : chosen.id)}>
                    {topic.percent < 70 ? "Traps" : chosen.label}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="sp-section">
          <div className="sp-h-row">
            <h2 className="sp-h">Exam plans</h2>
            {!creating && <button type="button" className="sp-link" onClick={() => setCreating(true)}><Plus size={15} /> New plan</button>}
          </div>

          {creating && (
            <form className="sp-card sp-form" onSubmit={create}>
              <label>
                <span>Subject or exam</span>
                <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="e.g. Class 12 Biology" maxLength={80} autoFocus />
              </label>
              <label>
                <span>Exam date</span>
                <input type="date" value={form.examDate} min={addDays(today, 1)} onChange={(e) => setForm({ ...form, examDate: e.target.value })} />
              </label>
              <label>
                <span>Topics, one per line</span>
                <textarea rows={5} value={form.topics} onChange={(e) => setForm({ ...form, topics: e.target.value })} placeholder={"Cell structure\nGenetics\nEcology"} />
              </label>
              {error && <p className="sp-error" role="alert">{error}</p>}
              <div className="sp-form-actions">
                {plans.length > 0 && <button type="button" className="sp-link" onClick={() => { setCreating(false); setError(""); }}>Cancel</button>}
                <button type="submit" className="fc-primary">Make my plan</button>
              </div>
            </form>
          )}

          {sortedPlans.map((plan) => {
            const progress = planProgress(plan);
            const open = openPlan === plan.id;
            return (
              <div key={plan.id} className={`sp-card sp-plan${open ? " is-open" : ""}`}>
                <button type="button" className="sp-plan-head" onClick={() => setOpenPlan(open ? null : plan.id)} aria-expanded={open}>
                  <BookOpen size={18} className="sp-plan-icon" />
                  <div className="sp-plan-text">
                    <strong>{plan.subject}</strong>
                    <span className="sp-muted"><CalendarDays size={13} /> {untilExam(plan.examDate, today)} · {progress.done}/{progress.total} done</span>
                    <span className="sp-bar"><span style={{ width: `${progress.percent}%` }} /></span>
                  </div>
                  <ChevronDown size={18} className="sp-chev" />
                </button>
                {open && (
                  <>
                    <ul className="sp-tasks">{plan.tasks.map((task) => taskRow(plan, task))}</ul>
                    <button type="button" className="sp-link sp-danger" onClick={() => removePlan(plan)}><Trash2 size={14} /> Delete plan</button>
                  </>
                )}
              </div>
            );
          })}
        </section>

        {recent.length > 0 && (
          <section className="sp-section">
            <h2 className="sp-h">Recent quizzes</h2>
            <ul className="sp-recent">
              {recent.map((r) => (
                <li key={r.id}>
                  <span>{r.title}</span>
                  <span className={`sp-score${r.total && r.score / r.total < 0.7 ? " is-low" : ""}`}>{r.score}/{r.total}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
