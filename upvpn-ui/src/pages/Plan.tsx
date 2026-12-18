import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "react-hot-toast";
import { RefreshCw } from "lucide-react";
import { DateTime } from "luxon";
import Sheet, { SheetButton } from "../components/ui/Sheet";
import Spinner from "../components/ui/Spinner";
import { PurchasePlan, UiError, UserPlan } from "../lib/types";
import { error as logError } from "@tauri-apps/plugin-log";
import { handleError, isUnauthenticated } from "../lib/util";

// same fixed plans as Android and iOS apps
const PREPAID_AMOUNTS_CENTS = [499, 999, 1499, 2500];
// paying this much adds more than it to the balance
const BONUS_AMOUNT_CENTS = 2500;
const BONUS_CENTS = 500;
const YEARLY_PRICE_CENTS = 3999;

const dollars = (cents: number): string => {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
};

// the daemon or the server refused the token: handled by signing out
const isSignedOut = (error: UiError): boolean =>
  isUnauthenticated(error) || (error.type === "Rest" && error.status === 401);

// a refresh asked for is shown for at least this long: an answer which comes
// at once would otherwise look like nothing happened
const REFRESH_SHOWN_MS = 600;

// $25 and not $25.00
const wholeDollars = (cents: number): string => {
  return cents % 100 === 0 ? `$${cents / 100}` : dollars(cents);
};

const isSamePlan = (a: PurchasePlan | undefined, b: PurchasePlan): boolean => {
  if (a === undefined) {
    return false;
  }
  if (a.type === "PayAsYouGo" && b.type === "PayAsYouGo") {
    return a.content === b.content;
  }
  return a.type === b.type;
};

type PriceCapsuleProps = {
  price: string;
  badge?: string;
  isSelected: boolean;
  disabled: boolean;
  onClick: () => void;
};

const PriceCapsule = ({
  price,
  badge,
  isSelected,
  disabled,
  onClick,
}: PriceCapsuleProps) => {
  return (
    <div className="relative">
      <button
        type="button"
        aria-pressed={isSelected}
        className={`tabular h-9 w-full whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-50 ${
          isSelected
            ? "bg-accent text-white"
            : "bg-accent-soft text-accent hover:bg-[var(--field-hover)]"
        }`}
        disabled={disabled}
        onClick={onClick}
      >
        {price}
      </button>
      {badge !== undefined && (
        <span className="pointer-events-none absolute -right-1 -top-2 whitespace-nowrap rounded-full bg-ok px-1.5 text-[10px] font-bold leading-4 text-white">
          {badge}
        </span>
      )}
    </div>
  );
};

type CurrentPlanProps = {
  userPlan: UserPlan;
};

