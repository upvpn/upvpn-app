import { useContext, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CircleX, PanelLeft, Plus, RefreshCw, Search } from "lucide-react";
import { SidebarTab, useLayout } from "../context/LayoutContext";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import DedicatedServerContext, {
  DedicatedServerContextInterface,
} from "../context/DedicatedServerContext";
import { LocationTier } from "../lib/types";
import { availableTiers } from "../lib/util";
import Segmented from "./ui/Segmented";
import LocationsPanel from "./LocationsPanel";
import TierFilter from "./TierFilter";
import ServersPanel from "./ServersPanel";

const TABS: { value: SidebarTab; label: string }[] = [
  { value: "locations", label: "Locations" },
  { value: "servers", label: "Servers" },
];

// The sidebar: the locations or the dedicated servers of the user, under one
// search field which stays where it is when switching between them.
function Sidebar() {
  const navigate = useNavigate();
  const { sidebarTab, setSidebarTab, toggleSidebar, searchFocusRequest } =
    useLayout();

  const { loadingLocations, locations, getLocations } = useContext(
    LocationContext
  ) as LocationContextInterface;

  const { loadingServers, getServers } = useContext(
    DedicatedServerContext
  ) as DedicatedServerContextInterface;

  const [search, setSearch] = useState("");
  const searchField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchFocusRequest > 0) {
      searchField.current?.focus();
      searchField.current?.select();
    }
  }, [searchFocusRequest]);

  // the locations can be narrowed to those of one tier; a tier is worth
  // filtering by only when there is more than one
  const [tierFilter, setTierFilter] = useState<LocationTier | undefined>();
  const tiers = availableTiers(locations);
  const tierKey = tiers.join(",");

  // the tier filtered by is gone from the list, as when free locations are no
  // longer offered: back to all of them, not to an empty list with no filter
  // to clear. Not while the list is empty, as it is before it is fetched.
  useEffect(() => {
    if (
      tierFilter !== undefined &&
      tierKey.length > 0 &&
      !tierKey.split(",").includes(tierFilter)
    ) {
      setTierFilter(undefined);
    }
  }, [tierKey, tierFilter]);

  const onServers = sidebarTab === "servers";
  const refreshing = onServers ? loadingServers : loadingLocations;

  return (
    <div className="flex h-full flex-col">
      <header
        data-tauri-drag-region
        className="flex h-[var(--titlebar)] shrink-0 items-center gap-1 pr-2"
        style={{ paddingLeft: "calc(var(--inset-start) + 8px)" }}
      >
        <button
          type="button"
          className="icon-btn"
          onClick={toggleSidebar}
          aria-label="Hide sidebar"
          title="Hide sidebar"
        >
          <PanelLeft size={18} strokeWidth={1.75} />
        </button>
        <div data-tauri-drag-region className="h-full flex-1" />
        {!onServers && tiers.length > 1 && (
          <TierFilter
            tiers={tiers}
            value={tierFilter}
            onChange={setTierFilter}
          />
        )}
        <button
          type="button"
          className="icon-btn"
          disabled={refreshing}
          onClick={onServers ? getServers : () => getLocations()}
          aria-label="Refresh"
          title={onServers ? "Refresh servers" : "Refresh locations"}
        >
          <RefreshCw
            size={16}
            strokeWidth={1.75}
            className={refreshing ? "spin" : ""}
          />
        </button>
        {onServers && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => navigate("/dedicated-servers")}
            aria-label="Get a dedicated server"
            title="Get a dedicated server"
          >
            <Plus size={18} strokeWidth={1.75} />
          </button>
        )}
      </header>

      <div className="flex shrink-0 flex-col items-center gap-3 px-3 pb-3">
        <label className="flex h-8 w-full items-center gap-2 rounded-full bg-field px-3 text-fg-2 transition-shadow focus-within:shadow-[0_0_0_3px_var(--accent-soft)]">
          <Search size={15} strokeWidth={2} className="shrink-0" />
          <input
            ref={searchField}
            type="text"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Search"
            aria-label="Search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && search.length > 0) {
                e.stopPropagation();
                setSearch("");
              }
            }}
            className="selectable min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-fg-3"
          />
          {search.length > 0 && (
            <button
              type="button"
              className="shrink-0 text-fg-3 hover:text-fg-2"
              onClick={() => {
                setSearch("");
                searchField.current?.focus();
              }}
              aria-label="Clear search"
              title="Clear"
            >
              <CircleX size={15} strokeWidth={2} />
            </button>
          )}
        </label>
        <Segmented
          label="Show"
          options={TABS}
          value={sidebarTab}
          onChange={setSidebarTab}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {onServers ? (
          <ServersPanel search={search} />
        ) : (
          <LocationsPanel search={search} tier={tierFilter} />
        )}
      </div>
    </div>
  );
}

export default Sidebar;
