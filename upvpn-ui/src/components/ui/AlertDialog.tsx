import { ReactNode, useEffect, useRef } from "react";

type Props = {
  title: string;
  children: ReactNode;
  // buttons, the one to press by default last. Without them the dialog
  // tells of something to wait for, and whoever shows it takes it away.
  actions?: ReactNode;
};

// Asks or tells one thing, and is answered before anything else is done:
// nothing closes it but its buttons.
function AlertDialog({ title, children, actions }: Props) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // the default button, else the dialog
    const buttons = panel.current?.querySelectorAll("button");
    const last = buttons?.[buttons.length - 1];
    (last ?? panel.current)?.focus();
  }, []);

  return (
    <div className="fade-in fixed inset-0 z-50 flex flex-col bg-[var(--scrim)]">
      <div data-tauri-drag-region className="h-[var(--titlebar)] shrink-0" />
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 pb-12">
        <div
          ref={panel}
          role="alertdialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          className="surface-sheet pop-in flex max-h-full w-[320px] max-w-full flex-col gap-2 overflow-hidden rounded-sheet p-5 shadow-sheet outline-none"
        >
          <h2 className="text-md font-semibold">{title}</h2>
          <div className="min-h-0 overflow-y-auto text-sm text-fg-2">
            {children}
          </div>
          {actions && (
            <div className="mt-3 flex justify-end gap-2">{actions}</div>
          )}
        </div>
      </div>
    </div>
  );
}

export default AlertDialog;
