import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App.tsx";

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#212121",
            color: "#ececec",
            fontFamily: "Inter, system-ui, sans-serif",
            padding: 24,
          }}
        >
          <div
            style={{
              maxWidth: 460,
              background: "#2f2f2f",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 16,
              padding: 24,
            }}
          >
            <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>Something went wrong</h1>
            <p style={{ fontSize: 13, color: "#b4b4b4", margin: "0 0 16px", lineHeight: 1.6 }}>
              The app hit an unexpected error while starting. Reloading usually fixes it.
            </p>
            <pre
              style={{
                fontSize: 11,
                color: "#ef5b5b",
                background: "#171717",
                padding: 12,
                borderRadius: 8,
                overflow: "auto",
                maxHeight: 120,
              }}
            >
              {String(this.state.error)}
            </pre>
            <button
              onClick={() => location.reload()}
              style={{
                marginTop: 16,
                background: "#ececec",
                color: "#171717",
                border: "none",
                borderRadius: 999,
                padding: "10px 18px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
