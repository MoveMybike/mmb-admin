import React from "react";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import SideNavComponent from "./SideNavComponent";
import { useSearchParams } from "react-router-dom";
import PartialOrderView, { FILTER_FOLLOW_UP } from "./PartialOrderView";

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
  // ?filter=followup (from the dashboard) opens with the "Follow-up" chip selected.
  const [searchParams] = useSearchParams();
  const initialFilter = searchParams.get('filter') === 'followup' ? FILTER_FOLLOW_UP : undefined;

  const fetchEnquiries = React.useCallback((pageNo, size) => {
    setLoading(true);
    setLoadError('');
    // backend pages are 0-based
    userService.getPartialBookings(pageNo - 1, size)
      .then((result) => {
        setBookdata(result?.content || []);
        setTotalRows(result?.totalCount || 0);
      })
      .catch((error) => {
        console.error('Failed to load enquiries', error);
        setBookdata((rows) => rows ?? []);
        setLoadError(getFriendlyErrorMessage(error, 'Unable to load enquiries.'));
      })
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    fetchEnquiries(page, perPage);
  }, [user?.jwt, page, perPage, fetchEnquiries]);

  const handlePageChange = (newPage) => {
    setPage(newPage);
  };

  const handlePerRowsChange = (newPerPage, newPage) => {
    setPerPage(newPerPage);
    setPage(newPage);
  };

  const handleEnqRowUpdate = (enqId, updatedRowData) => {
    setBookdata((rows) => (rows || []).map((row) =>
      row.id === enqId ? { ...row, ...updatedRowData } : row
    ));
  };

  // After adding an enquiry: back to page 1 and reload, so the new enquiry shows without a page reload.
  const handleEnquiryAdded = () => {
    setResetPager((r) => !r);
    if (page !== 1) setPage(1); // the page change triggers the reload
    else fetchEnquiries(1, perPage);
  };

  const renderContent = () => {
    if (loadError) {
      return (
        <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
          <span>{loadError}</span>
          <button className="btn btn-sm btn-outline-danger" onClick={() => fetchEnquiries(page, perPage)}>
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
        bookdata={bookdata}
        handleEnqRowUpdate={handleEnqRowUpdate}
        onEnquiryAdded={handleEnquiryAdded}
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
    );
  };

  return (
    <div className='row p-1 pt-5'>
      <div className='col-md-2'>
        <SideNavComponent />
      </div>
      <div className='col-md-10'>
        {renderContent()}
      </div>
    </div>
  );
}

export default BookingEnquiryTable
