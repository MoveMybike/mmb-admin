import React, { Component } from "react";
import { Routes, Route, Link, Navigate } from "react-router-dom";
import "bootstrap/dist/css/bootstrap.min.css";
import "./App.css";

import AuthService from "./services/auth.service";

import Login from "./components/login.component";
import Register from "./components/register.component";
import Home from "./components/home.component";
import Profile from "./components/profile.component";

import AuthVerify from "./common/auth-verify";
import EventBus from "./common/EventBus";
import RequireAuth from "./common/RequireAuth";
import {
  canSeeEnquiries, canSeeMasterData, canManageUsers, canManageAgents, canSeeCommission, primaryRoleLabel,
} from "./common/roles";
import AllBookingTable from "./components/AllBookingTable";
import StatusBookingTable from "./components/StatusBookingTable";
import FromCityDataTable from "./components/FromCityDataTable";
import BookingEnquiryTable from "./components/BookingEnquiryTable";
import image from "./logo.png";
import { UserProvider } from "./Context/MyContext";
import ToCityDataTable from "./components/ToCityDataTable";
import PriceDataTable from "./components/PriceDataTable";
import UserManagementTable from "./components/UserManagementTable";
import LoginActivity from "./components/LoginActivity";
import BookingAgentsTable from "./components/BookingAgentsTable";
import CommissionPage from "./components/CommissionPage";

class App extends Component {
  constructor(props) {
    super(props);
    this.logOut = this.logOut.bind(this);

    this.state = {
      currentUser: AuthService.getValidUser() || undefined,
    };
  }

  componentDidMount() {
    // Keep the listeners so they can really be removed on unmount.
    this.onLogout = EventBus.on("logout", (detail) => this.logOut(detail?.reason));
    this.onLogin = EventBus.on("login", (user) => this.setState({ currentUser: user || AuthService.getCurrentUser() }));
  }

  componentWillUnmount() {
    EventBus.remove("logout", this.onLogout);
    EventBus.remove("login", this.onLogin);
  }

  // reason: undefined (user clicked Logout), "expired" (token ran out / rejected) or
  // "other-tab" (logged out in another browser tab).
  logOut(reason) {
    AuthService.logout();
    this.setState({ currentUser: undefined });

    // A full page load to the login screen also drops everything held in memory
    // (booking lists, the half-filled booking form).
    const here = window.location.pathname + window.location.search;
    if (window.location.pathname === "/login") return;
    let target = "/login";
    if (reason === "expired") target = `/login?expired=1&next=${encodeURIComponent(here)}`;
    else if (reason === "other-tab") target = "/login?reason=other-tab";
    window.location.assign(target);
  }

  render() {
    const { currentUser } = this.state;
    const roleText = currentUser ? primaryRoleLabel(currentUser.roles || []) : "";

    return (
      <UserProvider>
      <div>
        <nav className="navbar navbar-expand navbar-dark">
          <Link to={"/"} className="navbar-brand">
          <img
            src={image}
            width="200"
            alt="Bike parcel/ Transport / Shipping"
          />
          </Link>
          <div className="navbar-nav mr-auto"></div>

          {currentUser ? (
            <div className="navbar-nav ml-auto align-items-center" style={{ gap: 8 }}>
              <li className="nav-item">
                <Link to={"/profile"} className="nav-link" title="Your profile">
                  {currentUser.username}
                  {roleText && (
                    <span className="badge badge-light ml-2" style={{ fontWeight: 500 }}>{roleText}</span>
                  )}
                </Link>
              </li>
              <li className="nav-item">
                <button type="button" className="btn btn-sm btn-outline-light" onClick={() => this.logOut()}>
                  Logout
                </button>
              </li>
            </div>
          ) : (
            <div className="navbar-nav ml-auto">
              <li className="nav-item">
                <Link to={"/login"} className="nav-link">
                  Login
                </Link>
              </li>
              <li className="nav-item">
                <Link to={"/register"} className="nav-link">
                  Sign Up
                </Link>
              </li>
            </div>
          )}
        </nav>

        <div className="mt-3" style={{overflowX: 'hidden'}}>
          <Routes>
            <Route path="/login" element={<Login />} />

            {/* Every other page needs a valid login; some also need a role. */}
            <Route path="/" element={<RequireAuth><Home /></RequireAuth>} />
            <Route path="/home" element={<Navigate to="/" replace />} />
            <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
            <Route path="/bookings" element={<RequireAuth><AllBookingTable /></RequireAuth>} />
            <Route path="/admin" element={<Navigate to="/bookings" replace />} />
            <Route path="/bookings/status/:status" element={<RequireAuth><StatusBookingTable /></RequireAuth>} />
            <Route path="/enquiries" element={<RequireAuth allow={canSeeEnquiries}><BookingEnquiryTable /></RequireAuth>} />
            <Route path="/fromCities" element={<RequireAuth allow={canSeeMasterData}><FromCityDataTable /></RequireAuth>} />
            <Route path="/toCities" element={<RequireAuth allow={canSeeMasterData}><ToCityDataTable /></RequireAuth>} />
            <Route path="/prices" element={<RequireAuth allow={canSeeMasterData}><PriceDataTable /></RequireAuth>} />
            <Route path="/agents" element={<RequireAuth allow={canManageAgents}><BookingAgentsTable /></RequireAuth>} />
            <Route path="/commission" element={<RequireAuth allow={canSeeCommission}><CommissionPage /></RequireAuth>} />
            <Route path="/users" element={<RequireAuth allow={canManageUsers}><UserManagementTable /></RequireAuth>} />
            <Route path="/login-activity" element={<RequireAuth allow={canManageUsers}><LoginActivity /></RequireAuth>} />

            {/* Public sign-up (open to anyone who can reach the site). */}
            <Route path="/register" element={<Register />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>

        <AuthVerify logOut={this.logOut} />
      </div>
      </UserProvider>
    );
  }
}

export default App;
