import { useContext, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { DateTime } from "luxon";
import {
  Circle,
  Clock,
  SearchX,
  Server as ServerIcon,
  TriangleAlert,
  WifiOff,
} from "lucide-react";
import { toast } from "react-hot-toast";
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
import { useLayout } from "../context/LayoutContext";
import {
  isVpnInProgress,
  locationDisplayName,
  SESSION_ACTIVE_MESSAGE,
} from "../lib/util";
import {
  dedicatedServerLocation,
  dedicatedServerNotConnectableReason,
  dedicatedServerUnavailableReason,
  formatBytes,
  isDedicatedServerFull,
  isDedicatedServerPending,
} from "../lib/dedicated";
import Flag from "./ui/Flag";
import SelectedMark from "./ui/SelectedMark";
import EmptyState from "./ui/EmptyState";
import Spinner from "./ui/Spinner";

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

// passes on its own, the rest needs the user
const isWaiting = (server: DedicatedServer): boolean => {
  switch (server.status) {
    case "provisioning":
    case "pending_payment":
    case "terminating":
      return true;
    case "active":
      return (
        server.data.usedBytes < server.data.limitBytes &&
        isDedicatedServerFull(server)
      );
    default:
      return false;
  }
};

const serverMatches = (server: DedicatedServer, query: string): boolean => {
  const lowerQuery = query.toLowerCase();
  return [
    server.name,
    server.location.city,
    server.location.country,
    server.ipv4 ?? "",
  ].some((text) => text.toLowerCase().includes(lowerQuery));
};

type ServerProps = {
  server: DedicatedServer;
  enabled: boolean;
};

// one dedicated server as a card: what it is, why it cannot be used if so, and
// its numbers
function ServerCard({ server, enabled }: ServerProps) {
  const { selected, setLocation } = useContext(
    LocationContext
  ) as LocationContextInterface;
  const { closeOverlays } = useLayout();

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
      closeOverlays();
    } else {
      toast.error(SESSION_ACTIVE_MESSAGE, { id: "session-active" });
    }
  };

  const { usedBytes, limitBytes } = server.data;
  const outOfData = usedBytes >= limitBytes;
  const dataColor = outOfData
    ? "bg-danger"
    : usedBytes >= limitBytes * DATA_WARNING_FRACTION
    ? "bg-warn"
    : "bg-accent";
  const dataFraction =
    limitBytes > 0 ? Math.min(1, Math.max(0, usedBytes / limitBytes)) : 1;

  const periodEnd = formatDate(server.period.endsAt);
  const location = dedicatedServerLocation(server);

  return (
    <div
      role="option"
      aria-selected={isSelected}
      aria-disabled={!selectable}
      tabIndex={selectable ? 0 : -1}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={`flex flex-col gap-3 rounded-xl p-3 transition-colors ${
        isSelected ? "bg-group-selected" : "bg-group"
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div
            className={`truncate font-semibold ${
              selectable ? "" : "text-fg-2"
            }`}
          >
            {server.name.length > 0 ? server.name : server.location.city}
          </div>
          <div className="flex min-w-0 items-center gap-2 text-sm text-fg-2">
            <Flag countryCode={server.location.countryCode} height={14} />
            <span className="truncate">
              {locationDisplayName(location)}, {server.location.country}
            </span>
          </div>
        </div>
        {isSelected ? (
          <SelectedMark />
        ) : (
          selectable && (
            <Circle
              size={20}
              strokeWidth={1.5}
              className="shrink-0 text-fg-3"
              aria-hidden="true"
            />
          )
        )}
      </div>

      {reason !== undefined && (
        <div
          className={`flex items-center gap-1.5 text-xs font-medium ${
            isWaiting(server) ? "text-warn" : "text-danger"
          }`}
        >
          {isWaiting(server) ? (
            <Clock size={14} className="shrink-0" />
          ) : (
            <TriangleAlert size={14} className="shrink-0" />
          )}
          <span>{reason}</span>
        </div>
      )}

      <div className="h-px bg-line" />

      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs text-fg-2">IP address</span>
          {server.ipv4 ? (
            // selecting the address to copy it does not select the server
            <span
              className="selectable truncate font-mono text-sm"
              onClick={(e) => e.stopPropagation()}
            >
              {server.ipv4}
            </span>
          ) : (
            <span className="text-sm text-fg-2">Not assigned yet</span>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="text-xs text-fg-2">Connections</span>
          <span className="tabular text-sm">
            {server.connections.used} of {server.connections.max} in use
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex justify-between gap-3 text-xs">
          <span className="text-fg-2">Data this period</span>
          <span className={`tabular ${outOfData ? "text-danger" : ""}`}>
            {formatBytes(usedBytes)} of {formatBytes(limitBytes)}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-track">
          {usedBytes > 0 && (
            <div
              className={`h-full min-w-[6px] rounded-full ${dataColor}`}
              style={{ width: `${dataFraction * 100}%` }}
            />
          )}
        </div>
        {periodEnd !== undefined && (
          <div className="text-2xs text-fg-2">
            {server.period.cancelAtPeriodEnd
              ? `Ends ${periodEnd}`
              : `Period ends ${periodEnd}`}
          </div>
        )}
      </div>
    </div>
  );
}

type Props = {
  search: string;
};

// the dedicated servers of the user: one is selected as a location is
function ServersPanel({ search }: Props) {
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

  if (servers.length > 0) {
    const query = search.trim();
    const filtered =
      query.length > 0
        ? servers.filter((server) => serverMatches(server, query))
        : servers;

    if (filtered.length === 0) {
      return (
        <EmptyState
          icon={<SearchX size={36} strokeWidth={1.5} />}
          title="No Results"
          message="None of your servers match the search."
        />
      );
    }

    return (
      <div className="flex flex-col gap-3 px-3 pb-4" role="listbox">
        {!enabled && (
          <p className="px-2 text-xs text-fg-2">{SESSION_ACTIVE_MESSAGE}</p>
        )}
        {serversErrored && (
          <p className="px-2 text-xs text-danger">
            Couldn't refresh your servers
          </p>
        )}
        {filtered.map((server) => (
          <ServerCard key={server.code} server={server} enabled={enabled} />
        ))}
        <p className="px-4 text-center text-xs text-fg-2">
          {awaitingPurchase
            ? "Finish the payment in the browser, the new server is then listed here."
            : "Select a server, then turn on the VPN."}
        </p>
      </div>
    );
  }

  // nothing to show until it is known that there are no servers
  if (!serversLoaded && !serversErrored) {
    return (
      <div className="flex justify-center pt-16 text-fg-2">
        <Spinner size={24} />
      </div>
    );
  }

  if (serversErrored) {
    return (
      <EmptyState
        icon={<WifiOff size={36} strokeWidth={1.5} />}
        title="Couldn't load your servers"
      >
        <button className="btn" disabled={loadingServers} onClick={getServers}>
          Retry
        </button>
      </EmptyState>
    );
  }

  return (
    <EmptyState
      icon={<ServerIcon size={40} strokeWidth={1.25} />}
      title="No dedicated servers"
      message={
        <>
          A dedicated server is a VPN server only you use, with its own static
          IP address. Yours are listed here.
          {awaitingPurchase && (
            <>
              <br />
              <br />
              Finish the payment in the browser, the new server is then listed
              here.
            </>
          )}
        </>
      }
    >
      <button className="btn btn-primary" onClick={browse}>
        Browse Available Servers
      </button>
    </EmptyState>
  );
}

export default ServersPanel;
