import React from "react";
import { Tab, Tabs } from "@mui/material";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import SideNavComponent from "./SideNavComponent";
import { useSearchParams } from "react-router-dom";
import PartialOrderView, { FILTER_FOLLOW_UP } from "./PartialOrderView";
import { ENQUIRY_CONVERTED, STATUS } from "../constants/bookingStatus";
import { logError } from "../utils/logError";
import DateRangeFilter, { EMPTY_DATE_FILTER, dateFilterParams, defaultDateFilter } from "./DateRangeFilter";
import SortSelect, { DEFAULT_SORT, sortParams } from "./SortSelect";

// Two views of the enquiries:
//  - "open": still being worked on (converted ones are bookings now and are left out);
//  - "converted": the ones turned into bookings, for reference.
const VIEW_OPEN = 'open';
const VIEW_CONVERTED = 'converted';
const isConvertedRow = (row) => row?.enquiryStatus === ENQUIRY_CONVERTED;

function BookingEnquiryTable() {
  const [bookdata, setBookdata] = React.useState();
  const [totalRows, setTotalRows] = React.useState(0);
  const [page, setPage] = React.useState(1); // react-data-table pages are 1-based
  const [perPage, setPerPage] = React.useState(50);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');
  // Toggled to move the table's pager back to page 1.
  const [resetPager, setResetPager] = React.useState(false);
  const user = JSON.parse(localStorage.getItem('user'));
  // ?view=converted shows the Converted tab (so the view can be linked / survives a refresh);
  // ?filter=followup (from the dashboard) opens with the "Follow-up" chip selected.
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get('view') === VIEW_CONVERTED ? VIEW_CONVERTED : VIEW_OPEN;
  const initialFilter = view === VIEW_OPEN && searchParams.get('filter') === 'followup' ? FILTER_FOLLOW_UP : undefined;

  // Date filter (done on the server). dateKey only changes when the request would change.
  // Opens on the last month. The dashboard's follow-up link counts over all dates, so it opens
  // with all dates to match the tile.
  const [dateFilter, setDateFilter] = React.useState(() =>
    (initialFilter ? EMPTY_DATE_FILTER : defaultDateFilter()));
  const dateKey = JSON.stringify(dateFilterParams(dateFilter));
  const dateParams = React.useMemo(() => JSON.parse(dateKey), [dateKey]);
  const handleDateFilterChange = (next) => {
    setDateFilter(next);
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

  const fetchEnquiries = React.useCallback((pageNo, size, which, dates, order) => {
    setLoading(true);
    setLoadError('');
    // backend pages are 0-based
    userService.getPartialBookings(pageNo - 1, size, which, dates, order)
      .then((result) => {
        // The server is asked for the right set; anything else it still sends is dropped here.
        // Cancelled enquiries are not listed in the open view.
        const rows = (result?.content || []).filter((r) =>
          (which === VIEW_CONVERTED ? isConvertedRow(r) : !isConvertedRow(r) && r?.enquiryStatus !== STATUS.CN));
        setBookdata(rows);
        setTotalRows(result?.totalCount || 0);
      })
      .catch((error) => {
        logError('Failed to load enquiries', error);
        setBookdata((rows) => rows ?? []);
        setLoadError(getFriendlyErrorMessage(error, 'Unable to load enquiries.'));
      })
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    fetchEnquiries(page, perPage, view, dateParams, sortRequest);
  }, [user?.jwt, page, perPage, view, dateParams, sortRequest, fetchEnquiries]);

  const handleViewChange = (_e, next) => {
    if (next === view) return;
    setBookdata(undefined);
    setPage(1);
    setResetPager((r) => !r);
    setSearchParams(next === VIEW_CONVERTED ? { view: VIEW_CONVERTED } : {});
  };

  const handlePageChange = (newPage) => {
    setPage(newPage);
  };

  const handlePerRowsChange = (newPerPage, newPage) => {
    setPerPage(newPerPage);
    setPage(newPage);
  };

  const handleEnqRowUpdate = (enqId, updatedRowData) => {
    // Just converted: take it off the Open list (it is on the Converted tab now).
    if (view === VIEW_OPEN && updatedRowData?.enquiryStatus === ENQUIRY_CONVERTED) {
      setBookdata((rows) => (rows || []).filter((row) => row.id !== enqId));
      setTotalRows((t) => Math.max(0, t - 1));
      return;
    }
    setBookdata((rows) => (rows || []).map((row) =>
      row.id === enqId ? { ...row, ...updatedRowData } : row
    ));
  };

  // After adding an enquiry: back to page 1 of the Open tab and reload, without a page reload.
  const handleEnquiryAdded = () => {
    if (view !== VIEW_OPEN) {
      handleViewChange(null, VIEW_OPEN);
      return;
    }
    setResetPager((r) => !r);
    if (page !== 1) setPage(1); // the page change triggers the reload
    else fetchEnquiries(1, perPage, view, dateParams, sortRequest);
  };

  const renderContent = () => {
    if (loadError) {
      return (
        <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
          <span>{loadError}</span>
          <button className="btn btn-sm btn-outline-danger" onClick={() => fetchEnquiries(page, perPage, view, dateParams, sortRequest)}>
            Retry
          </button>
        </div>
      );
    }
    if (bookdata == null) {
      return <h2>Loading...</h2>;
    }
    return (
      <PartialOrderView
        key={view}
        bookdata={bookdata}
        handleEnqRowUpdate={handleEnqRowUpdate}
        onEnquiryAdded={handleEnquiryAdded}
        initialFilter={initialFilter}
        convertedView={view === VIEW_CONVERTED}
        paginationServer
        paginationTotalRows={totalRows}
        paginationDefaultPage={page}
        paginationResetDefaultPage={resetPager}
        paginationPerPage={perPage}
        progressPending={loading}
        onChangePage={handlePageChange}
        onChangeRowsPerPage={handlePerRowsChange}
      />
    );
  };

  return (
    <div className='row p-1 pt-5'>
      <div className='col-md-2'>
        <SideNavComponent />
      </div>
      <div className='col-md-10'>
        <Tabs value={view} onChange={handleViewChange} sx={{ mb: 1, borderBottom: 1, borderColor: 'divider' }}>
          <Tab value={VIEW_OPEN} label="Open enquiries" />
          <Tab value={VIEW_CONVERTED} label="Converted to booking" />
        </Tabs>
        <DateRangeFilter value={dateFilter} onChange={handleDateFilterChange} />
        <div style={{ marginBottom: 8 }}>
          <SortSelect id="enquiry-sort" value={sort} onChange={handleSortChange} />
        </div>
        {renderContent()}
      </div>
    </div>
  );
}

export default BookingEnquiryTable
