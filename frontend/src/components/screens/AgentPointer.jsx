// VetroAI's pointer on the live picture of its work: the same drawing the
// desktop app uses (desktop/pointerArt.cjs). Its tip is at the element's own
// top-left corner, so that corner is the click point.
export default function AgentPointer({ x, y, clicked, step }) {
  return (
    <div data-testid="agent-cursor" className="absolute pointer-events-none agent-pointer" style={{ left: `${x}%`, top: `${y}%` }}>
      <span className="agent-pointer-halo" />
      {clicked && <span key={`ring-${step}`} className="agent-pointer-ring" />}
      <span key={`arrow-${step}`} className={`agent-pointer-arrow${clicked ? " is-click" : ""}`}>
        <svg width="24" height="24" viewBox="0 0 30 30" aria-hidden="true">
          <defs>
            <linearGradient id="agent-pointer-fill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffb48e" /><stop offset=".5" stopColor="#e07a55" /><stop offset="1" stopColor="#b9502f" />
            </linearGradient>
          </defs>
          <path d="M3.3 5.3C2.9 4 4 2.9 5.3 3.3L24.4 10.2C26 10.8 25.9 13 24.3 13.5L16.6 15.9C16.2 16 15.9 16.3 15.8 16.7L13.4 24.4C12.9 26 10.7 26.1 10.1 24.5Z"
            fill="url(#agent-pointer-fill)" stroke="#fff" strokeWidth="1.9" strokeLinejoin="round" />
        </svg>
      </span>
    </div>
  );
}
