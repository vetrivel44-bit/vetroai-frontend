// A wait that really takes as long as it says. VetroAI's window is minimised
// while it works on the screen, and in a hidden page the browser slows timers
// that follow one another down to one a minute: a 30-second wait took an hour.
// A worker's timers are not slowed.

let worker = null;
let next = 1;
const waiting = new Map();

function timerWorker() {
  if (worker !== null) return worker;
  try {
    const url = URL.createObjectURL(new Blob(["onmessage=e=>setTimeout(()=>postMessage(e.data.id),e.data.ms)"], { type: "text/javascript" }));
    worker = new Worker(url);
    worker.onmessage = (event) => { waiting.get(event.data)?.(); waiting.delete(event.data); };
    worker.onerror = () => { worker = false; for (const go of waiting.values()) go(); waiting.clear(); };
  } catch { worker = false; }
  return worker;
}

export function steadySleep(ms) {
  const timer = typeof Worker === "undefined" ? false : timerWorker();
  if (!timer) return new Promise((resolve) => setTimeout(resolve, ms));
  return new Promise((resolve) => {
    const id = next++;
    waiting.set(id, resolve);
    timer.postMessage({ id, ms });
  });
}
