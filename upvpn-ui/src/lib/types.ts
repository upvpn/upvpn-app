
export interface Location {
    code: string;
    country: string;
    country_code: string;
    city: string;
    city_code: string;
    state?: string;
    state_code?: string;
    estimate?: number;
    // of a location from the API; a dedicated server has none
    price?: Price | null;
    is_default?: boolean;
}

// standard: covered by yearly plan, otherwise billed from pay as you go balance
// premium: always billed from pay as you go balance
export type LocationTier = "free" | "standard" | "premium";

// in cents
export interface Price {
    per_gb: number;
    per_hour: number;
    tier: LocationTier;
}

export type VpnStatus =
    // asked for, and the backend has not answered yet
    | { type: "Requesting"; payload: Location }
    | { type: "Accepted"; payload: Location }
    | { type: "ServerCreated"; payload: Location }
    | { type: "ServerRunning"; payload: Location }
    | { type: "ServerReady"; payload: Location }
    | { type: "Connecting"; payload: Location }
    | { type: "Connected"; payload: [Location, string] }
    | { type: "Disconnecting"; payload: Location }
    | { type: "Disconnected" };

export type NotificationType = "ServerFailed" | "ClientFailed";

export interface Notification {
    id: string;
    message: string;
    notification_type: NotificationType;
    timestamp: string;
}

export type UiError =
    | { type: "DaemonIsOffline" }
    | { type: "Grpc"; code: number; message: string }
    | { type: "GoogleAuthError"; message: string }
    | { type: "Rest"; status: number; message: string }
    | { type: "Opener"; message: string }
    // of an update of the app: the message is for the user
    | { type: "Update"; message: string };

// A newer version of the app: one the app installs ("InApp"), or one the user
// gets from the download page ("Manual")
export type UpdateCheck =
    | { type: "UpToDate" }
    | { type: "Manual" }
    | { type: "InApp"; version: string };

// "Restarting": installed, the app starts again. "InstallerOpened": the user
// goes on in the installer, which opens the app again (macOS).
export type UpdateInstall = "Restarting" | "InstallerOpened";

export enum Code {
    Unauthenticated = 16
}

export interface AccountInfo {
    email: string;
}

export type UserPlan =
    | { type: "PayAsYouGo"; content: { balance: number } }
    // balance of a yearly plan pays for premium locations
    | {
        type: "AnnualSubscription";
        content?: { balance: number; startedAt?: string | null } | null;
    };

export type PurchasePlan =
    | { type: "PayAsYouGo"; content: number }
    | { type: "AnnualSubscription" };

export interface DedicatedLocation {
    city: string;
    state?: string | null;
    stateCode?: string | null;
    country: string;
    countryCode: string;
}

// status is a string: one unknown to this version of app is not connectable
export interface DedicatedServer {
    code: string;
    name: string;
    status: string;
    offeringCode: string;
    cloud: { code: string; name: string };
    location: DedicatedLocation;
    ipv4?: string | null;
    ipv6?: string | null;
    connections: { used: number; max: number };
    data: { usedBytes: number; limitBytes: number; purchasedBytes: number };
    period: {
        endsAt?: string | null;
        cancelAtPeriodEnd: boolean;
        deleteAfter?: string | null;
    };
    billingSource: string;
    createdAt?: string | null;
}

export interface DedicatedServers {
    servers: DedicatedServer[];
    limit: number;
}

export interface DedicatedOffering {
    code: string;
    displayName: string;
    cloud: { code: string; name: string };
    location: DedicatedLocation;
    monthlyPriceCents: number;
    currency: string;
    dataAllowanceBytes: number;
    maxConnections: number;
}

// what the VPN server is reached over (the WireGuard endpoint)
export type EndpointIpVersion = "ipv4" | "ipv6";

// settings of the app, kept by the daemon
export interface Settings {
    endpointIpVersion: EndpointIpVersion;
}
