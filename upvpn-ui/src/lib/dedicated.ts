import { DateTime } from "luxon";
import { DedicatedServer, Location } from "./types";

// code of a dedicated server is sent in place of location code to connect
const DEDICATED_SERVER_CODE_PREFIX = "dedi_";

export const isDedicatedLocation = (location: Location | undefined): boolean => {
    return location !== undefined && location.code.startsWith(DEDICATED_SERVER_CODE_PREFIX);
}

export const dedicatedServerLocation = (server: DedicatedServer): Location => {
    return {
        code: server.code,
        country: server.location.country,
        country_code: server.location.countryCode,
        city: server.location.city,
        city_code: "",
        state: server.location.state ?? undefined,
        state_code: server.location.stateCode ?? undefined,
    };
}

export const isDedicatedServerPending = (server: DedicatedServer): boolean => {
    return server.status === "provisioning" || server.status === "pending_payment";
}

export const isDedicatedServerFull = (server: DedicatedServer): boolean => {
    return server.connections.used >= server.connections.max;
}

// Reason a server cannot be used which does not go away in a moment.
// A full server is not one: a connection is freed when a device disconnects.
export const dedicatedServerUnavailableReason = (server: DedicatedServer): string | undefined => {
    switch (server.status) {
        case "active":
            break;
        case "provisioning":
            return "Still being set up";
        case "pending_payment":
            return "Waiting for the payment";
        case "past_due":
            return "Paused: the payment failed";
        case "failed":
            return "Not ready yet";
        case "terminating":
            return "Being shut down";
        default:
            return "Not available";
    }

    if (server.data.usedBytes >= server.data.limitBytes) {
        const endsAt = server.period.endsAt ? DateTime.fromISO(server.period.endsAt) : undefined;
        if (endsAt !== undefined && endsAt.isValid) {
            return `Out of data until ${endsAt.toLocaleString(DateTime.DATE_MED)}`;
        }
        return "Out of data";
    }

    return undefined;
}

export const dedicatedServerNotConnectableReason = (server: DedicatedServer): string | undefined => {
    const reason = dedicatedServerUnavailableReason(server);
    if (reason !== undefined) {
        return reason;
    }

    if (isDedicatedServerFull(server)) {
        return `All ${server.connections.max} connections are in use`;
    }

    return undefined;
}

// decimal units as data is sold: 1 GB is 1,000,000,000 bytes
export const formatBytes = (bytes: number): string => {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = Math.max(bytes, 0);
    let unit = 0;
    while (value >= 1000 && unit < units.length - 1) {
        value = value / 1000;
        unit += 1;
    }
    // 999.96 GB is 1 TB and not 1000 GB
    if (Math.round(value) >= 1000 && unit < units.length - 1) {
        value = 1;
        unit += 1;
    }
    const rounded = value >= 99.95 || unit === 0 ? value.toFixed(0) : value.toFixed(1);
    return `${rounded.replace(/\.0$/, "")} ${units[unit]}`;
}

export const formatPrice = (cents: number, currency: string): string => {
    try {
        return new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: currency.toUpperCase(),
        }).format(cents / 100);
    } catch (e) {
        return `$${(cents / 100).toFixed(2)}`;
    }
}
