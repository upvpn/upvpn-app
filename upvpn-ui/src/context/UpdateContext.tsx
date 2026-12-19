import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { toast } from "react-hot-toast";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "./VpnStatusContext";
import { UiError, UpdateCheck, UpdateInstall, VpnStatus } from "../lib/types";
import { platform } from "../lib/platform";
import AlertDialog from "../components/ui/AlertDialog";
import Spinner from "../components/ui/Spinner";

// how long a session is given to end before the update is given up on
const SESSION_END_TIMEOUT_MS = 90000;

// The app is left open for days: it asks for an update as it starts, and
// then this often.
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

// Where the update of the app is at. An update the app cannot install itself
// is "manual": the user gets it from the download page.
export type UpdateStage =
  | { type: "none" }
  | { type: "manual" }
  | { type: "available"; version: string }
  // percent is missing when the size of the installer is not known
  | { type: "downloading"; version: string; percent?: number }
  | { type: "endingSession"; version: string }
  | { type: "installing"; version: string }
  // macOS: the user goes on in Installer, which opens the app again
  | { type: "installerOpened"; version: string };

export interface UpdateContextInterface {
  stage: UpdateStage;
  // asks the server again, unless an update is being installed
  checkForUpdate: () => void;
  // downloads and installs the update: asks first when that ends a session
  startUpdate: () => void;
}

const UpdateContext = createContext<UpdateContextInterface | undefined>(
  undefined
);

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const messageOf = (e: unknown): string => {
  const error = e as UiError;
  return error.type === "Update"
    ? error.message
    : "The update could not be installed.";
};

// location of the session, to end it
const sessionLocation = (vpnStatus: VpnStatus) => {
  switch (vpnStatus.type) {
    case "Disconnected":
      return undefined;
    case "Connected":
      return vpnStatus.payload[0];
    default:
      return vpnStatus.payload;
  }
};

export const UpdateProvider = ({ children }: { children: ReactNode }) => {
  const [stage, setStage] = useState<UpdateStage>({ type: "none" });
  const [confirming, setConfirming] = useState(false);

  const { vpnStatus, disconnect } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  // what is read after an await, when what was rendered then is out of date
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const vpnStatusRef = useRef(vpnStatus);
  vpnStatusRef.current = vpnStatus;

  const checkForUpdate = useCallback(async () => {
    const before = stageRef.current.type;
    if (before !== "none" && before !== "manual" && before !== "available") {
      return;
    }
    try {
      const check = await invoke<UpdateCheck>("check_update");
      // an update started while the server was asked goes on
      if (stageRef.current.type !== before) {
        return;
      }
      switch (check.type) {
        case "InApp":
          setStage({ type: "available", version: check.version });
          break;
        case "Manual":
          setStage({ type: "manual" });
          break;
        default:
          setStage({ type: "none" });
      }
    } catch (e) {
      // no update is offered when it is not known that there is one
    }
  }, []);

  useEffect(() => {
    checkForUpdate();
    const again = setInterval(checkForUpdate, CHECK_INTERVAL_MS);
    return () => clearInterval(again);
  }, [checkForUpdate]);

  useEffect(() => {
    const unlisten = listen<{ percent?: number | null }>(
      "update_progress",
      (event) => {
        setStage((current) =>
          current.type === "downloading"
            ? { ...current, percent: event.payload.percent ?? undefined }
            : current
        );
      }
    );
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  // The installer is downloaded and verified first: a session is only ended
  // for an update that is ready to be installed.
  const run = async (version: string, endSession: boolean) => {
    const backTo = (message: string) => {
      toast.error(message);
      setStage({ type: "available", version });
    };

    setStage({ type: "downloading", version });
    try {
      await invoke("download_update");
    } catch (e) {
      backTo(messageOf(e));
      return;
    }

    const location = sessionLocation(vpnStatusRef.current);
    if (location !== undefined) {
      if (!endSession) {
        // a session was started during the download: not ended unasked
        backTo("End the VPN session to install the update.");
        return;
      }

      setStage({ type: "endingSession", version });
      disconnect(location);

      const deadline = Date.now() + SESSION_END_TIMEOUT_MS;
      // the status is "Disconnecting" from the next render on
      await delay(500);
      while (vpnStatusRef.current.type !== "Disconnected") {
        if (
          Date.now() > deadline ||
          vpnStatusRef.current.type !== "Disconnecting"
        ) {
          backTo("The VPN session did not end. The update was not installed.");
          return;
        }
        await delay(250);
      }
    }

    setStage({ type: "installing", version });
    try {
      const installed = await invoke<UpdateInstall>("install_update");
      if (installed === "InstallerOpened") {
        setStage({ type: "installerOpened", version });
      }
      // otherwise the app is about to start again
    } catch (e) {
      backTo(messageOf(e));
    }
  };

  const startUpdate = () => {
    const current = stageRef.current;
    if (current.type !== "available" && current.type !== "installerOpened") {
      return;
    }

    switch (vpnStatusRef.current.type) {
      case "Disconnected":
        run(current.version, false);
        break;
      case "Connected":
        setConfirming(true);
        break;
      default:
        toast.error(
          "The VPN session is starting or ending. Update once it has."
        );
    }
  };

  const confirmUpdate = () => {
    setConfirming(false);
    const current = stageRef.current;
    if (current.type === "available" || current.type === "installerOpened") {
      run(current.version, true);
    }
  };

  const version = "version" in stage ? stage.version : "";

  return (
    <UpdateContext.Provider value={{ stage, checkForUpdate, startUpdate }}>
      {children}

      {confirming && (
        <AlertDialog
          title="Update UpVPN"
          actions={
            <>
              <button className="btn" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={confirmUpdate}>
                Disconnect and Update
              </button>
            </>
          }
        >
          Updating to {version} ends your VPN session. Connect again once the
          app is updated.
        </AlertDialog>
      )}

      {/* Over everything, with nothing to press: the package is being
          installed, and the daemon is stopped and started by it. On macOS
          the app stays in use until Installer quits it. */}
      {stage.type === "installing" && platform !== "macos" && (
        <AlertDialog title="Updating UpVPN">
          <span className="flex items-center gap-3 pt-1">
            <Spinner size={18} />
            <span>
              Installing {version}. The app opens again when it is done.
            </span>
          </span>
        </AlertDialog>
      )}
    </UpdateContext.Provider>
  );
};

export default UpdateContext;
