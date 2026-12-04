import { Component, ErrorInfo, ReactNode } from "react";

interface State { failed: boolean }

/** Catches a crash inside a page so the whole app doesn't turn into a blank screen. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };
  static getDerivedStateFromError(): State { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("UI error:", error, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-lg px-4 py-24 text-center">
        <h1 className="text-2xl font-extrabold">Something went wrong</h1>
        <p className="mt-2 text-ink-soft">This page hit an unexpected error. Your data is safe. Reload the page, or go back to the home page.</p>
        <div className="mt-6 flex justify-center gap-2">
          <button className="btn-primary" onClick={() => window.location.reload()}>Reload</button>
          <a className="btn-ghost" href="/">Home</a>
        </div>
      </div>
    );
  }
}
