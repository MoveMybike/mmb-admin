import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import OrderView from "./OrderView";
import SideNavComponent from "./SideNavComponent";
import { BOOKING_STATUS_BY_CODE } from "../constants/bookingStatus";
import { logError } from "../utils/logError";
import DateRangeFilter, { EMPTY_DATE_FILTER, dateFilterParams } from "./DateRangeFilter";
import AgentFilterSelect from "./AgentFilterSelect";
import { isVendorScopedAgent } from "../common/roles";

function StatusBookingTable() {
  const { status } = useParams();
  const navigate = useNavigate();
  const [bookdata, setBookdata] = React.useState();
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');
  // Paging: server-side when the backend returns a page ({ content, totalCount }),
  // otherwise the full list is paged in the browser.
  const [page, setPage] = React.useState(1); // react-data-table pages are 1-based
  const [perPage, setPerPage] = React.useState(50);
  const [totalRows, setTotalRows] = React.useState(0);
  const [serverPaged, setServerPaged] = React.useState(false);
  const user = JSON.parse(localStorage.getItem('user'));

  // A new status starts again from page 1.
  React.useEffect(() => { setPage(1); }, [status]);

  // Date filter (done on the server). dateKey only changes when the request would change.
  const [dateFilter, setDateFilter] = React.useState(EMPTY_DATE_FILTER);
  const dateKey = JSON.stringify(dateFilterParams(dateFilter));
  const dateParams = React.useMemo(() => JSON.parse(dateKey), [dateKey]);
  // Toggled to move the table's pager back to page 1.
  const [resetPager, setResetPager] = React.useState(false);
  const handleDateFilterChange = (next) => {
    setDateFilter(next);
    setPage(1);
    setResetPager((r) => !r);
  };
  // Agent / Channel filter (done on the server): '' all, 'ON' / 'OF', or a booking agent id.
  const [agentFilter, setAgentFilter] = React.useState('');
  const handleAgentFilterChange = (next) => {
    setAgentFilter(next);
    setPage(1);
    setResetPager((r) => !r);
  };

  const load = React.useCallback(() => {
    setLoading(true);
    setLoadError('');
    userService.getBookingsByStatus(status, page - 1, perPage, dateParams, agentFilter) // backend pages are 0-based
      .then((result) => {
        if (Array.isArray(result)) {
          setServerPaged(false);
          setBookdata(result);
          setTotalRows(result.length);
        } else {
          setServerPaged(true);
          setBookdata(result?.content || []);
          setTotalRows(result?.totalCount ?? result?.totalElements ?? (result?.content || []).length);
        }
      })
      .catch((error) => {
        logError('Failed to load bookings by status', error);
        setBookdata([]);
        setLoadError(getFriendlyErrorMessage(error, 'Unable to load bookings.'));
      })
      .finally(() => setLoading(false));
  }, [status, page, perPage, dateParams, agentFilter]);

  React.useEffect(() => {
    load();
  }, [user?.jwt, load]);

  const handleRowUpdate = (bookingId, updatedRowData) => {
    setBookdata((rows) =>
      (rows || []).map((row) =>
        row.id === bookingId ? { ...row, ...updatedRowData } : row
      )
    );
  };

  // After adding a booking here: reload this list. A new booking is usually Open, so it often
  // does not belong on this status page: say where to find it.
  const [addedNotice, setAddedNotice] = React.useState('');
  const handleBookingAdded = (created) => {
    load();
    const booking = created?.booking ?? created;
    const newStatus = booking?.status;
    if (newStatus === status) {
      setAddedNotice('');
      return;
    }
    const label = BOOKING_STATUS_BY_CODE[newStatus]?.label;
    const track = booking?.trackId ? ` ${booking.trackId}` : '';
    setAddedNotice(label
      ? `New booking${track} was added with status "${label}", so it is listed under Bookings, not on this page.`
      : `New booking${track} was added. Find it under Bookings; it appears on this page once its status matches.`);
  };

  // The page heading is the status name used everywhere else (same as the dashboard tile).
  const title = BOOKING_STATUS_BY_CODE[status] ? BOOKING_STATUS_BY_CODE[status].label : `Bookings - ${status}`;

  const renderContent = () => {
    if (loadError) {
      return (
        <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
          <span>{loadError}</span>
          <button className="btn btn-sm btn-outline-danger" onClick={load}>Retry</button>
        </div>
      );
    }
    if (bookdata == null) {
      return <h2>Loading...</h2>;
    }
    return (
      <>
        {addedNotice && (
          <div className="alert alert-info d-flex justify-content-between align-items-center" role="status">
            <span>{addedNotice}</span>
            <span style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
              <button className="btn btn-sm btn-outline-primary" onClick={() => navigate('/bookings')}>
                Go to Bookings
              </button>
              <button className="btn btn-sm btn-outline-secondary" onClick={() => setAddedNotice('')}>
                Dismiss
              </button>
            </span>
          </div>
        )}
        <OrderView
          bookdata={bookdata}
          onUpdateRow={handleRowUpdate}
          onBookingAdded={handleBookingAdded}
          progressPending={loading}
          {...(serverPaged ? {
            paginationServer: true,
            paginationTotalRows: totalRows,
            paginationDefaultPage: page,
            paginationResetDefaultPage: resetPager,
            paginationPerPage: perPage,
            onChangePage: (p) => setPage(p),
            onChangeRowsPerPage: (size, p) => { setPerPage(size); setPage(p); },
          } : {})}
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
        <div className="d-flex align-items-center mb-2" style={{ gap: '12px' }}>
          <button className="btn btn-sm btn-outline-secondary" onClick={() => navigate('/')}>
            &larr; Dashboard
          </button>
          <h5 className="mb-0">{title}</h5>
        </div>
        <DateRangeFilter value={dateFilter} onChange={handleDateFilterChange} />
        {!isVendorScopedAgent() && (
          <div style={{ marginBottom: 8 }}>
            <AgentFilterSelect id="status-agent-filter" value={agentFilter} onChange={handleAgentFilterChange} />
          </div>
        )}
        {renderContent()}
      </div>
    </div>
  );
}

export default StatusBookingTable;
