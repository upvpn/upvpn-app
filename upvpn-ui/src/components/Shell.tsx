import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { PanelLeft, User } from "lucide-react";
import { LayoutProvider, useLayout } from "../context/LayoutContext";
import Home from "../pages/Home";
import Sidebar from "./Sidebar";
import AccountPane from "./AccountPane";
import UpdatePill from "./UpdatePill";

// a pane beside Home, or over it when the window has no room for it
const paneClass = (overlay: boolean, side: "start" | "end"): string => {
  // over Home, the sidebar stops short of the buttons of the window
  const edge =
    side === "start"
      ? "left-0 max-w-[calc(100%-max(48px,var(--inset-end)+4px))]"
      : "right-0 max-w-[calc(100%-48px)]";
  const border = side === "start" ? "border-r" : "border-l";
  return overlay
    ? `surface-sidebar fade-in absolute inset-y-0 ${edge} z-30 w-[var(--pane)] shadow-pane`
    : `surface-sidebar relative w-[var(--pane)] shrink-0 ${border} border-line`;
};

function ShellLayout() {
  const {
    sidebarOpen,
    sidebarOverlay,
    accountOpen,
    accountOverlay,
    toggleSidebar,
    toggleAccount,
    showSidebar,
    closeOverlays,
  } = useLayout();

  const { pathname } = useLocation();
  // a sheet is shown over the window: what is under it is out of reach
  const sheetShown = pathname !== "/";
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (content.current) {
      content.current.inert = sheetShown;
    }
  }, [sheetShown]);

  useEffect(() => {
    if (sheetShown) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        showSidebar(undefined, true);
      } else if (e.key === "Escape") {
        closeOverlays();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheetShown, showSidebar, closeOverlays]);

  const sidebarDocked = sidebarOpen && !sidebarOverlay;
  const accountDocked = accountOpen && !accountOverlay;

  return (
    <>
      <div ref={content} className="relative flex h-full overflow-hidden">
        {sidebarOpen && (
          <aside className={paneClass(sidebarOverlay, "start")}>
            <Sidebar />
          </aside>
        )}

        <main className="flex min-w-0 flex-1 flex-col bg-window">
          {/* the title bar: the window is moved by it, where it is no button */}
          <header
            data-tauri-drag-region
            className="flex h-[var(--titlebar)] shrink-0 items-center gap-1"
            style={{
              paddingLeft: sidebarDocked
                ? "20px"
                : "calc(var(--inset-start) + 8px)",
              paddingRight: accountDocked
                ? "8px"
                : "calc(var(--inset-end) + 8px)",
            }}
          >
            {!sidebarDocked && (
              <button
                type="button"
                className="icon-btn mr-2"
                onClick={toggleSidebar}
                aria-label="Show sidebar"
                title="Locations and servers"
              >
                <PanelLeft size={18} strokeWidth={1.75} />
              </button>
            )}
            <h1 data-tauri-drag-region className="text-base font-semibold">
              UpVPN
            </h1>
            <div data-tauri-drag-region className="h-full flex-1" />
            <UpdatePill />
            <button
              type="button"
              className="icon-btn"
              aria-pressed={accountOpen}
              onClick={toggleAccount}
              aria-label="Account"
              title="Account"
            >
              <User size={18} strokeWidth={1.75} />
            </button>
          </header>

          <Home />
        </main>

        {accountOpen && (
          <aside className={paneClass(accountOverlay, "end")}>
            <AccountPane />
          </aside>
        )}

        {(sidebarOverlay || accountOverlay) && (
          <div
            className="fade-in absolute inset-0 z-20 bg-[var(--scrim)]"
            onClick={closeOverlays}
          />
        )}
      </div>

      {/* sheets: the plan, help, refer a friend, dedicated servers for sale */}
      <Outlet />
    </>
  );
}

// What a signed in user sees: Home between the sidebar, which lists locations
// and dedicated servers, and the account pane. Both panes can be closed.
function Shell() {
  return (
    <LayoutProvider>
      <ShellLayout />
    </LayoutProvider>
  );
}

export default Shell;
