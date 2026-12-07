import React, { useState, useEffect } from 'react';
import DataTable from 'react-data-table-component';
import {
  Dialog, DialogActions, DialogContent, DialogTitle, Button, Select, MenuItem, IconButton, Tooltip,
  Menu, ListItemText, Checkbox, Divider, Alert, Snackbar, CircularProgress,
  Chip, TextField, InputAdornment,
} from "@mui/material";
import SettingsIcon from "@mui/icons-material/Settings";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import dayjs from 'dayjs';
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import "../App.css";
import AddEnquirypopup from './AddEnquirypopup';
import { bookingTypeInfo } from '../utils/bookingPrice';
import { DetailPanel, DetailRow } from './DetailRow';
import ContactLinks from './ContactLinks';
import EnquiryShareActions from './EnquiryShareActions';
import { ENQUIRY_STATUSES, ENQUIRY_STATUS_BY_CODE, ENQUIRY_CONVERTED } from '../constants/bookingStatus';
import { logError } from "../utils/logError";
import { isAdmin } from "../common/roles";
import { bookingChannelLabel, bookingChannelColor } from '../constants/bookingChannel';
import CountBadge from './CountBadge';

// Enquiries still Open after this many days are flagged for follow-up.
const FOLLOW_UP_DAYS = 3;
const OPEN = 'OP';
const CANCELLED = 'CN';
// Statuses that can be set by hand. "Booking Converted" is set only by converting.
const SETTABLE_STATUSES = ENQUIRY_STATUSES.filter((s) => s.code !== ENQUIRY_CONVERTED);

