import { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { error as logError } from "@tauri-apps/plugin-log";
import { toast } from "react-hot-toast";
import ReactCountryFlag from "react-country-flag";
import { MdCheck, MdRefresh } from "react-icons/md";
import Layout from "../components/Layout";
import Navbar from "../components/Navbar";
import Spinner from "../components/Spinner";
import DedicatedServerContext, {
  DedicatedServerContextInterface,
} from "../context/DedicatedServerContext";
import { DedicatedOffering, UiError } from "../lib/types";
import { handleEnterKey, handleError } from "../lib/util";
import { formatBytes, formatPrice } from "../lib/dedicated";

const NAME_MAX_LENGTH = 60;

type OfferingProps = {
  offering: DedicatedOffering;
  canBuy: boolean;
  purchasing: boolean;
  onBuy: (offering: DedicatedOffering, name: string) => void;
};

const Offering = ({ offering, canBuy, purchasing, onBuy }: OfferingProps) => {
  const [name, setName] = useState("");

  const features = [
    `${formatBytes(offering.dataAllowanceBytes)} of data every month`,
    `${offering.maxConnections} devices connected at the same time`,
    "An IP address that stays yours",
  ];

  return (
    <div className="card bg-base-200 border border-base-300 shadow-sm rounded-box">
      <div className="card-body px-4 py-3 gap-2">
        <div className="flex flex-row justify-between items-start gap-2">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex gap-2 items-center">
              <ReactCountryFlag
                className="rounded shrink-0"
                svg
                countryCode={offering.location.countryCode}
                style={{
                  width: "1.5em",
                }}
              />
              <h2 className="font-semibold truncate">
                {offering.location.city}, {offering.location.country}
              </h2>
            </div>
            <p className="text-sm opacity-70">
              {offering.displayName}
              {offering.cloud.name.length > 0 ? ` · ${offering.cloud.name}` : ""}
            </p>
          </div>
          <div className="font-semibold text-info whitespace-nowrap">
            {formatPrice(offering.monthlyPriceCents, offering.currency)} / month
          </div>
        </div>
        <div className="divider my-0"></div>
        <ul className="flex flex-col gap-1 text-sm">
          {features.map((feature) => (
            <li key={feature} className="flex flex-row items-center gap-2">
              <MdCheck className="text-info shrink-0" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
        <input
          type="text"
          autoCorrect="off"
          autoCapitalize="none"
          placeholder="Name of the server (optional)"
          maxLength={NAME_MAX_LENGTH}
          className="input input-bordered input-sm w-full mt-1"
          value={name}
          disabled={!canBuy}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className="btn btn-info btn-sm w-full"
          disabled={!canBuy || purchasing}
          onClick={() => onBuy(offering, name)}
        >
          {purchasing ? <Spinner className="h-6 aspect-square" /> : "Buy"}
        </button>
      </div>
    </div>
  );
};

function DedicatedCatalog() {
  const navigate = useNavigate();
  const { serversLoaded, servers, limit, awaitingPurchase, getServers, purchaseStarted } =
    useContext(DedicatedServerContext) as DedicatedServerContextInterface;

  const [catalog, setCatalog] = useState([] as DedicatedOffering[]);
  const [loading, setLoading] = useState(true);
  const [errored, setErrored] = useState(false);
  const [purchasing, setPurchasing] = useState(false);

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
        toast.success("Complete your purchase in the browser");
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate);
      }
      setPurchasing(false);
    };
    buy();
  };

  return (
    <Layout>
      <div className="flex flex-col h-full">
        <Navbar header="Get a dedicated server" />

        {loading && (
          <div className="flex-1 flex items-center justify-center">
            <Spinner className="h-6 aspect-square" />
          </div>
        )}

        {!loading && errored && (
          <div className="flex-1 flex items-center justify-center">
            <div
              className="flex flex-row items-center gap-3 cursor-pointer"
              tabIndex={0}
              onClick={loadCatalog}
              onKeyDown={handleEnterKey(loadCatalog)}
            >
              <span>Couldn't load dedicated servers, retry</span>
              <MdRefresh size="1.5em" />
            </div>
          </div>
        )}

        {!loading && !errored && (
          <div className="flex-1 overflow-y-auto mx-3 flex flex-col gap-3 pb-3">
            <p className="text-sm opacity-70 px-4">
              A VPN server only you use, billed every month.
            </p>

            {awaitingPurchase && (
              <div className="alert alert-info">
                <div className="flex flex-col items-start gap-2">
                  <span className="text-sm">
                    Finish the payment in the browser. Your server is listed in
                    locations after it and is ready within a few minutes.
                  </span>
                  <button
                    className="btn btn-xs"
                    onClick={() => navigate("/locations")}
                  >
                    Go to locations
                  </button>
                </div>
              </div>
            )}

            {limitReached && (
              <div className="alert">
                <span className="text-sm">
                  You have {servers.length} of {limit} dedicated servers an
                  account can have, so one more cannot be bought.
                </span>
              </div>
            )}

            {catalog.length == 0 && (
              <div className="alert">
                <span className="text-sm">
                  No dedicated server is available to buy right now.
                </span>
              </div>
            )}

            {catalog.map((offering) => (
              <Offering
                key={offering.code}
                offering={offering}
                canBuy={!limitReached}
                purchasing={purchasing}
                onBuy={onBuy}
              />
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}

export default DedicatedCatalog;
