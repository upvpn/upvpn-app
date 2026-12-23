import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import SignIn from "./pages/SignIn";
import DaemonOffline from "./pages/DaemonOffline";
import { Toaster } from "react-hot-toast";
import ProtectedRoute from "./components/ProtectedRoute";
import Shell from "./components/Shell";
import WindowControls from "./components/WindowControls";
import { LocationProvider } from "./context/LocationContext";
import { VpnStatusProvider } from "./context/VpnStatusContext";
import { DedicatedServerProvider } from "./context/DedicatedServerContext";
import Help from "./pages/Help";
import Plan from "./pages/Plan";
import Settings from "./pages/Settings";
import DedicatedCatalog from "./pages/DedicatedCatalog";
import Refer from "./pages/Refer";
import { NotificationProvider } from "./context/NotificationContext";
import { AccountProvider } from "./context/AccountContext";
import { UpdateProvider } from "./context/UpdateContext";
import NotificationDialog from "./components/NotificationDialog";

function App() {
  return (
    <HashRouter>
      <LocationProvider>
        <VpnStatusProvider>
          <DedicatedServerProvider>
            <NotificationProvider>
              <AccountProvider>
                <UpdateProvider>
                  <Routes>
                    <Route element={<ProtectedRoute />}>
                      {/* Home with its panes is at every path here: the others
                        show a sheet over it */}
                      <Route element={<Shell />}>
                        <Route path="/" element={null} />
                        <Route path="/settings" element={<Settings />} />
                        <Route path="/help" element={<Help />} />
                        <Route path="/plan" element={<Plan />} />
                        <Route
                          path="/dedicated-servers"
                          element={<DedicatedCatalog />}
                        />
                        <Route path="/refer" element={<Refer />} />
                      </Route>
                    </Route>
                    <Route path="/daemon-offline" element={<DaemonOffline />} />
                    <Route path="/sign-in" element={<SignIn />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                  <NotificationDialog />
                </UpdateProvider>
              </AccountProvider>
            </NotificationProvider>
          </DedicatedServerProvider>
        </VpnStatusProvider>
      </LocationProvider>
      <WindowControls />
      <Toaster
        position="top-center"
        containerStyle={{ top: 56 }}
        toastOptions={{
          style: {
            maxWidth: 360,
            padding: "8px 12px",
            borderRadius: 10,
            background: "var(--toast)",
            color: "var(--toast-text)",
            fontSize: 13,
            lineHeight: "18px",
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.22)",
          },
        }}
      />
    </HashRouter>
  );
}

export default App;
