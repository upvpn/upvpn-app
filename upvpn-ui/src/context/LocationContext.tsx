import { ReactNode, createContext, useRef, useState } from "react";
import { UiError, Location } from "../lib/types";
import { invoke } from "@tauri-apps/api/core";
import { error as logError } from "@tauri-apps/plugin-log";
import { handleError } from "../lib/util";
import { useNavigate } from "react-router-dom";

export interface LocationContextInterface {
  loadingLocations: boolean;
  locations: Location[];
  loadingRecent: boolean;
  recentLocations: Location[];
  selected?: Location;
  // quiet: a refresh nobody asked for, whose failure is not shown
  getLocations: (quiet?: boolean) => void;
  getRecentLocations: () => void;
  setLocation: (location: Location | undefined) => void;
}

const LocationContext = createContext<LocationContextInterface | undefined>(
  undefined
);

export const LocationProvider = ({ children }: { children: ReactNode }) => {
  const navigate = useNavigate();
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [locations, setLocations] = useState([] as Location[]);
  const [selected, setSelected] = useState<Location | undefined>(undefined);
  const latestRequest = useRef(0);

  const [loadingRecent, setLoadingRecent] = useState(false);
  const [recentLocations, setRecentLocations] = useState([] as Location[]);

  const getLocations = (quiet: boolean = false) => {
    const request = ++latestRequest.current;
    setLoadingLocations(true);
    const fetchLocations = async () => {
      try {
        const locations = (await invoke("locations")) as Location[];
        if (request !== latestRequest.current) {
          return;
        }
        setLocations(locations);
      } catch (e) {
        if (request !== latestRequest.current) {
          return;
        }
        // the locations received before, if any, remain
        const error = e as UiError;
        if (quiet) {
          logError(`failed to refresh locations: ${JSON.stringify(error)}`);
        } else {
          handleError(error, navigate);
        }
      }
      setLoadingLocations(false);
    };

    fetchLocations();
  };

  const getRecentLocations = () => {
    setLoadingRecent(true);
    const fetchLocations = async () => {
      try {
        const locations = (await invoke("recent_locations")) as Location[];
        setRecentLocations(locations);
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate);
      }
      setLoadingRecent(false);
    };

    fetchLocations();
  };

  const setLocation = (location: Location | undefined) => {
    setSelected(location);
  };

  return (
    <LocationContext.Provider
      value={{
        loadingLocations,
        locations,
        loadingRecent,
        recentLocations,
        selected,
        getRecentLocations,
        getLocations,
        setLocation,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export default LocationContext;
