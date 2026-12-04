import React from "react";
import AuthService from "../services/auth.service";
import { roleLabel } from "../common/roles";

// The signed-in user's details. The route is protected, so a user is always present here.
export default function Profile() {
  const currentUser = AuthService.getCurrentUser() || {};
  const roles = currentUser.roles || [];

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
    </div>
  );
}
