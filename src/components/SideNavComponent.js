import React, { Component } from "react";
import { Nav, Navbar, NavbarToggler, Collapse, NavItem } from "reactstrap";
import { NavLink } from "react-router-dom";
import {
  readStoredRoles, canSeeEnquiries, canSeeMasterData, canManageUsers, canManageAgents, canSeeCommission,
} from "../common/roles";

// `end` so "/" (Dashboard) is only highlighted on the dashboard itself, not on every page.
const renderLink = ({ to, label }) => (
  <NavLink key={to} className="nav-link" to={to} end={to === "/"}>
    {label}
  </NavLink>
);

const DASHBOARD_LINK = { to: "/", label: "Dashboard" };


export class SideNavComponent extends Component {
  constructor(props) {
    super(props);

    this.toggle = this.toggle.bind(this);
    this.state = {
      isOpen: false,
    };
  }
  // Mobile: the links are one row that scrolls sideways; bring the open page's link into view
  // (e.g. Login Activity, at the end of the row). Scrolls only the menu row, not the page.
  componentDidMount() {
    const row = document.querySelector("#main-nav .sideNav");
    const active = row && row.querySelector(".nav-link.active");
    if (row && active && row.scrollWidth > row.clientWidth) {
      row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
    }
  }
  toggle() {
    this.setState({
      isOpen: !this.state.isOpen,
    });
  }
  render() {
    const roles = readStoredRoles();

    // Same rules as the routes (src/common/roles.js), so a menu link never leads to "no access".
    const links = [
      DASHBOARD_LINK,
      { to: "/bookings", label: "Bookings" },
      canSeeEnquiries(roles) && { to: "/enquiries", label: "Booking Enquiry" },
      canSeeMasterData(roles) && { to: "/fromCities", label: "From City" },
      canSeeMasterData(roles) && { to: "/toCities", label: "To City" },
      canSeeMasterData(roles) && { to: "/prices", label: "Price" },
      canManageAgents(roles) && { to: "/agents", label: "Booking Agents" },
      canSeeCommission(roles) && { to: "/commission", label: "Commission" },
      canManageUsers(roles) && { to: "/users", label: "User Management" },
      canManageUsers(roles) && { to: "/login-activity", label: "Login Activity" },
    ].filter(Boolean);
    const content = links.map(renderLink);

    return (
      <Navbar dark expand="md" id="main-nav" >
        <NavbarToggler
          onClick={this.toggle}
          style={{ position: "absolute", right: "10px" }}
        />
        <Collapse isOpen={this.state.isOpen} navbar>
          <Nav navbar className="sideNav">
            <NavItem>{content}</NavItem>
          </Nav>
        </Collapse>
      </Navbar>
    );
  }
}

export default SideNavComponent;
