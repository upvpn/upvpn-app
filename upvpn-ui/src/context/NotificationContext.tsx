import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { UiError, Notification } from "../lib/types";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useLocation, useNavigate } from "react-router-dom";
import { handleError } from "../lib/util";
import { info } from "@tauri-apps/plugin-log";
import VpnStatusContext, {
  VpnStatusContextInterface,
} from "./VpnStatusContext";

// A notification is pushed as an event, once. The daemon keeps it until it is
// acked, so the list is also asked for: one that was pushed while nothing was
// listening is then still shown.
const POLL_MS = 15000;

const PAGES_WITHOUT_NOTIFICATIONS = ["/sign-in", "/daemon-offline"];

export interface NotificationContextInterface {
  notificationLoading: boolean;
  notifications: Notification[];
  getNotifications: () => void;
  ackNotification: (id: string) => void;
}

const NotificationContext = createContext<
  NotificationContextInterface | undefined
>(undefined);

export const NotificationProvider = ({ children }: { children: ReactNode }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notifications, setNotifications] = useState([] as Notification[]);

  const { vpnStatus } = useContext(
    VpnStatusContext
  ) as VpnStatusContextInterface;

  // acked here: not shown again by a list that was asked for before the
  // daemon knew of the ack
  const acked = useRef(new Set<string>());

  const unacked = (list: Notification[]) =>
    list.filter((n) => !acked.current.has(n.id));

  useEffect(() => {
    const subscribe = async () => {
      info("Subscribed to notification events");
      // subscribed once, and the list is read when the event arrives: with
      // the list of the time of subscribing, an event which arrived while
      // re-subscribing after every change of it was lost
      return await listen<Notification>("notification", (event) => {
        setNotifications((current) => {
          if (
            acked.current.has(event.payload.id) ||
            current.some((n) => n.id === event.payload.id)
          ) {
            return current;
          }
          return current.concat([event.payload]);
        });
      });
    };

    const unlisten = subscribe();

    const unsubscribe = async () => {
      info("unsubscribed from notification events");
      (await unlisten)();
    };

    return () => {
      unsubscribe();
    };
  }, []);

  // without the error handling of getNotifications: this runs unasked
  const refresh = useCallback(async () => {
    try {
      const list = unacked(await invoke<Notification[]>("notifications"));
      setNotifications((current) =>
        JSON.stringify(current) === JSON.stringify(list) ? current : list
      );
    } catch (e) {
      // asked again later
    }
  }, []);

  const getNotifications = () => {
    setNotificationLoading(true);
    const fetchNotifications = async () => {
      try {
        const notifications = (await invoke("notifications")) as Notification[];
        setNotifications(unacked(notifications));
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate);
      }
      setNotificationLoading(false);
    };

    fetchNotifications();
  };

  const pollable = !PAGES_WITHOUT_NOTIFICATIONS.includes(pathname);

  // a session that failed is a change of status with a notification
  useEffect(() => {
    if (pollable) {
      refresh();
    }
  }, [pollable, vpnStatus.type, refresh]);

  useEffect(() => {
    if (!pollable) {
      return;
    }

    const onShown = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };

    const interval = setInterval(onShown, POLL_MS);
    window.addEventListener("focus", onShown);
    document.addEventListener("visibilitychange", onShown);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onShown);
      document.removeEventListener("visibilitychange", onShown);
    };
  }, [pollable, refresh]);

  const ackNotification = (id: string) => {
    const ack = async () => {
      acked.current.add(id);
      setNotifications((current) => current.filter((n) => n.id != id));
      try {
        info(`Acking ${id}`);
        await invoke("ack_notification", { id });
      } catch (e) {
        // shown again, with whatever else is not acked
        acked.current.delete(id);
        refresh();
        const error = e as UiError;
        handleError(error, navigate);
      }
    };
    ack();
  };

  return (
    <NotificationContext.Provider
      value={{
        notificationLoading,
        notifications,
        getNotifications,
        ackNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export default NotificationContext;
