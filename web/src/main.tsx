import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
// First, so auto follows the system on every screen, the login included.
import "./theme";
import AuthGate from "./AuthGate";
import { installDiagnostics } from "./diagnostics";

// Before anything can fail: the last errors go with a feedback note (ld-4zj).
installDiagnostics();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthGate />
  </StrictMode>,
);
