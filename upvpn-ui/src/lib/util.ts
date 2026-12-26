import { NavigateFunction } from "react-router-dom";
import { VpnStatus, Location, LocationTier, UiError, Code } from "./types";
import toast from "react-hot-toast";
import { error as logError, info } from "@tauri-apps/plugin-log";
import { type } from '@tauri-apps/plugin-os';
import { invoke } from "@tauri-apps/api/core";
import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import { KeyboardEvent } from "react";

export function getLocationFromVpnStatus(status: VpnStatus, locations: Location[]): Location | undefined {

    const locationInner = () => {
        switch (status.type) {
            case "Requesting":
            case "Accepted":
            case "ServerCreated":
            case "ServerRunning":
            case "ServerReady":
            case "Connecting":
            case "Disconnecting":
                return status.payload
            case "Connected":
                return status.payload[0]
            default:
                return undefined;
        }
    }

    var location = locationInner();
    const found = locations?.find((l) => l.code == location?.code)
    if (found !== undefined && location !== undefined) {
        location.estimate = found.estimate;
    }

    return location
}

export const isVpnInProgress = (vpnStatus: VpnStatus | undefined) => {
    if (vpnStatus === undefined) {
        return false;
    }

    switch (vpnStatus.type) {
        case "Requesting":
        case "Accepted":
        case "Connecting":
        case "Connected":
        case "Disconnecting":
        case "ServerRunning":
        case "ServerReady":
        case "ServerCreated":
            return true;

        default:
            break;
    }

    return false;
};

// A session which is not yet connected can be ended by the user only after
// this much time since it was asked for, as in the mobile apps.
export const END_SESSION_THRESHOLD_MS = 10000;

// where to, when a session is being set up: asked for and not yet connected
export const sessionBeingSetUp = (vpnStatus: VpnStatus): Location | undefined => {
    switch (vpnStatus.type) {
        case "Requesting":
        case "Accepted":
        case "ServerCreated":
        case "ServerRunning":
        case "ServerReady":
        case "Connecting":
            return vpnStatus.payload;
        default:
            return undefined;
    }
};

export const isOffline = (error: UiError): boolean => {
    if (error.type === "DaemonIsOffline") {
        return true;
    }
    return false;
}

export const isUnauthenticated = (error: UiError): boolean => {
    if (error.type === "Grpc" && error.code === Code.Unauthenticated) {
        return true;
    }
    return false;
}


export const handleError = (error: UiError, navigate: NavigateFunction, isSignInPage: boolean = false) => {
    switch (error.type) {
        case "DaemonIsOffline":
            navigate("/daemon-offline");
            break;
        case "Grpc":
            logError(`code: ${error.code}, type: ${error.type},  message: ${error.message}`);
            if (isSignInPage) {
                toast.error(error.message)
            } else {
                // any other page if it receives unauthenticated then we should sign out and
                // redirect to sign page but if sign out itself errors then we just toast.error
                if (error.code == Code.Unauthenticated) {
                    // sign out
                    try {
                        const signOut = async () => {
                            await invoke("sign_out");
                        }

                        signOut();
                        navigate("/sign-in");
                    } catch (e) {
                        // nothing much to do, toast original error message
                        logError(`error ${e} occurred when handling sign out after unauthenticated`);
                        toast.error(error.message)
                    }
                } else {
                    toast.error(error.message)
                }
            }
            break;
        case "GoogleAuthError":
            logError(`Google auth error: ${error.message}`);
            toast.error(error.message);
            break;
        case "Rest":
            logError(`status: ${error.status}, type: ${error.type}, message: ${error.message}`);
            if (error.status === 401 && !isSignInPage) {
                // token is no longer valid: sign out and redirect to sign in
                try {
                    const signOut = async () => {
                        await invoke("sign_out");
                    }

                    signOut();
                    navigate("/sign-in");
                } catch (e) {
                    logError(`error ${e} occurred when handling sign out after unauthorized`);
                    toast.error(error.message)
                }
            } else {
                toast.error(error.message);
            }
            break;
        case "Opener":
            logError(`Opener error: ${error.message}`);
            toast.error(error.message);
            break;
        case "Update":
            logError(`Update error: ${error.message}`);
            toast.error(error.message);
            break;
    }
}

export const send_desktop_notification = async (message: string): Promise<boolean> => {
    const osType = await type();
    switch (osType) {
        case "linux":
            await invoke("send_desktop_notification", {
                title: "upvpn",
                body: message,
            })
            return true;
        case "macos":
            let permissionGranted = await isPermissionGranted();
            info(`permissionGranted: ${permissionGranted}`);
            if (!permissionGranted) {
                const permission = await requestPermission();
                info(`permission: ${permission}`);
                permissionGranted = permission === "granted";
            }
            if (permissionGranted) {
                await invoke("send_desktop_notification", {
                    title: "upvpn",
                    body: message,
                });
                return true;
            }
            break;
        case "windows":
            break;
        default:
            break;
    }
    return false
}

export const defaultLocation = (locations: Location[]): undefined | Location => {
    // any of those the API marks, when it marks some: otherwise the first
    const marked = locations.filter((value) => value.is_default === true);
    if (marked.length > 0) {
        return marked[Math.floor(Math.random() * marked.length)];
    }
    return locations[0];
}

export const isPremiumLocation = (location: Location): boolean => {
    return location.price?.tier === "premium";
}

// the tiers of locations, in the order they are offered to filter by
const LOCATION_TIERS: LocationTier[] = ["free", "standard", "premium"];

export const locationTierName = (tier: LocationTier): string => {
    switch (tier) {
        case "free":
            return "Free";
        case "standard":
            return "Standard";
        case "premium":
            return "Premium";
    }
}

// The tiers there is a location of, so that a filter offers only those.
export const availableTiers = (locations: Location[]): LocationTier[] => {
    return LOCATION_TIERS.filter((tier) => {
        return locations.some((location) => location.price?.tier === tier);
    });
}

// same status, compared by value: the one from an event and the one from a
// poll are different objects
export const isSameVpnStatus = (a: VpnStatus | undefined, b: VpnStatus | undefined): boolean => {
    return JSON.stringify(a) === JSON.stringify(b);
}

export const SESSION_ACTIVE_MESSAGE = "A VPN session is active. End it to select a location.";

export const handleEnterKey = (func: () => void) => {
    const handleEnterKeyInternal = (e: KeyboardEvent<HTMLElement>) => {
        if (e.key == "Enter") {
            func()
        }
    }

    return handleEnterKeyInternal
}

// name of a location as every list shows it: where a city alone does not say
// which one, its state follows
export const locationDisplayName = (location: Location): string => {
    if (location.state_code && (location.country_code === "US" || location.country_code === "CA")) {
        return `${location.city}, ${location.state_code}`;
    }
    return location.city;
}

export const locationMatches = (location: Location, query: string): boolean => {
    const lowerQuery = query.toLowerCase();
    return (
        location.city.toLowerCase().includes(lowerQuery) ||
        location.country.toLowerCase().includes(lowerQuery) ||
        location.country_code.toLowerCase().includes(lowerQuery) ||
        (location.state !== undefined && location.state !== null &&
            location.state.toLowerCase().includes(lowerQuery)) ||
        (location.state_code !== undefined && location.state_code !== null &&
            location.state_code.toLowerCase().includes(lowerQuery))
    );
}
