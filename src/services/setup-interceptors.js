import axios from "axios";
import EventBus from "../common/EventBus";

export const SERVICE_UNAVAILABLE_MESSAGE =
  "Service is unavailable. Please check your connection and try again.";

// True when the request never reached the server (offline, DNS failure,
// CORS block, connection refused, timeout) or the server returned 5xx.
export const isServiceUnavailable = (error) => {
  if (!error) return false;
  if (error.code === "ERR_NETWORK" || error.message === "Network Error") return true;
  if (error.code === "ECONNABORTED") return true; // timeout
  if (!error.response) return true;
  return error.response.status >= 500;
};

// Converts any axios/JS error into a message safe to show the user.
export const getFriendlyErrorMessage = (error, fallback = "Something went wrong. Please try again.") => {
  if (isServiceUnavailable(error)) return SERVICE_UNAVAILABLE_MESSAGE;
  return (
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    fallback
  );
};

// Attaches a global response interceptor so that:
//  - an expired / invalid session (HTTP 401) logs the user out
//  - a forbidden action (HTTP 403, e.g. "belongs to another city") only shows its
//    message; the session is still valid, so the user stays logged in
//  - a network / server-down error is normalised to a friendly message
const setupInterceptors = () => {
  axios.interceptors.response.use(
    (response) => response,
    (error) => {
      const status = error.response?.status;

      // Session expired or token rejected -> force logout. Not for the login request or the
      // change-password request: there a 401 just means a wrong (current) password. Not for a
      // refused session renewal either: the current token may still have minutes left, and the
      // session watcher logs out when it actually expires.
      const url = String(error.config?.url || "");
      const isPasswordCheck = url.endsWith("/api/auth/signin") || url.endsWith("/changePassword");
      const isRefresh = url.endsWith("/api/auth/refresh");
      if (status === 401 && !isPasswordCheck && !isRefresh) {
        EventBus.dispatch("logout", { reason: "expired" });
      }

      if (isServiceUnavailable(error)) {
        error.friendlyMessage = SERVICE_UNAVAILABLE_MESSAGE;
      }

      return Promise.reject(error);
    }
  );
};

export default setupInterceptors;
