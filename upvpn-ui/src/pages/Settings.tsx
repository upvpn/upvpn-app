import React, { useContext, useEffect, useState } from "react";
import Layout from "../components/Layout";
import { useNavigate } from "react-router";
import Spinner from "../components/Spinner";
import { invoke } from "@tauri-apps/api/core";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "../context/VpnStatusContext";
import { handleEnterKey, handleError, isVpnInProgress } from "../lib/util";
import { UiError } from "../lib/types";
import AccountContext, {
  AccountContextInterface,
} from "../context/AccountContext";
import { toast } from "react-hot-toast";
import Navbar from "../components/Navbar";
import { MdKeyboardArrowRight, MdOpenInNew } from "react-icons/md";
import { ReactComponent as Logo } from "../assets/upvpn.svg";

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

type Props = {};

function Settings({}: Props) {
  const [signingOut, setSigningOut] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [updateAvailable, setUpdateAvailable] = useState(false);

  const { vpnStatus } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  const { email, emailLoaded, getAccountInfo, clearAccount } = useContext(
    AccountContext
  ) as AccountContextInterface;

  const navigate = useNavigate();

  const inProgress = isVpnInProgress(vpnStatus);

  const onClick = () => {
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
    const isUpdateAvailable = async () => {
      try {
        const isAvailable = await invoke<boolean>("update_available");
        setUpdateAvailable(isAvailable);
      } catch (e) {
        // no update is offered when it is not known that there is one
      }
    };
    isUpdateAvailable();
  }, []);

  return (
    <Layout activeSettings={true}>
      <div className="flex flex-col h-full">
        <Navbar header="Account" back={false} />
        {/* who is signed in: logo on black whatever the theme, as on the
            other apps */}
        <div className="flex flex-col items-center gap-3 pb-4">
          <div className="w-16 h-16 rounded-full bg-black border border-base-content/20 flex items-center justify-center">
            <Logo className="w-9 h-9 text-white" />
          </div>
          {email.length > 0 ? (
            <span className="text-sm select-text cursor-text" title={email}>
              {truncateMiddle(email, EMAIL_MAX_LENGTH)}
            </span>
          ) : !emailLoaded ? (
            <span className="animate-pulse bg-base-300 rounded h-5 w-44"></span>
          ) : (
            <></>
          )}
        </div>
        <div className="mx-3 flex flex-col gap-3">
          {/* Profile Section */}
          <div>
            <ul className="menu bg-base-200 border border-base-300 shadow-sm p-1 gap-1 rounded-box overflow-hidden">
              <li>
                <div
                  className="flex flex-row justify-between"
                  tabIndex={0}
                  onClick={() => navigate("/plan")}
                  onKeyDown={handleEnterKey(() => navigate("/plan"))}
                >
                  <span>Plan</span>
                  <MdKeyboardArrowRight size="1.5em" />
                </div>
              </li>
              <li>
                <div
                  className="flex flex-row justify-between"
                  tabIndex={0}
                  onClick={() => navigate("/help")}
                  onKeyDown={handleEnterKey(() => navigate("/help"))}
                >
                  <span>Help</span>
                  <MdKeyboardArrowRight size="1.5em" />
                </div>
              </li>
              <li className={`${inProgress || signingOut ? "disabled" : ""}`}>
                <div
                  onClick={onClick}
                  tabIndex={0}
                  onKeyDown={handleEnterKey(onClick)}
                >
                  <div className="flex flex-row items-center gap-2">
                    <Spinner
                      className={`h-6 aspect-square ${
                        signingOut ? "block" : "hidden"
                      }`}
                    />
                    <span>{signingOut ? "Signing Out" : "Sign Out"}</span>
                  </div>
                </div>
              </li>
            </ul>
          </div>

          {/* Referrals Section */}
          <div>
            <div className="text-xs font-semibold text-base-content/50 uppercase tracking-wider px-4 pb-1">
              Referrals
            </div>
            <ul className="menu bg-base-200 border border-base-300 shadow-sm p-1 gap-1 rounded-box">
              <li>
                <div
                  className="flex flex-row justify-between"
                  tabIndex={0}
                  onClick={() => navigate("/refer")}
                  onKeyDown={handleEnterKey(() => navigate("/refer"))}
                >
                  <span>Refer a friend</span>
                  <MdKeyboardArrowRight size="1.5em" />
                </div>
              </li>
            </ul>
          </div>

          {/* Version Section */}
          <div className="mb-5">
            <div className="text-xs font-semibold text-base-content/50 uppercase tracking-wider px-4 pb-1">
              Version
            </div>
            <ul className="menu bg-base-200 border border-base-300 shadow-sm p-1 gap-1 rounded-box">
              <li className={updateAvailable ? "" : "pointer-events-none"}>
                {updateAvailable ? (
                  <a
                    href={`${import.meta.env.UPVPN_URL}/download`}
                    target="_blank"
                    className="flex flex-row justify-between"
                    tabIndex={0}
                  >
                    <span className="opacity-70">{appVersion}</span>
                    <span className="flex flex-row items-center gap-2 text-info">
                      <span>Update available</span>
                      <MdOpenInNew size="1.5em" />
                    </span>
                  </a>
                ) : (
                  <div className="flex flex-row justify-between">
                    <span className="opacity-70">{appVersion}</span>
                  </div>
                )}
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div className={`modal${showConfirm ? " modal-open" : ""}`}>
        <div className="modal-box">
          <h3 className="font-bold text-lg">Sign Out</h3>
          <p className="py-4">Are you sure you want to sign out?</p>
          <div className="modal-action">
            <button
              className="btn"
              onClick={() => setShowConfirm(false)}
            >
              Cancel
            </button>
            <button
              className="btn btn-error"
              onClick={confirmSignOut}
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </Layout>
  );
}

export default Settings;
