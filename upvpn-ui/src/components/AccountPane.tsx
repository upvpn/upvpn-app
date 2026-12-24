import { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "react-hot-toast";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "../context/VpnStatusContext";
import AccountContext, {
  AccountContextInterface,
} from "../context/AccountContext";
import UpdateContext, {
  UpdateContextInterface,
  UpdateStage,
} from "../context/UpdateContext";
import { handleError, isVpnInProgress } from "../lib/util";
import { UiError } from "../lib/types";
import AlertDialog from "./ui/AlertDialog";
import Spinner from "./ui/Spinner";
import Logo from "./ui/Logo";

const EMAIL_MAX_LENGTH = 34;

// a long email keeps its start and its end, the domain: the middle is cut
const truncateMiddle = (text: string, maxLength: number): string => {
  if (text.length <= maxLength) {
    return text;
  }
  const keep = maxLength - 1;
  const start = Math.ceil(keep / 2);
  const end = Math.floor(keep / 2);
  return `${text.slice(0, start)}…${text.slice(text.length - end)}`;
};

const Chevron = () => (
  <ChevronRight size={16} strokeWidth={2} className="shrink-0 text-fg-3" />
);

// what the row of the version says of an update the app installs
const updateLabel = (stage: UpdateStage): string => {
  switch (stage.type) {
    case "available":
      return `Update to ${stage.version}`;
    case "downloading":
      return stage.percent === undefined
        ? "Downloading"
        : `Downloading ${stage.percent}%`;
    case "endingSession":
      return "Ending session";
    case "installing":
      return "Installing";
    case "installerOpened":
      return "Continue in Installer";
    default:
      return "";
  }
};

// The account: who is signed in, and what belongs to it. Plan, Help and Refer
// a friend open as sheets over the window.
function AccountPane() {
  const [signingOut, setSigningOut] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [appVersion, setAppVersion] = useState("");

  const { vpnStatus } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  const { email, emailLoaded, getAccountInfo, clearAccount } = useContext(
    AccountContext
  ) as AccountContextInterface;

  const {
    stage: update,
    checkForUpdate,
    startUpdate,
  } = useContext(UpdateContext) as UpdateContextInterface;

  const navigate = useNavigate();

  const inProgress = isVpnInProgress(vpnStatus);
  // an update waits for a session which is being set up or ended
  const updateWaits =
    vpnStatus.type !== "Connected" && vpnStatus.type !== "Disconnected";
  const updateBusy =
    update.type === "downloading" ||
    update.type === "endingSession" ||
    update.type === "installing";

  const onSignOut = () => {
    if (inProgress) {
      toast.error("A VPN session is active. End it to sign out.");
      return;
    }
    setShowConfirm(true);
  };

  const confirmSignOut = () => {
    setShowConfirm(false);
    setSigningOut(true);
    const signOut = async () => {
      try {
        await invoke("sign_out");
        clearAccount();
        navigate("/sign-in");
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate);
      }
      setSigningOut(false);
    };
    signOut();
  };

  useEffect(() => {
    const fetchVersion = async () => {
      try {
        const currentVersion = await invoke<string>("current_app_version");
        setAppVersion(currentVersion);
      } catch (e) {}
    };

    fetchVersion();
  }, []);

  useEffect(() => {
    getAccountInfo();
  }, []);

  useEffect(() => {
    checkForUpdate();
  }, []);

  return (
    <div className="flex h-full flex-col">
      <header
        data-tauri-drag-region
        className="flex h-[var(--titlebar)] shrink-0 items-center pl-5"
        style={{ paddingRight: "calc(var(--inset-end) + 8px)" }}
      >
        <h2 data-tauri-drag-region className="text-base font-semibold">
          Account
        </h2>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4">
        {/* who is signed in: the logo in a black circle whatever the theme,
            as on the other apps */}
        <div className="flex flex-col items-center gap-3 pt-3">
          <Logo size={64} round />
          {email.length > 0 ? (
            <span className="selectable text-sm text-fg-2" title={email}>
              {truncateMiddle(email, EMAIL_MAX_LENGTH)}
            </span>
          ) : !emailLoaded ? (
            <span className="h-[18px] w-44 animate-pulse rounded bg-track"></span>
          ) : (
            <></>
          )}
        </div>

        <div className="group">
          <button
            type="button"
            className="group-row"
            onClick={() => navigate("/plan")}
          >
            <span>Plan</span>
            <Chevron />
          </button>
          <button
            type="button"
            className="group-row"
            onClick={() => navigate("/settings")}
          >
            <span>VPN Settings</span>
            <Chevron />
          </button>
          <button
            type="button"
            className="group-row"
            onClick={() => navigate("/help")}
          >
            <span>Help</span>
            <Chevron />
          </button>
          <button
            type="button"
            className={`group-row ${inProgress ? "!text-fg-3" : ""}`}
            disabled={signingOut}
            onClick={onSignOut}
          >
            <span className="flex items-center gap-2">
              {signingOut && <Spinner size={14} />}
              {signingOut ? "Signing Out" : "Sign Out"}
            </span>
          </button>
        </div>

        <div>
          <h3 className="section-title">Referrals</h3>
          <div className="group">
            <button
              type="button"
              className="group-row"
              onClick={() => navigate("/refer")}
            >
              <span>Refer a friend</span>
              <Chevron />
            </button>
          </div>
        </div>

        <div>
          <h3 className="section-title">Version</h3>
          <div className="group">
            {update.type === "manual" ? (
              <a
                href={`${import.meta.env.UPVPN_URL}/download`}
                target="_blank"
                className="group-row"
              >
                <span className="text-fg-2">{appVersion}</span>
                <span className="flex items-center gap-1 text-accent">
                  Update available
                  <ArrowUpRight size={16} strokeWidth={2} />
                </span>
              </a>
            ) : update.type !== "none" ? (
              // an update the app installs: a press starts it, or goes on
              // with it in Installer
              <button
                type="button"
                className="group-row"
                disabled={updateBusy}
                onClick={startUpdate}
              >
                <span className="text-fg-2">{appVersion}</span>
                <span
                  className={`flex items-center gap-2 ${
                    updateBusy || updateWaits ? "text-fg-3" : "text-accent"
                  }`}
                >
                  {updateBusy && <Spinner size={14} />}
                  {updateLabel(update)}
                  {update.type === "installerOpened" && (
                    <ArrowUpRight size={16} strokeWidth={2} />
                  )}
                </span>
              </button>
            ) : (
              <div className="group-row">
                <span className="selectable text-fg-2">{appVersion}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {showConfirm && (
        <AlertDialog
          title="Sign Out"
          actions={
            <>
              <button className="btn" onClick={() => setShowConfirm(false)}>
                Cancel
              </button>
              <button className="btn btn-danger" onClick={confirmSignOut}>
                Sign Out
              </button>
            </>
          }
        >
          Are you sure you want to sign out?
        </AlertDialog>
      )}
    </div>
  );
}

export default AccountPane;
