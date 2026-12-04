
export interface Location {
    code: string;
    country: string;
    country_code: string;
    city: string;
    city_code: string;
    state?: string;
    state_code?: string;
    estimate?: number;
}

export type VpnStatus =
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
    | { type: "Opener"; message: string };

export enum Code {
    Unauthenticated = 16
}

export interface AccountInfo {
    email: string;
}

export type UserPlan =
    | { type: "PayAsYouGo"; content: { balance: number } }
    | { type: "AnnualSubscription" };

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
