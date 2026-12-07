import { useContext, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import ReactCountryFlag from "react-country-flag";
import { DateTime } from "luxon";
import { MdAdd, MdCheckCircle, MdOutlineDns, MdRefresh } from "react-icons/md";
import { toast } from "react-hot-toast";
import Layout from "../components/Layout";
import Navbar from "../components/Navbar";
import Spinner from "../components/Spinner";
import { DedicatedServer } from "../lib/types";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "../context/VpnStatusContext";
import DedicatedServerContext, {
  DedicatedServerContextInterface,
} from "../context/DedicatedServerContext";
import {
  handleEnterKey,
  isVpnInProgress,
  SESSION_ACTIVE_MESSAGE,
} from "../lib/util";
import {
  dedicatedServerLocation,
  dedicatedServerNotConnectableReason,
  dedicatedServerUnavailableReason,
  formatBytes,
  isDedicatedServerPending,
} from "../lib/dedicated";

// while a server is being paid for or set up
const PENDING_REFRESH_MS = 10000;
// of the data of the period: the bar warns from here
const DATA_WARNING_FRACTION = 0.8;

const formatDate = (iso: string | null | undefined): string | undefined => {
  if (!iso) {
    return undefined;
  }
  const date = DateTime.fromISO(iso);
  return date.isValid ? date.toLocaleString(DateTime.DATE_MED) : undefined;
};

type ServerProps = {
  server: DedicatedServer;
  enabled: boolean;
};

function Server({ server, enabled }: ServerProps) {
  const { selected, setLocation } = useContext(
    LocationContext
  ) as LocationContextInterface;

  const isSelected = selected !== undefined && selected.code === server.code;

  // when a session is active this device may be the one using a connection
  const reason =
    isSelected && !enabled
      ? dedicatedServerUnavailableReason(server)
      : dedicatedServerNotConnectableReason(server);

  const selectable = reason === undefined;

  const onClick = () => {
    if (!selectable) {
      return;
    }
    if (enabled === true) {
      setLocation(dedicatedServerLocation(server));
    } else {
      toast.error(SESSION_ACTIVE_MESSAGE, { id: "session-active" });
    }
  };

  const { usedBytes, limitBytes } = server.data;
  const outOfData = usedBytes >= limitBytes;
  const dataColor = outOfData
    ? "progress-error"
    : usedBytes >= limitBytes * DATA_WARNING_FRACTION
    ? "progress-warning"
    : "progress-info";

  const periodEnd = formatDate(server.period.endsAt);

  return (
    <div
      className={`card bg-base-200 border shadow-sm rounded-box ${
        isSelected ? "border-info" : "border-base-300"
      } ${selectable ? "cursor-pointer hover:border-info/60" : "opacity-80"}`}
      onClick={onClick}
      onKeyDown={handleEnterKey(onClick)}
      tabIndex={selectable ? 0 : -1}
      aria-disabled={!selectable}
    >
      <div className="card-body px-4 py-3 gap-2">
        <div className="flex justify-between items-center gap-2">
          <div className="font-bold truncate">
            {server.name.length > 0 ? server.name : server.location.city}
          </div>
          {isSelected && (
            <MdCheckCircle className="text-green-500 shrink-0" size={20} />
          )}
        </div>

        <div className="flex gap-2 items-center min-w-0 text-sm">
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

        {reason !== undefined && (
          <div className="text-sm text-error">{reason}</div>
        )}

        <div className="divider my-0"></div>

        <div className="flex justify-between gap-2 text-sm">
          <span className="opacity-70">IP address</span>
          {server.ipv4 ? (
            // selecting the address to copy it does not select the server
            <span
              className="select-text cursor-text"
              onClick={(e) => e.stopPropagation()}
            >
              {server.ipv4}
            </span>
          ) : (
            <span className="opacity-70">Not assigned yet</span>
          )}
        </div>

        <div className="flex justify-between gap-2 text-sm">
          <span className="opacity-70">Connections</span>
          <span>
            {server.connections.used} of {server.connections.max} in use
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex justify-between gap-2 text-sm">
            <span className="opacity-70">Data</span>
            <span className={outOfData ? "text-error" : ""}>
              {formatBytes(usedBytes)} of {formatBytes(limitBytes)} used
            </span>
          </div>
          <progress
            className={`progress ${dataColor} w-full h-1.5`}
            value={Math.min(usedBytes, limitBytes)}
            max={Math.max(limitBytes, 1)}
          ></progress>
        </div>

        {periodEnd !== undefined && (
          <div className="text-xs opacity-70">
            {server.period.cancelAtPeriodEnd
              ? `Ends ${periodEnd}`
              : `Period ends ${periodEnd}`}
          </div>
        )}
      </div>
    </div>
  );
}

function DedicatedServers() {
  const navigate = useNavigate();

  const { vpnStatus } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  const {
    loadingServers,
    serversLoaded,
    serversErrored,
    servers,
    awaitingPurchase,
    getServers,
  } = useContext(DedicatedServerContext) as DedicatedServerContextInterface;

  const enabled = !isVpnInProgress(vpnStatus);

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

  const browse = () => {
    navigate("/dedicated-servers");
  };

  const content = () => {
    if (servers.length > 0) {
      return (
        <div className="flex flex-col gap-3">
          {!enabled && (
            <div className="text-xs opacity-70 px-1">
              {SESSION_ACTIVE_MESSAGE}
            </div>
          )}
          {serversErrored && (
            <div className="text-xs text-error px-1">
              Couldn't refresh your servers
            </div>
          )}
          {servers.map((server) => (
            <Server key={server.code} server={server} enabled={enabled} />
          ))}
          <div className="text-xs opacity-70 text-center px-4">
            {awaitingPurchase
              ? "Finish the payment in the browser, the new server is then listed here."
              : "Select a server, then turn on the VPN from Home."}
          </div>
        </div>
      );
    }

    // nothing to show until it is known that there are no servers
    if (!serversLoaded && !serversErrored) {
      return (
        <div className="flex justify-center pt-16">
          <Spinner className="w-12 h-12" />
        </div>
      );
    }

    if (serversErrored) {
      return (
        <div className="flex flex-col items-center gap-3 pt-16 text-center">
          <div className="font-semibold">Couldn't load your servers</div>
          <button
            className="btn btn-sm gap-2"
            disabled={loadingServers}
            onClick={getServers}
          >
            <MdRefresh size="1.25em" />
            Retry
          </button>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center gap-3 pt-12 px-4 text-center">
        <MdOutlineDns size="3em" className="opacity-50" />
        <div className="font-semibold">No dedicated servers</div>
        <p className="text-sm opacity-70">
          A dedicated server is a VPN server only you use, with its own static
          IP address. Yours are listed here.
        </p>
        {awaitingPurchase && (
          <p className="text-sm opacity-70">
            Finish the payment in the browser, the new server is then listed
            here.
          </p>
        )}
        <button className="btn btn-info btn-sm mt-2" onClick={browse}>
          Browse Available Servers
        </button>
      </div>
    );
  };

  return (
    <Layout activeServers={true}>
      <div className="flex flex-col h-full">
        <Navbar
          header="Dedicated Servers"
          back={false}
          end={
            <div className="flex items-center">
              {servers.length > 0 && (
                <div className="tooltip tooltip-left" data-tip="Get another">
                  <button
                    className="btn btn-ghost btn-sm btn-square"
                    onClick={browse}
                  >
                    <MdAdd size="1.5em" />
                  </button>
                </div>
              )}
              {(servers.length > 0 || awaitingPurchase) && (
                <div className="tooltip tooltip-left" data-tip="Refresh">
                  <button
                    className="btn btn-ghost btn-sm btn-square"
                    disabled={loadingServers}
                    onClick={getServers}
                  >
                    {loadingServers ? (
                      <Spinner className="h-4 w-4" />
                    ) : (
                      <MdRefresh size="1.5em" />
                    )}
                  </button>
                </div>
              )}
            </div>
          }
        />
        <div className="mx-3 pb-4">{content()}</div>
      </div>
    </Layout>
  );
}

export default DedicatedServers;
