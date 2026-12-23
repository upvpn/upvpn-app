import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import Sheet from "../components/ui/Sheet";
import Segmented from "../components/ui/Segmented";
import { EndpointIpVersion, Settings as VpnSettings, UiError } from "../lib/types";
import { handleError } from "../lib/util";

const ENDPOINT_IP_VERSIONS: { value: EndpointIpVersion; label: string }[] = [
  { value: "ipv4", label: "IPv4" },
  { value: "ipv6", label: "IPv6" },
];

// settings of the VPN, kept by the daemon: opens as a sheet
function Settings() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<VpnSettings>();

  useEffect(() => {
    invoke<VpnSettings>("get_settings")
      .then(setSettings)
      .catch((e) => handleError(e as UiError, navigate));
  }, []);

  const onEndpointIpVersion = async (endpointIpVersion: EndpointIpVersion) => {
    try {
      // what the daemon has after the change is what is shown
      const updated = await invoke<VpnSettings>("update_settings", {
        update: { endpointIpVersion },
      });
      setSettings(updated);
    } catch (e) {
      handleError(e as UiError, navigate);
    }
  };

  return (
    <Sheet title="VPN Settings" width={480} onClose={() => navigate("/")}>
      <div className="flex flex-col gap-5 pt-1">
        <section>
          <h3 className="section-title">Server connection</h3>
          <div className="flex flex-col gap-3 rounded-group bg-group p-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span>Connect to server over</span>
              {settings && (
                <Segmented
                  label="Connect to server over"
                  options={ENDPOINT_IP_VERSIONS}
                  value={settings.endpointIpVersion}
                  onChange={onEndpointIpVersion}
                />
              )}
            </div>
            <p className="text-fg-2">
              How the app reaches the VPN server. IPv4 works on nearly every
              network. Choose IPv6 for a network where IPv4 is absent or poor.
              A server without IPv6 is reached over IPv4. Applies to the next
              connection.
            </p>
          </div>
        </section>
      </div>
    </Sheet>
  );
}

export default Settings;
