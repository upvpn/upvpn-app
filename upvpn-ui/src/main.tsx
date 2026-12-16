import React from "react";
import ReactDOM from "react-dom/client";
// the font is part of the app: text looks the same on every platform, and
// nothing is fetched to show it
import "@fontsource-variable/inter/opsz.css";
import "./index.css";
import App from "./App";
import { platform } from "./lib/platform";

// what index.css draws differently by platform: the title bar, the window edge
document.documentElement.dataset.platform = platform;

if (import.meta.env.PROD) {
  document.addEventListener("contextmenu", (event) => event.preventDefault());
}

const start = async () => {
  // `npm run dev:mock`: the UI in a browser, without the daemon
  if (import.meta.env.DEV && import.meta.env.MODE === "mock") {
    const { installMockBackend } = await import("./dev/mockBackend");
    installMockBackend();
  }

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
};

start();
