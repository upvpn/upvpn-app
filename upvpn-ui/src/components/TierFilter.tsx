import { useEffect, useRef, useState } from "react";
import { Check, ListFilter } from "lucide-react";
import { LocationTier } from "../lib/types";
import { locationTierName } from "../lib/util";

type Props = {
  // the tiers there is a location of
  tiers: LocationTier[];
  // undefined: locations of every tier
  value: LocationTier | undefined;
  onChange: (value: LocationTier | undefined) => void;
};

// A filter of the locations by tier, as the other apps offer next to search:
// a button which opens a list of "All" and the tiers, the one shown checked.
// The button is tinted while a tier is filtered by.
function TierFilter({ tiers, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // closed by a click anywhere else, and when the window is left
  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onBlur = () => setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("blur", onBlur);
    };
  }, [open]);

  const pick = (tier: LocationTier | undefined) => {
    onChange(tier);
    setOpen(false);
  };

  const options: { tier: LocationTier | undefined; label: string }[] = [
    { tier: undefined, label: "All" },
    ...tiers.map((tier) => ({ tier, label: locationTierName(tier) })),
  ];

  const title =
    value === undefined
      ? "Filter locations"
      : `Showing ${locationTierName(value)} locations`;

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          // only the list is closed, not the pane it is in
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        className="icon-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-pressed={value !== undefined}
        aria-label={title}
        title={title}
        onClick={() => setOpen(!open)}
      >
        <ListFilter size={17} strokeWidth={1.75} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Show"
          className="pop-in absolute right-0 top-full z-40 mt-1 w-40 rounded-group border border-line bg-sheet p-1 shadow-pane"
        >
          {options.map((option) => {
            const checked = option.tier === value;
            return (
              <button
                key={option.label}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                onClick={() => pick(option.tier)}
                className="flex h-7 w-full items-center gap-2 rounded-[6px] px-2 text-left text-sm hover:bg-accent hover:text-white"
              >
                <span className="flex w-4 shrink-0 justify-center">
                  {checked && <Check size={14} strokeWidth={2.5} />}
                </span>
                {option.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default TierFilter;
