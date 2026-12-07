import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "react-hot-toast";
import { MdRefresh } from "react-icons/md";
import { DateTime } from "luxon";
import Layout from "../components/Layout";
import Navbar from "../components/Navbar";
import Spinner from "../components/Spinner";
import { PurchasePlan, UiError, UserPlan } from "../lib/types";
import { handleEnterKey, handleError } from "../lib/util";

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
        className={`btn btn-sm rounded-full font-semibold text-info bg-base-100 hover:bg-base-100 ${
          isSelected
            ? "border-2 border-info hover:border-info"
            : "border-2 border-transparent hover:border-transparent"
        }`}
        disabled={disabled}
        onClick={onClick}
      >
        {price}
      </button>
      {badge !== undefined && (
        <span className="badge badge-success badge-sm font-bold absolute -top-2.5 -right-8 pointer-events-none whitespace-nowrap">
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
      <div className="text-xs font-semibold text-base-content/50 uppercase tracking-wider px-4 pb-1">
        Current Plan
      </div>
      <div className="card bg-base-200 border border-base-300 shadow-sm rounded-box">
        <div className="card-body px-4 py-3">
          {userPlan.type === "PayAsYouGo" && (
            <div className="flex flex-row justify-between">
              <span>Pay as you go</span>
              <span>Balance {dollars(userPlan.content.balance)}</span>
            </div>
          )}
          {userPlan.type !== "PayAsYouGo" && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-row justify-between">
                <span>Yearly</span>
                {startedAt !== undefined && startedAt.isValid && (
                  <span className="opacity-70">
                    Since {startedAt.toLocaleString(DateTime.DATE_MED)}
                  </span>
                )}
              </div>
              <div className="divider my-0"></div>
              <div className="flex flex-row justify-between">
                <span>Pay as you go</span>
                <span>Balance {dollars(yearly?.balance ?? 0)}</span>
              </div>
              <span className="text-xs opacity-70">
                Used for premium locations
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

function Plan() {
  const navigate = useNavigate();
  const [userPlan, setUserPlan] = useState<UserPlan | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [errored, setErrored] = useState(false);
  const [selected, setSelected] = useState<PurchasePlan | undefined>(undefined);
  const [purchasing, setPurchasing] = useState(false);

  // the balance can be added to on every plan: on the yearly plan it pays for
  // premium locations. The yearly plan is offered to those who are not on it.
  const canUpgrade = userPlan?.type === "PayAsYouGo";

  const loadUserPlan = async () => {
    setErrored(false);
    try {
      const plan = await invoke<UserPlan>("user_plan");
      setUserPlan(plan);
    } catch (e) {
      setErrored(true);
      const error = e as UiError;
      handleError(error, navigate);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadUserPlan();

    // reload when window regains focus: user may have
    // completed purchase in browser
    const onFocus = () => {
      loadUserPlan();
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
      return `Add ${wholeDollars(selected.content)} to balance`;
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

  return (
    <Layout>
      <div className="flex flex-col h-full">
        <Navbar header="Plan" />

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
              onClick={loadUserPlan}
              onKeyDown={handleEnterKey(loadUserPlan)}
            >
              <span>Couldn't load plan, retry</span>
              <MdRefresh size="1.5em" />
            </div>
          </div>
        )}

        {!loading && !errored && userPlan !== undefined && (
          <div className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto mx-3 flex flex-col gap-3 pb-2">
              <CurrentPlan userPlan={userPlan} />

              <div className="card bg-base-200 border border-base-300 shadow-sm rounded-box">
                <div className="card-body px-4 py-3 gap-1">
                  <h2 className="font-semibold">Prepaid Credit</h2>
                  <p className="text-sm opacity-70">Top up balance</p>
                  <div className="divider my-0"></div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-4 justify-items-center pt-3 pb-1">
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
                <div
                  className="card bg-base-200 border border-base-300 shadow-sm rounded-box cursor-pointer"
                  onClick={() => setSelected({ type: "AnnualSubscription" })}
                >
                  <div className="card-body px-4 py-3">
                    <div className="flex flex-row justify-between items-center">
                      <div className="flex flex-col gap-1">
                        <h2 className="font-semibold">Yearly plan</h2>
                        <p className="text-sm opacity-70">Just $3.33/mo</p>
                        <p className="text-sm opacity-70">Unlimited data</p>
                      </div>
                      <PriceCapsule
                        price={`${dollars(YEARLY_PRICE_CENTS)}/year`}
                        isSelected={isSamePlan(selected, {
                          type: "AnnualSubscription",
                        })}
                        disabled={purchasing}
                        onClick={() =>
                          setSelected({ type: "AnnualSubscription" })
                        }
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {
              <div className="flex flex-col gap-2 px-4 pb-4">
                <p
                  className={`text-sm text-center opacity-70 min-h-10 px-2 flex items-center justify-center ${
                    selected === undefined ? "invisible" : ""
                  }`}
                >
                  {selectionHeading()}
                </p>
                <button
                  className="btn btn-info w-full"
                  disabled={selected === undefined || purchasing}
                  onClick={onBuy}
                >
                  {purchasing ? (
                    <Spinner className="h-6 aspect-square" />
                  ) : (
                    buyButtonText()
                  )}
                </button>
              </div>
            }
          </div>
        )}
      </div>
    </Layout>
  );
}

export default Plan;