// enqPrice as a number, or null when the enquiry has no price.
const enqPriceNumber = (row) => {
  const v = row?.enqPrice;
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const formatEnqPrice = (row) => {
  const n = enqPriceNumber(row);
  return n === null ? '' : `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

// Dates from the server: ISO (2026-12-05 or 2026-12-05T10:00…) is shown as DD/MM/YYYY;
// anything else is shown as it is, rather than guessing its day/month order.
const isoDay = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? dayjs(v.slice(0, 10)) : null);
const formatDate = (v) => {
  const d = isoDay(v);
  return d && d.isValid() ? d.format('DD/MM/YYYY') : (v ?? '');
};

const isConverted = (row) => row?.enquiryStatus === ENQUIRY_CONVERTED;
// Track ID of the booking an enquiry became: from the convert reply (this session) or the
// fields the enquiry list may carry.
const bookingTrackOf = (row) => row?.convertedTrackId || row?.bookingTrackId || row?.trackId || '';
const isClosed = (row) => isConverted(row) || row?.enquiryStatus === CANCELLED;

// Booking date already gone while the enquiry is still being worked on.
const bookingDatePassed = (row) => {
  if (isClosed(row)) return false;
  const d = isoDay(row?.bookingDate);
  return !!d && d.isValid() && d.isBefore(dayjs(), 'day');
};
// Days an Open enquiry has been waiting since it was created; null when not applicable.
const openForDays = (row) => {
  if (row?.enquiryStatus !== OPEN) return null;
  const d = isoDay(row?.createDate);
  return d && d.isValid() ? dayjs().startOf('day').diff(d, 'day') : null;
};
const needsFollowUp = (row) => (openForDays(row) ?? 0) >= FOLLOW_UP_DAYS;

// Filter chip keys besides the status codes.
const FILTER_ALL = 'ALL';
const FILTER_FOLLOW_UP = 'FOLLOW_UP';

const matchesFilter = (row, filter) => {
  if (filter === FILTER_ALL) return true;
  if (filter === FILTER_FOLLOW_UP) return needsFollowUp(row);
  return row?.enquiryStatus === filter;
};

// Search text against the email (any part, any case) and the mobile number (digits only).
const matchesSearch = (row, text) => {
  const q = text.trim().toLowerCase();
  if (!q) return true;
  if (String(row?.senderEmail ?? '').toLowerCase().includes(q)) return true;
  // Mobile: digits only, and only when the text is mostly digits (so "ravi@x1.com" doesn't match on "1").
  const qDigits = q.replace(/\D/g, '');
  const looksLikeNumber = qDigits.length > 0 && /^[\d\s+\-()]+$/.test(q);
  return looksLikeNumber && String(row?.senderMobileNumber ?? '').replace(/\D/g, '').includes(qDigits);
};

// "Created by" filter: '' means anyone; NO_CREATOR picks enquiries with no creator recorded.
const CREATOR_ANY = '';
const NO_CREATOR = '__none__';
const creatorOf = (row) => String(row?.createdBy ?? '').trim();
const matchesCreator = (row, creator) => {
  if (creator === CREATOR_ANY) return true;
  if (creator === NO_CREATOR) return creatorOf(row) === '';
  return creatorOf(row) === creator;
};

const PartialOrderView = ({
  bookdata,
  handleEnqRowUpdate,
  onEnquiryAdded,
  paginationServer = false,
  paginationTotalRows = 0,
  paginationDefaultPage = 1,
  paginationResetDefaultPage = false,
  paginationPerPage = 50,
  progressPending = false,
  onChangePage,
  onChangeRowsPerPage,
  initialFilter = FILTER_ALL,
  convertedView = false, // the "Converted to booking" tab: read-only, no Add or status chips
}) => {
  const [formCityData, setFdata] = useState([]);
  const [toCityData, setTdata] = useState([]);

  // Status dialog
  const [statusRow, setStatusRow] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState("");
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState('');
  // Convert dialog (the shared booking form in convert mode)
  const [convertRow, setConvertRow] = useState(null);
  const [toast, setToast] = useState('');
  // Filter chips and search: they work on the enquiries loaded on this page only.
  const [statusFilter, setStatusFilter] = useState(initialFilter);
  const [search, setSearch] = useState('');
  const [creatorFilter, setCreatorFilter] = useState(CREATOR_ANY);
  // The "Created by" filter is for Admins only.
  const showCreatorFilter = isAdmin();

  // Audit columns are hidden by default; users can turn them on via the gear menu.
  const AUDIT_COLUMNS = ['Created Date', 'Created By', 'Last Updated Date', 'Last Updated By'];
  const COL_PREF_KEY = 'bookingEnquiryHiddenColumns';
  const [colMenuAnchor, setColMenuAnchor] = useState(null);
  const [hiddenColumns, setHiddenColumns] = useState(() => {
    try {
      const saved = localStorage.getItem(COL_PREF_KEY);
      return saved ? JSON.parse(saved) : AUDIT_COLUMNS;
    } catch (e) {
      return AUDIT_COLUMNS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(COL_PREF_KEY, JSON.stringify(hiddenColumns));
    } catch (e) {
      /* ignore storage failures */
    }
  }, [hiddenColumns]);

  useEffect(() => {
    let active = true;
    userService.getFromAndToCities()
      .then((result) => {
        if (!active) return;
        setFdata(result?.fromCities || []);
        setTdata(result?.toCities || []);
      })
      .catch((error) => logError('Failed to load cities', error));
    return () => { active = false; };
  }, []);

  // ---- Convert -------------------------------------------------------------
  const handleConverted = (result) => {
    const booking = result?.booking ?? result;
    handleEnqRowUpdate(convertRow.id, {
      enquiryStatus: ENQUIRY_CONVERTED,
      convertedTrackId: booking?.trackId ?? null,
    });
    setConvertRow(null);
  };

  // ---- Status --------------------------------------------------------------
  const openStatusDialog = (row) => {
    setStatusRow(row);
    setSelectedStatus(row.enquiryStatus && row.enquiryStatus !== ENQUIRY_CONVERTED ? row.enquiryStatus : '');
    setStatusError('');
  };
  const closeStatusDialog = () => {
    if (statusSaving) return;
    setStatusRow(null);
    setSelectedStatus('');
    setStatusError('');
  };
  const handleStatusSave = async () => {
    if (statusSaving || !statusRow || !selectedStatus) return;
    setStatusError('');
    try {
      setStatusSaving(true);
      const result = await userService.approveEnqiry(statusRow.id, selectedStatus);
      // Use the server's answer when it has one, else what was sent.
      handleEnqRowUpdate(statusRow.id, { enquiryStatus: result?.enquiryStatus ?? selectedStatus });
      setToast(`Enquiry status updated to ${ENQUIRY_STATUS_BY_CODE[result?.enquiryStatus ?? selectedStatus]?.label ?? selectedStatus}`);
      setStatusRow(null);
      setSelectedStatus('');
    } catch (error) {
      logError("Status update failed", error);
      setStatusError(getFriendlyErrorMessage(error, "Failed to update the enquiry status. Please try again."));
    } finally {
      setStatusSaving(false);
    }
  };

  // ---- Table ---------------------------------------------------------------
  // Paging is done on the server, so column sorting (which would only sort the rows on screen) is off.
  const columns = [
    {
      name: "Actions",
      cell: (row) => (isConverted(row) ? (
        <span className="text-muted" style={{ fontSize: 11 }}>Converted</span>
      ) : (
        <div style={{ display: "flex", gap: "8px" }}>
          <Button onClick={() => setConvertRow(row)} className="btnRed"
            style={{ minWidth: "80px", fontSize: '12px', whiteSpace: 'nowrap' }} title="Convert to booking">
            Convert
          </Button>
          <Button onClick={() => openStatusDialog(row)} className="btnRed-outlined"
            style={{ minWidth: "70px", fontSize: '12px', whiteSpace: 'nowrap' }} title="Update enquiry status">
            Status
          </Button>
        </div>
      )),
      ignoreRowClick: true,
      allowOverflow: true,
      button: true,
      width: "190px"
    },
    {
      name: "Enquiry Status",
      cell: (row) => {
        const status = ENQUIRY_STATUS_BY_CODE[row.enquiryStatus] || { label: "Unknown", color: "gray" };
        const days = openForDays(row);
        return (
          <div>
            <span style={{ color: status.color, fontWeight: "bold" }}>{status.label}</span>
            {isConverted(row) && bookingTrackOf(row) && (
              <div style={{ fontSize: 11 }}>Booking {bookingTrackOf(row)}</div>
            )}
            {needsFollowUp(row) && (
              <div style={{ fontSize: 11, color: '#b45309', fontWeight: 600 }}>
                Follow up: open {days} days
              </div>
            )}
          </div>
        );
      },
      grow: 2,
      minWidth: '170px',
    },
    {
      name: 'Name',
      selector: row => row.senderName,
      grow: 2,
      minWidth: '160px',
    },
    {
      name: 'Enquiry Date',
      cell: row => (bookingDatePassed(row) ? (
        <span style={{ color: '#dc3545', fontWeight: 600 }} title="Enquiry date has passed">
          {formatDate(row.bookingDate)} (passed)
        </span>
      ) : formatDate(row.bookingDate)),
      minWidth: '150px',
    },
    {
      name: 'Mobile Number',
      cell: row => <ContactLinks mobile={row.senderMobileNumber} />,
      minWidth: '190px',
    },
    {
      name: 'From',
      selector: row => row.fromCity,
      minWidth: '140px',
    },
    {
      name: 'To',
      selector: row => row.toCity,
      minWidth: '140px',
    },
    {
      name: 'Channel',
      cell: row => (bookingChannelLabel(row.bookingChannel) ? (
        <Chip size="small" variant="outlined" label={bookingChannelLabel(row.bookingChannel)}
          color={bookingChannelColor(row.bookingChannel)} />
      ) : '-'),
      minWidth: '110px',
    },
    {
      name: 'Created Date',
      selector: row => formatDate(row.createDate),
      minWidth: '140px',
    },
    {
      name: 'Created By',
      selector: row => row.createdBy || '',
      minWidth: '130px',
    },
    {
      name: 'Last Updated Date',
      selector: row => formatDate(row.lastUpdateDate),
      minWidth: '150px',
    },
    {
      name: 'Last Updated By',
      selector: row => row.lastUpdatedBy || '',
      minWidth: '140px',
    }
  ];

  // Open enquiries waiting too long get a soft highlight.
  const conditionalRowStyles = [
    { when: (row) => needsFollowUp(row), style: { backgroundColor: '#fff8e1' } },
  ];

  const ExpandedComponent = ({ data }) => {
    const status = ENQUIRY_STATUS_BY_CODE[data.enquiryStatus];
    const type = bookingTypeInfo(data.serviceType);
    return (
      // Header: copy / send the enquiry details to the customer.
      <DetailPanel action={<EnquiryShareActions enquiry={data} />}>
        <DetailRow label="Status"><b>{status?.label ?? 'Unknown'}</b></DetailRow>
        {isConverted(data) && bookingTrackOf(data) && (
          <DetailRow label="Booking"><b>{bookingTrackOf(data)}</b></DetailRow>
        )}
        <DetailRow label="From City"><b>{data.fromCity}</b></DetailRow>
        <DetailRow label="To City"><b>{data.toCity}</b></DetailRow>
        {type && <DetailRow label="Booking Type"><b>{type.label}</b></DetailRow>}
        <DetailRow label="Enquiry Date"><b>{formatDate(data.bookingDate) || '-'}</b></DetailRow>
        <DetailRow label="Enquiry Price"><b>{formatEnqPrice(data) || '-'}</b></DetailRow>
        <DetailRow label="Channel"><b>{bookingChannelLabel(data.bookingChannel) || '-'}</b></DetailRow>
        <DetailRow label="Created Date"><b>{formatDate(data.createDate)}</b></DetailRow>
        <DetailRow label="Mobile Number"><b><ContactLinks mobile={data.senderMobileNumber} /></b></DetailRow>
        <DetailRow label="Email">
          <b>{data.senderEmail ? <a href={`mailto:${data.senderEmail}`}>{data.senderEmail}</a> : '-'}</b>
        </DetailRow>
      </DetailPanel>
    )
  };

  const visibleColumns = columns.filter((c) => !hiddenColumns.includes(c.name));
  const openColMenu = (e) => setColMenuAnchor(e.currentTarget);
  const closeColMenu = () => setColMenuAnchor(null);
  const toggleColumn = (name) =>
    setHiddenColumns((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  const resetColumns = () => {
    setHiddenColumns(AUDIT_COLUMNS);
    closeColMenu();
  };

  const statusUnchanged = !!statusRow && selectedStatus === statusRow.enquiryStatus;

  // Chips: All, Follow-up, then each status present on this page, with counts.
  const loadedRows = bookdata || [];
  const filterChips = [
    { key: FILTER_ALL, label: 'All', count: loadedRows.length },
    { key: FILTER_FOLLOW_UP, label: 'Follow-up', count: loadedRows.filter(needsFollowUp).length, color: '#b45309' },
    ...ENQUIRY_STATUSES
      .map((s) => ({ key: s.code, label: s.label, color: s.color,
        count: loadedRows.filter((r) => r.enquiryStatus === s.code).length }))
      .filter((c) => c.count > 0 || c.key === statusFilter),
  ];
  // Creators on this page, A–Z, with counts; the chosen one stays listed even if no row has it now.
  const creatorCounts = loadedRows.reduce((acc, r) => {
    const c = creatorOf(r);
    if (c) acc[c] = (acc[c] || 0) + 1;
    return acc;
  }, {});
  if (creatorFilter !== CREATOR_ANY && creatorFilter !== NO_CREATOR && !(creatorFilter in creatorCounts)) {
    creatorCounts[creatorFilter] = 0;
  }
  const creators = Object.keys(creatorCounts).sort((a, b) => a.localeCompare(b));
  const noCreatorCount = loadedRows.filter((r) => creatorOf(r) === '').length;

  const filteredRows = loadedRows.filter((r) => matchesFilter(r, statusFilter)
    && matchesCreator(r, creatorFilter) && matchesSearch(r, search));
  const filtering = statusFilter !== FILTER_ALL || creatorFilter !== CREATOR_ANY || search.trim() !== '';

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: 4 }}>
        {!convertedView && filterChips.map((c) => {
          const selected = statusFilter === c.key;
          return (
            <Chip key={c.key} size="small" clickable
              label={`${c.label} (${c.count})`}
              onClick={() => setStatusFilter(selected && c.key !== FILTER_ALL ? FILTER_ALL : c.key)}
              variant={selected ? 'filled' : 'outlined'}
              sx={selected
                ? { bgcolor: c.color || '#58151b', color: '#fff', fontWeight: 600, '&:hover': { bgcolor: c.color || '#58151b', opacity: 0.9 } }
                : { borderColor: c.color || undefined, color: c.color || undefined }} />
          );
        })}
        {/* "Created by" filter: Admin only. */}
        {showCreatorFilter && (
          <Select size="small" variant="standard" displayEmpty
            value={creatorFilter} onChange={(e) => setCreatorFilter(e.target.value)}
            sx={{ minWidth: 180, ml: 'auto' }}
            inputProps={{ 'aria-label': 'Filter by created by' }}>
            <MenuItem value={CREATOR_ANY}>Created by: anyone</MenuItem>
            {creators.map((c) => (
              <MenuItem key={c} value={c}>{c} ({creatorCounts[c]})</MenuItem>
            ))}
            {(noCreatorCount > 0 || creatorFilter === NO_CREATOR) && (
              <MenuItem value={NO_CREATOR}>Not recorded ({noCreatorCount})</MenuItem>
            )}
          </Select>
        )}
        <TextField size="small" variant="standard" placeholder="Search mobile or email"
          value={search} onChange={(e) => setSearch(e.target.value)}
          sx={{ minWidth: 220, ml: showCreatorFilter ? undefined : 'auto' }}
          InputProps={{
            startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
            endAdornment: search ? (
              <InputAdornment position="end">
                <IconButton size="small" onClick={() => setSearch('')} aria-label="Clear search">
                  <ClearIcon fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : null,
          }} />
      </div>
      <div className="text-muted" style={{ fontSize: 12, marginBottom: 4 }}>
        {filtering
          ? `Showing ${filteredRows.length} of ${loadedRows.length} enquiries on this page. Filters and search apply to this page only.`
          : 'Filters and search apply to the enquiries on this page only.'}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '8px' }}>
        {!convertedView && (
          <AddEnquirypopup fdata={formCityData} tdata={toCityData} bType="pBooking" onAdded={onEnquiryAdded} />
        )}
        <Tooltip title="Show / hide columns">
          <IconButton onClick={openColMenu} size="small">
            <SettingsIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Menu anchorEl={colMenuAnchor} open={Boolean(colMenuAnchor)} onClose={closeColMenu}>
          {columns
            .filter((c) => c.name && c.name !== 'Actions')
            .map((c) => (
              <MenuItem key={c.name} dense onClick={() => toggleColumn(c.name)}>
                <Checkbox size="small" checked={!hiddenColumns.includes(c.name)} />
                <ListItemText>{c.name}</ListItemText>
              </MenuItem>
            ))}
          <Divider />
          <MenuItem dense onClick={resetColumns}>
            <ListItemText>Reset to default</ListItemText>
          </MenuItem>
        </Menu>
      </div>
      <div className="table-scroll">
        <DataTable
          title={<span>
            {convertedView ? 'Enquiries converted to bookings' : 'Booking Enquiry'}
            <CountBadge count={paginationServer ? paginationTotalRows : (bookdata || []).length} />
          </span>}
          columns={visibleColumns}
          data={filteredRows}
          noDataComponent={filtering
            ? <div className="p-3">No enquiries on this page match the filter or search.</div>
            : <div className="p-3">{convertedView
              ? 'No converted enquiries to display.'
              : 'There are no enquiries to display.'}</div>}
          expandableRows expandableRowsComponent={ExpandedComponent}
          conditionalRowStyles={conditionalRowStyles}
          pagination
          paginationServer={paginationServer}
          paginationTotalRows={paginationTotalRows}
          paginationDefaultPage={paginationDefaultPage}
          paginationResetDefaultPage={paginationResetDefaultPage}
          paginationPerPage={paginationPerPage}
          paginationRowsPerPageOptions={[10, 25, 50, 100]}
          progressPending={progressPending}
          onChangePage={onChangePage}
          onChangeRowsPerPage={onChangeRowsPerPage}
          highlightOnHover
          pointerOnHover
        />
      </div>

      {/* Update enquiry status */}
      <Dialog open={!!statusRow} onClose={closeStatusDialog} fullWidth maxWidth="xs">
        <DialogTitle>Update Enquiry Status</DialogTitle>
        <DialogContent className='mt-3'>
          <p className="mb-2">
            {statusRow?.senderName ? `${statusRow.senderName} · ` : ''}Enquiry ID {statusRow?.id}
          </p>
          <Select value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}
            fullWidth variant="standard" displayEmpty>
            <MenuItem value="" disabled>Select a status</MenuItem>
            {SETTABLE_STATUSES.map(({ code, label }) => (
              <MenuItem key={code} value={code}>{label}</MenuItem>
            ))}
          </Select>
          <div className="text-muted mt-2" style={{ fontSize: 12 }}>
            To turn the enquiry into a booking, use Convert.
          </div>
          {statusError && <Alert severity="error" sx={{ mt: 2 }}>{statusError}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleStatusSave} className="btnRed"
            disabled={statusSaving || !selectedStatus || statusUnchanged}
            startIcon={statusSaving ? <CircularProgress size={14} color="inherit" /> : null}>
            {statusSaving ? 'Saving...' : 'Update'}
          </Button>
          <Button onClick={closeStatusDialog} className="btnRed-outlined" disabled={statusSaving}>Cancel</Button>
        </DialogActions>
      </Dialog>

      {/* Convert: the shared booking form, pre-filled from the enquiry */}
      <AddEnquirypopup
        fdata={formCityData}
        tdata={toCityData}
        bType="cBooking"
        enquiry={convertRow}
        open={!!convertRow}
        onClose={() => setConvertRow(null)}
        onAdded={handleConverted}
      />

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" onClose={() => setToast('')} sx={{ width: '100%' }}>{toast}</Alert>
      </Snackbar>
    </>
  )
}

export { FILTER_FOLLOW_UP };
export default PartialOrderView;
