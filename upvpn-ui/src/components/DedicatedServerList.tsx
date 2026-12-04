import React, { useContext, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import ReactCountryFlag from "react-country-flag";
import { MdCheckCircle, MdRefresh } from "react-icons/md";
import { toast } from "react-hot-toast";
import { DedicatedServer } from "../lib/types";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import DedicatedServerContext, {
  DedicatedServerContextInterface,
} from "../context/DedicatedServerContext";
import { handleEnterKey } from "../lib/util";
import {
  dedicatedServerLocation,
  dedicatedServerNotConnectableReason,
  dedicatedServerUnavailableReason,
  formatBytes,
  isDedicatedServerPending,
} from "../lib/dedicated";
import Spinner from "./Spinner";

// while a server is being paid for or set up
const PENDING_REFRESH_MS = 10000;

type ServerProps = {
  server: DedicatedServer;
  enabled: boolean;
};

function Server({ server, enabled }: ServerProps) {
  const { selected, setLocation } = useContext(
    LocationContext
  ) as LocationContextInterface;

  const isSelected = selected !== undefined && selected.code === server.code;

  // when list is not enabled this device may be the one using a connection
  const reason =
    isSelected && !enabled
      ? dedicatedServerUnavailableReason(server)
      : dedicatedServerNotConnectableReason(server);

  const onClick = () => {
    if (reason !== undefined) {
      return;
    }
    if (enabled === true) {
      setLocation(dedicatedServerLocation(server));
    } else {
      toast.error("Cannot change location when vpn session is in progress");
    }
  };

  const free = Math.max(server.connections.max - server.connections.used, 0);

  return (
    <li className={reason !== undefined ? "disabled" : ""}>
      <div
        className="flex flex-col items-stretch gap-1"
        onClick={onClick}
        onKeyDown={handleEnterKey(onClick)}
        tabIndex={reason !== undefined ? -1 : 0}
        aria-disabled={reason !== undefined}
      >
        <div className="flex justify-between items-center gap-2">
          <div className="font-bold truncate">
            {server.name.length > 0 ? server.name : server.location.city}
          </div>
          {isSelected && (
            <MdCheckCircle className="text-green-500 shrink-0" size={18} />
          )}
        </div>
        <div className="flex justify-between items-center gap-2 text-sm">
          <div className="flex gap-2 items-center min-w-0">
            <ReactCountryFlag
              className="rounded shrink-0"
              svg
              countryCode={server.location.countryCode}
              style={{
                width: "1.5em",
              }}
            />
            <div className="truncate">
              {server.location.city}, {server.location.country}
            </div>
          </div>
          {server.ipv4 && (
            <div className="opacity-70 select-text">{server.ipv4}</div>
          )}
        </div>
        <div className="flex justify-between gap-2 text-xs opacity-70">
          <div>
            {free} of {server.connections.max} connections free
          </div>
          <div>
            {formatBytes(server.data.usedBytes)} of{" "}
            {formatBytes(server.data.limitBytes)} used
          </div>
        </div>
        <progress
          className="progress progress-info w-full h-1"
          value={Math.min(server.data.usedBytes, server.data.limitBytes)}
          max={Math.max(server.data.limitBytes, 1)}
        ></progress>
        {reason !== undefined && (
          <div className="text-xs text-error">{reason}</div>
        )}
      </div>
    </li>
  );
}

type Props = {
  enabled: boolean;
  search: string;
};

function DedicatedServerList({ enabled, search }: Props) {
  const navigate = useNavigate();
  const {
    loadingServers,
    serversLoaded,
    serversErrored,
    servers,
    awaitingPurchase,
    getServers,
  } = useContext(DedicatedServerContext) as DedicatedServerContextInterface;

  useEffect(() => {
    getServers();

    // reload when window regains focus: user may have
    // completed purchase in browser
    const onFocus = () => {
      getServers();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const pending = awaitingPurchase || servers.some(isDedicatedServerPending);

  useEffect(() => {
    if (!pending) {
      return;
    }
    const interval = setInterval(getServers, PENDING_REFRESH_MS);
    return () => clearInterval(interval);
  }, [pending]);

  const getDedicatedServer = () => {
    navigate("/dedicated-servers");
  };

  const refresh = (
    <div className="tooltip tooltip-left" data-tip="Refresh">
      <button
        className="btn btn-ghost btn-xs btn-square"
        disabled={loadingServers}
        onClick={getServers}
      >
        {loadingServers ? (
          <Spinner className="h-4 w-4" />
        ) : (
          <MdRefresh size="1.25em" />
        )}
      </button>
    </div>
  );

  if (servers.length == 0) {
    // nothing to show until it is known that there are no servers
    if ((!serversLoaded && !serversErrored) || search.length > 0) {
      return <></>;
    }

    return (
      <div className="flex flex-col mt-2 gap-1">
        <div className="flex justify-between items-center gap-2 pl-4 pr-2 py-1 bg-base-200 border border-base-300 shadow-sm rounded-box">
          <div className="text-sm">
            {awaitingPurchase
              ? "Finish the payment in the browser"
              : "A VPN server only you use"}
          </div>
          <div className="flex items-center gap-1">
            <button className="btn btn-info btn-xs" onClick={getDedicatedServer}>
              Get a dedicated server
            </button>
            {awaitingPurchase && refresh}
          </div>
        </div>
      </div>
    );
  }

  const lowerSearch = search.toLowerCase();
  const filtered = servers.filter((server) => {
    return (
      search.length == 0 ||
      server.name.toLowerCase().includes(lowerSearch) ||
      server.location.city.toLowerCase().includes(lowerSearch) ||
      server.location.country.toLowerCase().includes(lowerSearch) ||
      server.location.countryCode.toLowerCase().includes(lowerSearch)
    );
  });

  if (filtered.length == 0) {
    return <></>;
  }

  return (
    <div className="mt-2">
      <div className="flex justify-between items-center px-4 pb-1">
        <div className="text-xs font-semibold text-base-content/50 uppercase tracking-wider">
          Your dedicated servers
        </div>
        <div className="flex items-center gap-2">
          {serversErrored && (
            <span className="text-xs text-error">Couldn't refresh</span>
          )}
          <a className="link link-info text-xs" onClick={getDedicatedServer}>
            Get another
          </a>
          {refresh}
        </div>
      </div>
      <ul className="menu bg-base-200 border border-base-300 shadow-sm p-1 gap-1 rounded-box">
        {filtered.map((server) => {
          return <Server key={server.code} server={server} enabled={enabled} />;
        })}
      </ul>
      {awaitingPurchase && (
        <div className="text-xs opacity-70 px-4 pt-1">
          Finish the payment in the browser, the new server is then listed here.
        </div>
      )}
    </div>
  );
}

export default DedicatedServerList;
