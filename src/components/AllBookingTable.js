import React from "react";
import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { useSearchParams } from "react-router-dom";
import OrderView, { FILTER_ATTENTION } from "./OrderView";
import SideNavComponent from "./SideNavComponent";
import { logError } from "../utils/logError";
import { STATUS } from "../constants/bookingStatus";
import DateRangeFilter, { EMPTY_DATE_FILTER, dateFilterParams } from "./DateRangeFilter";

function AllBookingTable() {
  const [bookdata, setBookdata] = React.useState();
  const [totalRows, setTotalRows] = React.useState(0);
  const [page, setPage] = React.useState(1); // react-data-table pages are 1-based
  const [perPage, setPerPage] = React.useState(50);
  const [direction, setDirection] = React.useState("FROM"); // "FROM" | "TO"
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');
  const user = JSON.parse(localStorage.getItem('user'));
  // ?filter=attention (from the dashboard) opens with the "Needs attention" chip selected.
  const [searchParams] = useSearchParams();
  const initialFilter = searchParams.get('filter') === 'attention' ? FILTER_ATTENTION : undefined;

  // City Managers are locked to their own city by the backend; they choose
  // whether to see bookings leaving it (From) or arriving at it (To).
  const isCityManagerOnly =
    (user?.roles || []).includes("ROLE_CITY_MANAGER") &&
    !(user?.roles || []).some((r) => r === "ROLE_ADMIN" || r === "ROLE_OPERATOR" || r === "ROLE_BOOKING_AGENT");

  // A booking just created: kept on top of the next page-1 load if the server list doesn't include it yet.
  const pendingNewBooking = React.useRef(null);
  // Toggled to move the table's pager back to page 1.
  const [resetPager, setResetPager] = React.useState(false);

  // Date filter (done on the server). dateKey only changes when the request would change.
  const [dateFilter, setDateFilter] = React.useState(EMPTY_DATE_FILTER);
  const dateKey = JSON.stringify(dateFilterParams(dateFilter));
  const dateParams = React.useMemo(() => JSON.parse(dateKey), [dateKey]);
  const handleDateFilterChange = (next) => {
    setDateFilter(next);
    setPage(1);
    setResetPager((r) => !r);
  };

  const fetchBookings = React.useCallback((pageNo, size, dir, dates) => {
    setLoading(true);
    setLoadError('');
    // backend pages are 0-based
    userService.getAllBookings(pageNo - 1, size, dir, dates)
      .then((result) => {
        // Cancelled bookings are not listed here (they are on the status page).
        let rows = (result.content || []).filter((r) => r?.status !== STATUS.CN);
        const added = pendingNewBooking.current;
        pendingNewBooking.current = null;
        if (added && pageNo === 1 && !rows.some((r) => r.id === added.id)) {
          rows = [added, ...rows];
        }
        setBookdata(rows);
        setTotalRows(result.totalCount || 0);
      })
      .catch((error) => {
        logError('Failed to load bookings', error);
        setBookdata([]);
        setLoadError(getFriendlyErrorMessage(error, 'Unable to load bookings.'));
      })
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    fetchBookings(page, perPage, direction, dateParams);
  }, [user?.jwt, page, perPage, direction, dateParams, fetchBookings]);

  const handleDirectionChange = (_event, next) => {
    if (!next) return; // exclusive toggle: ignore deselect
    setDirection(next);
    setPage(1);
  };

  const handlePageChange = (newPage) => {
    setPage(newPage);
  };

  const handlePerRowsChange = (newPerPage, newPage) => {
    setPerPage(newPerPage);
    setPage(newPage);
  };

  const handleRowUpdate = (bookingId, updatedRowData) => {
    const updatedData = (bookdata || []).map((row) =>
      row.id === bookingId ? { ...row, ...updatedRowData } : row
    );
    setBookdata(updatedData);
  };

  // After adding a booking: go to page 1 and reload it from the server, so the new booking shows
  // with all its server-filled columns (track id, status, totals). If the server's reply carries the
  // booking and the reloaded page doesn't list it yet, it is shown on top anyway.
  const handleBookingAdded = (created) => {
    const booking = created?.booking ?? created;
    const id = booking?.id ?? booking?.bookingId;
    pendingNewBooking.current =
      booking && typeof booking === 'object' && id !== undefined && id !== null
        ? { ...booking, id }
        : null;
    setResetPager((r) => !r);
    if (page !== 1) setPage(1); // the page change triggers the reload
    else fetchBookings(1, perPage, direction, dateParams);
  };
  const renderContent = () => {
    if (loadError) {
      return (
        <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
          <span>{loadError}</span>
          <button className="btn btn-sm btn-outline-danger" onClick={() => fetchBookings(page, perPage, direction, dateParams)}>
            Retry
          </button>
        </div>
      );
    }
    if (bookdata == null) {
      return <h2>Loading...</h2>;
    }
    return (
      <>
        {isCityManagerOnly && (
          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px" }}>
            <span style={{ fontWeight: 600 }}>Show bookings:</span>
            <ToggleButtonGroup
              exclusive
              size="small"
              color="primary"
              value={direction}
              onChange={handleDirectionChange}
            >
              <ToggleButton value="FROM">From my city</ToggleButton>
              <ToggleButton value="TO">To my city</ToggleButton>
            </ToggleButtonGroup>
          </div>
        )}
      <OrderView
        bookdata={bookdata}
        onUpdateRow={handleRowUpdate}
        onBookingAdded={handleBookingAdded}
        initialFilter={initialFilter}
        paginationServer
        paginationTotalRows={totalRows}
        paginationDefaultPage={page}
        paginationResetDefaultPage={resetPager}
        paginationPerPage={perPage}
        progressPending={loading}
        onChangePage={handlePageChange}
        onChangeRowsPerPage={handlePerRowsChange}
      />
      </>
    );
  };

  return (
    <div className='row p-1 pt-5'>
      <div className='col-md-2'>
        <SideNavComponent />
      </div>
      <div className='col-md-10'>
        <DateRangeFilter value={dateFilter} onChange={handleDateFilterChange} />
        {renderContent()}
      </div>
    </div>
  );
}

export default AllBookingTable
