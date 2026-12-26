// A backend made up for `npm run dev:mock`: the UI then runs in a browser,
// without the app and without the daemon, to work on how it looks. It is not
// part of a build of the app: main.tsx loads it in development only.
//
// The address can ask for a state to look at:
//   ?platform=windows|linux|macos   title bar of that platform
//   ?signed-out                     the sign in screen
//   ?offline                        the daemon does not answer
//   ?empty                          no dedicated servers, no recent locations
//   ?notify                         a notification of the daemon is shown
//   ?update=manual|none             an update from the download page, or none;
//                                   without it, one that the app installs
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import {
    DedicatedOffering,
    DedicatedServer,
    Location,
    LocationTier,
    Notification,
    Settings,
    UserPlan,
    VpnStatus,
} from "../lib/types";

const GB = 1_000_000_000;

const location = (
    code: string,
    country: string,
    country_code: string,
    city: string,
    state_code: string | undefined,
    estimate: number,
    tier: LocationTier = "standard"
): Location => ({
    code,
    country,
    country_code,
    city,
    city_code: code,
    state_code,
    estimate,
    price: { per_gb: 4, per_hour: 2, tier },
    is_default: code === "us_va_ashburn",
});

const LOCATIONS: Location[] = [
    location("us_va_ashburn", "United States of America", "US", "Ashburn", "VA", 60),
    location("us_ga_atlanta", "United States of America", "US", "Atlanta", "GA", 5),
    location("us_il_chicago", "United States of America", "US", "Chicago", "IL", 5),
    location("us_tx_dallas", "United States of America", "US", "Dallas", "TX", 5),
    location("us_ca_fremont", "United States of America", "US", "Fremont", "CA", 60),
    location("us_or_hillsboro", "United States of America", "US", "Hillsboro", "OR", 60, "free"),
    location("us_hi_honolulu", "United States of America", "US", "Honolulu", "HI", 60),
    location("us_ia_iowa", "United States of America", "US", "Iowa", undefined, 60, "premium"),
    location("us_mo_kansas", "United States of America", "US", "Kansas City", "MO", 60),
    location("us_nv_vegas", "United States of America", "US", "Las Vegas", "NV", 60),
    location("us_ca_la", "United States of America", "US", "Los Angeles", "CA", 5),
    location("us_ny_nyc", "United States of America", "US", "New York City", "NY", 60),
    location("us_ca_sf", "United States of America", "US", "San Francisco", "CA", 5),
    location("ca_on_toronto", "Canada", "CA", "Toronto", "ON", 60),
    location("de_frankfurt", "Germany", "DE", "Frankfurt", undefined, 5),
    location("gb_london", "United Kingdom", "GB", "London", undefined, 5),
    location("gb_manchester", "United Kingdom", "GB", "Manchester", undefined, 60),
    location("fr_paris", "France", "FR", "Paris", undefined, 60),
    location("nl_amsterdam", "Netherlands", "NL", "Amsterdam", undefined, 5, "free"),
    location("in_mumbai", "India", "IN", "Mumbai", undefined, 60),
    location("in_bangalore", "India", "IN", "Bangalore", undefined, 60),
    location("sg_singapore", "Singapore", "SG", "Singapore", undefined, 5),
    location("jp_tokyo", "Japan", "JP", "Tokyo", undefined, 60),
    location("au_melbourne", "Australia", "AU", "Melbourne", undefined, 60),
    location("au_sydney", "Australia", "AU", "Sydney", undefined, 60),
    location("br_saopaulo", "Brazil", "BR", "Sao Paulo", undefined, 60, "premium"),
];

const RECENT = [
    "us_ny_nyc",
    "de_frankfurt",
    "gb_london",
    "au_melbourne",
    "sg_singapore",
];

