import { Component, type ErrorInfo, type ReactNode } from "react";

/** Instead of an empty window, should something ever break. */
export default class CrashScreen extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError = () => ({ broken: true });

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div role="alert" className="grid h-screen place-content-center justify-items-center gap-4 bg-bg p-8 text-center text-ink">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="max-w-sm text-muted">Unsaved writing is kept as you go. Reload to pick up where you left off.</p>
        <button type="button" onClick={() => location.reload()} className="rounded-lg bg-accent px-4 py-2 font-medium text-on-accent">
          Reload
        </button>
      </div>
    );
  }
}
