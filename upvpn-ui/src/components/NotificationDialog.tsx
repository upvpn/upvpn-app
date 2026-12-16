import { useContext } from "react";
import { DateTime } from "luxon";
import { invoke } from "@tauri-apps/api/core";
import { useLocation, useNavigate } from "react-router-dom";
import NotificationContext, {
  NotificationContextInterface,
} from "../context/NotificationContext";
import AccountContext, {
  AccountContextInterface,
} from "../context/AccountContext";
import AlertDialog from "./ui/AlertDialog";

// Shows one dialog at a time for daemon notifications.
// On OK the notification is acked, and for insufficient balance
// user is taken to the plan.
const NotificationDialog = () => {
  const { notifications, ackNotification } = useContext(
    NotificationContext
  ) as NotificationContextInterface;
  const { clearAccount } = useContext(
    AccountContext
  ) as AccountContextInterface;
  const navigate = useNavigate();
  const location = useLocation();

  if (location.pathname === "/sign-in" || location.pathname === "/daemon-offline") {
    return null;
  }

  if (notifications.length === 0) {
    return null;
  }

  const notification = notifications[0];

  const onOk = () => {
    ackNotification(notification.id);

    const message = notification.message.toLowerCase();

    if (message.includes("insufficient balance")) {
      navigate("/plan");
      return;
    }

    // device token is no longer valid: sign out to clear daemon
    // state and let user sign in again
    if (message.includes("unauthenticated")) {
      const signOut = async () => {
        try {
          await invoke("sign_out");
        } catch (e) {}
        clearAccount();
        navigate("/sign-in");
      };
      signOut();
    }
  };

  return (
    <AlertDialog
      // a dialog of its own for each notification: the next one is focused too
      key={notification.id}
      title="Oh No"
      actions={
        <button className="btn btn-primary min-w-[72px]" onClick={onOk}>
          OK
        </button>
      }
    >
      <p className="selectable max-h-32 overflow-y-auto text-fg">
        {notification.message}
      </p>
      <p className="mt-2 text-xs">
        {DateTime.fromISO(notification.timestamp).toLocaleString(
          DateTime.DATETIME_MED
        )}
      </p>
    </AlertDialog>
  );
};

export default NotificationDialog;
