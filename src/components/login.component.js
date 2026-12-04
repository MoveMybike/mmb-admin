import React, { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import AuthService from "../services/auth.service";
import { isServiceUnavailable, SERVICE_UNAVAILABLE_MESSAGE } from "../services/setup-interceptors";
import { safeNextPath } from "../common/RequireAuth";
import logo from "../logo.png";

// Plain-language message for a failed login.
const loginErrorMessage = (error) => {
  if (isServiceUnavailable(error)) return SERVICE_UNAVAILABLE_MESSAGE;
  const status = error?.response?.status;
  if (status === 401 || status === 400) return "Incorrect username or password.";
  if (status === 403) return "This account is not allowed to sign in. Contact an Admin.";
  if (status === 423 || status === 429) {
    return error?.response?.data?.message || "Too many attempts. Please wait a few minutes and try again.";
  }
  return error?.response?.data?.message || "Could not sign in. Please try again.";
};

export default function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const next = safeNextPath(params.get("next") || location.state?.from || "/");
  const expired = params.get("expired") === "1";
  const fromOtherTab = params.get("reason") === "other-tab";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [touched, setTouched] = useState(false);

  // Already signed in: no login form, go on.
  if (AuthService.getValidUser()) {
    return <Navigate to={next} replace />;
  }

  const trackCapsLock = (e) => {
    if (typeof e.getModifierState === "function") setCapsLock(e.getModifierState("CapsLock"));
  };

  const handleLogin = (e) => {
    e.preventDefault();
    setTouched(true);
    setMessage("");
    if (!username.trim() || !password) return;
    setLoading(true);
    AuthService.login(username.trim(), password).then(
      () => {
        // The whole app reads the new login (services read the token at call time, the navbar
        // listens for the login event), so no page reload is needed.
        navigate(next, { replace: true });
      },
      (error) => {
        setLoading(false);
        setPassword("");
        setMessage(loginErrorMessage(error));
      }
    );
  };

  const fieldError = (value) => touched && !String(value).trim();

  return (
    <div className="col-md-12">
      <div className="card card-container">
        {/* The logo has white lettering (made for the red navbar), so it sits on the same red here. */}
        <div className="login-logo-band">
          <img src={logo} alt="Move My Bike" />
        </div>
        <h5 className="text-center mb-3">Admin sign in</h5>

        {expired && (
          <div className="alert alert-warning py-2" role="status">
            Your session expired. Please log in again.
          </div>
        )}
        {fromOtherTab && !expired && (
          <div className="alert alert-info py-2" role="status">
            You were logged out in another tab.
          </div>
        )}

        <form onSubmit={handleLogin} noValidate>
          <div className="form-group mb-3">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              type="text"
              className={`form-control${fieldError(username) ? " is-invalid" : ""}`}
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            {fieldError(username) && <div className="invalid-feedback">Enter your username.</div>}
          </div>

          <div className="form-group mb-3">
            <label htmlFor="password">Password</label>
            <div className="input-group">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                className={`form-control${fieldError(password) ? " is-invalid" : ""}`}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={trackCapsLock}
                onKeyUp={trackCapsLock}
              />
              <div className="input-group-append">
                <button type="button" className="btn btn-outline-secondary"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}>
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
            {fieldError(password) && <div className="text-danger" style={{ fontSize: 13 }}>Enter your password.</div>}
            {capsLock && <div className="text-warning" style={{ fontSize: 13 }}>Caps Lock is on.</div>}
          </div>

          <div className="form-group">
            <button type="submit" className="btn btn-primary btn-block w-100" disabled={loading}>
              {loading && <span className="spinner-border spinner-border-sm mr-2" aria-hidden="true"></span>}
              <span>{loading ? "Signing in…" : "Login"}</span>
            </button>
          </div>

          {message && (
            <div className="form-group mt-3">
              <div className="alert alert-danger" role="alert">{message}</div>
            </div>
          )}
        </form>

        <div className="text-center mt-2" style={{ fontSize: 14 }}>
          Don't have an account? <Link to="/register">Sign Up</Link>
        </div>
      </div>
    </div>
  );
}
