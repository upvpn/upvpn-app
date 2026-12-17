import { ReactNode, useContext } from "react";
import { ArrowDownToLine, ArrowUpRight } from "lucide-react";
import UpdateContext, {
  UpdateContextInterface,
  UpdateStage,
} from "../context/UpdateContext";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "../context/VpnStatusContext";
import Spinner from "./ui/Spinner";

const pill =
  "relative inline-flex h-[26px] shrink-0 items-center gap-1.5 overflow-hidden " +
  "rounded-full bg-accent-soft px-2.5 text-xs font-semibold text-accent " +
  "mr-1 transition-opacity";

// what the pill says while the update is at work, and to a screen reader
const working = (
  stage: UpdateStage
): { label: string; says: string } | undefined => {
  switch (stage.type) {
    case "downloading":
      return stage.percent === undefined
        ? { label: "Downloading", says: `Downloading ${stage.version}` }
        : {
            label: `${stage.percent}%`,
            says: `Downloading ${stage.version}: ${stage.percent}%`,
          };
    case "endingSession":
      return { label: "Disconnecting", says: "Ending the VPN session" };
    case "installing":
      return { label: "Installing", says: `Installing ${stage.version}` };
    default:
      return undefined;
  }
};

// In the title bar of Home, when there is a newer version of the app: a press
// updates the app, and the pill fills as the installer is downloaded. Nothing
// is shown when the app is up to date.
function UpdatePill() {
  const { stage, startUpdate } = useContext(
    UpdateContext
  ) as UpdateContextInterface;
  const { vpnStatus } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  if (stage.type === "none") {
    return null;
  }

  // the app cannot install it: the download page has it
  if (stage.type === "manual") {
    return (
      <a
        href={`${import.meta.env.UPVPN_URL}/download`}
        target="_blank"
        className={`${pill} hover:opacity-80`}
        title="A new version is available on the download page"
      >
        Update
        <ArrowUpRight size={14} strokeWidth={2.25} />
      </a>
    );
  }

  const work = working(stage);
  if (work !== undefined) {
    const percent = stage.type === "downloading" ? stage.percent : undefined;
    let mark: ReactNode = <Spinner size={12} />;
    if (percent !== undefined) {
      // the pill itself is the progress bar
      mark = (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 bg-accent opacity-25 transition-[width] duration-200 ease-out"
          style={{ width: `${percent}%` }}
        />
      );
    }

    return (
      <span
        className={`${pill} cursor-default ${
          percent !== undefined ? "min-w-[64px] justify-center" : ""
        }`}
        role="status"
        aria-label={work.says}
        title={work.says}
      >
        {mark}
        <span className="relative tabular-nums">{work.label}</span>
      </span>
    );
  }

  // macOS: the package is open in Installer, where the user goes on
  if (stage.type === "installerOpened") {
    return (
      <button
        type="button"
        className={`${pill} hover:opacity-80`}
        onClick={startUpdate}
        title={`Go on with the update to ${stage.version} in Installer`}
      >
        Open Installer
        <ArrowUpRight size={14} strokeWidth={2.25} />
      </button>
    );
  }

  // an update waits for a session which is being set up or ended
  const waits =
    vpnStatus.type !== "Connected" && vpnStatus.type !== "Disconnected";

  return (
    <button
      type="button"
      className={`${pill} hover:opacity-80 ${waits ? "opacity-50" : ""}`}
      onClick={startUpdate}
      title={`Update to ${stage.version}`}
    >
      <ArrowDownToLine size={14} strokeWidth={2.25} />
      Update
    </button>
  );
}

export default UpdatePill;
