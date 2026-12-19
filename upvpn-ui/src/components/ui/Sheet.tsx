import { ButtonHTMLAttributes, ReactNode, useEffect, useRef } from "react";
import { X } from "lucide-react";

// a round button of the header of a sheet, as the one which closes it
export const SheetButton = ({
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type="button"
    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-field text-fg-2 transition-colors hover:bg-[var(--field-hover)] hover:text-fg disabled:pointer-events-none ${className}`}
    {...props}
  />
);

type Props = {
  title: string;
  onClose: () => void;
  // buttons of the header, before the one which closes the sheet
  actions?: ReactNode;
  // in pixels, of a window wide enough for it
  width?: number;
  // stays in place under what scrolls: the action of the sheet
  footer?: ReactNode;
  children: ReactNode;
};

// A sheet over the window, as the account or the plan of the macOS app. It is
// as large as it needs up to the window under the title bar, which stays free
// to move the window by, and what is in it scrolls: the smallest window is
// large enough for every sheet.
function Sheet({
  title,
  onClose,
  actions,
  width = 460,
  footer,
  children,
}: Props) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="fade-in fixed inset-0 z-40 flex flex-col bg-[var(--scrim)]">
      <div data-tauri-drag-region className="h-[var(--titlebar)] shrink-0" />
      <div
        className="flex min-h-0 flex-1 items-center justify-center px-3 pb-3"
        onMouseDown={(e) => {
          // on the dimmed window, not on the sheet
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          style={{ width }}
          className="surface-sheet pop-in flex max-h-full max-w-full flex-col overflow-hidden rounded-sheet shadow-sheet outline-none"
        >
          <div className="flex h-12 shrink-0 items-center justify-between gap-3 pl-5 pr-3">
            <h2 className="min-w-0 flex-1 truncate text-md font-semibold">
              {title}
            </h2>
            <div className="flex shrink-0 items-center gap-2">
              {actions}
              <SheetButton onClick={onClose} aria-label="Close" title="Close">
                <X size={15} strokeWidth={2.25} />
              </SheetButton>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {children}
          </div>
          {footer !== undefined && (
            <div className="shrink-0 border-t border-line px-4 py-3">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Sheet;
