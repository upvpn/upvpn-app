import {
    LogicalSize,
    PhysicalPosition,
    currentMonitor,
    getCurrentWindow,
} from "@tauri-apps/api/window";
import { isTauri } from "./platform";

// Sizes in logical pixels. A side pane is PANE_WIDTH wide, what is between the
// panes is never narrower than CENTER_MIN_WIDTH, and is CENTER_WIDTH wide in
// the window as it opens. Same as "minWidth" and "width" of tauri.conf.json.
export const PANE_WIDTH = 300;
export const CENTER_MIN_WIDTH = 360;
export const CENTER_WIDTH = 380;
const WINDOW_MIN_WIDTH = 400;

// how long the webview is given to lay out again after the window was resized
const RESIZE_SETTLE_MS = 150;

const resized = (): Promise<void> => {
    return new Promise((resolve) => {
        const done = () => {
            window.removeEventListener("resize", done);
            clearTimeout(timeout);
            resolve();
        };
        const timeout = setTimeout(done, RESIZE_SETTLE_MS);
        window.addEventListener("resize", done);
    });
};

// Sets the width of the window, or changes it by `delta`, keeping it on its
// monitor. Does nothing when the window cannot be sized: it is maximized or
// full screen, the window manager places it, or there is no window (browser).
// What is laid out copes with any width, so a failure here is not an error.
const resize = async (width: (current: number) => number): Promise<void> => {
    if (!isTauri()) {
        return;
    }
    try {
        const appWindow = getCurrentWindow();
        if ((await appWindow.isMaximized()) || (await appWindow.isFullscreen())) {
            return;
        }

        const factor = await appWindow.scaleFactor();
        const size = (await appWindow.innerSize()).toLogical(factor);
        const monitor = await currentMonitor();

        let target = Math.max(Math.round(width(size.width)), WINDOW_MIN_WIDTH);
        if (monitor) {
            target = Math.min(target, Math.floor(monitor.size.width / monitor.scaleFactor));
        }
        if (target === Math.round(size.width)) {
            return;
        }

        const settled = resized();
        await appWindow.setSize(new LogicalSize(target, size.height));

        // grown past the edge of the monitor: moved back in
        if (monitor && target > size.width) {
            const position = await appWindow.outerPosition();
            const overflow =
                position.x + target * factor - (monitor.position.x + monitor.size.width);
            if (overflow > 0) {
                await appWindow.setPosition(
                    new PhysicalPosition(
                        Math.max(monitor.position.x, Math.round(position.x - overflow)),
                        position.y
                    )
                );
            }
        }

        await settled;
    } catch (e) {
        // window is left as it is
    }
};

export const changeWindowWidth = (delta: number): Promise<void> => {
    return resize((current) => current + delta);
};

export const setWindowWidth = (width: number): Promise<void> => {
    return resize(() => width);
};

const run = async (action: (appWindow: ReturnType<typeof getCurrentWindow>) => Promise<unknown>) => {
    if (!isTauri()) {
        return;
    }
    try {
        await action(getCurrentWindow());
    } catch (e) {
        // nothing to do about a window which does not answer
    }
};

export const minimizeWindow = () => run((appWindow) => appWindow.minimize());

export const toggleMaximizeWindow = () => run((appWindow) => appWindow.toggleMaximize());

// asks to close: the app then hides to the tray, or minimizes, as it did when
// the frame of the window had the button
export const closeWindow = () => run((appWindow) => appWindow.close());

export const isWindowMaximized = async (): Promise<boolean> => {
    if (!isTauri()) {
        return false;
    }
    try {
        return await getCurrentWindow().isMaximized();
    } catch (e) {
        return false;
    }
};
