import { useContext, useEffect } from "react";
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
import { getLocationFromVpnStatus, isVpnInProgress } from "../lib/util";
import HomeCard from "../components/HomeCard";
import RecentLocations from "../components/RecentLocations";

// What is between the panes: the VPN and the recent locations. It is shown as
// long as the user is signed in, and loads what the panes and itself show.
function Home() {
  const {
    setLocation,
    getLocations,
    locations,
    getRecentLocations,
    recentLocations,
  } = useContext(LocationContext) as LocationContextInterface;

  const { vpnStatus, getVpnStatus } = useContext(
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

  // locations are loaded here for the sidebar too
  useEffect(() => {
    getLocations();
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

  useEffect(() => {
    if (vpnStatus !== undefined) {
      const locationFromStatus = getLocationFromVpnStatus(vpnStatus, locations);
      if (locationFromStatus != undefined) {
        setLocation(locationFromStatus);
      }
    }
  }, [vpnStatus]);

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
