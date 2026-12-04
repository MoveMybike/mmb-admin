import React, { useEffect, useState } from "react";
import { Snackbar, Alert } from "@mui/material";
import { withRouter } from "./with-router";
import EventBus from "./EventBus";
import { isTokenValid, tokenExpiryMs } from "./jwt";

const WARN_BEFORE_MS = 2 * 60 * 1000;

const readUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch (e) {
    return null;
  }
};

// Watches the signed-in session:
//  - on every page change, an expired token logs out;
//  - a timer logs out exactly when the token expires, with a warning 2 minutes before;
//  - another browser tab logging out logs this tab out too; logging in as someone else there
//    reloads this tab so it never shows one user's data under another user's name.
// props.logOut(reason): reason is "expired" or "other-tab".
const AuthVerify = (props) => {
  const location = props.router.location;
  const [warning, setWarning] = useState(false);
  const [sessionKey, setSessionKey] = useState(0); // bumps on login, to restart the timers

  // Page change: check the token now.
  useEffect(() => {
    const user = readUser();
    if (user && user.jwt && !isTokenValid(user.jwt)) props.logOut("expired");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);

  // Restart the timers whenever someone logs in (in this tab).
  useEffect(() => {
    const onLogin = EventBus.on("login", () => setSessionKey((k) => k + 1));
    return () => EventBus.remove("login", onLogin);
  }, []);

  // Expiry timers for the current token.
  useEffect(() => {
    setWarning(false);
    const user = readUser();
    const exp = user && user.jwt ? tokenExpiryMs(user.jwt) : null;
    if (!exp) return undefined;
    const now = Date.now();
    const timers = [];
    // setTimeout can't wait longer than ~24.8 days; tokens that long need no timer.
    const MAX_DELAY = 2147483647;
    if (exp - WARN_BEFORE_MS > now && exp - WARN_BEFORE_MS - now < MAX_DELAY) {
      timers.push(setTimeout(() => setWarning(true), exp - WARN_BEFORE_MS - now));
    } else if (exp > now) {
      setWarning(true); // less than 2 minutes left already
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
        setSessionKey((k) => k + 1); // same user, new token: restart the timers
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Snackbar open={warning} anchorOrigin={{ vertical: "top", horizontal: "center" }}>
      <Alert severity="warning" onClose={() => setWarning(false)} sx={{ width: "100%" }}>
        Your session ends in about 2 minutes. Save your work: you will need to log in again.
      </Alert>
    </Snackbar>
  );
};

export default withRouter(AuthVerify);
