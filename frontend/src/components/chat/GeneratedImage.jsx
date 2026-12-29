// Generated images in the chat: the animated placeholder while Gemini 3.1
// Flash Lite Image works, and the finished image with Edit / Download / Share
// and a full-screen view.
import { useEffect, useRef, useState } from "react";
import { Download, Share2, Pencil, Maximize2, X, ArrowUp, Shuffle } from "lucide-react";
import { downloadImage, safeImageName } from "../../utils/mediaDownloads";
import { useFullscreenView, onPage } from "../../lib/fullscreenView";
import "./GeneratedImage.css";

const CREATE_STEPS = ["Reading your prompt", "Sketching the composition", "Adding detail", "Refining light and colour", "Finishing touches"];
const EDIT_STEPS = ["Looking at your image", "Applying your changes", "Blending the edit", "Finishing touches"];

/** The placeholder shown while an image is being made or edited. */
export function ImageGenLoader({ mode = "create", sourceUrl }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  const steps = mode === "edit" ? EDIT_STEPS : CREATE_STEPS;
  const step = steps[Math.min(Math.floor(seconds / 4), steps.length - 1)];

  return (
    <div className="gi-wrap" role="status" aria-live="polite" data-no-image-tools>
      <div className="gi-status">
        <span className="gi-status-text">{mode === "edit" ? "Editing image" : "Creating image"}</span>
        <span className="gi-status-step" key={step}>{step}{seconds >= 3 ? ` · ${seconds}s` : ""}</span>
      </div>
      <div className="gi-loader">
        {sourceUrl && <img className="gi-loader-source" src={sourceUrl} alt="" aria-hidden="true" />}
        <div className="gi-blob gi-blob-a" />
        <div className="gi-blob gi-blob-b" />
        <div className="gi-blob gi-blob-c" />
        <div className="gi-grain" />
        <div className="gi-sweep" />
      </div>
    </div>
  );
}

async function toBlob(src) {
  const res = await fetch(src);
  if (!res.ok) throw new Error("Could not read the image.");
  return res.blob();
}

function ImageDownload({ src, prompt, busy, onNotify }) {
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const download = async (format) => {
    if (working) return;
    setWorking(true);
    try {
      await downloadImage(src, safeImageName(prompt, format), format);
      setOpen(false);
    } catch {
      onNotify?.("Download failed. Try again.", "error", 2500);
    } finally {
      setWorking(false);
    }
  };
  return (
    <span className="gi-download-wrap">
      <button type="button" className="gi-btn gi-download-btn" onClick={() => setOpen((value) => !value)} disabled={busy || working} title="Download image" aria-label="Download image" aria-expanded={open}>
        <Download size={15} />
      </button>
      {open && (
        <span className="gi-download-menu" role="menu">
          {["png", "jpg", "webp"].map((format) => (
            <button type="button" role="menuitem" key={format} onClick={() => download(format)} disabled={working}>
              {working ? "Preparing…" : format.toUpperCase()}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

/** A finished image with its actions. onEdit(changes) asks for an edited copy. */
// onVariation: "More like this", a new image from the same request.
export function GeneratedImage({ src, prompt, onEdit, onVariation, onNotify, busy }) {
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changes, setChanges] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const inputRef = useRef(null);
  const imgRef = useRef(null);
  const notify = (text, type = "info") => onNotify?.(text, type, 2500);

  // A cached image can finish loading before onLoad is attached.
  useEffect(() => { if (imgRef.current?.complete && imgRef.current.naturalWidth) setLoaded(true); }, [src]);
  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);
  // Over the whole page; Escape, Back, ✕ or a tap outside close it.
  useFullscreenView(fullscreen, () => setFullscreen(false));

  const share = async () => {
    try {
      const blob = await toBlob(src);
      const file = new File([blob], safeImageName(prompt), { type: blob.type || "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: prompt || "Image from VetroAI" });
        return;
      }
      if (navigator.clipboard?.write && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ [file.type]: blob })]);
        notify("Image copied — paste it anywhere to share", "success");
        return;
      }
      await downloadImage(src, safeImageName(prompt), "png");
    } catch (err) {
      if (err?.name !== "AbortError") notify("Sharing isn't available here. Download it instead.", "error");
    }
  };

  const submitEdit = (e) => {
    e?.preventDefault();
    const text = changes.trim();
    if (!text || busy) return;
    onEdit?.(text);
    setChanges("");
    setEditing(false);
  };

  return (
    <div className="gi-wrap" data-no-image-tools>
      <div className={`gi-frame${loaded ? " is-loaded" : ""}`}>
        <img
          ref={imgRef}
          src={src}
          alt={prompt || "Generated image"}
          loading="eager"
          onLoad={() => setLoaded(true)}
          onClick={() => setFullscreen(true)}
        />
        <div className="gi-overlay">
          <button type="button" className="gi-icon-btn" onClick={() => setFullscreen(true)} title="View full size" aria-label="View full size"><Maximize2 size={16} /></button>
        </div>
      </div>

      <div className="gi-actions">
        {onEdit && (
          <button type="button" className={`gi-btn${editing ? " is-active" : ""}`} onClick={() => setEditing((v) => !v)} disabled={busy}>
            <Pencil size={15} /> Edit
          </button>
        )}
        {onVariation && (
          <button type="button" className="gi-btn" onClick={onVariation} disabled={busy}>
            <Shuffle size={15} /> More like this
          </button>
        )}
        <button type="button" className="gi-btn" onClick={share}><Share2 size={15} /> Share</button>
        <ImageDownload src={src} prompt={prompt} busy={busy} onNotify={notify} />
      </div>

      {editing && (
        <form className="gi-edit" onSubmit={submitEdit}>
          <input
            ref={inputRef}
            value={changes}
            onChange={(e) => setChanges(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
            placeholder="Describe the changes — e.g. make the sky orange, add a hat"
            aria-label="Describe the changes to the image"
          />
          <button type="submit" className="gi-send" disabled={!changes.trim() || busy} aria-label="Apply changes"><ArrowUp size={16} /></button>
        </form>
      )}

      {fullscreen && onPage(
        <div className="gi-lightbox" onClick={() => setFullscreen(false)} role="dialog" aria-modal="true" aria-label="Image full size" data-no-image-tools="">
          <img src={src} alt={prompt || "Generated image"} onClick={(e) => e.stopPropagation()} />
          <div className="gi-lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="gi-btn gi-btn-dark" onClick={share}><Share2 size={15} /> Share</button>
            <ImageDownload src={src} prompt={prompt} busy={busy} onNotify={notify} />
            <button type="button" className="gi-icon-btn gi-btn-dark" onClick={() => setFullscreen(false)} aria-label="Close"><X size={18} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
