/// <reference types="vite/client" />
import { isAndroidApp } from "./platform";

import { createRoot } from "react-dom/client";
import App from "./App";
import { AndroidShell } from "./AndroidShell";
import { OfflineLab } from "./Lab";
import "./styles.css";
import "./app.css";

createRoot(document.getElementById("root")!).render(
  new URLSearchParams(location.search).get("practice") === "lab" ? (
    <OfflineLab />
  ) : isAndroidApp ? (
    <AndroidShell />
  ) : (
    <App />
  ),
);

if (!isAndroidApp && import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => console.warn("Offline revision unavailable"));
}
