import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CalendarDays, Check, ChevronDown, Flame, Layers, Play, Plus, Target, Trash2, X } from "lucide-react";
import { dueCards } from "../../lib/flashcards";
import {
  addDays, buildPlan, dayKey, daysBetween, parseTopics, planProgress, recentDays, setTaskDone, streak, studyDays,
  taskPrompt, tasksForToday, weakTopics,
} from "../../lib/studyPlan";
import "./Flashcards.css";
import "./StudyPanel.css";

const KIND_LABEL = { learn: "Learn", review: "Review", mock: "Mock test" };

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

/**
 * Study (lib/studyPlan.js): today's plan tasks, the streak, weak topics from
 * quiz scores, and exam plans. A task's "Start" opens the chat with a ready
 * prompt (onStart); its tick marks it done.
 */
export default function StudyPanel({ plans = [], results = [], cards = [], onSavePlans, onStart, onOpenFlashcards, onClose }) {
  const [now, setNow] = useState(() => Date.now());
  const [creating, setCreating] = useState(() => plans.length === 0);
  const [openPlan, setOpenPlan] = useState(null);
  const [form, setForm] = useState({ subject: "", examDate: "", topics: "" });
  const [error, setError] = useState("");
  const panelRef = useRef(null);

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

  const today = dayKey(now);
  const days = useMemo(() => studyDays({ results, cards, plans }), [results, cards, plans]);
  const currentStreak = streak(days, now);
  const strip = recentDays(days, 14, now);
  const todo = tasksForToday(plans, now);
  const weak = weakTopics(results);
  const due = dueCards(cards, now).length;
  const studiedToday = days.has(today);
  const recent = [...results].sort((a, b) => b.at - a.at).slice(0, 5);
  const sortedPlans = [...plans].sort((a, b) => a.examDate.localeCompare(b.examDate));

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
        <button type="button" className="sp-start" onClick={() => onStart(taskPrompt(plan, task))}>
          <Play size={13} /> Start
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
        {/* Streak and the last two weeks */}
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

        {/* Today */}
        <section className="sp-section">
          <h2 className="sp-h">Today</h2>
          {todo.length ? (
            <ul className="sp-tasks">{todo.map(({ plan, task, overdue }) => taskRow(plan, task, overdue, plans.length > 1))}</ul>
          ) : (
            <p className="sp-empty">{plans.length ? "Nothing planned for today. Review your flashcards or practise a weak topic." : "Make a plan for your next exam and your daily tasks show up here."}</p>
          )}
        </section>

        {/* Weak topics */}
        {weak.length > 0 && (
          <section className="sp-section">
            <h2 className="sp-h">Needs practice</h2>
            <ul className="sp-weak">
              {weak.map((w) => (
                <li key={w.topic}>
                  <div className="sp-weak-text">
                    <span>{w.topic}</span>
                    <span className="sp-bar"><span style={{ width: `${w.percent}%` }} /></span>
                  </div>
                  <span className="sp-weak-pct">{w.percent}%</span>
                  <button type="button" className="sp-start" onClick={() => onStart(`Quiz me on ${w.topic}. 5 questions, focused on what students usually get wrong, with a short explanation for each answer.`)}>
                    Practice
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Plans */}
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

        {/* Recent quizzes */}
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
