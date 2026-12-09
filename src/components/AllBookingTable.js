import React from "react";
import { Chip } from "@mui/material";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { useSearchParams } from "react-router-dom";
import OrderView, { FILTER_ATTENTION } from "./OrderView";
import SideNavComponent from "./SideNavComponent";
import { logError } from "../utils/logError";
import { STATUS } from "../constants/bookingStatus";
import { PAYMENT_STATUS, PAYMENT_DUE_STATUSES, normPaymentStatus } from "../constants/payment";
import DateRangeFilter, { EMPTY_DATE_FILTER, dateFilterParams, defaultDateFilter } from "./DateRangeFilter";
import SortSelect, { DEFAULT_SORT, sortParams } from "./SortSelect";
import AgentFilterSelect from "./AgentFilterSelect";
import { isVendorScopedAgent } from "../common/roles";

function AllBookingTable() {
  const [bookdata, setBookdata] = React.useState();
  const [totalRows, setTotalRows] = React.useState(0);
  const [page, setPage] = React.useState(1); // react-data-table pages are 1-based
  const [perPage, setPerPage] = React.useState(50);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');
  const user = JSON.parse(localStorage.getItem('user'));

  // City Managers are locked to their own city by the backend and always see all of its bookings:
  // leaving or arriving, each matched by its status (direction ALL). Other roles keep FROM (their
  // city, if any, is the origin city).
  const isCityManagerOnly =
    (user?.roles || []).includes("ROLE_CITY_MANAGER") &&
    !(user?.roles || []).some((r) => r === "ROLE_ADMIN" || r === "ROLE_OPERATOR" || r === "ROLE_BOOKING_AGENT");
  const direction = isCityManagerOnly ? "ALL" : "FROM";
  // ?filter=attention (from the dashboard) opens with the "Needs attention" chip selected.
  const [searchParams, setSearchParams] = useSearchParams();
  const initialFilter = searchParams.get('filter') === 'attention' ? FILTER_ATTENTION : undefined;
  // ?payment=UN|PD (from the dashboard's payment tiles): filtered on the server.
  const paymentParam = String(searchParams.get('payment') || '').toUpperCase();
  const paymentFilter = Object.values(PAYMENT_STATUS).includes(paymentParam) ? paymentParam : '';
  const clearPaymentFilter = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('payment');
    setSearchParams(next);
    setPage(1);
    setResetPager((r) => !r);
  };


  // A booking just created: kept on top of the next page-1 load if the server list doesn't include it yet.
  const pendingNewBooking = React.useRef(null);
  // Toggled to move the table's pager back to page 1.
  const [resetPager, setResetPager] = React.useState(false);

  // Date filter (done on the server). dateKey only changes when the request would change.
  // Opens on the last month. Links from the dashboard (payment / needs-attention tiles) count over
  // all dates, so those open with all dates to match the tile.
  const [dateFilter, setDateFilter] = React.useState(() =>
    (searchParams.get('payment') || searchParams.get('filter') ? EMPTY_DATE_FILTER : defaultDateFilter()));
  const dateKey = JSON.stringify(dateFilterParams(dateFilter));
  const dateParams = React.useMemo(() => JSON.parse(dateKey), [dateKey]);
  const handleDateFilterChange = (next) => {
    setDateFilter(next);
    setPage(1);
    setResetPager((r) => !r);
  };

  // Agent / Channel filter (done on the server): '' all, 'ON' / 'OF', or a booking agent id.
  const [agentFilter, setAgentFilter] = React.useState(searchParams.get('agent') || '');
  const handleAgentFilterChange = (next) => {
    setAgentFilter(next);
    setPage(1);
    setResetPager((r) => !r);
  };

  // Sort order (done on the server, so it holds across pages).
  const [sort, setSort] = React.useState(DEFAULT_SORT);
  const sortRequest = React.useMemo(() => sortParams(sort), [sort]);
  const handleSortChange = (next) => {
    setSort(next);
    setPage(1);
    setResetPager((r) => !r);
  };

  const fetchBookings = React.useCallback((pageNo, size, dir, dates, payment, order = {}, agent = '') => {
    setLoading(true);
    setLoadError('');
    // backend pages are 0-based
    // Payment pending only matters once the bike is handed over: Delivered or Completed.
    const statuses = payment === PAYMENT_STATUS.UNPAID ? PAYMENT_DUE_STATUSES : undefined;
    // A just-added booking is pinned on top only in the default (newest created first) order.
    const defaultOrder = !order.sortBy;
    userService.getAllBookings(pageNo - 1, size, dir, dates, payment, statuses, order, agent)
      .then((result) => {
        // Cancelled bookings are not listed here (they are on the status page).
        let rows = (result.content || []).filter((r) => r?.status !== STATUS.CN
          && (!payment || normPaymentStatus(r?.paymentStatus) === payment)
          && (!statuses || statuses.includes(r?.status)));
        const added = pendingNewBooking.current;
        pendingNewBooking.current = null;
        if (added && defaultOrder && !agent && pageNo === 1 && !rows.some((r) => r.id === added.id)
            && (!payment || normPaymentStatus(added.paymentStatus) === payment)
            && (!statuses || statuses.includes(added.status))) {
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
    fetchBookings(page, perPage, direction, dateParams, paymentFilter, sortRequest, agentFilter);
  }, [user?.jwt, page, perPage, direction, dateParams, paymentFilter, sortRequest, agentFilter, fetchBookings]);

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
    else fetchBookings(1, perPage, direction, dateParams, paymentFilter, sortRequest, agentFilter);
  };
  const renderContent = () => {
    if (loadError) {
      return (
        <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
          <span>{loadError}</span>
          <button className="btn btn-sm btn-outline-danger" onClick={() => fetchBookings(page, perPage, direction, dateParams, paymentFilter, sortRequest, agentFilter)}>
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
        <div className="d-flex flex-wrap align-items-end" style={{ marginBottom: 8, gap: 16 }}>
          <SortSelect id="booking-sort" value={sort} onChange={handleSortChange} />
          {/* Agent logins only see their own vendor's bookings, so the filter is for everyone else. */}
          {!isVendorScopedAgent() && <AgentFilterSelect value={agentFilter} onChange={handleAgentFilterChange} />}
        </div>
        {paymentFilter && (
          <div style={{ marginBottom: 8 }}>
            <Chip size="small" color={paymentFilter === PAYMENT_STATUS.PAID ? 'success' : 'warning'}
              label={paymentFilter === PAYMENT_STATUS.PAID
                ? 'Payment: Paid'
                : 'Payment: Pending (Delivered / Completed)'}
              onDelete={clearPaymentFilter} />
          </div>
        )}
        {renderContent()}
      </div>
    </div>
  );
}

export default AllBookingTable
