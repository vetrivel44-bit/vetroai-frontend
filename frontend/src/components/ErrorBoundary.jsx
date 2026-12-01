import React from "react";
import { isChunkLoadError, friendlyError, showUpdateBanner } from "../lib/staleDeploy";

// Contains a render crash to the subtree it wraps, so one broken message or
// panel can't unmount the whole app and leave a blank screen.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("[VetroAI] render error", error, info?.componentStack);
    // A part that needed a file from an older version of the app: the fix is
    // to reload, so say that instead of showing the browser's message.
    if (isChunkLoadError(error)) showUpdateBanner("VetroAI was updated and this part needs the new version. Reload to continue.");
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error);
    return (
      <div role="alert" style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid var(--border, #444)", color: "var(--ink, inherit)", fontSize: 14 }}>
        This part couldn't be displayed ({friendlyError(error, "unknown error")}).
      </div>
    );
  }
}
