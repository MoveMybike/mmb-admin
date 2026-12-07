import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import SideNavComponent from "./SideNavComponent";
import AddEnquirypopup from "./AddEnquirypopup";
import { STATUS, getBookingStatus } from "../constants/bookingStatus";
import { PAYMENT_STATUS } from "../constants/payment";
import { getLoggedInUser } from "../utils/currentUser";
import { logError } from "../utils/logError";

// How often the counts refresh by themselves while the dashboard is open and visible.
const AUTO_REFRESH_MS = 3 * 60 * 1000;

// Tiles, grouped the way the work flows. Each tile opens /bookings/status/<code>.
// `roles`: if set, only those roles see the tile.
const GROUPS = [
  { title: "To confirm", codes: [STATUS.OP, STATUS.MC, STATUS.CC, STATUS.BC] },
  { title: "On the move", codes: [STATUS.RP, STATUS.SH, STATUS.IT, STATUS.DH, STATUS.OD] },
  { title: "Exceptions", codes: [STATUS.PP, STATUS.OH, STATUS.NR, STATUS.CN] },
  { title: "Done", codes: [STATUS.DL, STATUS.CL] },
];
const TILE_ROLES = { [STATUS.CL]: ["ROLE_ADMIN"] };

// Statuses a City Manager may view (mirrors the backend's CITY_MANAGER_VIEW_STATUSES).
const CITY_MANAGER_STATUSES = [STATUS.RP, STATUS.SH, STATUS.DH, STATUS.OD, STATUS.IT];

// Counts: dashboardStats should return `byStatus` ({ "OP": 12, "BC": 30, … }; see
// docs/dashboard-api.md). Until it does, the tiles that existed before read the older field names.
const LEGACY_KEYS = {
  [STATUS.BC]: ["activeShipment", "activeShipments", "active"],
  [STATUS.RP]: ["readyForPickup", "readyForPickUp", "pickup", "pickUp",
    "pendingPickup", "readyForPickupCount", "totalPickup", "pickupCount"],
  [STATUS.SH]: ["atSourceHub", "sourceHub", "atSource"],
  [STATUS.DH]: ["atDestinationHub", "destinationHub", "atDestination"],
  [STATUS.IT]: ["inTransit", "transit"],
  [STATUS.OD]: ["readyForDelivery", "readyForDeliver", "delivery"],
  [STATUS.CL]: ["closed"],
};

// Case/punctuation-insensitive so "readyForPickup", "ready_for_pick_up" etc. match.
const normalizeKey = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const pickLegacy = (data, keys) => {
  if (!data || !keys) return null;
  const entries = Object.keys(data).map((k) => [normalizeKey(k), k]);
  for (const wanted of keys) {
    const hit = entries.find(([norm]) => norm === normalizeKey(wanted));
    if (hit && data[hit[1]] !== null && data[hit[1]] !== undefined) return data[hit[1]];
  }
  return null;
};
const asCount = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const statusCount = (data, code) => {
  if (data?.byStatus && typeof data.byStatus === "object") {
    // byStatus is the full list: a status missing from it has no bookings.
    return asCount(data.byStatus[code]) ?? 0;
  }
  return asCount(pickLegacy(data, LEGACY_KEYS[code]));
};

const readRoles = () => getLoggedInUser()?.roles || [];

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
};

const rupees = (n) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

// Change against last month as "+12%" / "−5%"; empty when there is nothing to compare.
const changeText = (now, before) => {
  const a = asCount(now);
  const b = asCount(before);
  if (a === null || b === null || b === 0) return "";
  const pct = Math.round(((a - b) / b) * 100);
  return `${pct >= 0 ? "+" : "−"}${Math.abs(pct)}% vs last month`;
};

// A clickable count tile; a real <button>, so it works with Tab and Enter.
const Tile = ({ label, count, color, loading, onClick, hint }) => {
  const missing = !loading && count === null;
  return (
    <div className="col-xl-3 col-lg-4 col-sm-6 mb-3">
      <button
        type="button"
        className="card h-100 w-100 text-left dashboard-card"
        onClick={onClick}
        title={missing ? "This count is not provided by the server yet" : hint || `Open ${label}`}
        style={{ borderLeft: `5px solid ${color}`, cursor: "pointer", marginTop: 0 }}
      >
        <div className="card-body">
          <div style={{ fontSize: "30px", fontWeight: 700, color, lineHeight: 1.1 }}>
            {loading ? "…" : missing ? "–" : count}
          </div>
          <div style={{ fontSize: "14px", color: "#444", marginTop: 4 }}>{label}</div>
        </div>
      </button>
    </div>
  );
};

