import React from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import AuthService from "../services/auth.service";
import { readStoredRoles } from "./roles";

// Wraps a page that needs a signed-in user (and optionally a role check).
//  - Not signed in, or the token has expired: go to /login, then come back here after login.
//  - Signed in without access (`allow(roles)` is false): show a short "no access" message.
const RequireAuth = ({ children, allow }) => {
  const location = useLocation();
  const user = AuthService.getValidUser();

  if (!user) {
    const next = location.pathname + location.search;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  if (allow && !allow(readStoredRoles(user))) {
    return (
      <div className="container" style={{ padding: "3%" }}>
        <div className="alert alert-warning">
          <h5 className="mb-2">You don't have access to this page</h5>
          <div>Your role doesn't include this section. If you need it, ask an Admin.</div>
          <Link to="/" className="btn btn-sm btn-outline-secondary mt-3">Go to Dashboard</Link>
        </div>
      </div>
    );
  }

  return children;
};

export default RequireAuth;

// Only allow in-app paths after login ("/bookings?x=1"), never another site ("//evil.com", "https://…").
export const safeNextPath = (next) => {
  if (typeof next !== "string") return "/";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.startsWith("/login")) return "/";
  return next;
};
