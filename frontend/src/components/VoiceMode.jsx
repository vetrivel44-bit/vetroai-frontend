import React, { useEffect, useState } from "react";
import { Check, ChevronDown, HelpCircle, Lightbulb, Mic, MicOff, Sparkles, X } from "lucide-react";
import "./VoiceMode.css";

// Grok's voices, spoken by AI Router on the backend (/api/tts): each speaks
// every language, so a reply that mixes English into Tamil or Hindi keeps its
// tone. Eve is the default, chosen by the owner by ear (initialVoice in
// App.jsx). The notes go by how high or low each voice measures.
const VOICES = [
  { id: "eve", name: "Eve", note: "Warm and natural" },
  { id: "ara", name: "Ara", note: "Bright, the highest" },
  { id: "una", name: "Una", note: "Light and clear" },
  { id: "leo", name: "Leo", note: "Lower and steady" },
  { id: "sal", name: "Sal", note: "Low and calm" },
  { id: "rex", name: "Rex", note: "Deep, the lowest" },
];

// Tutor shortcuts: each sends one of these as the person's next turn.
const TUTOR_ASKS = {
  simpler: "Explain that again more simply, with an everyday comparison. Keep it short: I'm listening, not reading.",
  example: "Give me one short, concrete example of that.",
  check: "Ask me one short question to check I understood that. Wait for my answer, then tell me if I'm right and why.",
};

// A reply as plain spoken text for the caption: no code, links or markdown.
function captionText(markdown, max = 280) {
  const plain = String(markdown || "")
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`|~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max).replace(/\s+\S*$/, "")}…` : plain;
}

/**
 * Full-screen voice conversation, kept deliberately quiet: a small soft
 * shape that moves differently while listening, thinking and speaking, one
 * line saying which it is, and two small controls.
 */
export default function VoiceMode({
  listening, hearing, speaking, thinking, canInterrupt = false, muted,
  voice, onVoiceChange, onOrb, onMute, onClose,
  caption = "", onTutor,
}) {
  const [picking, setPicking] = useState(false);
  const current = VOICES.find((v) => v.id === voice) || VOICES[0];
  // hearing: the person is talking right now (voice mode's open microphone).
  const state = hearing ? "hearing" : speaking ? "speaking" : thinking ? "thinking" : listening ? "listening" : muted ? "muted" : "idle";

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      if (picking) setPicking(false); else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picking, onClose]);

  const line = {
    hearing: "Listening",
    listening: "Listening",
    thinking: "Thinking",
    speaking: "Speaking · tap or talk to interrupt",
    muted: "Microphone off",
    idle: "Tap to talk",
  }[state];

  return (
    <div className={`vm is-${state}`} role="dialog" aria-modal="true" aria-label="Voice conversation">
      <header className="vm-top">
        <button type="button" className="vm-voice" onClick={() => setPicking(true)} aria-haspopup="dialog" aria-label={`Voice: ${current.name}. Change voice`}>
          {current.name} <ChevronDown size={14} />
        </button>
        <button type="button" className="vm-icon" onClick={onClose} aria-label="End voice conversation"><X size={20} /></button>
      </header>

      <main className="vm-stage">
        <button
          type="button"
          className="vm-shape"
          onClick={onOrb}
          disabled={thinking && !canInterrupt}
          aria-label={speaking ? "Interrupt and talk" : hearing ? "Send what you said" : listening ? "Listening — just talk" : "Start talking"}
          title={speaking ? "Tap to interrupt, or just start talking" : hearing ? "Tap to send now" : listening ? "Just talk" : "Tap to talk"}
        >
          <i /><i /><i />
        </button>
        <p className="vm-line" aria-live="polite">{line}</p>
        {caption && (state === "speaking" || state === "listening" || state === "idle") && (
          <p className="vm-caption">{captionText(caption)}</p>
        )}
      </main>

      {/* Tutor shortcuts, once there's something to build on. */}
      {onTutor && caption && !thinking && (
        <nav className="vm-tutor" aria-label="Tutor shortcuts">
          <button type="button" onClick={() => onTutor(TUTOR_ASKS.simpler)}><Sparkles size={15} /> Simpler</button>
          <button type="button" onClick={() => onTutor(TUTOR_ASKS.example)}><Lightbulb size={15} /> Example</button>
          <button type="button" onClick={() => onTutor(TUTOR_ASKS.check)}><HelpCircle size={15} /> Check me</button>
        </nav>
      )}

      <footer className="vm-controls">
        <button type="button" className={`vm-btn${muted ? " is-on" : ""}`} onClick={onMute} aria-pressed={muted} aria-label={muted ? "Turn microphone on" : "Turn microphone off"} title={muted ? "Unmute" : "Mute"}>
          {muted ? <MicOff size={20} /> : <Mic size={20} />}
        </button>
        <button type="button" className="vm-btn vm-end" onClick={onClose} aria-label="End voice conversation" title="End">
          <span className="vm-stop" />
        </button>
      </footer>

      {picking && (
        <div className="vm-sheet-backdrop" onClick={() => setPicking(false)}>
          <div className="vm-sheet" role="dialog" aria-label="Choose a voice" onClick={(e) => e.stopPropagation()}>
            <div className="vm-sheet-grip" />
            <h2>Voice</h2>
            <div className="vm-voice-list">
              {VOICES.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`vm-voice-row${v.id === current.id ? " is-selected" : ""}`}
                  onClick={() => { onVoiceChange(v.id); setPicking(false); }}
                  aria-pressed={v.id === current.id}
                >
                  <span className="vm-voice-text">
                    <strong>{v.name}</strong>
                    <small>{v.note}</small>
                  </span>
                  <span className="vm-check">{v.id === current.id && <Check size={16} />}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
