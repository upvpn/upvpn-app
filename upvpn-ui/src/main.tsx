import React from "react";
import ReactDOM from "react-dom/client";
// the font is part of the app: text looks the same on every platform, and
// nothing is fetched to show it
import "@fontsource-variable/inter/opsz.css";
import "./index.css";
import App from "./App";
import { platform } from "./lib/platform";

// inputs text is typed in, of those the app has
const TEXT_INPUT_TYPES = ["text", "email", "password", "search", "url", "tel", "number"];

// what index.css draws differently by platform: the title bar, the window edge
document.documentElement.dataset.platform = platform;

// No context menu of the webview (reload, back, inspect), except where text is
// typed: there it is how to paste, as in the email and password of sign in.
if (import.meta.env.PROD) {
  document.addEventListener("contextmenu", (event) => {
    const target = event.target;
    const editable =
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLInputElement &&
          !target.disabled &&
          TEXT_INPUT_TYPES.includes(target.type)));
    if (!editable) {
      event.preventDefault();
    }
  });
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
