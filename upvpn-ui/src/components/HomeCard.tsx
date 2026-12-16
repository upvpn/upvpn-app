import { useContext } from "react";
import { DateTime } from "luxon";
import { Server, ShieldCheck, ShieldOff } from "lucide-react";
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
import { defaultLocation } from "../lib/util";
import { isDedicatedLocation } from "../lib/dedicated";
import LocationSelector from "./LocationSelector";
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

const Line = () => <div className="h-px flex-1 bg-line" />;

// The state of the VPN, where it connects to, and the switch which turns it
// on and off.
function HomeCard() {
  const { selected, locations } = useContext(
    LocationContext
  ) as LocationContextInterface;

  const { vpnStatus, connect, disconnect } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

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
    : "VPN is off";

  // a session being set up or ended is left to finish
  const switchChecked = connected || progress !== undefined;
  const switchEnabled = connected || (off && locations.length > 0);

  const onSwitch = () => {
    if (connected) {
      const location = selected ? selected : locations[0];
      disconnect(location);
    } else if (off) {
      const location = selected ? selected : defaultLocation(locations);
      if (location) {
        connect(location);
      }
    }
  };

  // name is known only when dedicated servers are fetched
  const location = selected ? selected : defaultLocation(locations);
  const dedicated = isDedicatedLocation(location);
  const serverName = dedicated
    ? servers.find((server) => server.code === location?.code)?.name
    : undefined;

  const Shield = connected ? ShieldCheck : ShieldOff;

  return (
    <section className="relative flex shrink-0 flex-col items-center rounded-card bg-group px-6 py-9">
      <Shield
        size={84}
        strokeWidth={1.25}
        className={connected ? "text-ok" : "text-fg"}
        aria-hidden="true"
      />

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
