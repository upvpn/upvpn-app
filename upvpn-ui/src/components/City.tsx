import React, { useContext } from "react";
import { Location } from "../lib/types";
import ReactCountryFlag from "react-country-flag";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import { toast } from "react-hot-toast";
import {
  handleEnterKey,
  isPremiumLocation,
  SESSION_ACTIVE_MESSAGE,
} from "../lib/util";
import LocationWarmColdIcon from "./LocationWarmColdIcon";
import { MdCheckCircle } from "react-icons/md";

type Props = {
  location: Location;
  enabled: boolean;
};

function City({ location, enabled }: Props) {
  const { selected, setLocation } = useContext(
    LocationContext
  ) as LocationContextInterface;

  const onClick = () => {
    if (enabled === true) {
      setLocation(location);
    } else {
      toast.error(SESSION_ACTIVE_MESSAGE, { id: "session-active" });
    }
  };

  return (
    <div
      className="flex justify-between"
      onClick={onClick}
      onKeyDown={handleEnterKey(onClick)}
      tabIndex={0}
    >
      <div className="flex gap-2 items-center">
        <ReactCountryFlag
          className="rounded"
          svg
          countryCode={location.country_code}
          style={{
            width: "1.5em",
          }}
        />
        <div className="font-bold">
          {location.city}
          {/* the name of most premium locations already has the mark */}
          {isPremiumLocation(location) && !location.city.includes("💰") && (
            <span title="Premium location"> 💰</span>
          )}
        </div>
      </div>
      <div className="flex flex-row gap-2 items-center">
        {selected && selected.code === location.code && (
          <MdCheckCircle className="text-green-500" size={18} />
        )}
        <LocationWarmColdIcon location={location} arrow={false} />
      </div>
    </div>
  );
}

export default City;
