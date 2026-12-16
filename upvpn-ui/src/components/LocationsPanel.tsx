import { useContext } from "react";
import { SearchX } from "lucide-react";
import { Location, LocationTier } from "../lib/types";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "../context/VpnStatusContext";
import {
  isVpnInProgress,
  locationMatches,
  locationTierName,
  SESSION_ACTIVE_MESSAGE,
} from "../lib/util";
import LocationRow from "./LocationRow";
import EmptyState from "./ui/EmptyState";
import Spinner from "./ui/Spinner";

type Country = {
  code: string;
  name: string;
  locations: Location[];
};

// in the order the locations are listed in
const countriesOf = (locations: Location[]): Country[] => {
  const countries = new Map<string, Country>();
  for (const location of locations) {
    const country = countries.get(location.country_code);
    if (country !== undefined) {
      country.locations.push(location);
    } else {
      countries.set(location.country_code, {
        code: location.country_code,
        name: location.country,
        locations: [location],
      });
    }
  }
  return Array.from(countries.values());
};

type Props = {
  search: string;
  // only the locations of this tier, when given
  tier?: LocationTier;
};

// the locations by country, to pick one from
function LocationsPanel({ search, tier }: Props) {
  const { loadingLocations, locations } = useContext(
    LocationContext
  ) as LocationContextInterface;

  const { vpnStatus } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  const listEnabled = !isVpnInProgress(vpnStatus);

  const filtered = locations.filter((location) => {
    return (
      (tier === undefined || location.price?.tier === tier) &&
      (search.length === 0 || locationMatches(location, search))
    );
  });

  if (locations.length === 0) {
    if (loadingLocations) {
      return (
        <div className="flex justify-center pt-16 text-fg-2">
          <Spinner size={24} />
        </div>
      );
    }
    return <EmptyState title="No locations" />;
  }

  if (filtered.length === 0) {
    return (
      <EmptyState
        icon={<SearchX size={36} strokeWidth={1.5} />}
        title="No Results"
        message={
          <>
            No {tier !== undefined ? `${locationTierName(tier)} ` : ""}location
            {search.length > 0 && (
              <>
                {" "}
                matching "
                {search.length > 24 ? search.slice(0, 24).concat("…") : search}"
              </>
            )}
          </>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3 px-2 pb-4 pt-1" role="listbox">
      {!listEnabled && (
        <p className="px-3 text-xs text-fg-2">{SESSION_ACTIVE_MESSAGE}</p>
      )}
      {countriesOf(filtered).map((country) => (
        <section key={country.code}>
          <h3 className="section-title">{country.name}</h3>
          <div className="flex flex-col gap-0.5">
            {country.locations.map((location) => (
              <LocationRow
                key={location.code}
                location={location}
                enabled={listEnabled}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default LocationsPanel;
