import React, { useCallback, useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import DataTable from "react-data-table-component";
import {
  Alert, Chip, FormControl, InputLabel, MenuItem, Select, Table, TableBody, TableCell,
  TableHead, TableRow, Tooltip,
} from "@mui/material";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import SideNavComponent from "./SideNavComponent";
import DateRangeFilter, { dateFilterParams, presetFilter } from "./DateRangeFilter";
import LoginTrendChart from "./LoginTrendChart";
import { logError } from "../utils/logError";

// Admin only: who signed in to the admin app, when, and how many times.
// Every number comes from the server for the chosen date range: Today (default), Yesterday or
// This week.
const LOGIN_PRESETS = ['TODAY', 'YESTERDAY', 'THIS_WEEK'];

const fmtTime = (v) => (v ? dayjs(v).format("DD/MM/YYYY HH:mm") : "-");

// A short "Chrome on Windows" from the browser string; the full string is in the tooltip.
const deviceLabel = (ua) => {
  if (!ua) return "-";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows"
    : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
};

const Stat = ({ label, value, hint }) => (
  <div className="col-sm-4 mb-3">
    <div className="card h-100" style={{ marginTop: 0, borderLeft: "5px solid #257de0" }} title={hint}>
      <div className="card-body py-2">
        <div style={{ fontSize: 28, fontWeight: 700, color: "#1f1f1f", lineHeight: 1.1 }}>{value}</div>
        <div style={{ fontSize: 13, color: "#666" }}>{label}</div>
      </div>
    </div>
  </div>
);

export default function LoginActivity() {
  const [dateFilter, setDateFilter] = useState(() => presetFilter('TODAY'));
  const dateKey = JSON.stringify(dateFilterParams(dateFilter));
  const dates = useMemo(() => {
    const p = JSON.parse(dateKey);
    return { fromDate: p.fromDate, toDate: p.toDate };
  }, [dateKey]);

  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState("");
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  // Bumped by the Refresh button to reload everything for the same range.
  const [refreshKey, setRefreshKey] = useState(0);
  const [showDailyTable, setShowDailyTable] = useState(false);

  // History table (server-paged) and its filters.
  const [userFilter, setUserFilter] = useState("");
  const [outcome, setOutcome] = useState("ALL"); // ALL | OK | FAILED
  const [rows, setRows] = useState([]);
  const [totalRows, setTotalRows] = useState(0);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [resetPager, setResetPager] = useState(false);

  useEffect(() => {
    let active = true;
    setSummaryError("");
    setSummaryLoading(true);
    userService.getLoginActivitySummary(dates)
      .then((data) => {
        if (!active) return;
        setSummary(data);
        setLastUpdated(new Date());
      })
      .catch((err) => {
        logError("Failed to load login activity", err);
        if (active) setSummaryError(getFriendlyErrorMessage(err, "Unable to load login activity."));
      })
      .finally(() => { if (active) setSummaryLoading(false); });
    return () => { active = false; };
  }, [dates, refreshKey]);

  const loadHistory = useCallback(() => {
    setHistoryLoading(true);
    setHistoryError("");
    const success = outcome === "OK" ? true : outcome === "FAILED" ? false : undefined;
    userService.getLoginHistory(page - 1, perPage, dates, { username: userFilter, success })
      .then((data) => {
        setRows(data?.content || []);
        setTotalRows(data?.totalCount || 0);
      })
      .catch((err) => {
        logError("Failed to load login history", err);
        setHistoryError(getFriendlyErrorMessage(err, "Unable to load login history."));
      })
      .finally(() => setHistoryLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, perPage, dates, userFilter, outcome, refreshKey]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  const backToFirstPage = () => { setPage(1); setResetPager((r) => !r); };

  // Reload the totals, chart, per-user table and history. The range is worked out again, so
  // "Today" moves on to the new day if the page was left open past midnight.
  const handleRefresh = () => {
    setDateFilter((f) => presetFilter(f.preset));
    setRefreshKey((k) => k + 1);
  };
  const refreshing = summaryLoading || historyLoading;
  const pickUser = (username) => {
    setUserFilter((u) => (u === username ? "" : username));
    backToFirstPage();
  };

  const historyColumns = [
    { name: "When", selector: (r) => fmtTime(r.createDate), minWidth: "150px" },
    { name: "User", selector: (r) => r.username, minWidth: "140px" },
    {
      name: "Result",
      cell: (r) => (r.success
        ? <Chip size="small" label="Signed in" color="success" variant="outlined" />
        : <Chip size="small" label="Failed" color="error" variant="outlined" />),
      minWidth: "110px",
    },
    {
      name: "Device",
      cell: (r) => (
        <Tooltip title={r.userAgent || ""}><span>{deviceLabel(r.userAgent)}</span></Tooltip>
      ),
      minWidth: "160px",
    },
  ];

  return (
    <div className="row p-1 pt-5">
      <div className="col-md-2">
        <SideNavComponent />
      </div>
      <div className="col-md-10">
        <div className="d-flex flex-wrap align-items-center mb-1" style={{ gap: 8 }}>
          <h4 className="mb-0">Login Activity</h4>
          <span className="text-muted" style={{ fontSize: 12, marginLeft: "auto" }}>
            {lastUpdated ? `Last updated ${dayjs(lastUpdated).format("HH:mm")}` : ""}
          </span>
          <button type="button" className="btn btn-sm btn-outline-secondary"
            onClick={handleRefresh} disabled={refreshing}>
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        <div className="text-muted mb-2" style={{ fontSize: 13 }}>
          Sign-ins to this admin app. Staying logged in (session renewal) is not counted as a new sign-in.
        </div>
        <DateRangeFilter value={dateFilter} showField={false} presets={LOGIN_PRESETS}
          onChange={(next) => { setDateFilter(next); backToFirstPage(); }} />

        {summaryError && <Alert severity="error" className="mb-2">{summaryError}</Alert>}

        {summary && (
          <>
            <div className="row">
              <Stat label="Sign-ins" value={summary.totalLogins} />
              <Stat label="Users who signed in" value={summary.activeUsers} />
              <Stat label="Failed attempts" value={summary.totalFailed}
                hint="Wrong password, unknown username or inactive account" />
            </div>

            {/* Per-day trend: only when the range has more than one day (This week). */}
            {summary.daily.length > 1 && (
            <div className="card mb-3" style={{ marginTop: 0, maxWidth: "none" }}>
              <div className="card-body">
                <div className="d-flex align-items-center mb-2">
                  <h6 className="mb-0">Sign-ins per day</h6>
                  <button type="button" className="btn btn-link btn-sm ml-auto p-0"
                    onClick={() => setShowDailyTable((s) => !s)}>
                    {showDailyTable ? "Show chart" : "Show as table"}
                  </button>
                </div>
                {showDailyTable ? (
                  <Table size="small">
                    <TableHead>
                      <TableRow><TableCell>Date</TableCell><TableCell align="right">Sign-ins</TableCell>
                        <TableCell align="right">Failed</TableCell></TableRow>
                    </TableHead>
                    <TableBody>
                      {summary.daily.map((d) => (
                        <TableRow key={d.date}>
                          <TableCell>{dayjs(d.date).format("ddd, DD/MM/YYYY")}</TableCell>
                          <TableCell align="right">{d.logins}</TableCell>
                          <TableCell align="right">{d.failed}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <LoginTrendChart daily={summary.daily} />
                )}
              </div>
            </div>
            )}

            <div className="card mb-3" style={{ marginTop: 0, maxWidth: "none" }}>
              <div className="card-body">
                <h6>By user</h6>
                {summary.users.length === 0 ? (
                  <div className="text-muted" style={{ fontSize: 13 }}>No sign-ins in this range.</div>
                ) : (
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>User</TableCell>
                        <TableCell align="right">Sign-ins</TableCell>
                        <TableCell>Last sign-in</TableCell>
                        <TableCell align="right">Failed</TableCell>
                        <TableCell>Last failed</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {summary.users.map((u) => (
                        <TableRow key={u.username} hover selected={userFilter === u.username}
                          onClick={() => pickUser(u.username)} style={{ cursor: "pointer" }}
                          title="Show this user's sign-ins below">
                          <TableCell><b>{u.username}</b></TableCell>
                          <TableCell align="right">{u.logins}</TableCell>
                          <TableCell>{fmtTime(u.lastLogin)}</TableCell>
                          <TableCell align="right" style={{ color: u.failed > 0 ? "#b42318" : undefined }}>{u.failed}</TableCell>
                          <TableCell>{fmtTime(u.lastFailed)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            </div>
          </>
        )}

        {/* Every sign-in attempt */}
        <div className="d-flex flex-wrap align-items-center mb-1" style={{ gap: 12 }}>
          <h6 className="mb-0">Sign-in history</h6>
          {userFilter && (
            <Chip size="small" label={`User: ${userFilter}`} onDelete={() => pickUser(userFilter)} />
          )}
          <FormControl size="small" variant="standard" sx={{ minWidth: 140 }}>
            <InputLabel id="login-outcome-label">Result</InputLabel>
            <Select labelId="login-outcome-label" value={outcome}
              onChange={(e) => { setOutcome(e.target.value); backToFirstPage(); }}>
              <MenuItem value="ALL">All</MenuItem>
              <MenuItem value="OK">Signed in</MenuItem>
              <MenuItem value="FAILED">Failed</MenuItem>
            </Select>
          </FormControl>
        </div>
        {historyError && <Alert severity="error" className="mb-2">{historyError}</Alert>}
        <DataTable
          columns={historyColumns}
          data={rows}
          dense
          pagination
          paginationServer
          paginationTotalRows={totalRows}
          paginationPerPage={perPage}
          paginationRowsPerPageOptions={[25, 50, 100]}
          paginationResetDefaultPage={resetPager}
          progressPending={historyLoading}
          onChangePage={setPage}
          onChangeRowsPerPage={(n, p) => { setPerPage(n); setPage(p); }}
          noDataComponent={<div className="p-3 text-muted">No sign-in attempts in this range.</div>}
        />
      </div>
    </div>
  );
}
