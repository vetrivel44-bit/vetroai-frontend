import React from "react";
import ThinkSpin from "./ThinkSpin";
import "./ThinkingIndicator.css";

// The line shown while a reply is still on its way: a turning mark and a
// sentence about the work itself, not a boxed "Thinking…".
export default function ThinkingIndicator({ isVisible = false, status = "Thinking it through" }) {
  if (!isVisible) return null;

  return (
    <div className="vai-thinking-card vai-enter">
      <ThinkSpin label={status} />
      <span className="vai-thinking-label">{status}</span>
    </div>
  );
}

export function ThinkingInline({ text }) {
  return <ThinkingIndicator isVisible={true} status={text} />;
}
