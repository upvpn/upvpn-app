import { useContext } from "react";
import { toast } from "react-hot-toast";
import { CircleCheck } from "lucide-react";
import { Location } from "../lib/types";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import { useLayout } from "../context/LayoutContext";
import {
  isPremiumLocation,
  locationDisplayName,
  SESSION_ACTIVE_MESSAGE,
} from "../lib/util";
import Flag from "./ui/Flag";
import StatusDot from "./StatusDot";

type Props = {
  location: Location;
  // false while a VPN session is active: the location is then not changed
  enabled: boolean;
};

// a location to pick: in the sidebar, and among the recent ones
function LocationRow({ location, enabled }: Props) {
  const { selected, setLocation } = useContext(
    LocationContext
  ) as LocationContextInterface;
  const { closeOverlays } = useLayout();

  const isSelected = selected !== undefined && selected.code === location.code;
  const name = locationDisplayName(location);

  const onClick = () => {
    if (enabled === true) {
      setLocation(location);
      // picked from a sidebar drawn over Home: back to Home
      closeOverlays();
    } else {
      toast.error(SESSION_ACTIVE_MESSAGE, { id: "session-active" });
    }
  };

  return (
    <button
      type="button"
      role="option"
      aria-selected={isSelected}
      className="row"
      onClick={onClick}
    >
      <Flag countryCode={location.country_code} />
      <span className="min-w-0 flex-1 truncate font-semibold">
        {name}
        {/* the name of most premium locations already has the mark */}
        {isPremiumLocation(location) && !name.includes("💰") && (
          <span title="Premium location"> 💰</span>
        )}
      </span>
      {isSelected && (
        <CircleCheck
          size={17}
          strokeWidth={2}
          className="shrink-0 text-ok"
          aria-label="Selected"
        />
      )}
      <StatusDot location={location} />
    </button>
  );
}

export default LocationRow;
