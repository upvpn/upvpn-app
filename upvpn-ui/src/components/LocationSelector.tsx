import { useContext } from "react";
import { RefreshCw } from "lucide-react";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "../context/VpnStatusContext";
import { useLayout } from "../context/LayoutContext";
import {
  isVpnInProgress,
  locationDisplayName,
} from "../lib/util";
import { isDedicatedLocation } from "../lib/dedicated";
import Flag from "./ui/Flag";
import Spinner from "./ui/Spinner";
import StatusDot from "./StatusDot";

// The location of the session, or the one a session would be to. A click
// shows where it was picked, to pick another.
function LocationSelector() {
  const { loadingLocations, selected, locations, getLocations } = useContext(
    LocationContext
  ) as LocationContextInterface;

  const { vpnStatus } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  const { showSidebar } = useLayout();

  // one is selected as soon as locations are loaded and the daemon has told
  // the status: that of the session, or a default one
  const location = selected;

  if (!location) {
    // when locations are loading, or one is about to be selected, display spinner
    if (loadingLocations || locations.length > 0) {
      return (
        <div className="flex h-10 items-center text-fg-2">
          <Spinner size={20} />
        </div>
      );
    }

    // when no location is available let user reload locations
    return (
      <button
        type="button"
        className="flex h-10 items-center gap-2 rounded-row px-4 font-semibold text-danger transition-colors hover:bg-hover"
        onClick={() => getLocations()}
        title="Reload locations"
      >
        No locations. Retry
        <RefreshCw size={15} strokeWidth={2} />
      </button>
    );
  }

  // session is transitioning: not connected yet, or disconnecting
  const transitioning =
    isVpnInProgress(vpnStatus) && vpnStatus.type !== "Connected";

  return (
    <button
      type="button"
      className="flex h-10 max-w-full items-center gap-3 rounded-row px-4 transition-colors hover:bg-hover"
      onClick={() =>
        showSidebar(isDedicatedLocation(location) ? "servers" : "locations")
      }
      title="Change location"
    >
      <Flag countryCode={location.country_code} height={18} />
      <span className="truncate text-md font-semibold">
        {locationDisplayName(location)}
      </span>
      {transitioning ? (
        <Spinner size={14} className="text-fg-2" />
      ) : (
        <StatusDot location={location} />
      )}
    </button>
  );
}

export default LocationSelector;
