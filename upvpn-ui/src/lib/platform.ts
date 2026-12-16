import { type as osType } from "@tauri-apps/plugin-os";

export type Platform = "macos" | "windows" | "linux";

// false in a browser, where the UI is developed against a mocked backend
export const isTauri = (): boolean => "__TAURI_INTERNALS__" in window;

const detect = (): Platform => {
    if (import.meta.env.DEV) {
        // ?platform=windows shows in a browser what another platform draws
        const asked = new URLSearchParams(window.location.search).get("platform");
        if (asked === "macos" || asked === "windows" || asked === "linux") {
            return asked;
        }
    }

    try {
        const type = osType();
        if (type === "macos" || type === "windows" || type === "linux") {
            return type;
        }
    } catch (e) {
        // not in the app: guessed below
    }

    const userAgent = navigator.userAgent;
    if (userAgent.includes("Mac")) {
        return "macos";
    }
    if (userAgent.includes("Win")) {
        return "windows";
    }
    return "linux";
};

// macOS keeps its own window buttons, over the start of the title bar;
// elsewhere the window has no frame and the UI draws them
export const platform: Platform = detect();
