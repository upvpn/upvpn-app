import {
  ReactNode,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { error as logError } from "@tauri-apps/plugin-log";
import { DedicatedServer, DedicatedServers, UiError } from "../lib/types";
import LocationContext, { LocationContextInterface } from "./LocationContext";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "./VpnStatusContext";
import { isVpnInProgress } from "../lib/util";
import {
  dedicatedServerUnavailableReason,
  isDedicatedLocation,
} from "../lib/dedicated";

// connection is freed on server a few seconds after vpn session ends
const REFRESH_AFTER_SESSION_END_MS = 5000;
// where a vpn session is at, for what changes on a server with it
type SessionPhase = "connected" | "disconnected" | "changing";

// stop waiting for a purchase that was never completed in browser
const AWAIT_PURCHASE_MS = 15 * 60 * 1000;

export interface DedicatedServerContextInterface {
  loadingServers: boolean;
  // false until servers are successfully fetched once
  serversLoaded: boolean;
  // last fetch failed, servers are from an earlier fetch if any
  serversErrored: boolean;
  servers: DedicatedServer[];
  limit: number;
  // checkout was opened in browser and new server is not yet in the list
  awaitingPurchase: boolean;
  getServers: () => void;
  purchaseStarted: () => void;
  // signed out: the servers are those of the account that was signed in
  clearServers: () => void;
}

const DedicatedServerContext = createContext<
  DedicatedServerContextInterface | undefined
>(undefined);

export const DedicatedServerProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const [loadingServers, setLoadingServers] = useState(false);
  const [serversLoaded, setServersLoaded] = useState(false);
  const [serversErrored, setServersErrored] = useState(false);
  const [servers, setServers] = useState([] as DedicatedServer[]);
  const [limit, setLimit] = useState(0);
  // codes of servers when checkout was started
  const [codesAtPurchase, setCodesAtPurchase] = useState<string[] | undefined>(
    undefined
  );
  const latestRequest = useRef(0);

  const { selected, setLocation } = useContext(
    LocationContext
  ) as LocationContextInterface;

  const { vpnStatus } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  const inProgress = isVpnInProgress(vpnStatus);

  const getServers = () => {
    const request = ++latestRequest.current;
    setLoadingServers(true);
    const fetchServers = async () => {
      try {
        const response = await invoke<DedicatedServers>("dedicated_servers");
        if (request !== latestRequest.current) {
          return;
        }
        setServers(response.servers);
        setLimit(response.limit);
        setServersLoaded(true);
        setServersErrored(false);
      } catch (e) {
        if (request !== latestRequest.current) {
          return;
        }
        // failing to list dedicated servers must not get in the way of
        // locations, hence error is logged and not handled with handleError
        const error = e as UiError;
        logError(`failed to get dedicated servers: ${JSON.stringify(error)}`);
        setServersErrored(true);
      }
      setLoadingServers(false);
    };

    fetchServers();
  };

  const purchaseStarted = () => {
    setCodesAtPurchase(servers.map((server) => server.code));
  };

  const clearServers = () => {
    // an answer still on its way is of the account that was signed in
    latestRequest.current++;
    setLoadingServers(false);
    setServers([]);
    setLimit(0);
    setServersLoaded(false);
    setServersErrored(false);
    setCodesAtPurchase(undefined);
  };

  // Connections in use on a server change when a vpn session on it starts,
  // and when it ends: the servers are fetched once for each. Not while the
  // session is set up or ended, when the answer would be the same as before.
  const phase: SessionPhase =
    vpnStatus.type === "Connected"
      ? "connected"
      : vpnStatus.type === "Disconnected"
      ? "disconnected"
      : "changing";
  const lastPhase = useRef<SessionPhase | undefined>(undefined);
  // the selection cannot change during a session: it is where the session is
  const onDedicated = selected !== undefined && isDedicatedLocation(selected);
  useEffect(() => {
    const previous = lastPhase.current;
    lastPhase.current = phase;
    if (previous === undefined || previous === phase || !onDedicated) {
      return;
    }

    if (phase === "connected") {
      getServers();
    } else if (phase === "disconnected") {
      const timeout = setTimeout(getServers, REFRESH_AFTER_SESSION_END_MS);
      return () => clearTimeout(timeout);
    }
  }, [phase]);

  // selected server which is gone or can no longer be used: clearing the
  // selection falls back to default location
  useEffect(() => {
    if (inProgress || !serversLoaded || serversErrored) {
      return;
    }
    if (selected === undefined || !isDedicatedLocation(selected)) {
      return;
    }
    const server = servers.find((server) => server.code === selected.code);
    if (
      server === undefined ||
      dedicatedServerUnavailableReason(server) !== undefined
    ) {
      setLocation(undefined);
    }
  }, [servers, serversLoaded, serversErrored, selected, inProgress]);

  // the server that was bought is in the list
  useEffect(() => {
    if (
      codesAtPurchase !== undefined &&
      servers.some((server) => !codesAtPurchase.includes(server.code))
    ) {
      setCodesAtPurchase(undefined);
    }
  }, [servers, codesAtPurchase]);

  // Counted from when the checkout was opened, and not from the last time the
  // servers were fetched: they are fetched every few seconds during the wait.
  useEffect(() => {
    if (codesAtPurchase === undefined) {
      return;
    }
    const timeout = setTimeout(
      () => setCodesAtPurchase(undefined),
      AWAIT_PURCHASE_MS
    );
    return () => clearTimeout(timeout);
  }, [codesAtPurchase]);

  return (
    <DedicatedServerContext.Provider
      value={{
        loadingServers,
        serversLoaded,
        serversErrored,
        servers,
        limit,
        awaitingPurchase: codesAtPurchase !== undefined,
        getServers,
        purchaseStarted,
        clearServers,
      }}
    >
      {children}
    </DedicatedServerContext.Provider>
  );
};

export default DedicatedServerContext;
