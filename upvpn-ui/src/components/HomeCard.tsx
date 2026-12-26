import { useContext, useEffect, useState } from "react";
import { DateTime } from "luxon";
import { Server } from "lucide-react";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "../context/VpnStatusContext";
import DedicatedServerContext, {
  DedicatedServerContextInterface,
} from "../context/DedicatedServerContext";
import { VpnStatus } from "../lib/types";
import { isDedicatedLocation } from "../lib/dedicated";
import { END_SESSION_THRESHOLD_MS, sessionBeingSetUp } from "../lib/util";
import LocationSelector from "./LocationSelector";
import Shield from "./ui/Shield";
import Switch from "./ui/Switch";
import Timer from "./Timer";

// while a session is set up: what is shown, and how far along it is
const PROGRESS: Partial<
  Record<VpnStatus["type"], { message: string; percent: number }>
> = {
  Requesting: { message: "Requesting", percent: 10 },
  Accepted: { message: "Accepted", percent: 25 },
  ServerCreated: { message: "Server Created", percent: 50 },
  ServerRunning: { message: "Server Running", percent: 75 },
  ServerReady: { message: "Server Ready", percent: 80 },
  Connecting: { message: "Connecting", percent: 95 },
};

// Whether the session which is being set up can be ended: it was asked for
// long enough ago. Nothing else renders the card when that time comes.
const useEndAllowed = (requestedAt: number | undefined): boolean => {
  const endAllowedAt =
    requestedAt === undefined
      ? undefined
      : requestedAt + END_SESSION_THRESHOLD_MS;

  // the time which is known to have come: that of another session allows
  // nothing for this one
  const [reached, setReached] = useState<number>();

  useEffect(() => {
    if (endAllowedAt === undefined) {
      return;
    }
    const timer = setTimeout(
      () => setReached(endAllowedAt),
      Math.max(0, endAllowedAt - performance.now())
    );
    return () => clearTimeout(timer);
  }, [endAllowedAt]);

  return endAllowedAt !== undefined && reached === endAllowedAt;
};

// The steps in which a session can be ended early. Not once the server is
// ready: from there the device is quick to connect.
const END_EARLY: VpnStatus["type"][] = [
  "Requesting",
  "Accepted",
  "ServerCreated",
  "ServerRunning",
];

const Line = () => <div className="h-px flex-1 bg-line" />;

// The state of the VPN, where it connects to, and the switch which turns it
// on and off.
function HomeCard() {
  const { selected, locations } = useContext(
    LocationContext
  ) as LocationContextInterface;

  const { vpnStatus, vpnStatusKnown, requestedAt, connect, disconnect } =
    useContext(VpnStatusContext) as VpnStatusContextInterface;

  const endAllowed = useEndAllowed(requestedAt);

  const { servers } = useContext(
    DedicatedServerContext
  ) as DedicatedServerContextInterface;

  const progress = PROGRESS[vpnStatus.type];
  const connected = vpnStatus.type === "Connected";
  const disconnecting = vpnStatus.type === "Disconnecting";
  const off = !connected && !disconnecting && progress === undefined;

  const message = connected
    ? "VPN is on"
    : disconnecting
    ? "Disconnecting"
    : progress !== undefined
    ? progress.message
    : vpnStatusKnown
    ? "VPN is off"
    : "Loading";

  const switchChecked = connected || progress !== undefined;
  // A session being set up is left to it at first, and can be ended early
  // when that takes long. One being ended is left to finish.
  const settingUp = sessionBeingSetUp(vpnStatus);
  const canEndEarly =
    settingUp !== undefined &&
    END_EARLY.includes(vpnStatus.type) &&
    endAllowed;
  // not before the daemon has told the status: a session may be active
  const switchEnabled =
    connected ||
    canEndEarly ||
    (off && vpnStatusKnown && selected !== undefined);

  const onSwitch = () => {
    if (canEndEarly) {
      disconnect(settingUp);
    } else if (connected) {
      const location = selected ? selected : locations[0];
      disconnect(location);
    } else if (off) {
      if (selected) {
        connect(selected);
      }
    }
  };

  // name is known only when dedicated servers are fetched
  const location = selected;
  const dedicated = isDedicatedLocation(location);
  const serverName = dedicated
    ? servers.find((server) => server.code === location?.code)?.name
    : undefined;

  return (
    <section className="relative flex shrink-0 flex-col items-center rounded-card bg-group px-6 py-9">
      <Shield on={connected} />

      <div className="capsule mt-4" role="status">
        {message}
      </div>

      <div className="mt-4 flex h-6 w-full max-w-[300px] items-center gap-3">
        {connected ? (
          <>
            <Line />
            <Timer connectedTime={DateTime.fromISO(vpnStatus.payload[1])} />
            <Line />
          </>
        ) : progress !== undefined ? (
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        ) : (
          <Line />
        )}
      </div>

      <div className="mt-3 flex max-w-full justify-center">
        <LocationSelector />
      </div>

      <div className="mt-3">
        <Switch
          checked={switchChecked}
          disabled={!switchEnabled}
          onChange={onSwitch}
          label={switchChecked ? "Turn off VPN" : "Turn on VPN"}
        />
      </div>

      {/* under the switch, in the margin of the card: the card does not
          change size with the selection */}
      {dedicated && (
        <div className="absolute inset-x-4 bottom-1.5 flex justify-center">
          <div className="flex h-6 min-w-0 items-center gap-1.5 rounded-full bg-field px-2.5 text-xs">
            <Server size={13} strokeWidth={2} className="shrink-0 text-accent" />
            <span className="shrink-0 text-fg-2">Dedicated server</span>
            {serverName !== undefined && serverName.length > 0 && (
              <span className="truncate font-semibold">{serverName}</span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default HomeCard;
