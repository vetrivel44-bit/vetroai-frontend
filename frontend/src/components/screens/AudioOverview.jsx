import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, ExternalLink, FileText, Loader2, Pause, Play, SkipBack, SkipForward, Upload, X } from "lucide-react";
import {
  OVERVIEW_LANGUAGES, OVERVIEW_LENGTHS, createExchangeLoader, lineAt, overviewFileName, requestOverview, startOf,
} from "../../lib/audioOverview";
import { detectSpeechLanguage } from "../../lib/speechLanguage";
import { waitForBackend } from "../../lib/wakeBackend";
import "./Flashcards.css";
import "./AudioOverview.css";

const SPEEDS = [1, 1.25, 1.5, 0.8];
const saved = (key, allowed, fallback) => {
  try { const v = localStorage.getItem(key); return allowed.includes(v) ? v : fallback; } catch { return fallback; }
};
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } };

/**
 * Audio overview (lib/audioOverview.js): two hosts talk through something in
 * the language picked. `initial` ({ text, title }) is the answer it was
 * opened from; without it, the person gives a topic, text or files.
 * `readFile(file)` resolves to a file's text.
 */
export default function AudioOverview({ apiBase, initial = null, timeZone, readFile, accept, onClose }) {
  const [topic, setTopic] = useState("");
  const [files, setFiles] = useState([]);
  const [language, setLanguage] = useState(() => {
    const codes = OVERVIEW_LANGUAGES.map((l) => l[0]);
    const written = detectSpeechLanguage(initial?.text || "");
    return saved("vetro_overview_lang", codes, codes.includes(written) ? written : "en");
  });
  const [length, setLength] = useState(() => saved("vetro_overview_length", OVERVIEW_LENGTHS.map((l) => l[0]), "standard"));
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [script, setScript] = useState(null);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [saving, setSaving] = useState("");
  const audioRef = useRef(null);
  const loader = useRef(null);
  const url = useRef("");
  const job = useRef(null);
  const wanted = useRef(-1); // the exchange that should be playing, or -1
  const loaded = useRef(-1); // the exchange the player holds, or -1
  const starting = useRef(0); // each tap on play: an older one gives way
  const speedRef = useRef(1);
  const currentRow = useRef(null);
  const fileInput = useRef(null);

  const letGo = () => { loaded.current = -1; if (url.current) { URL.revokeObjectURL(url.current); url.current = ""; } };
  const pause = () => { wanted.current = -1; starting.current++; audioRef.current?.pause(); setPlaying(false); setWaiting(false); };

  useEffect(() => {
    const key = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  // Closing it stops the writing, the loading and the sound.
  useEffect(() => () => { job.current?.abort(); wanted.current = -1; letGo(); }, []);
  useEffect(() => {
    if (playing) currentRow.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [at, playing]);

  // Plays from line `i`: its exchange, from about where the line starts.
  const play = async (i) => {
    const audio = audioRef.current;
    if (!audio || !loader.current || i >= script.lines.length) { pause(); letGo(); setAt(0); return; }
    const n = loader.current.exchangeOf(i);
    const exchange = loader.current.exchanges[n];
    const mine = ++starting.current;
    wanted.current = n;
    setAt(i); setPlaying(true); setError("");
    loader.current.ahead(n + 1);
    try {
      if (loaded.current !== n) {
        audio.pause();
        setWaiting(true);
        const clip = await loader.current.get(n);
        if (starting.current !== mine) return; // paused, or moved on, meanwhile
        letGo();
        url.current = URL.createObjectURL(clip);
        loaded.current = n;
        audio.src = url.current;
        await new Promise((resolve, reject) => {
          audio.onloadedmetadata = resolve;
          audio.onerror = () => reject(new Error("This part of the audio couldn't be played."));
        });
        if (starting.current !== mine) return;
      }
      audio.currentTime = i > exchange.from && Number.isFinite(audio.duration) ? audio.duration * startOf(script.lines, exchange, i) : 0;
      audio.playbackRate = speedRef.current;
      await audio.play();
      setWaiting(false);
    } catch (err) {
      if (starting.current !== mine || err?.name === "AbortError") return;
      pause();
      setError(err?.name === "NotAllowedError" ? "Tap play to start the sound." : err.message || "The voices are busy right now. Try again in a moment.");
    }
  };
  const resume = () => {
    const audio = audioRef.current;
    // Paused in the middle: carry on from there.
    if (audio && loaded.current >= 0 && loaded.current === loader.current.exchangeOf(at) && audio.currentTime > 0 && !audio.ended) {
      wanted.current = loaded.current; setPlaying(true); loader.current.ahead(loaded.current + 1);
      audio.play().catch(() => play(at));
    } else play(at);
  };
  const jump = (i) => {
    const to = Math.max(0, Math.min(script.lines.length - 1, i));
    if (playing) play(to); else { letGo(); audioRef.current?.removeAttribute("src"); setAt(to); }
  };
  // The line being spoken, by how far the exchange has played.
  const follow = () => {
    const audio = audioRef.current;
    if (wanted.current < 0 || loaded.current !== wanted.current || !(audio?.duration > 0)) return;
    setAt(lineAt(script.lines, loader.current.exchanges[wanted.current], audio.currentTime / audio.duration));
  };

  // The phone's lock screen and headphone buttons.
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session || !script) return undefined;
    try {
      session.metadata = new window.MediaMetadata({ title: script.title, artist: "VetroAI audio overview" });
      session.setActionHandler("play", resume);
      session.setActionHandler("pause", pause);
      session.setActionHandler("nexttrack", () => jump(at + 1));
      session.setActionHandler("previoustrack", () => jump(at - 1));
    } catch { /* not supported here */ }
    return () => { for (const a of ["play", "pause", "nexttrack", "previoustrack"]) { try { session.setActionHandler(a, null); } catch { /* not supported */ } } };
  });

  const addFiles = async (list) => {
    setError("");
    for (const file of [...list].slice(0, 5)) {
      try {
        const text = await readFile(file);
        if (!text?.trim()) throw new Error("no text");
        setFiles((all) => [...all.filter((f) => f.name !== file.name), { name: file.name, text }].slice(0, 5));
      } catch {
        setError(`"${file.name}" couldn't be read. Use a PDF with real text, Word, PowerPoint, Excel or a text file.`);
      }
    }
  };

  const make = async () => {
    setError(""); setScript(null); setAt(0); setStatus("Getting started…");
    job.current?.abort();
    const control = new AbortController();
    job.current = control;
    // Written or pasted: a few words are a topic to look up, more is the text itself.
    const typed = topic.trim();
    const pasted = typed.length > 300;
    const text = [initial?.text, ...files.map((f) => `${f.name}\n${f.text}`), (pasted || files.length) && typed ? typed : ""].filter(Boolean).join("\n\n");
    try {
      const ask = () => requestOverview(apiBase, {
        text, topic: text ? "" : typed, title: initial?.title || (files.length === 1 ? files[0].name.replace(/\.\w+$/, "") : ""), language, length, timeZone,
      }, { onStatus: setStatus, signal: control.signal });
      const made = await ask().catch(async (err) => {
        // Usually the server is asleep: wait for it, then ask again.
        if (!(err instanceof TypeError)) throw err;
        setStatus("Waking up the server…");
        await waitForBackend(apiBase, { signal: control.signal });
        return ask();
      });
      loader.current = createExchangeLoader(apiBase, made, { signal: control.signal });
      loader.current.ahead(0, 2);
      setScript(made);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setError(err instanceof TypeError ? "Couldn't reach VetroAI's server. Check your connection and try again in a minute." : err.message);
    } finally {
      if (job.current === control) setStatus("");
    }
  };

  const download = async () => {
    setError(""); setSaving("0%");
    try {
      const blob = await loader.current.whole((done, total) => setSaving(`${Math.round((done / total) * 100)}%`));
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = overviewFileName(script.title);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (err) {
      if (err?.name !== "AbortError") setError(err.message);
    } finally { setSaving(""); }
  };

  const ready = Boolean(initial?.text || files.length || topic.trim().length > 2);
  const rtl = useMemo(() => ["ar", "he", "fa", "ur"].includes(script?.language), [script]);
  const languageName = OVERVIEW_LANGUAGES.find((l) => l[0] === (script?.language || language));

  return (
    <div className="fc-screen ao-screen" role="dialog" aria-label="Audio overview">
      <header className="fc-bar">
        <span className="ao-bar-spacer" />
        <div className="fc-bar-title">Audio overview</div>
        <button type="button" className="fc-icon-btn" onClick={onClose} aria-label="Close audio overview"><X size={19} /></button>
      </header>

      {/* One player for the whole talk: phones only let sound start from a tap. */}
      <audio ref={audioRef} onTimeUpdate={follow} onEnded={() => { if (wanted.current >= 0) play(loader.current.exchanges[wanted.current].to); }} preload="auto" />

      <div className="fc-body ao-body">
        {!script && (
          <form className="ao-form" onSubmit={(e) => { e.preventDefault(); if (ready && !status) make(); }}>
            <p className="ao-lead">Two hosts talk it through, so you can listen instead of read.</p>

            {initial?.text ? (
              <div className="ao-from"><FileText size={16} aria-hidden="true" /><span>{initial.title || "This answer"}</span></div>
            ) : (
              <>
                <label className="ao-label" htmlFor="ao-topic">Topic or text</label>
                <textarea id="ao-topic" className="ao-input" rows={4} value={topic} onChange={(e) => setTopic(e.target.value)} disabled={Boolean(status)} placeholder="Type a topic to look up, or paste notes or an article" />
                {files.length > 0 && (
                  <ul className="ao-files">
                    {files.map((f) => (
                      <li key={f.name}><FileText size={15} aria-hidden="true" /><span>{f.name}</span>
                        <button type="button" onClick={() => setFiles((all) => all.filter((x) => x.name !== f.name))} aria-label={`Remove ${f.name}`}><X size={14} /></button></li>
                    ))}
                  </ul>
                )}
                <input ref={fileInput} type="file" multiple hidden accept={accept} onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
                <button type="button" className="ao-ghost" onClick={() => fileInput.current?.click()} disabled={Boolean(status)}><Upload size={15} aria-hidden="true" /> Add files</button>
              </>
            )}

            <label className="ao-label" htmlFor="ao-lang">Language</label>
            <select id="ao-lang" className="ao-input" value={language} disabled={Boolean(status)} onChange={(e) => { setLanguage(e.target.value); keep("vetro_overview_lang", e.target.value); }}>
              {OVERVIEW_LANGUAGES.map(([code, own, english]) => <option key={code} value={code}>{own === english ? own : `${own} · ${english}`}</option>)}
            </select>

            <span className="ao-label" id="ao-length">Length</span>
            <div className="ao-lengths" role="radiogroup" aria-labelledby="ao-length">
              {OVERVIEW_LENGTHS.map(([id, name, time]) => (
                <button key={id} type="button" role="radio" aria-checked={length === id} className={length === id ? "is-on" : ""} disabled={Boolean(status)} onClick={() => { setLength(id); keep("vetro_overview_length", id); }}>
                  {name}<small>{time}</small>
                </button>
              ))}
            </div>

            {error && <p className="ao-error" role="alert">{error}</p>}
            <button type="submit" className="ao-main" disabled={!ready || Boolean(status)}>
              {status ? <><Loader2 size={17} className="ao-spin" aria-hidden="true" /> <span aria-live="polite">{status}</span></> : "Create audio overview"}
            </button>
          </form>
        )}

        {script && (
          <>
            <div className="ao-head">
              <h2 dir="auto">{script.title}</h2>
              <p>{languageName?.[2]} · AI voices{script.sources?.length ? ` · ${script.sources.length} source${script.sources.length === 1 ? "" : "s"}` : ""}</p>
            </div>
            <ol className="ao-lines" dir={rtl ? "rtl" : "ltr"}>
              {script.lines.map((line, i) => (
                <li key={i} ref={i === at ? currentRow : null} className={`ao-line is-${line.host === "B" ? "b" : "a"}${i === at ? " is-now" : ""}`}>
                  <button type="button" onClick={() => play(i)} aria-label={`Play from here: ${line.text.slice(0, 60)}`} aria-current={i === at ? "true" : undefined}>{line.text}</button>
                </li>
              ))}
            </ol>
            {script.sources?.length > 0 && (
              <div className="ao-sources">
                <span className="ao-label">Sources</span>
                {script.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} aria-hidden="true" /><span>{s.title}</span></a>)}
              </div>
            )}
            <button type="button" className="ao-ghost ao-again" onClick={() => { pause(); job.current?.abort(); letGo(); setScript(null); }}>Make another</button>
          </>
        )}
      </div>

      {script && (
        <footer className="ao-player">
          {error && <p className="ao-error" role="alert">{error}</p>}
          <div className="ao-bar" aria-hidden="true"><span style={{ width: `${((at + (playing ? 1 : 0)) / script.lines.length) * 100}%` }} /></div>
          <div className="ao-controls">
            <button type="button" className="ao-speed" onClick={() => { const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; setSpeed(next); speedRef.current = next; if (audioRef.current) audioRef.current.playbackRate = next; }} aria-label={`Speed ${speed}x`}>{speed}x</button>
            <button type="button" className="ao-round" onClick={() => jump(at - 1)} disabled={at === 0} aria-label="Previous line"><SkipBack size={20} /></button>
            <button type="button" className="ao-play" onClick={() => (playing ? pause() : resume())} aria-label={playing ? "Pause" : "Play"}>
              {waiting ? <Loader2 size={24} className="ao-spin" /> : playing ? <Pause size={24} /> : <Play size={24} />}
            </button>
            <button type="button" className="ao-round" onClick={() => jump(at + 1)} disabled={at >= script.lines.length - 1} aria-label="Next line"><SkipForward size={20} /></button>
            <button type="button" className="ao-speed" onClick={download} disabled={Boolean(saving)} aria-label="Download as MP3" title="Download as MP3">{saving || <Download size={18} />}</button>
          </div>
        </footer>
      )}
    </div>
  );
}
