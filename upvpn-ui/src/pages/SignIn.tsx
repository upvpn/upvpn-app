import React, { useContext, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useNavigate } from "react-router-dom";
import Spinner from "../components/ui/Spinner";
import { info } from "@tauri-apps/plugin-log";
import { handleError } from "../lib/util";
import { UiError } from "../lib/types";
import useAuthStatus from "../hooks/useAuthStatus";
import Welcome from "../components/Welcome";
import AccountContext, {
  AccountContextInterface,
} from "../context/AccountContext";
import DedicatedServerContext, {
  DedicatedServerContextInterface,
} from "../context/DedicatedServerContext";
import LocationContext, {
  LocationContextInterface,
} from "../context/LocationContext";
import { isDedicatedLocation } from "../lib/dedicated";

// How often the daemon is asked whether the account was signed in from elsewhere
const SIGNED_IN_POLL_MS = 2000;

const GoogleLogo = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    className="h-[18px] w-[18px]"
    aria-hidden="true"
  >
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

const SignIn = () => {
  const navigate = useNavigate();
  const [checkingAuthStatus, daemonOffline, signedIn] = useAuthStatus();

  const [checking, setChecking] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [googleSignInChecking, setGoogleSignInChecking] = useState(false);

  const { clearAccount } = useContext(AccountContext) as AccountContextInterface;
  const { clearServers } = useContext(
    DedicatedServerContext
  ) as DedicatedServerContextInterface;
  const { selected, setLocation } = useContext(
    LocationContext
  ) as LocationContextInterface;

  // Every way out of an account ends here: signing out, and being signed out
  // when the server refuses the token. What the app kept of that account is
  // dropped, so that the next one to sign in does not see it.
  useEffect(() => {
    clearAccount();
    clearServers();
    if (selected !== undefined && isDedicatedLocation(selected)) {
      setLocation(undefined);
    }
  }, []);

  useEffect(() => {
    if (signedIn) {
      navigate("/");
    }
  }, [signedIn]);

  const busy = checking || googleSignInChecking;

  // The account can be signed in from elsewhere while this page is shown: by
  // `upvpn sign-in` of the cli. The daemon sends no event for it, so it is
  // asked. Not while signing in from here: the answer to that is awaited, and
  // an older answer of the daemon must not stop the events it starts.
  useEffect(() => {
    if (busy) {
      return;
    }

    let stale = false;

    const check = async () => {
      if (document.visibilityState !== "visible") {
        // a hidden window is brought up to date when it is shown
        return;
      }
      try {
        const isSignedIn = (await invoke("is_signed_in")) as boolean;
        if (isSignedIn && !stale) {
          info("signed in from outside the app");
          navigate("/");
        }
      } catch (e) {
        // the daemon is not answering: it is asked again
      }
    };

    const interval = setInterval(check, SIGNED_IN_POLL_MS);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);

    return () => {
      stale = true;
      clearInterval(interval);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [busy]);

  const onSubmit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    const signIn = async () => {
      setChecking(true);
      try {
        info("signing in ...");
        const success = await invoke("sign_in", {
          email,
          password,
        });
        navigate("/");
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate, true);
      }
      setChecking(false);
    };

    signIn();
  };

  const onGoogleSignIn = () => {
    const googleSignIn = async () => {
      setGoogleSignInChecking(true);
      try {
        info("signing in with Google ...");
        await invoke("google_sign_in");
        navigate("/");
      } catch (e) {
        const error = e as UiError;
        handleError(error, navigate, true);
      }
      setGoogleSignInChecking(false);
    };

    googleSignIn();
  };

  const onCancelGoogleSignIn = () => {
    const cancelGoogleSignIn = async () => {
      try {
        await invoke("cancel_google_sign_in");
      } catch (e) {
        // ignore cancel errors
      }
    };

    cancelGoogleSignIn();
  };

  return (
    <Welcome>
      <h2 className="text-xl font-semibold">Sign in</h2>
      <p className="mt-1 text-fg-2">Use your UpVPN account to continue.</p>

      <form onSubmit={onSubmit} className="mt-6 flex w-full flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-sm font-medium">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoCorrect="off"
            autoCapitalize="none"
            autoComplete="email"
            spellCheck={false}
            onChange={(e) => setEmail(e.target.value)}
            className="input"
            disabled={busy}
            required
            autoFocus={true}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="current-password" className="text-sm font-medium">
            Password
          </label>
          <input
            id="current-password"
            name="password"
            type="password"
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
            className="input"
            disabled={busy}
            required
          />
        </div>

        <button className="btn btn-primary btn-lg mt-2 w-full" disabled={busy}>
          {checking ? <Spinner size={18} /> : <>Sign In</>}
        </button>

        <div className="flex items-center gap-3 text-xs text-fg-3">
          <div className="h-px flex-1 bg-line" />
          or
          <div className="h-px flex-1 bg-line" />
        </div>

        {googleSignInChecking ? (
          <button
            className="btn btn-lg w-full"
            type="button"
            onClick={onCancelGoogleSignIn}
          >
            <Spinner size={16} className="text-fg-2" />
            <span>Waiting for Google…</span>
            <span className="text-danger">Cancel</span>
          </button>
        ) : (
          <button
            className="btn btn-lg w-full"
            type="button"
            onClick={onGoogleSignIn}
            disabled={checking}
          >
            <GoogleLogo />
            Continue with Google
          </button>
        )}
      </form>

      {/* The links are after the form, so that Tab goes from the email to the
          password and to the button without a link in between. */}
      <div className="mt-8 flex flex-col items-center gap-1.5 text-sm text-fg-2">
        <p>
          Forgot your password?{" "}
          <a
            href={`${import.meta.env.UPVPN_URL}/forgot-password`}
            target="_blank"
            className="link"
          >
            Reset it
          </a>
        </p>
        <p>
          Need an account?{" "}
          <a
            href={`${import.meta.env.UPVPN_URL}/sign-up`}
            target="_blank"
            className="link"
          >
            Sign up
          </a>
        </p>
      </div>
    </Welcome>
  );
};

export default SignIn;