const CurrentPlan = ({ userPlan }: CurrentPlanProps) => {
  const yearly =
    userPlan.type === "AnnualSubscription" ? userPlan.content : undefined;
  const startedAt = yearly?.startedAt
    ? DateTime.fromISO(yearly.startedAt)
    : undefined;

  return (
    <div>
      <h3 className="section-title">Current Plan</h3>
      <div className="group">
        {userPlan.type === "PayAsYouGo" && (
          <div className="group-row">
            <span>Pay as you go</span>
            <span className="tabular text-fg-2">
              Balance {dollars(userPlan.content.balance)}
            </span>
          </div>
        )}
        {userPlan.type !== "PayAsYouGo" && (
          <>
            <div className="group-row">
              <span>Yearly</span>
              {startedAt !== undefined && startedAt.isValid && (
                <span className="text-fg-2">
                  Since {startedAt.toLocaleString(DateTime.DATE_MED)}
                </span>
              )}
            </div>
            <div className="group-row">
              <span className="flex flex-col">
                <span>Pay as you go</span>
                <span className="text-xs text-fg-2">
                  Used for premium locations
                </span>
              </span>
              <span className="tabular text-fg-2">
                Balance {dollars(yearly?.balance ?? 0)}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// the plan of the user, and what can be bought: opens as a sheet
function Plan() {
  const navigate = useNavigate();
  const [userPlan, setUserPlan] = useState<UserPlan | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [errored, setErrored] = useState(false);
  const [selected, setSelected] = useState<PurchasePlan | undefined>(undefined);
  const [purchasing, setPurchasing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // the balance can be added to on every plan: on the yearly plan it pays for
  // premium locations. The yearly plan is offered to those who are not on it.
  const canUpgrade = userPlan?.type === "PayAsYouGo";

  // whether a plan was fetched, for what is not rendered again with it: the
  // reload when the window regains focus
  const planLoaded = useRef(false);

  // A plan that is shown stays when it cannot be fetched again: it is replaced
  // by the error only when there is none to show.
  // quiet: a reload nobody asked for, whose failure is not shown either,
  // unless it is the server refusing the token: the user is signed out then.
  const loadUserPlan = async (quiet: boolean = false) => {
    try {
      const plan = await invoke<UserPlan>("user_plan");
      planLoaded.current = true;
      setUserPlan(plan);
      setErrored(false);
    } catch (e) {
      const error = e as UiError;
      if (!planLoaded.current) {
        setErrored(true);
        handleError(error, navigate);
      } else if (!quiet || isSignedOut(error)) {
        handleError(error, navigate);
      } else {
        logError(`failed to reload plan: ${JSON.stringify(error)}`);
      }
    }
    setLoading(false);
  };

  // asked for by the user, after a purchase or an upgrade in the browser: what
  // is shown stays until the plan is fetched again
  const refresh = async () => {
    if (refreshing) {
      return;
    }
    setRefreshing(true);
    await Promise.all([
      loadUserPlan(),
      new Promise((resolve) => setTimeout(resolve, REFRESH_SHOWN_MS)),
    ]);
    setRefreshing(false);
  };

  useEffect(() => {
    loadUserPlan();

    // reload when window regains focus: user may have
    // completed purchase in browser
    const onFocus = () => {
      loadUserPlan(true);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  // the yearly plan was bought: it is no longer offered
  useEffect(() => {
    if (!canUpgrade && selected?.type === "AnnualSubscription") {
      setSelected(undefined);
    }
  }, [canUpgrade, selected]);

  const onBuy = () => {
    if (selected === undefined || purchasing) {
      return;
    }
    setPurchasing(true);
    const buy = async () => {
      try {
        await invoke("checkout", { purchasePlan: selected });
        toast.success("Complete your purchase in the browser");
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate);
      }
      setPurchasing(false);
    };
    buy();
  };

  const buyButtonText = () => {
    if (selected === undefined) {
      return "Buy Now";
    }
    if (selected.type === "PayAsYouGo") {
      // what the balance grows by, which is more than what is paid when the
      // amount comes with a bonus
      const added =
        selected.content === BONUS_AMOUNT_CENTS
          ? selected.content + BONUS_CENTS
          : selected.content;
      return `Add ${wholeDollars(added)} to balance`;
    }
    return "Upgrade";
  };

  const selectionHeading = () => {
    if (selected === undefined) {
      return "";
    }
    if (selected.type === "PayAsYouGo") {
      if (selected.content === BONUS_AMOUNT_CENTS) {
        return `Pay ${wholeDollars(BONUS_AMOUNT_CENTS)} receive ${wholeDollars(
          BONUS_AMOUNT_CENTS + BONUS_CENTS
        )} in usage credit. That's ${wholeDollars(BONUS_CENTS)} free!`;
      }
      return "Prepaid balance never expires.";
    }
    return "Yearly at just $3.33/mo. Unlimited data.";
  };

  const loaded = !loading && !errored && userPlan !== undefined;
  const yearlySelected = isSamePlan(selected, { type: "AnnualSubscription" });

  return (
    <Sheet
      title="Plan"
      width={440}
      onClose={() => navigate("/")}
      actions={
        <SheetButton
          onClick={refresh}
          disabled={loading || refreshing}
          aria-label="Refresh plan"
          title="Refresh"
        >
          <RefreshCw
            size={14}
            strokeWidth={2.25}
            className={refreshing ? "spin" : ""}
          />
        </SheetButton>
      }
      footer={
        loaded ? (
          <div className="flex flex-col gap-2">
            <p className="flex min-h-9 items-center justify-center px-2 text-center text-sm text-fg-2">
              {selected === undefined
                ? canUpgrade
                  ? "Select an amount or the yearly plan."
                  : "Select an amount."
                : selectionHeading()}
            </p>
            <button
              className="btn btn-primary btn-lg w-full"
              disabled={selected === undefined || purchasing}
              onClick={onBuy}
            >
              {purchasing ? <Spinner size={18} /> : buyButtonText()}
            </button>
          </div>
        ) : undefined
      }
    >
      {loading && (
        <div className="flex h-40 items-center justify-center text-fg-2">
          <Spinner size={24} />
        </div>
      )}

      {!loading && errored && (
        <div className="flex h-40 items-center justify-center">
          <button
            className="btn"
            onClick={() => {
              setLoading(true);
              loadUserPlan();
            }}
          >
            Couldn't load plan, retry
            <RefreshCw size={15} strokeWidth={2} />
          </button>
        </div>
      )}

      {loaded && (
        <div className="flex flex-col gap-5 pt-1">
          <CurrentPlan userPlan={userPlan} />

          <div>
            <h3 className="section-title">Prepaid Credit</h3>
            <div className="flex flex-col gap-4 rounded-group bg-group px-3 pb-4 pt-3">
              <p className="text-sm text-fg-2">Top up balance</p>
              <div className="grid grid-cols-4 gap-2">
                {PREPAID_AMOUNTS_CENTS.map((amountCents) => (
                  <PriceCapsule
                    key={amountCents}
                    price={wholeDollars(amountCents)}
                    badge={
                      amountCents === BONUS_AMOUNT_CENTS
                        ? `${wholeDollars(BONUS_CENTS)} FREE`
                        : undefined
                    }
                    isSelected={isSamePlan(selected, {
                      type: "PayAsYouGo",
                      content: amountCents,
                    })}
                    disabled={purchasing}
                    onClick={() =>
                      setSelected({
                        type: "PayAsYouGo",
                        content: amountCents,
                      })
                    }
                  />
                ))}
              </div>
            </div>
          </div>

          {canUpgrade && (
            <div>
              <h3 className="section-title">Yearly Plan</h3>
              <button
                type="button"
                aria-pressed={yearlySelected}
                disabled={purchasing}
                className={`flex w-full items-center justify-between gap-3 rounded-group bg-group px-3 py-3 text-left transition-shadow ${
                  yearlySelected
                    ? "shadow-[inset_0_0_0_2px_var(--accent)]"
                    : "hover:shadow-[inset_0_0_0_1px_var(--line-strong)]"
                }`}
                onClick={() => setSelected({ type: "AnnualSubscription" })}
              >
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold">Unlimited data</span>
                  <span className="text-sm text-fg-2">Just $3.33/mo</span>
                </span>
                <span className="tabular whitespace-nowrap font-semibold text-accent">
                  {dollars(YEARLY_PRICE_CENTS)}/year
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}

export default Plan;
