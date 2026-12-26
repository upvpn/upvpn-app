import {
  ReactNode,
  createContext,
  useCallback,
  useEffect,
  useReducer,
  useRef,
} from "react";
import { Location, VpnStatus, UiError } from "../lib/types";
import VpnStatusReducer, {
  VpnStatusActionKind,
  VpnStatusState,
} from "./VpnStatusReducer";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { info } from "@tauri-apps/plugin-log";
import { useLocation, useNavigate } from "react-router-dom";
import { handleError } from "../lib/util";

// The status is pushed as events. An event can be missed (it was sent while
// nothing was listening, or the stream to the daemon was down), so the status
// is also asked for: often while a session is being set up or ended, when
// statuses follow each other within seconds, and rarely otherwise.
const POLL_IN_PROGRESS_MS = 2000;
const POLL_SETTLED_MS = 15000;

// pages shown without a signed in device or a daemon: nothing to ask there
const PAGES_WITHOUT_VPN_STATUS = ["/sign-in", "/daemon-offline"];

export interface ElapsedTime {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
}

export interface VpnStatusContextInterface {
  vpnStatus: VpnStatus;
  // false at launch, until the daemon has told the status
  vpnStatusKnown: boolean;
  // performance.now() of when the session being set up was asked for,
  // undefined when none is
  requestedAt: number | undefined;
  connect: (location: Location) => void;
  disconnect: (location: Location) => void;
  getVpnStatus: () => void;
}

let VpnStatusContext = createContext<VpnStatusContextInterface | undefined>(
  undefined
);

export const VpnStatusProvider = ({ children }: { children: ReactNode }) => {
  const initialVpnStatus: VpnStatus = {
    type: "Disconnected",
  };

  const initialState: VpnStatusState = {
    loading: false,
    known: false,
    vpnStatus: initialVpnStatus,
    requestedAt: undefined,
  };

  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [state, dispatch] = useReducer(VpnStatusReducer, initialState);

  // Counts what changed the status here: an event, or a command of the user.
  // A response which was asked for before the latest change describes an
  // older state of the daemon, and is dropped.
  const changes = useRef(0);

  const applyIfCurrent = (since: number, vpnStatus: VpnStatus) => {
    if (since === changes.current) {
      dispatch({
        type: VpnStatusActionKind.VpnStatus,
        payload: vpnStatus,
        at: performance.now(),
      });
    }
  };

  // Asks the daemon. Errors are not shown: this runs unasked, and whoever
  // needs the daemon or the sign in finds out on their own.
  const refresh = useCallback(async () => {
    const since = changes.current;
    try {
      const vpnStatus = await invoke<VpnStatus>("get_vpn_status");
      applyIfCurrent(since, vpnStatus);
    } catch (e) {
      // asked again at the next poll
    }
  }, []);

  const connect = (location: Location) => {
    const callConnect = async () => {
      const since = ++changes.current;
      dispatch({
        type: VpnStatusActionKind.Connect,
        payload: location,
        at: performance.now(),
      });
      try {
        let vpn_status: VpnStatus = await invoke<VpnStatus>("connect", {
          location: location,
        });
        info(`connect: ${location.code}`);
        applyIfCurrent(since, vpn_status);
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate);
        // not left at "Requesting": back to what the daemon says
        refresh();
      }
    };
    callConnect();
  };

  const disconnect = (location: Location) => {
    const callDisconnect = async () => {
      const since = ++changes.current;
      dispatch({ type: VpnStatusActionKind.Disconnect, payload: location });
      try {
        let vpn_status: VpnStatus = await invoke<VpnStatus>("disconnect");
        info(`disconnect: ${location.code}`);
        applyIfCurrent(since, vpn_status);
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate);
        refresh();
      }
    };
    callDisconnect();
  };

  const getVpnStatus = () => {
    const callGetVpnStatus = async () => {
      const since = changes.current;
      try {
        let vpn_status: VpnStatus = await invoke<VpnStatus>("get_vpn_status");
        info(`getVpnStatus: ${vpn_status.type}`);
        applyIfCurrent(since, vpn_status);
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate);
      }
    };
    callGetVpnStatus();
  };

  useEffect((): (() => void) => {
    const subscribe = async () => {
      info("Subscribed to vpn status events");
      // subscribe to vpn status events
      return await listen<VpnStatus>("vpn_status", (event) => {
        changes.current += 1;
        dispatch({
          type: VpnStatusActionKind.VpnStatus,
          payload: event.payload,
          at: performance.now(),
        });
      });
    };

    const unlisten = subscribe();

    const unsubscribe = async () => {
      info("unsubscribed from vpn status events");
      (await unlisten)();
    };

    return () => {
      // unsubscribe to vpn status events
      unsubscribe();
    };
  }, []);

  const pollable = !PAGES_WITHOUT_VPN_STATUS.includes(pathname);
  // not settled either while the daemon has not told the status: it is asked
  // again soon when the first answer is an error
  const settled =
    state.known &&
    (state.vpnStatus.type === "Disconnected" ||
      state.vpnStatus.type === "Connected");

  useEffect(() => {
    if (!pollable) {
      return;
    }

    const interval = setInterval(
      () => {
        // a hidden window is brought up to date when it is shown
        if (document.visibilityState === "visible") {
          refresh();
        }
      },
      settled ? POLL_SETTLED_MS : POLL_IN_PROGRESS_MS
    );

    // the window is looked at again: after sleep, or from the tray
    const onShown = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };
    window.addEventListener("focus", onShown);
    document.addEventListener("visibilitychange", onShown);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onShown);
      document.removeEventListener("visibilitychange", onShown);
    };
  }, [pollable, settled, refresh]);

  return (
    <VpnStatusContext.Provider
      value={{
        vpnStatus: state.vpnStatus,
        vpnStatusKnown: state.known,
        requestedAt: state.requestedAt,
        connect,
        disconnect,
        getVpnStatus,
      }}
    >
      {children}
    </VpnStatusContext.Provider>
  );
};

export default VpnStatusContext;
