import React, { useEffect, useRef, useState } from "react";
import { Snackbar, Alert, Button, CircularProgress } from "@mui/material";
import { withRouter } from "./with-router";
import EventBus from "./EventBus";
import { isTokenValid, tokenExpiryMs, tokenIssuedMs } from "./jwt";
import AuthService from "../services/auth.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";

// When to act before the token runs out: renew quietly, or warn an idle user.
const WARN_BEFORE_MS = 2 * 60 * 1000;
// Things that count as "using the app".
const ACTIVITY_EVENTS = ["mousedown", "keydown", "touchstart", "wheel", "scroll"];

const readUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch (e) {
    return null;
  }
};

const NO_WARNING = { open: false, canStay: false, message: "" };

// Watches the signed-in session:
//  - on every page change, an expired token logs out;
//  - 2 minutes before the token expires: if the user has used the app since the token was issued,
//    the login is renewed quietly (POST /api/auth/refresh); if not, a warning offers
//    "Stay logged in". A refused renewal (e.g. the 12-hour cap) leaves the warning up;
//  - a timer logs out exactly when the token expires;
//  - another browser tab logging out logs this tab out too; logging in as someone else there
//    reloads this tab so it never shows one user's data under another user's name. A renewal in
//    another tab restarts this tab's timers with the new token.
// props.logOut(reason): reason is "expired" or "other-tab".
const AuthVerify = (props) => {
  const location = props.router.location;
  const [warning, setWarning] = useState(NO_WARNING);
  const [renewing, setRenewing] = useState(false);
  const [sessionKey, setSessionKey] = useState(0); // bumps on login / renewal, to restart the timers
  const lastActivity = useRef(Date.now());

  // Page change: check the token now.
  useEffect(() => {
    lastActivity.current = Date.now();
    const user = readUser();
    if (user && user.jwt && !isTokenValid(user.jwt)) props.logOut("expired");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  // Track activity (clicks, typing, scrolling) in this tab.
  useEffect(() => {
    const mark = () => { lastActivity.current = Date.now(); };
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }));
    return () => ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, mark, { capture: true }));
  }, []);

  // Restart the timers whenever someone logs in or the login is renewed (in this tab).
  useEffect(() => {
    const onLogin = EventBus.on("login", () => setSessionKey((k) => k + 1));
    return () => EventBus.remove("login", onLogin);
  }, []);

  const renew = () => {
    setRenewing(true);
    return AuthService.refresh()
      .then(() => setWarning(NO_WARNING)) // the "login" event restarts the timers
      .catch((error) => {
        setWarning({
          open: true,
          canStay: false,
          message: `${getFriendlyErrorMessage(error, "Your session could not be extended.")} `
            + "It ends in under 2 minutes: save your work.",
        });
      })
      .finally(() => setRenewing(false));
  };

  // Timers for the current token.
  useEffect(() => {
    setWarning(NO_WARNING);
    const user = readUser();
    const exp = user && user.jwt ? tokenExpiryMs(user.jwt) : null;
    if (!exp) return undefined;
    const issued = tokenIssuedMs(user.jwt) ?? 0;
    const now = Date.now();
    const timers = [];
    // setTimeout can't wait longer than ~24.8 days; tokens that long need no timer.
    const MAX_DELAY = 2147483647;

    const checkpoint = () => {
      if (lastActivity.current > issued) {
        renew(); // in use: extend quietly
      } else {
        setWarning({
          open: true,
          canStay: true,
          message: "You've been inactive. Your session ends in about 2 minutes.",
        });
      }
    };

    if (exp > now) {
      const delay = Math.max(0, exp - WARN_BEFORE_MS - now);
      if (delay < MAX_DELAY) timers.push(setTimeout(checkpoint, delay));
    }
    if (exp - now < MAX_DELAY) {
      timers.push(setTimeout(() => props.logOut("expired"), Math.max(0, exp - now)));
    }
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey]);

  // Other tabs: logout there -> logout here; a different user there -> reload here.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== "user" && e.key !== null) return; // null = storage cleared
      let before = null;
      let after = null;
      try { before = e.oldValue ? JSON.parse(e.oldValue) : null; } catch (err) { before = null; }
      try { after = e.newValue ? JSON.parse(e.newValue) : null; } catch (err) { after = null; }
      if (!after) {
        props.logOut("other-tab");
      } else if (!before || before.username !== after.username) {
        window.location.reload();
      } else {
        setSessionKey((k) => k + 1); // same user, new token (renewed there): restart the timers
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Snackbar open={warning.open} anchorOrigin={{ vertical: "top", horizontal: "center" }}>
      <Alert
        severity="warning"
        onClose={() => setWarning(NO_WARNING)}
        sx={{ width: "100%", alignItems: "center" }}
        action={warning.canStay ? (
          <Button color="inherit" size="small" variant="outlined" onClick={renew} disabled={renewing}
            startIcon={renewing ? <CircularProgress size={14} color="inherit" /> : null}>
            Stay logged in
          </Button>
        ) : undefined}
      >
        {warning.message}
      </Alert>
    </Snackbar>
  );
};

export default withRouter(AuthVerify);
