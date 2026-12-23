import { useContext, useEffect, useRef } from "react";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "../context/VpnStatusContext";
import NotificationContext, {
  NotificationContextInterface,
} from "../context/NotificationContext";
import DedicatedServerContext, {
  DedicatedServerContextInterface,
} from "../context/DedicatedServerContext";
import {
  defaultLocation,
  getLocationFromVpnStatus,
  isVpnInProgress,
} from "../lib/util";
import { isDedicatedLocation } from "../lib/dedicated";
import HomeCard from "../components/HomeCard";
import RecentLocations from "../components/RecentLocations";

// locations are not asked for again sooner than this when the window is shown
const LOCATIONS_REFRESH_MIN_MS = 60 * 1000;

// What is between the panes: the VPN and the recent locations. It is shown as
// long as the user is signed in, and loads what the panes and itself show.
function Home() {
  const {
    selected,
    setLocation,
    getLocations,
    locations,
    getRecentLocations,
    recentLocations,
  } = useContext(LocationContext) as LocationContextInterface;

  const { vpnStatus, vpnStatusKnown, getVpnStatus } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  const { getNotifications } = useContext(
    NotificationContext
  ) as NotificationContextInterface;

  const { getServers } = useContext(
    DedicatedServerContext
  ) as DedicatedServerContextInterface;

  useEffect(() => {
    getVpnStatus();
  }, []);

  // locations are loaded here for the sidebar too, and again when the window
  // is looked at again (from another app, the tray or sleep): which are
  // offered, their estimate and their price change. Not on a timer: nobody
  // sees them in a hidden window, and the sidebar has a button to refresh.
  const locationsAskedAt = useRef(0);
  useEffect(() => {
    getLocations();
    locationsAskedAt.current = Date.now();

    const onShown = () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      // both events come when the window is shown, and focus comes and goes
      const now = Date.now();
      if (now - locationsAskedAt.current < LOCATIONS_REFRESH_MIN_MS) {
        return;
      }
      locationsAskedAt.current = now;
      getLocations(true);
    };
    window.addEventListener("focus", onShown);
    document.addEventListener("visibilitychange", onShown);

    return () => {
      window.removeEventListener("focus", onShown);
      document.removeEventListener("visibilitychange", onShown);
    };
  }, []);

  useEffect(() => {
    getNotifications();
  }, []);

  // a dedicated server can be the selected location: its name is shown, and
  // the selection is dropped when the server is gone
  useEffect(() => {
    getServers();
  }, []);

  useEffect(() => {
    getRecentLocations();
  }, [vpnStatus]);

  // The selected location. That of the session while there is one, even when
  // it is no longer offered. Otherwise one which is offered: the selection as
  // locations have it now, or a default one when nothing is selected or the
  // selection is no longer offered. Not before the daemon has told whether
  // there is a session: a default one is not shown in place of its location.
  useEffect(() => {
    if (!vpnStatusKnown) {
      return;
    }
    const locationFromStatus = getLocationFromVpnStatus(vpnStatus, locations);
    if (locationFromStatus !== undefined) {
      setLocation(locationFromStatus);
      return;
    }
    if (locations.length === 0) {
      // not loaded: nothing to tell whether the selection is offered
      return;
    }
    if (selected === undefined) {
      setLocation(defaultLocation(locations));
      return;
    }
    if (isDedicatedLocation(selected)) {
      // not among locations: settled with the dedicated servers
      return;
    }
    const current = locations.find((l) => l.code === selected.code);
    if (current === undefined) {
      setLocation(defaultLocation(locations));
    } else if (current !== selected) {
      // estimate and price as of now
      setLocation(current);
    }
  }, [vpnStatus, vpnStatusKnown, locations, selected]);

  // recent locations which are still offered
  let filteredRecentLocations = [];
  for (const recentLocation of recentLocations) {
    for (const location of locations) {
      if (recentLocation.code === location.code) {
        filteredRecentLocations.push(location);
        break;
      }
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 pt-1">
      <HomeCard />
      <div className="min-h-[120px] flex-1">
        <RecentLocations
          locations={filteredRecentLocations}
          disabled={isVpnInProgress(vpnStatus)}
        />
      </div>
    </div>
  );
}

export default Home;
