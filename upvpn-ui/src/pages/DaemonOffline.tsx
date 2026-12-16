import { Fragment } from "react";
import { Copy, RefreshCw, Unplug } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { toast } from "react-hot-toast";
import Welcome from "../components/Welcome";
import { Platform, platform } from "../lib/platform";

// The daemon is installed with the app as a service of the system, which
// starts it. What starts it by hand, as the packages of the app do:
const START_DAEMON: Record<Platform, { where: string; command: string }> = {
  linux: {
    where: "in a terminal",
    command: "sudo systemctl restart upvpn-daemon",
  },
  windows: {
    where: "in a terminal run as administrator",
    command: "sc start upvpnDaemonService",
  },
  macos: {
    where: "in Terminal",
    command:
      "sudo launchctl load -w /Library/LaunchDaemons/app.upvpn.daemon.plist",
  },
};

// The daemon does not answer: nothing can be shown or done without it. Says
// what that means and how to get out of it.
function DaemonOffline() {
  const navigate = useNavigate();
  const onRetry = () => {
    navigate("/");
  };

  const showLogFile = () => {
    invoke("open_log_file");
  };

  const start = START_DAEMON[platform];

  const onCopy = async () => {
    try {
      await writeText(start.command);
      toast.success("Copied to clipboard");
    } catch (e) {
      toast.error("Couldn't copy to clipboard");
    }
  };

  return (
    <Welcome>
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--danger-soft)] text-danger">
        <Unplug size={24} strokeWidth={1.75} />
      </div>
      <h2 className="mt-4 text-xl font-semibold">Daemon is offline</h2>
      <p className="mt-2 text-fg-2">
        UpVPN's background service, which makes the VPN connection, isn't
        running or isn't answering.
      </p>

      <p className="mt-5 text-sm text-fg-2">
        If retrying doesn't help, start it {start.where}:
      </p>
      <div className="mt-2 flex items-start gap-1 rounded-group bg-group py-2 pl-3 pr-1">
        <code className="selectable min-w-0 flex-1 py-1.5 font-mono text-xs">
          {/* a long path wraps after a slash, not inside a name */}
          {start.command.split("/").map((part, index) => (
            <Fragment key={index}>
              {index > 0 && (
                <>
                  /<wbr />
                </>
              )}
              {part}
            </Fragment>
          ))}
        </code>
        <button
          type="button"
          className="icon-btn"
          onClick={onCopy}
          aria-label="Copy command"
          title="Copy"
        >
          <Copy size={15} strokeWidth={2} />
        </button>
      </div>

      <button onClick={onRetry} className="btn btn-primary btn-lg mt-6 w-full">
        <RefreshCw size={16} strokeWidth={2} />
        Retry
      </button>
      <button onClick={showLogFile} className="btn btn-lg mt-2 w-full">
        View logs
      </button>
    </Welcome>
  );
}

export default DaemonOffline;