const server = (
    code: string,
    name: string,
    city: string,
    country: string,
    countryCode: string,
    ipv4: string | null,
    usedConnections: number,
    usedGb: number,
    limitGb: number,
    status: string = "active"
): DedicatedServer => ({
    code,
    name,
    status,
    offeringCode: "dedi_offering",
    cloud: { code: "aws", name: "Amazon Web Services" },
    location: { city, country, countryCode },
    ipv4,
    connections: { used: usedConnections, max: 5 },
    data: { usedBytes: usedGb * GB, limitBytes: limitGb * GB, purchasedBytes: 0 },
    period: { endsAt: "2026-12-26T00:00:00Z", cancelAtPeriodEnd: false },
    billingSource: "stripe",
});

const SERVERS: DedicatedServer[] = [
    server("dedi_frankfurt", "Frankfurt", "Frankfurt", "Germany", "DE", "198.51.100.77", 0, 96.8, 512),
    server("dedi_london", "London", "London", "England", "GB", "203.0.113.24", 2, 212, 612),
    server("dedi_oregon", "Build machines", "Oregon", "United States of America", "US", "192.0.2.146", 1, 498, 512),
    server("dedi_tokyo", "Tokyo", "Tokyo", "Japan", "JP", null, 0, 0, 512, "provisioning"),
    server("dedi_paris", "Paris", "Paris", "France", "FR", "198.51.100.12", 0, 512, 512),
];

const offering = (
    code: string,
    city: string,
    stateCode: string | null,
    country: string,
    countryCode: string,
    dataGb: number
): DedicatedOffering => ({
    code,
    displayName: city,
    cloud: { code: "aws", name: "Amazon Web Services" },
    location: { city, stateCode, country, countryCode },
    monthlyPriceCents: 1000,
    currency: "usd",
    dataAllowanceBytes: dataGb * GB,
    maxConnections: 5,
});

const CATALOG: DedicatedOffering[] = [
    offering("o_sp", "Sao Paulo", null, "Brazil", "BR", 256),
    offering("o_ldn", "London", null, "England", "GB", 512),
    offering("o_par", "Paris", null, "France", "FR", 512),
    offering("o_fra", "Frankfurt", null, "Germany", "DE", 512),
    offering("o_hk", "Hong Kong", null, "Hong Kong", "HK", 256),
    offering("o_or", "Oregon", "OR", "United States of America", "US", 512),
    offering("o_va", "Virginia", "VA", "United States of America", "US", 512),
];

const USER_PLAN: UserPlan = { type: "PayAsYouGo", content: { balance: 1234 } };

// what a session goes through, and for how long, once it is accepted
const SETTING_UP: [VpnStatus["type"], number][] = [
    ["Accepted", 900],
    ["ServerCreated", 1600],
    ["ServerRunning", 1600],
    ["ServerReady", 900],
    ["Connecting", 900],
];

