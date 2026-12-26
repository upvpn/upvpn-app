import { Location, VpnStatus } from "../lib/types";
import { isSameVpnStatus, sessionBeingSetUp } from "../lib/util";

export interface VpnStatusState {
  loading: boolean;
  // false until the daemon has told the status, or the user has changed it:
  // the status is then the one assumed at launch, which a session may belie
  known: boolean;
  vpnStatus: VpnStatus;
  // When the session which is being set up was asked for, or was first seen
  // here when it was asked for elsewhere: performance.now(). undefined when
  // no session is being set up.
  requestedAt: number | undefined;
}

export enum VpnStatusActionKind {
  Connect = "CONNECT",
  Disconnect = "DISCONNECT",
  // status as the daemon reports it: from an event, the response to a
  // command, or a poll
  VpnStatus = "VPN_STATUS",
}

// at: performance.now() of when the action was made. The reducer does not
// read the clock itself: it gives the same state for the same action.
export type VpnStatusAction =
  | { type: VpnStatusActionKind.Connect; payload: Location; at: number }
  | { type: VpnStatusActionKind.Disconnect; payload: Location }
  | { type: VpnStatusActionKind.VpnStatus; payload: VpnStatus; at: number };

// The steps of one session keep the time it was asked for. A session to
// another location is another session.
const requestedAtOf = (
  state: VpnStatusState,
  next: VpnStatus,
  at: number
): number | undefined => {
  const location = sessionBeingSetUp(next);
  if (location === undefined) {
    return undefined;
  }
  const same =
    state.requestedAt !== undefined &&
    sessionBeingSetUp(state.vpnStatus)?.code === location.code;
  return same ? state.requestedAt : at;
};

const VpnStatusReducer = (
  state: VpnStatusState,
  action: VpnStatusAction
): VpnStatusState => {
  switch (action.type) {
    case VpnStatusActionKind.Connect:
      // shown at once, before the daemon answers. It is "Accepted" only when
      // the backend has accepted the request, which the daemon reports.
      return {
        loading: true,
        known: true,
        vpnStatus: { type: "Requesting", payload: action.payload },
        requestedAt: action.at,
      };
    case VpnStatusActionKind.Disconnect:
      return {
        loading: true,
        known: true,
        vpnStatus: { type: "Disconnecting", payload: action.payload },
        requestedAt: undefined,
      };
    case VpnStatusActionKind.VpnStatus:
      // same state object when nothing changed: a poll which finds what is
      // already known renders nothing
      if (
        state.known &&
        !state.loading &&
        isSameVpnStatus(state.vpnStatus, action.payload)
      ) {
        return state;
      }
      return {
        loading: false,
        known: true,
        vpnStatus: isSameVpnStatus(state.vpnStatus, action.payload)
          ? state.vpnStatus
          : action.payload,
        requestedAt: requestedAtOf(state, action.payload, action.at),
      };
    default:
      return state;
  }
};

export default VpnStatusReducer;
