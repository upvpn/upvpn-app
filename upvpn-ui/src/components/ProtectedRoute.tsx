import useAuthStatus from "../hooks/useAuthStatus";
import { Navigate, Outlet } from "react-router-dom";
import Spinner from "./ui/Spinner";
import Welcome from "./Welcome";

function ProtectedRoute() {
  const [checkingAuthStatus, daemonOffline, signedIn] = useAuthStatus();

  if (daemonOffline) {
    return <Navigate to="/daemon-offline" />;
  }

  if (signedIn) {
    return <Outlet />;
  }

  if (checkingAuthStatus) {
    return (
      <Welcome>
        <div className="flex flex-col items-center gap-4 text-fg-2">
          <Spinner size={28} />
          <p className="text-sm">Starting…</p>
        </div>
      </Welcome>
    );
  } else {
    return <Navigate to="/sign-in" />;
  }
}

export default ProtectedRoute;
