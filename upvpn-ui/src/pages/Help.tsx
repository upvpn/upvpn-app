import { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import Sheet from "../components/ui/Sheet";
import { platform } from "../lib/platform";

type SectionProps = {
  title: string;
  children: ReactNode;
};

const Section = ({ title, children }: SectionProps) => (
  <section>
    <h3 className="section-title">{title}</h3>
    <div className="flex flex-col gap-2 rounded-group bg-group p-3 text-sm">
      {children}
    </div>
  </section>
);

// what the UI means, and where to ask: opens as a sheet
function Help() {
  const navigate = useNavigate();
  const isLinux = platform === "linux";

  const showOSSLicenses = () => {
    invoke("open_license");
  };

  const showLogFile = () => {
    invoke("open_log_file");
  };

  return (
    <Sheet title="Help" width={480} onClose={() => navigate("/")}>
      <div className="flex flex-col gap-5 pt-1">
        {/* Color indicators */}
        <Section title="What do indicators mean?">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-warm" />
            <span>Connect quickly to available servers</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-cold" />
            <span>Create and connect to a new server</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-2.5 shrink-0 text-center text-xs leading-none">
              💰
            </span>
            <span>Premium location, costs higher</span>
          </div>
        </Section>

        {/* System Tray - Linux only */}
        {isLinux && (
          <Section title="System Tray">
            <p>
              Install the{" "}
              <a
                href="https://extensions.gnome.org/extension/615/appindicator-support/"
                target="_blank"
                className="link"
              >
                AppIndicator
              </a>{" "}
              extension on GNOME to use system tray.
            </p>
          </Section>
        )}

        {/* Dedicated servers */}
        <Section title="Dedicated Servers">
          <p>
            A server only you use, with a static IP address. Connect to it with
            the UpVPN apps or the official WireGuard apps. Yours are listed in
            Servers.
          </p>
          <p>
            If its monthly data runs out, add a data pack. Added data carries
            over until it is used or the subscription ends.
          </p>
        </Section>

        {/* Pricing calculator */}
        <Section title="Pricing Calculator">
          <p>
            <a
              href="https://upvpn.app/pricing-calculator/"
              target="_blank"
              className="link"
            >
              Estimate cost
            </a>{" "}
            of standard locations on pay as you go, or premium locations on any
            plan.
          </p>
        </Section>

        {/* FAQ / Support */}
        <Section title="Questions about product or pricing?">
          <p>
            Email us at <span className="selectable">support@upvpn.app</span>{" "}
            and we'll be happy to assist. You can also visit our{" "}
            <a href="https://upvpn.app/faq/" target="_blank" className="link">
              FAQ
            </a>{" "}
            page.
          </p>
        </Section>

        {/* Account deletion */}
        <p className="px-3 text-xs text-fg-2">
          To delete your account, visit the{" "}
          <a
            href="https://upvpn.app/dashboard/account"
            target="_blank"
            className="link"
          >
            account page
          </a>{" "}
          on the dashboard.
        </p>

        <div className="flex justify-between px-3 text-xs">
          <button type="button" className="link" onClick={showLogFile}>
            View logs
          </button>
          <button type="button" className="link" onClick={showOSSLicenses}>
            Acknowledgements
          </button>
        </div>
      </div>
    </Sheet>
  );
}

export default Help;
