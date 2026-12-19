import { useEffect, useState } from "react";
import { platform } from "../lib/platform";
import {
  closeWindow,
  isWindowMaximized,
  minimizeWindow,
  toggleMaximizeWindow,
} from "../lib/window";

// Glyphs of 10 by 10 drawn with lines one pixel wide, as the caption buttons
// of Windows are.
const MinimizeGlyph = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <path d="M0 5.5h10" stroke="currentColor" strokeWidth="1" />
  </svg>
);

const MaximizeGlyph = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <rect
      x="0.5"
      y="0.5"
      width="9"
      height="9"
      rx="1.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
    />
  </svg>
);

const RestoreGlyph = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <rect
      x="0.5"
      y="2.5"
      width="7"
      height="7"
      rx="1.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
    />
    <path
      d="M2.5 2.5V2A1.5 1.5 0 0 1 4 0.5h4A1.5 1.5 0 0 1 9.5 2v4A1.5 1.5 0 0 1 8 7.5h-0.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
    />
  </svg>
);

const CloseGlyph = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <path
      d="M0.5 0.5l9 9M9.5 0.5l-9 9"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
    />
  </svg>
);

// The window has no frame, so that the panes run to its top: its buttons are
// drawn here, at the end of the title bar, over whatever is shown. macOS keeps
// its own, at the start. The width taken is --inset-end of index.css.
function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (platform === "macos") {
      return;
    }
    const update = async () => setMaximized(await isWindowMaximized());
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  if (platform === "macos") {
    return null;
  }

  const buttons = [
    { label: "Minimize", glyph: <MinimizeGlyph />, action: minimizeWindow },
    {
      label: maximized ? "Restore" : "Maximize",
      glyph: maximized ? <RestoreGlyph /> : <MaximizeGlyph />,
      action: toggleMaximizeWindow,
    },
    { label: "Close", glyph: <CloseGlyph />, action: closeWindow },
  ];

  // Windows: buttons as wide as its own, to the corner of the window
  if (platform === "windows") {
    return (
      <div className="fixed right-0 top-0 z-[60] flex h-[var(--titlebar)]">
        {buttons.map((button) => (
          <button
            key={button.label}
            type="button"
            tabIndex={-1}
            aria-label={button.label}
            title={button.label}
            onClick={button.action}
            className={`flex h-full w-[46px] items-center justify-center text-fg transition-colors ${
              button.label === "Close"
                ? "hover:bg-[#c42b1c] hover:text-white"
                : "hover:bg-hover active:bg-pressed"
            }`}
          >
            {button.glyph}
          </button>
        ))}
      </div>
    );
  }

  // Linux: round buttons, as those of GNOME and of the apps made for it
  return (
    <div className="fixed right-0 top-0 z-[60] flex h-[var(--titlebar)] items-center gap-2 pl-2 pr-3">
      {buttons.map((button) => (
        <button
          key={button.label}
          type="button"
          tabIndex={-1}
          aria-label={button.label}
          title={button.label}
          onClick={button.action}
          className={`flex h-[26px] w-[26px] items-center justify-center rounded-full bg-field text-fg transition-colors ${
            button.label === "Close"
              ? "hover:bg-danger hover:text-white"
              : "hover:bg-[var(--field-hover)]"
          }`}
        >
          {button.glyph}
        </button>
      ))}
    </div>
  );
}

export default WindowControls;
