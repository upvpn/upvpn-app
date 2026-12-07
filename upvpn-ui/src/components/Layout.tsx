import React, { useEffect } from "react";
import {
  MdOutlineAccountCircle,
  MdOutlineDns,
  MdOutlineHome,
  MdOutlineLocationOn,
} from "react-icons/md";
import { useNavigate } from "react-router-dom";

type Props = {
  activeHome?: boolean;
  activeLocation?: boolean;
  activeServers?: boolean;
  activeSettings?: boolean;
  children?: React.ReactNode;
};

type TabProps = {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
};

const Tab = ({ label, active, onClick, children }: TabProps) => {
  return (
    <button
      className={`flex flex-col items-center justify-center gap-0.5 h-full flex-1 border-t-2 ${
        active
          ? "text-info border-current bg-base-100"
          : "text-base-content/60 border-transparent hover:text-info"
      }`}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      {children}
      <span className="text-[0.65rem] font-semibold leading-none">{label}</span>
    </button>
  );
};

function Layout(props: Props) {
  const navigate = useNavigate();

  useEffect(() => {
    if (import.meta.env.PROD) {
      document.addEventListener("contextmenu", (event) =>
        event.preventDefault()
      );
    }
  }, []);

  // same tabs, in the same order, as the Android and Apple apps
  return (
    <div className="flex flex-col h-screen">
      <div className="flex-1 min-h-0 overflow-y-auto scroll-smooth">
        {props.children}
      </div>
      <div className="flex flex-row justify-around items-center w-full h-16 bg-base-200 flex-shrink-0">
        <Tab label="Home" active={props.activeHome} onClick={() => navigate("/")}>
          <MdOutlineHome size="1.5em" />
        </Tab>
        <Tab
          label="Locations"
          active={props.activeLocation}
          onClick={() => navigate("/locations")}
        >
          <MdOutlineLocationOn size="1.5em" />
        </Tab>
        <Tab
          label="Servers"
          active={props.activeServers}
          onClick={() => navigate("/servers")}
        >
          <MdOutlineDns size="1.5em" />
        </Tab>
        <Tab
          label="Account"
          active={props.activeSettings}
          onClick={() => navigate("/settings")}
        >
          <MdOutlineAccountCircle size="1.5em" />
        </Tab>
      </div>
    </div>
  );
}

export default Layout;
