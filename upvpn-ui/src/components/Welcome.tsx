import { ReactNode } from "react";
import Logo from "./ui/Logo";

type Props = {
  children?: ReactNode;
};

// What is shown without a signed in user: signing in, the daemon which does
// not answer, the wait for it at start. The window is split as it is once
// signed in, with who the app is where the sidebar will be: in a window too
// narrow for both, that goes above what the screen is for. The window is
// moved by its top, as by a title bar.
function Welcome({ children }: Props) {
  return (
    <div className="flex h-full">
      <aside className="surface-sidebar hidden w-[var(--pane)] shrink-0 flex-col border-r border-line sm:flex">
        <div data-tauri-drag-region className="h-[var(--titlebar)] shrink-0" />
        <div
          data-tauri-drag-region
          className="flex flex-1 flex-col items-center justify-center gap-1 px-6 pb-[var(--titlebar)] text-center"
        >
          <Logo size={96} glow />
          <h1 className="mt-6 text-2xl font-bold tracking-tight">UpVPN</h1>
          <p className="text-fg-2">A Modern Serverless VPN</p>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col bg-window">
        <div data-tauri-drag-region className="h-[var(--titlebar)] shrink-0" />
        <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-8 pb-[var(--titlebar)]">
          <div className="my-auto flex w-full max-w-[320px] flex-col py-4">
            <div className="mb-8 flex items-center gap-3 sm:hidden">
              <Logo size={48} />
              <div>
                <h1 className="text-lg font-bold tracking-tight">UpVPN</h1>
                <p className="text-sm text-fg-2">A Modern Serverless VPN</p>
              </div>
            </div>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

export default Welcome;
