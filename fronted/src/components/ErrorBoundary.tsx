import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean };

/**
 * Last-resort boundary for render-time failures. It deliberately renders a
 * bilingual fallback without relying on context providers that may themselves
 * have failed.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep diagnostics in the console for local support; never show internals
    // to the visitor.
    console.error("CampusBook render error", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="container page" role="alert">
        <div className="empty-state">
          <span className="eyebrow">CampusBook</span>
          <h1>مشکلی پیش آمد · Something went wrong</h1>
          <p>
            صفحه را دوباره بارگذاری کنید. اگر مشکل ادامه داشت، از پشتیبانی کمک
            بگیرید.
            <br />
            Reload the page. If the problem continues, contact support.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => window.location.reload()}
          >
            تلاش دوباره · Reload
          </button>
        </div>
      </div>
    );
  }
}
