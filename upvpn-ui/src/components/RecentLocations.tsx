import { Location } from "../lib/types";
import LocationRow from "./LocationRow";
import Logo from "./ui/Logo";

type Props = {
  locations: Location[];
  disabled: boolean;
};

// the locations connected to last, to pick one again without looking for it
const RecentLocations = ({ locations, disabled }: Props) => {
  if (locations.length == 0) {
    return (
      <section className="flex h-full min-h-[120px] flex-col items-center justify-center gap-5 rounded-card bg-group p-4">
        <Logo size={56} glow />
        <p className="text-center text-xs text-fg-3">
          Locations you connect to are listed here
        </p>
      </section>
    );
  }

  return (
    <section className="flex h-full min-h-[120px] flex-col overflow-hidden rounded-card bg-group">
      <h2 className="shrink-0 border-b border-line px-4 pb-2 pt-3 text-xs font-semibold text-fg-2">
        Recent Locations
      </h2>
      <div
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2"
        role="listbox"
      >
        {locations.map((location) => (
          <LocationRow
            key={location.code}
            location={location}
            enabled={!disabled}
          />
        ))}
      </div>
    </section>
  );
};

export default RecentLocations;
