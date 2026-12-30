import { downloadImage, safeImageName } from "./utils/mediaDownloads.js";

const menu = (items, x, y) => {
  document.querySelector(".vetro-download-menu")?.remove();
  const element = document.createElement("div");
  element.className = "vetro-download-menu";
  Object.assign(element.style, {
    position: "fixed",
    zIndex: 999999,
    left: `${Math.max(8, Math.min(x, window.innerWidth - 220))}px`,
    top: `${Math.max(8, Math.min(y, window.innerHeight - 180))}px`,
    width: "205px",
    padding: "7px",
    borderRadius: "12px",
    background: "#111113",
    border: "1px solid #303034",
    boxShadow: "0 12px 35px rgba(0,0,0,.35)",
  });
  items.forEach(([name, action]) => {
    const button = document.createElement("button");
    button.textContent = name;
    button.style.cssText = "display:block;width:100%;padding:10px;border:0;border-radius:8px;background:transparent;color:#eee;text-align:left;cursor:pointer";
    button.onmouseenter = () => { button.style.background = "#222226"; };
    button.onmouseleave = () => { button.style.background = "transparent"; };
    button.onclick = async (event) => {
      event.stopPropagation();
      element.remove();
      try {
        await action();
      } catch (error) {
        window.dispatchEvent(new CustomEvent("vetroai:download-error", { detail: { message: error?.message || "Download failed." } }));
      }
    };
    element.appendChild(button);
  });
  document.body.appendChild(element);
  setTimeout(() => document.addEventListener("click", () => element.remove(), { once: true }), 0);
};

const iconButton = (title) => {
  const button = document.createElement("button");
  button.type = "button";
  button.title = title;
  button.setAttribute("aria-label", title);
  button.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>';
  button.className = "vetro-export-btn";
  button.style.cssText = "display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:0;background:transparent;color:inherit;opacity:.78;cursor:pointer;border-radius:7px";
  return button;
};

const removeLegacyImageButtons = (row) => {
  row.querySelectorAll("button").forEach((button) => {
    const text = (button.textContent || "").trim().toLowerCase();
    const legacyFormat = ["png", "jpg", "jpeg"].includes(text);
    const legacyDownload = text === "download" && !button.hasAttribute("aria-label") && !button.classList.contains("msg-action-btn");
    if (legacyFormat || legacyDownload) button.remove();
  });
};

const isIcon = (image) => image.classList.contains("px-src-favicon") || image.classList.contains("response-model-icon") || Boolean(image.closest("[data-no-image-tools], .px-src, .vai-cite, .vai-ra"));
const nearestActions = (row, image) => row.querySelector(".msg-actions,.message-actions,.response-actions,.action-buttons,.msg-action-row") || image.parentElement || row;

const enhance = () => {
  document.querySelectorAll(".msg-row").forEach((row) => {
    if (!row.innerText?.trim()) return;
    row.querySelectorAll("img").forEach((image) => {
      if (image.dataset.vetroImageActions || !image.src || isIcon(image) || image.width < 180 || image.height < 120) return;
      removeLegacyImageButtons(row);
      const host = nearestActions(row, image);
      const button = iconButton("Download image");
      button.classList.add("vetro-image-download");
      button.onclick = (event) => {
        event.stopPropagation();
        menu([
          ["PNG", () => downloadImage(image.src, safeImageName(image.alt || "image", "png"), "png")],
          ["JPG", () => downloadImage(image.src, safeImageName(image.alt || "image", "jpg"), "jpg")],
          ["WebP", () => downloadImage(image.src, safeImageName(image.alt || "image", "webp"), "webp")],
        ], event.clientX, event.clientY);
      };
      const share = [...host.querySelectorAll("button")].find((candidate) => (candidate.title || candidate.getAttribute("aria-label") || candidate.textContent || "").toLowerCase().includes("share"));
      if (share) share.insertAdjacentElement("beforebegin", button);
      else host.appendChild(button);
      image.dataset.vetroImageActions = "1";
    });
  });
};

if (typeof window !== "undefined") {
  new MutationObserver(enhance).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("load", enhance);
  setInterval(enhance, 1200);
}
