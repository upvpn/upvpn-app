import { Location, VpnStatus } from "../lib/types";
import { isSameVpnStatus } from "../lib/util";

export interface VpnStatusState {
  loading: boolean;
  // false until the daemon has told the status, or the user has changed it:
  // the status is then the one assumed at launch, which a session may belie
  known: boolean;
  vpnStatus: VpnStatus;
}

export enum VpnStatusActionKind {
  Connect = "CONNECT",
  Disconnect = "DISCONNECT",
  // status as the daemon reports it: from an event, the response to a
  // command, or a poll
  VpnStatus = "VPN_STATUS",
}

export type VpnStatusAction =
  | { type: VpnStatusActionKind.Connect; payload: Location }
  | { type: VpnStatusActionKind.Disconnect; payload: Location }
  | { type: VpnStatusActionKind.VpnStatus; payload: VpnStatus };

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
      };
    case VpnStatusActionKind.Disconnect:
      return {
        loading: true,
        known: true,
        vpnStatus: { type: "Disconnecting", payload: action.payload },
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
      };
    default:
      return state;
  }
};

export default VpnStatusReducer;
