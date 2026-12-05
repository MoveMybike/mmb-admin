import React, { useState } from "react";
import { Alert, Button, Snackbar } from "@mui/material";
import AuthService from "../services/auth.service";
import { roleLabel } from "../common/roles";
import ChangePasswordDialog from "./ChangePasswordDialog";

// The signed-in user's details. The route is protected, so a user is always present here.
export default function Profile() {
  const currentUser = AuthService.getCurrentUser() || {};
  const roles = currentUser.roles || [];
  const [toast, setToast] = useState("");

  return (
    <div className="container">
      <header className="jumbotron">
        <h3>
          <strong>{currentUser.username}</strong> Profile
        </h3>
      </header>
      <p>
        <strong>Id:</strong>{" "}
        {currentUser.id}
      </p>
      <p>
        <strong>Email:</strong>{" "}
        {currentUser.email || "-"}
      </p>
      <strong>Roles:</strong>
      <ul>
        {roles.length ? roles.map((role) => <li key={role}>{roleLabel(role)}</li>) : <li>None</li>}
      </ul>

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
