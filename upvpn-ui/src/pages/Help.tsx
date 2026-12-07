import React from "react";
import Layout from "../components/Layout";
import Navbar from "../components/Navbar";
import { invoke } from "@tauri-apps/api/core";
import { MdCircle } from "react-icons/md";
import { handleEnterKey } from "../lib/util";
import { type as getOsType } from "@tauri-apps/plugin-os";

function Help() {
  const isLinux = getOsType() === "linux";

  const showOSSLicenses = () => {
    invoke("open_license");
  };

  const showLogFile = () => {
    invoke("open_log_file");
  };

  return (
    <Layout>
      <div className="flex flex-col h-full">
        <Navbar header="Help" />
        <div className="mx-2 flex flex-col gap-4 overflow-y-auto pb-4 flex-1">
          {/* Color indicators */}
          <div>
            <div className="text-xs font-semibold text-base-content/50 uppercase tracking-wider px-4 pb-1">
              What do indicators mean?
            </div>
            <div className="bg-base-100 rounded-box p-4 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <MdCircle className="text-green-600 shrink-0" size="0.75em" />
                <span className="text-sm">Connect quickly to available servers</span>
              </div>
              <div className="flex items-center gap-3">
                <MdCircle className="text-sky-400 shrink-0" size="0.75em" />
                <span className="text-sm">Create and connect to a new server</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="shrink-0 text-xs leading-none">💰</span>
                <span className="text-sm">Premium location, costs higher</span>
              </div>
            </div>
          </div>

          {/* System Tray - Linux only */}
          {isLinux && (
            <div>
              <div className="text-xs font-semibold text-base-content/50 uppercase tracking-wider px-4 pb-1">
                System Tray
              </div>
              <div className="bg-base-100 rounded-box p-4 text-sm leading-relaxed">
                <p>
                  Install the {" "}
                  <a
                    href="https://extensions.gnome.org/extension/615/appindicator-support/"
                    target="_blank"
                    className="link"
                  >
                    AppIndicator
                  </a>{" "}
                   extension on GNOME to use system tray.
                </p>
              </div>
            </div>
          )}

          {/* Dedicated servers */}
          <div>
            <div className="text-xs font-semibold text-base-content/50 uppercase tracking-wider px-4 pb-1">
              Dedicated Servers
            </div>
            <div className="bg-base-100 rounded-box p-4 text-sm leading-relaxed flex flex-col gap-2">
              <p>
                A server only you use, with a static IP address. Connect to it
                with the UpVPN apps or the official WireGuard apps. Yours are
                listed in Servers.
              </p>
              <p>
                If its monthly data runs out, add a data pack. Added data
                carries over until it is used or the subscription ends.
              </p>
            </div>
          </div>

          {/* Pricing calculator */}
          <div>
            <div className="text-xs font-semibold text-base-content/50 uppercase tracking-wider px-4 pb-1">
              Pricing Calculator
            </div>
            <div className="bg-base-100 rounded-box p-4 text-sm leading-relaxed">
              <p>
                <a
                  href="https://upvpn.app/pricing-calculator/"
                  target="_blank"
                  className="link"
                >
                  Estimate cost
                </a>{" "}
                of standard locations on pay as you go, or premium locations
                on any plan.
              </p>
            </div>
          </div>

          {/* FAQ / Support */}
          <div>
            <div className="text-xs font-semibold text-base-content/50 uppercase tracking-wider px-4 pb-1">
              Questions about product or pricing?
            </div>
            <div className="bg-base-100 rounded-box p-4 text-sm leading-relaxed">
              <p>
                Email us at{" "}
                <span className="select-text">support@upvpn.app</span> and
                we'll be happy to assist. You can also visit our{" "}
                <a href="https://upvpn.app/faq/" target="_blank" className="link">
                  FAQ
                </a>{" "}
                page.
              </p>
            </div>
          </div>

          {/* Account deletion */}
          <div className="px-4 text-xs text-base-content/60 leading-relaxed">
            To delete your account, visit the{" "}
            <a
              href="https://upvpn.app/dashboard/account"
              target="_blank"
              className="link"
            >
              account page
            </a>{" "}
            on the dashboard.
          </div>

          {/* Bottom links */}
          <div className="flex-1" />
          <div className="pb-2 px-4 flex flex-row justify-between">
            <span
              className="text-xs text-base-content/50 cursor-pointer hover:text-base-content/80"
              onClick={showLogFile}
              tabIndex={0}
              onKeyDown={handleEnterKey(showLogFile)}
            >
              View logs
            </span>
            <span
              className="text-xs text-base-content/50 cursor-pointer hover:text-base-content/80"
              onClick={showOSSLicenses}
              tabIndex={0}
              onKeyDown={handleEnterKey(showOSSLicenses)}
            >
              Acknowledgements
            </span>
          </div>
        </div>
      </div>
    </Layout>
  );
}

export default Help;
