import React, { useEffect, useState } from "react";
import { Alert, Button, Chip, CircularProgress, Snackbar } from "@mui/material";
import AuthService from "../services/auth.service";
import userService from "../services/user.service";
import { roleLabel } from "../common/roles";
import { AgentChip } from "./AgentChannel";
import ChangePasswordDialog from "./ChangePasswordDialog";
import { logError } from "../utils/logError";

const Row = ({ label, children }) => (
  <tr>
    <th style={{ width: 170, fontWeight: 600, color: "#555", verticalAlign: "top", padding: "6px 12px 6px 0" }}>
      {label}
    </th>
    <td style={{ padding: "6px 0" }}>{children}</td>
  </tr>
);

// The signed-in user's details, loaded fresh from GET /me (location, mobile and booking agent
// are not part of the stored sign-in). The route is protected, so a user is always present here.
export default function Profile() {
  const signedIn = AuthService.getCurrentUser() || {};
  const [profile, setProfile] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    userService.getMyProfile()
      .then(setProfile)
      .catch((err) => {
        logError("Failed to load profile", err);
        setLoadError("Could not load all profile details. Showing what was saved at sign-in.");
      });
  }, []);

  // Until (or unless) the server answers, show what the sign-in saved.
  const user = profile || signedIn;
  const roles = user.roles || [];
  const fullName = [user.firstname, user.lastname].filter(Boolean).join(" ");
  const active = String(user.status || "Y").toUpperCase() !== "N";
  const vendor = profile?.bookingAgent || null;

  return (
    <div className="container">
      <header className="jumbotron">
        <h3>
          <strong>{user.username}</strong> Profile
        </h3>
      </header>

      {!profile && !loadError && <CircularProgress size={20} sx={{ mb: 2 }} />}
      {loadError && <Alert severity="warning" sx={{ mb: 2 }}>{loadError}</Alert>}

      <table>
        <tbody>
          {fullName && <Row label="Name">{fullName}</Row>}
          <Row label="Username">{user.username || "-"}</Row>
          <Row label="Email">{user.email || "-"}</Row>
          {profile && <Row label="Mobile">{user.mobilenum || "-"}</Row>}
          {profile && <Row label="Location">{user.fromLocation || "-"}</Row>}
          <Row label="Roles">
            {roles.length
              ? roles.map((role) => <Chip key={role} size="small" label={roleLabel(role)} sx={{ mr: 0.5, mb: 0.5 }} />)
              : "None"}
          </Row>
          {roles.includes("ROLE_BOOKING_AGENT") && profile && (
            <Row label="Booking Agent">
              {user.bookingAgentCode ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <AgentChip code={user.bookingAgentCode} name={user.bookingAgentName} />
                  {user.bookingAgentName}
                </span>
              ) : user.bookingAgentId ? (
                // Linked, but the server did not send the vendor's code/name (older backend).
                <span>Vendor #{user.bookingAgentId}</span>
              ) : (
                <span className="text-muted">Not linked to a vendor yet: ask an admin to link your login.</span>
              )}
            </Row>
          )}
          {profile && <Row label="Status">{active ? "Active" : "Inactive"}</Row>}
        </tbody>
      </table>

      {/* The vendor this booking-agent login is linked to. */}
      {vendor && (
        <div className="card mt-3" style={{ maxWidth: 560 }}>
          <div className="card-body">
            <h6 className="card-title d-flex align-items-center" style={{ gap: 8 }}>
              Vendor details <AgentChip code={vendor.shortCode} name={vendor.name} />
              {vendor.status === "N" && <Chip size="small" label="Inactive" />}
            </h6>
            <table>
              <tbody>
                <Row label="Short code">{vendor.shortCode}</Row>
                <Row label="Vendor name">{vendor.name}</Row>
                <Row label="City">{vendor.cityName || "-"}</Row>
                <Row label="Contact person">{vendor.contactPerson || "-"}</Row>
                <Row label="Mobile">{vendor.mobile || "-"}</Row>
                <Row label="Email">{vendor.email || "-"}</Row>
                <Row label="GSTIN">{vendor.gstin || "-"}</Row>
                <Row label="Commission">{`₹${Number(vendor.commissionAmount || 0).toLocaleString("en-IN")} per booking (earned once it is delivered and the customer has paid)`}</Row>
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="mt-3">
        <strong>Password</strong>
        <div className="mt-2">
          <ChangePasswordDialog mode="self" onDone={setToast}
            renderTrigger={(open) => <Button variant="outlined" onClick={open}>Change password</Button>} />
        </div>
      </div>

      <Snackbar open={!!toast} autoHideDuration={5000} onClose={() => setToast("")}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity="success" onClose={() => setToast("")} sx={{ width: "100%" }}>{toast}</Alert>
      </Snackbar>
    </div>
  );
}
