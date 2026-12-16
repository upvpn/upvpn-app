import { ReactNode, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { error as logError } from "@tauri-apps/plugin-log";
import { toast } from "react-hot-toast";
import { RefreshCw } from "lucide-react";
import Sheet from "../components/ui/Sheet";
import Flag from "../components/ui/Flag";
import Spinner from "../components/ui/Spinner";
import DedicatedServerContext, {
  DedicatedServerContextInterface,
} from "../context/DedicatedServerContext";
import { useLayout } from "../context/LayoutContext";
import { DedicatedOffering, UiError } from "../lib/types";
import { handleError } from "../lib/util";
import { formatBytes, formatPrice } from "../lib/dedicated";

const NAME_MAX_LENGTH = 60;

type Country = {
  name: string;
  offerings: DedicatedOffering[];
};

// by country, and by city in a country, as the apps for iOS and macOS list them
const countriesOf = (catalog: DedicatedOffering[]): Country[] => {
  const countries = new Map<string, DedicatedOffering[]>();
  for (const offering of catalog) {
    const offerings = countries.get(offering.location.country);
    if (offerings !== undefined) {
      offerings.push(offering);
    } else {
      countries.set(offering.location.country, [offering]);
    }
  }
  return Array.from(countries.entries())
    .map(([name, offerings]) => ({
      name,
      offerings: offerings.sort((a, b) =>
        a.location.city.localeCompare(b.location.city)
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

const cityOf = (offering: DedicatedOffering): string => {
  const { city, stateCode, countryCode } = offering.location;
  if (stateCode && (countryCode === "US" || countryCode === "CA")) {
    return `${city}, ${stateCode}`;
  }
  return city;
};

type OfferingProps = {
  offering: DedicatedOffering;
  canBuy: boolean;
  purchasing: boolean;
  // the one being named, before it is paid for
  naming: boolean;
  onName: (naming: boolean) => void;
  onBuy: (offering: DedicatedOffering, name: string) => void;
};

const Offering = ({
  offering,
  canBuy,
  purchasing,
  naming,
  onName,
  onBuy,
}: OfferingProps) => {
  const [name, setName] = useState("");

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-group p-3">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2">
            <Flag countryCode={offering.location.countryCode} />
            <h4 className="truncate font-semibold">{cityOf(offering)}</h4>
          </div>
          <p className="text-sm">
            {formatBytes(offering.dataAllowanceBytes)} data ·{" "}
            {offering.maxConnections} connections
          </p>
          <p className="truncate text-xs text-fg-2">
            {offering.displayName}
            {offering.cloud.name.length > 0 ? ` · ${offering.cloud.name}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <div className="tabular whitespace-nowrap">
            <span className="font-semibold">
              {formatPrice(offering.monthlyPriceCents, offering.currency)}
            </span>
            <span className="text-sm text-fg-2"> / mo</span>
          </div>
          {!naming && (
            <button
              className="btn btn-primary btn-pill min-w-[64px]"
              disabled={!canBuy || purchasing}
              onClick={() => onName(true)}
            >
              Buy
            </button>
          )}
        </div>
      </div>

      {naming && (
        <form
          className="flex flex-col gap-3 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            onBuy(offering, name);
          }}
        >
          <input
            type="text"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={true}
            placeholder="Name of the server (optional)"
            aria-label="Name of the server"
            maxLength={NAME_MAX_LENGTH}
            className="input"
            value={name}
            disabled={purchasing}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn"
              disabled={purchasing}
              onClick={() => onName(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary min-w-[150px]"
              disabled={!canBuy || purchasing}
            >
              {purchasing ? <Spinner size={16} /> : "Continue to payment"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

const Notice = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col items-start gap-2 rounded-group bg-accent-soft p-3 text-sm">
    {children}
  </div>
);

// dedicated servers for sale: opens as a sheet
function DedicatedCatalog() {
  const navigate = useNavigate();
  const { serversLoaded, servers, limit, awaitingPurchase, getServers, purchaseStarted } =
    useContext(DedicatedServerContext) as DedicatedServerContextInterface;
  const { showSidebar } = useLayout();

  const [catalog, setCatalog] = useState([] as DedicatedOffering[]);
  const [loading, setLoading] = useState(true);
  const [errored, setErrored] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  // code of the offering which is being named
  const [naming, setNaming] = useState<string | undefined>(undefined);

  // when servers could not be loaded server decides if one more can be bought
  const limitReached = serversLoaded && servers.length >= limit;

  const loadCatalog = async () => {
    setErrored(false);
    try {
      const catalog = await invoke<DedicatedOffering[]>(
        "dedicated_server_catalog"
      );
      setCatalog(catalog);
    } catch (e) {
      setErrored(true);
      const error = e as UiError;
      logError(`failed to get dedicated server catalog: ${JSON.stringify(error)}`);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadCatalog();
    getServers();

    // reload when window regains focus: user may have
    // completed purchase in browser
    const onFocus = () => {
      getServers();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const onBuy = (offering: DedicatedOffering, name: string) => {
    if (purchasing) {
      return;
    }
    setPurchasing(true);
    const buy = async () => {
      try {
        const trimmed = name.trim();
        await invoke("dedicated_server_checkout", {
          offeringCode: offering.code,
          name: trimmed.length > 0 ? trimmed : null,
        });
        purchaseStarted();
        setNaming(undefined);
        toast.success("Complete your purchase in the browser");
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate);
      }
      setPurchasing(false);
    };
    buy();
  };

  const goToServers = () => {
    navigate("/");
    showSidebar("servers");
  };

  return (
    <Sheet title="Available Servers" width={480} onClose={() => navigate("/")}>
      {loading && (
        <div className="flex h-40 items-center justify-center text-fg-2">
          <Spinner size={24} />
        </div>
      )}

      {!loading && errored && (
        <div className="flex h-40 items-center justify-center">
          <button className="btn" onClick={loadCatalog}>
            Couldn't load dedicated servers, retry
            <RefreshCw size={15} strokeWidth={2} />
          </button>
        </div>
      )}

      {!loading && !errored && (
        <div className="flex flex-col gap-4 pt-1">
          <p className="px-3 text-sm text-fg-2">
            A VPN server only you use, with an IP address that stays yours.
            Billed every month.
          </p>

          {awaitingPurchase && (
            <Notice>
              <span>
                Finish the payment in the browser. Your server is listed in
                Servers after it and is ready within a few minutes.
              </span>
              <button className="btn btn-primary" onClick={goToServers}>
                Go to your servers
              </button>
            </Notice>
          )}

          {limitReached && (
            <Notice>
              You have {servers.length} of {limit} dedicated servers an account
              can have, so one more cannot be bought.
            </Notice>
          )}

          {catalog.length == 0 && (
            <Notice>No dedicated server is available to buy right now.</Notice>
          )}

          {countriesOf(catalog).map((country) => (
            <section key={country.name}>
              <h3 className="section-title">{country.name}</h3>
              <div className="flex flex-col gap-2">
                {country.offerings.map((offering) => (
                  <Offering
                    key={offering.code}
                    offering={offering}
                    canBuy={!limitReached}
                    purchasing={purchasing}
                    naming={naming === offering.code}
                    onName={(naming) =>
                      setNaming(naming ? offering.code : undefined)
                    }
                    onBuy={onBuy}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </Sheet>
  );
}

export default DedicatedCatalog;