export const installMockBackend = () => {
    const asked = new URLSearchParams(window.location.search);

    let signedIn = !asked.has("signed-out");
    let settings: Settings = { endpointIpVersion: "ipv4" };
    let vpnStatus: VpnStatus = { type: "Disconnected" };
    let timers: ReturnType<typeof setTimeout>[] = [];
    let notifications: Notification[] = asked.has("notify")
        ? [
              {
                  id: "n1",
                  message: "Insufficient balance to start a VPN session.",
                  notification_type: "ServerFailed",
                  timestamp: new Date().toISOString(),
              },
          ]
        : [];

    const setStatus = (status: VpnStatus) => {
        vpnStatus = status;
        emit("vpn_status", status);
    };

    const clearTimers = () => {
        timers.forEach(clearTimeout);
        timers = [];
    };

    // ?slow: a session takes long to set up, long enough to end it early
    const slow = asked.has("slow") ? 6 : 1;

    const connect = (to: Location): VpnStatus => {
        clearTimers();
        let after = 0;
        for (const [type, base] of SETTING_UP) {
            const duration = base * slow;
            const at = after;
            timers.push(
                setTimeout(() => setStatus({ type, payload: to } as VpnStatus), at)
            );
            after += duration;
        }
        timers.push(
            setTimeout(
                () => setStatus({ type: "Connected", payload: [to, new Date().toISOString()] }),
                after
            )
        );
        vpnStatus = { type: "Accepted", payload: to };
        return vpnStatus;
    };

    const disconnect = (): VpnStatus => {
        clearTimers();
        const from =
            vpnStatus.type === "Connected"
                ? vpnStatus.payload[0]
                : vpnStatus.type !== "Disconnected"
                ? vpnStatus.payload
                : LOCATIONS[0];
        vpnStatus = { type: "Disconnecting", payload: from };
        timers.push(setTimeout(() => setStatus({ type: "Disconnected" }), 1200));
        return vpnStatus;
    };

    const delay = <T>(value: T, ms: number = 250): Promise<T> =>
        new Promise((resolve) => setTimeout(() => resolve(value), ms));

    // an update the app installs: downloaded once, then installed
    let updateDownloaded = false;
    const downloadUpdate = async () => {
        if (updateDownloaded) {
            return;
        }
        for (let percent = 0; percent <= 100; percent += 4) {
            emit("update_progress", { percent });
            await delay(undefined, 80);
        }
        updateDownloaded = true;
    };

    const installUpdate = async () => {
        if (vpnStatus.type !== "Disconnected") {
            throw { type: "Update", message: "End the VPN session to install the update." };
        }
        if (document.documentElement.dataset.platform === "macos") {
            return delay("InstallerOpened", 400);
        }
        // the app starts again as the new version
        await delay(undefined, 3000);
        window.location.reload();
        return "Restarting";
    };

    mockWindows("main");
    mockIPC(
        (command, payload) => {
            const args = (payload ?? {}) as Record<string, unknown>;

            if (asked.has("offline") && !command.startsWith("plugin:")) {
                return Promise.reject({ type: "DaemonIsOffline" });
            }

            switch (command) {
                case "is_daemon_online":
                    return true;
                case "is_signed_in":
                    return signedIn;
                case "sign_in":
                case "google_sign_in":
                    signedIn = true;
                    return delay(undefined, 600);
                case "sign_out":
                    signedIn = false;
                    return delay(undefined, 400);
                case "locations":
                    return delay(LOCATIONS);
                case "recent_locations":
                    return asked.has("empty")
                        ? []
                        : LOCATIONS.filter((l) => RECENT.includes(l.code));
                case "get_settings":
                    return settings;
                case "update_settings":
                    settings = { ...settings, ...(args.update as Partial<Settings>) };
                    return settings;
                case "get_vpn_status":
                    return vpnStatus;
                case "connect":
                    return connect(args.location as Location);
                case "disconnect":
                    return disconnect();
                case "notifications":
                    return notifications;
                case "ack_notification":
                    notifications = notifications.filter((n) => n.id !== args.id);
                    return undefined;
                case "current_app_version":
                    return "1.4.0";
                case "check_update":
                    return asked.get("update") === "none"
                        ? { type: "UpToDate" }
                        : asked.get("update") === "manual"
                        ? { type: "Manual" }
                        : { type: "InApp", version: "1.5.0" };
                case "download_update":
                    return downloadUpdate();
                case "install_update":
                    return installUpdate();
                case "account_info":
                    return delay({ email: "someone@example.com" });
                case "user_plan":
                    return delay(USER_PLAN);
                case "dedicated_servers":
                    return delay({ servers: asked.has("empty") ? [] : SERVERS, limit: 10 });
                case "dedicated_server_catalog":
                    return delay(CATALOG);
                case "checkout":
                case "dedicated_server_checkout":
                    return delay(undefined, 600);
                default:
                    // plugins (log, window, clipboard) and what opens a file
                    return null;
            }
        },
        { shouldMockEvents: true }
    );
};
