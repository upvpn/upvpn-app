import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CENTER_MIN_WIDTH,
  CENTER_WIDTH,
  PANE_WIDTH,
  changeWindowWidth,
  setWindowWidth,
} from "../lib/window";

// what the sidebar lists
export type SidebarTab = "locations" | "servers";

type Pane = "sidebar" | "account";

export interface LayoutContextInterface {
  // the sidebar, at the start of the window: locations and dedicated servers
  sidebarOpen: boolean;
  // true when the window is too narrow for the pane beside Home: it is then
  // drawn over Home, and closed by a click outside of it
  sidebarOverlay: boolean;
  sidebarTab: SidebarTab;
  // the account pane, at the end of the window
  accountOpen: boolean;
  accountOverlay: boolean;
  // changes when the search field of the sidebar is asked to take focus
  searchFocusRequest: number;
  toggleSidebar: () => void;
  toggleAccount: () => void;
  setSidebarTab: (tab: SidebarTab) => void;
  // opens the sidebar on a tab, to pick from it
  showSidebar: (tab?: SidebarTab, focusSearch?: boolean) => void;
  // closes the panes which are drawn over Home
  closeOverlays: () => void;
}

const LayoutContext = createContext<LayoutContextInterface | undefined>(
  undefined
);

const SIDEBAR_KEY = "upvpn.sidebar";

const storedSidebarOpen = (): boolean => {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) !== "closed";
  } catch (e) {
    return true;
  }
};

const storeSidebarOpen = (open: boolean) => {
  try {
    window.localStorage.setItem(SIDEBAR_KEY, open ? "open" : "closed");
  } catch (e) {
    // open at the next start
  }
};

const useWindowInnerWidth = (): number => {
  const [width, setWidth] = useState(window.innerWidth);

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return width;
};

// The panes of the window. Opening a pane widens the window by the pane, and
// closing it narrows the window back: Home keeps its width, as when a sidebar
// or an inspector is toggled in a small window on macOS. Where the window
// cannot be sized (maximized, tiled by the window manager) the panes share the
// width there is, and a pane there is no room for is drawn over Home.
export const LayoutProvider = ({ children }: { children: ReactNode }) => {
  const [sidebarOpen, setSidebarOpen] = useState(storedSidebarOpen);
  const [accountOpen, setAccountOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("locations");
  const [searchFocusRequest, setSearchFocusRequest] = useState(0);
  const width = useWindowInnerWidth();

  // one pane at a time is opened or closed: the window is sized in between
  const busy = useRef(false);
  const lastOpened = useRef<Pane>("sidebar");

  const sidebarDocked = sidebarOpen && width >= CENTER_MIN_WIDTH + PANE_WIDTH;
  const accountDocked =
    accountOpen &&
    width >= CENTER_MIN_WIDTH + PANE_WIDTH + (sidebarDocked ? PANE_WIDTH : 0);
  const sidebarOverlay = sidebarOpen && !sidebarDocked;
  const accountOverlay = accountOpen && !accountDocked;

  // read by callbacks which outlive a render
  const state = useRef({ sidebarOpen, accountOpen, sidebarDocked, accountDocked });
  state.current = { sidebarOpen, accountOpen, sidebarDocked, accountDocked };

  const setPane = useCallback(async (pane: Pane, open: boolean) => {
    if (busy.current) {
      return;
    }
    const isOpen =
      pane === "sidebar" ? state.current.sidebarOpen : state.current.accountOpen;
    if (isOpen === open) {
      return;
    }
    const setOpen = pane === "sidebar" ? setSidebarOpen : setAccountOpen;

    busy.current = true;
    try {
      if (open) {
        // room is made first: the pane is not seen over Home on its way in
        await changeWindowWidth(PANE_WIDTH);
        lastOpened.current = pane;
        setOpen(true);
      } else {
        const docked =
          pane === "sidebar"
            ? state.current.sidebarDocked
            : state.current.accountDocked;
        setOpen(false);
        // a pane drawn over Home took no room
        if (docked) {
          await changeWindowWidth(-PANE_WIDTH);
        }
      }
      if (pane === "sidebar") {
        storeSidebarOpen(open);
      }
    } finally {
      busy.current = false;
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setPane("sidebar", !state.current.sidebarOpen);
  }, [setPane]);

  const toggleAccount = useCallback(() => {
    setPane("account", !state.current.accountOpen);
  }, [setPane]);

  const showSidebar = useCallback(
    (tab?: SidebarTab, focusSearch: boolean = false) => {
      if (tab !== undefined) {
        setSidebarTab(tab);
      }
      if (focusSearch) {
        setSearchFocusRequest((request) => request + 1);
      }
      setPane("sidebar", true);
    },
    [setPane]
  );

  const closeOverlays = useCallback(() => {
    if (state.current.sidebarOpen && !state.current.sidebarDocked) {
      setSidebarOpen(false);
      storeSidebarOpen(false);
    }
    if (state.current.accountOpen && !state.current.accountDocked) {
      setAccountOpen(false);
    }
  }, []);

  // over Home there is room for one pane: the one opened last
  useEffect(() => {
    if (sidebarOverlay && accountOverlay) {
      if (lastOpened.current === "sidebar") {
        setAccountOpen(false);
      } else {
        setSidebarOpen(false);
        storeSidebarOpen(false);
      }
    }
  }, [sidebarOverlay, accountOverlay]);

  // The window opens as wide as Home and the sidebar. Without the sidebar, as
  // it was left, it is as wide as Home. The account pane does not outlive what
  // shows it (sign out), and gives its width back.
  useEffect(() => {
    if (!state.current.sidebarOpen) {
      setWindowWidth(CENTER_WIDTH);
    }
    return () => {
      if (state.current.accountDocked) {
        changeWindowWidth(-PANE_WIDTH);
      }
    };
  }, []);

  return (
    <LayoutContext.Provider
      value={{
        sidebarOpen,
        sidebarOverlay,
        sidebarTab,
        accountOpen,
        accountOverlay,
        searchFocusRequest,
        toggleSidebar,
        toggleAccount,
        setSidebarTab,
        showSidebar,
        closeOverlays,
      }}
    >
      {children}
    </LayoutContext.Provider>
  );
};

export const useLayout = (): LayoutContextInterface => {
  return useContext(LayoutContext) as LayoutContextInterface;
};

export default LayoutContext;
