import { Component, type ErrorInfo, type ReactNode } from "react";
import { CircleAlert, RotateCcw } from "lucide-react";

type State = { hasError: boolean; message: string };

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "Unexpected rendering error.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("CampusBook UI error", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fatal-error">
          <span className="fatal-icon">
            <CircleAlert size={28} />
          </span>
          <h1>Something went off orbit</h1>
          <p>The interface hit an unexpected error. Your account and orders were not changed.</p>
          <code>{this.state.message}</code>
          <div className="fatal-actions">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              <RotateCcw size={16} /> Reload
            </button>
            <a href="/" className="btn btn-secondary">
              Back home
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