export default function Home() {
  const navigate = useNavigate();
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [fromCities, setFromCities] = useState([]);
  const [toCities, setToCities] = useState([]);
  const activeRef = useRef(true);

  const user = getLoggedInUser();
  const roles = readRoles();
  const hasRole = (...names) => names.some((n) => roles.includes(n));
  const isAdmin = hasRole("ROLE_ADMIN");
  const isCityManagerOnly =
    hasRole("ROLE_CITY_MANAGER") && !hasRole("ROLE_ADMIN", "ROLE_OPERATOR", "ROLE_BOOKING_AGENT");
  // Same menu rule as the side navigation: City Managers have no enquiry page.
  const canUseEnquiries = !isCityManagerOnly;

  const tileVisible = (code) =>
    (!TILE_ROLES[code] || TILE_ROLES[code].some((r) => roles.includes(r)))
    && (!isCityManagerOnly || CITY_MANAGER_STATUSES.includes(code));

  const loadCounts = useCallback((background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    setError("");
    return userService.getDashboardCounts()
      .then((data) => {
        if (!activeRef.current) return;
        setCounts(data || {});
        setLastUpdated(new Date());
      })
      .catch((err) => {
        logError("Failed to load dashboard counts", err);
        if (activeRef.current) setError(getFriendlyErrorMessage(err, "Unable to load dashboard counts."));
      })
      .finally(() => {
        if (!activeRef.current) return;
        setLoading(false);
        setRefreshing(false);
      });
  }, []);

  // First load, then refresh every few minutes while the tab is visible, and on returning to it.
  useEffect(() => {
    activeRef.current = true;
    loadCounts();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") loadCounts(true);
    }, AUTO_REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") loadCounts(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      activeRef.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadCounts]);

  // Cities for the quick-add forms.
  useEffect(() => {
    let active = true;
    userService.getFromAndToCities()
      .then((result) => {
        if (!active) return;
        setFromCities(result?.fromCities || []);
        setToCities(result?.toCities || []);
      })
      .catch((err) => logError("Failed to load cities", err));
    return () => { active = false; };
  }, []);

  const attention = counts?.attention;
  const today = counts?.today;
  const month = counts?.month;

  const attentionItems = attention ? [
    { label: "Booking date passed before pickup", count: asCount(attention.bookingDatePassed),
      onClick: () => navigate("/bookings?filter=attention") },
    { label: "Postponed date reached", count: asCount(attention.postponedDue),
      onClick: () => navigate("/bookings/status/PP") },
    ...(canUseEnquiries ? [{ label: `Enquiries open 3+ days`, count: asCount(attention.enquiryFollowUp),
      onClick: () => navigate("/enquiries?filter=followup") }] : []),
  ].filter((i) => i.count !== null) : [];

  return (
    <div className="row p-1 pt-5">
      <div className="col-md-2">
        <SideNavComponent />
      </div>
      <div className="col-md-10">
        {/* Header: greeting, date, refresh and quick actions */}
        <div className="d-flex flex-wrap align-items-center mb-3" style={{ gap: 12 }}>
          <div>
            <h4 className="mb-0">
              {greeting()}{user?.username ? `, ${user.username}` : ""}
            </h4>
            <div className="text-muted" style={{ fontSize: 13 }}>
              {dayjs().format("dddd, D MMMM YYYY")}
              {isCityManagerOnly && (
                <> · City Manager view: counts for {user?.city ? <b>{user.city}</b> : "your city"}</>
              )}
            </div>
          </div>
          <div className="d-flex flex-wrap align-items-center" style={{ gap: 8, marginLeft: "auto" }}>
            <span className="text-muted" style={{ fontSize: 12 }}>
              {lastUpdated ? `Last updated ${dayjs(lastUpdated).format("HH:mm")}` : ""}
            </span>
            <button type="button" className="btn btn-sm btn-outline-secondary"
              onClick={() => loadCounts(true)} disabled={loading || refreshing}>
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            {/* City Managers don't add bookings or enquiries (backend: BOOKING_WRITE). */}
            {!isCityManagerOnly && (
              <AddEnquirypopup fdata={fromCities} tdata={toCities} bType="booking"
                buttonLabel="Add Booking" onAdded={() => loadCounts(true)} />
            )}
            {canUseEnquiries && (
              <AddEnquirypopup fdata={fromCities} tdata={toCities} bType="pBooking"
                buttonLabel="Add Enquiry" onAdded={() => loadCounts(true)} />
            )}
          </div>
        </div>

        {error && (
          <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
            <span>{error}</span>
            <button className="btn btn-sm btn-outline-danger" onClick={() => loadCounts()}>Retry</button>
          </div>
        )}

        {/* Needs attention (shown once the server provides these counts) */}
        {attentionItems.length > 0 && (
          <div className="card mb-3" style={{ borderLeft: "5px solid #dc3545", marginTop: 0, maxWidth: "none" }}>
            <div className="card-body py-2">
              <div style={{ fontWeight: 600, color: "#dc3545", marginBottom: 6 }}>Needs attention</div>
              <div className="d-flex flex-wrap" style={{ gap: 16 }}>
                {attentionItems.map((i) => (
                  <button key={i.label} type="button" className="btn btn-link p-0 text-left"
                    onClick={i.onClick} style={{ textDecoration: "none" }}>
                    <b style={{ color: i.count > 0 ? "#dc3545" : "#198754", fontSize: 18 }}>{i.count}</b>{" "}
                    <span style={{ color: "#333" }}>{i.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Today (shown once the server provides these counts) */}
        {today && (asCount(today.pickups) !== null || asCount(today.deliveries) !== null) && (
          <>
            <h6 className="text-muted mb-2">Today</h6>
            <div className="row">
              {asCount(today.pickups) !== null && (
                <Tile label="Pickups scheduled today" count={asCount(today.pickups)} color="#528b56"
                  loading={loading} onClick={() => navigate(`/bookings/status/${STATUS.RP}`)}
                  hint="Open Ready for Pickup" />
              )}
              {asCount(today.deliveries) !== null && (
                <Tile label="Deliveries due today" count={asCount(today.deliveries)} color="#0d6efd"
                  loading={loading} onClick={() => navigate(`/bookings/status/${STATUS.OD}`)} />
              )}
            </div>
          </>
        )}

        {/* Status tiles, by stage */}
        {GROUPS.map((group) => {
          const codes = group.codes.filter(tileVisible);
          if (codes.length === 0) return null;
          return (
            <div key={group.title}>
              <h6 className="text-muted mb-2">{group.title}</h6>
              <div className="row">
                {codes.map((code) => {
                  const status = getBookingStatus(code);
                  return (
                    <Tile key={code} label={status.label} color={status.color}
                      count={statusCount(counts, code)} loading={loading}
                      onClick={() => navigate(`/bookings/status/${code}`)} />
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Payment status (not for City Managers; shown once the server provides these counts) */}
        {!isCityManagerOnly && (loading
          || asCount(counts?.paymentPending) !== null || asCount(counts?.paymentPaid) !== null) && (
          <>
            <h6 className="text-muted mb-2">Payments</h6>
            <div className="row">
              <Tile label="Payment Pending" color="#dc6b00" loading={loading}
                count={asCount(counts?.paymentPending)}
                hint="Delivered or completed bookings not yet paid"
                onClick={() => navigate(`/bookings?payment=${PAYMENT_STATUS.UNPAID}`)} />
              <Tile label="Paid" color="#198754" loading={loading}
                count={asCount(counts?.paymentPaid)}
                hint="Open bookings already paid"
                onClick={() => navigate(`/bookings?payment=${PAYMENT_STATUS.PAID}`)} />
            </div>
          </>
        )}

        {/* This month (admin; shown once the server provides these numbers) */}
        {isAdmin && month && (asCount(month.bookings) !== null || asCount(month.revenue) !== null) && (
          <>
            <h6 className="text-muted mb-2">This month</h6>
            <div className="row">
              {asCount(month.bookings) !== null && (
                <div className="col-xl-3 col-lg-4 col-sm-6 mb-3">
                  <div className="card h-100 dashboard-card" style={{ borderLeft: "5px solid #58151b", marginTop: 0 }}>
                    <div className="card-body">
                      <div style={{ fontSize: 30, fontWeight: 700, color: "#58151b" }}>{asCount(month.bookings)}</div>
                      <div style={{ fontSize: 14, color: "#444" }}>Bookings</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{changeText(month.bookings, month.prevBookings)}</div>
                    </div>
                  </div>
                </div>
              )}
              {asCount(month.revenue) !== null && (
                <div className="col-xl-3 col-lg-4 col-sm-6 mb-3">
                  <div className="card h-100 dashboard-card" style={{ borderLeft: "5px solid #58151b", marginTop: 0 }}>
                    <div className="card-body">
                      <div style={{ fontSize: 30, fontWeight: 700, color: "#58151b" }}>{rupees(month.revenue)}</div>
                      <div style={{ fontSize: 14, color: "#444" }}>Booked value (incl. GST)</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{changeText(month.revenue, month.prevRevenue)}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
