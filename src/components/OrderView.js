import React, { useEffect, useState } from 'react';
import DataTable from 'react-data-table-component';
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";

import { Dialog, DialogActions, DialogContent, DialogTitle, Button, Select, MenuItem, IconButton, Tooltip, Menu, ListItemIcon, ListItemText, Checkbox, Divider, TextField, Box, Stack, Typography, FormControl, InputLabel, Alert, Snackbar, CircularProgress, Chip, InputAdornment, FormLabel, RadioGroup, Radio, FormControlLabel } from "@mui/material";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import dayjs from "dayjs";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CheckIcon from "@mui/icons-material/Check";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import ShareIcon from "@mui/icons-material/Share";
import SettingsIcon from "@mui/icons-material/Settings";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import ContactLinks from './ContactLinks';
import { downloadCsv } from '../utils/csv';
import AddEnquirypopup from './AddEnquirypopup';
import EditBooking from './EditBooking';
import { DetailPanel, DetailRow } from './DetailRow';
import { ALL_BOOKING_STATUSES, BOOKING_EXTRA_STATUSES, STATUS, getBookingStatus } from '../constants/bookingStatus';
import { QRCodeSVG } from 'qrcode.react';
import { UPI_ID, UPI_PAYEE_NAME, UPI_PAYMENT_NOTE, upiPaymentLink } from '../constants/upi';
import { PAYMENT_STATUS, PAYMENT_MODE, PAYMENT_MODES, normPaymentStatus, normPaymentMode, isPaid, paymentModeLabel, paymentText } from '../constants/payment';
import AgentChannel, { agentChannelText, agentChannelLongText, CommissionStatusChip, commissionStatusOf } from './AgentChannel';
import { canSeeCommission, isVendorScopedAgent } from '../common/roles';
import CountBadge from './CountBadge';
import { logError } from "../utils/logError";
import { fromAddressText, toAddressText } from "../utils/address";

// Once a booking reaches Booking Confirmed, the side outcomes (Postponed, No Response,
// On Hold, Cancelled) are hidden from everyone except Admins.
const BOOKING_CONFIRMED_ORDER = getBookingStatus(STATUS.BC).order;
const EXTRA_STATUS_CODES = BOOKING_EXTRA_STATUSES.map((s) => s.code);

// Statuses a City Manager may approve to (mirrors the backend's CITY_MANAGER_APPROVE_STATUSES).
const CITY_MANAGER_APPROVE_CODES = [STATUS.IT, STATUS.SH, STATUS.DH, STATUS.OD, STATUS.DL];

const readStoredRoles = () => {
  try {
    return JSON.parse(localStorage.getItem('user'))?.roles || [];
  } catch (e) {
    return [];
  }
};

// True when the signed-in user is a City Manager with no other booking role.
const isCityManagerOnlyUser = () => {
  const roles = readStoredRoles();
  return roles.includes('ROLE_CITY_MANAGER')
    && !roles.some((r) => ['ROLE_ADMIN', 'ROLE_OPERATOR', 'ROLE_BOOKING_AGENT'].includes(r));
};

// True when the signed-in user is an Admin.
const isAdminUser = () => readStoredRoles().includes('ROLE_ADMIN');

// True when the signed-in user is an Operator and not an Admin.
const isOperatorOnlyUser = () => {
  const roles = readStoredRoles();
  return roles.includes('ROLE_OPERATOR') && !roles.includes('ROLE_ADMIN');
};

const DOOR_PICKUP = 202;   // Station pickup: 201
const DOOR_DELIVERY = 208; // Station delivery: 207 / 209
const isDoorPickup = (row) => Number(row?.pickupType) === DOOR_PICKUP;
const isDoorDelivery = (row) => Number(row?.deliveryType) === DOOR_DELIVERY;

// Statuses a booking agent may not set (the backend refuses them too).
const AGENT_BLOCKED_STATUSES = [STATUS.DL, STATUS.CL];

// Statuses the signed-in user may move this booking to (role and flow rules; the current one excluded).
const allowedNextStatuses = (row) => {
  if (!row) return [];
  const admin = isAdminUser();
  const cityManagerOnly = isCityManagerOnlyUser();
  const operatorOnly = isOperatorOnlyUser();
  const agentOnly = isVendorScopedAgent();
  const currentOrder = getBookingStatus(row.status).order;
  return ALL_BOOKING_STATUSES.filter(({ code, order }) => {
    if (code === row.status) return false;
    // Booking agents cannot mark a booking Delivered or Completed (Closed).
    if (agentOnly && AGENT_BLOCKED_STATUSES.includes(code)) return false;
    if (cityManagerOnly && !CITY_MANAGER_APPROVE_CODES.includes(code)) return false;
    // Operators only move a booking forward: show statuses after the current one.
    if (operatorOnly && currentOrder !== undefined && order <= currentOrder) return false;
    if (!admin && currentOrder >= BOOKING_CONFIRMED_ORDER && EXTRA_STATUS_CODES.includes(code)) return false;
    if (!admin && code === STATUS.CL) return false; // Completed is admin-only
    if (code === STATUS.RP) return isDoorPickup(row);   // Ready for Pickup: door pickups only
    if (code === STATUS.OD) return isDoorDelivery(row); // Out for Delivery: door deliveries only
    return true;
  });
};

// Statuses that must say why.
const REASON_REQUIRED = [STATUS.CN, STATUS.OH, STATUS.NR];

// Payment updates (PUT /admin/payment/{id}) are allowed for Admin, Operator, Booking Agent and
// City Manager. The backend (Roles.PAYMENT_WRITE) keeps a City Manager to bookings leaving from or
// arriving in their own city; any other booking answers 403 and the dialog shows that error.
const PAYMENT_UPDATE_ROLES = ['ROLE_ADMIN', 'ROLE_OPERATOR', 'ROLE_BOOKING_AGENT', 'ROLE_CITY_MANAGER'];
const canUpdatePaymentUser = () =>
  readStoredRoles().some((r) => PAYMENT_UPDATE_ROLES.includes(r));

const trimStr = (v) => (v === undefined || v === null ? '' : String(v).trim());
const rupees = (v) => {
  if (v === undefined || v === null || v === '') return '';
  const n = Number(v);
  return Number.isFinite(n) ? `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : String(v);
};
// ISO dates (2026-12-05 / 2026-12-05T…) shown as DD/MM/YYYY; anything else as it is.
const isoDay = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? dayjs(v.slice(0, 10)) : null);
const formatDate = (v) => {
  const d = isoDay(v);
  return d && d.isValid() ? d.format('DD/MM/YYYY') : (v ?? '');
};

// ---- Flags -------------------------------------------------------------------
// Statuses before the bike is picked up: a booking date in the past means it was missed.
const BEFORE_PICKUP = [STATUS.OP, STATUS.MC, STATUS.CC, STATUS.BC, STATUS.RP];
const bookingDatePassed = (row) => {
  if (!BEFORE_PICKUP.includes(row?.status)) return false;
  const d = isoDay(row?.bookingDate);
  return !!d && d.isValid() && d.isBefore(dayjs(), 'day');
};
// Postponed bookings whose postponed date is today or earlier: time to act on them.
const postponedDateReached = (row) => {
  if (row?.status !== STATUS.PP) return false;
  const d = isoDay(row?.postponedDate);
  return !!d && d.isValid() && !d.isAfter(dayjs(), 'day');
};
const needsAttention = (row) => bookingDatePassed(row) || postponedDateReached(row);

// ---- Filter chips and search (current page only) -------------------------------
const FILTER_ALL = 'ALL';
const FILTER_ATTENTION = 'ATTENTION';
const matchesFilter = (row, filter) => {
  if (filter === FILTER_ALL) return true;
  if (filter === FILTER_ATTENTION) return needsAttention(row);
  return row?.status === filter;
};
// Email (any part, any case) or mobile number (digits).
const matchesSearch = (row, text) => {
  const q = text.trim().toLowerCase();
  if (!q) return true;
  if (String(row?.senderEmail ?? '').toLowerCase().includes(q)) return true;
  // Mobile: digits only, and only when the text is mostly digits (so "ravi@x1.com" doesn't match on "1").
  const qDigits = q.replace(/\D/g, '');
  const looksLikeNumber = qDigits.length > 0 && /^[\d\s+\-()]+$/.test(q);
  return looksLikeNumber && String(row?.senderMobileNumber ?? '').replace(/\D/g, '').includes(qDigits);
};
// "Created by" filter: '' means anyone; NO_CREATOR picks bookings with no creator recorded.
const CREATOR_ANY = '';
const NO_CREATOR = '__none__';
const creatorOf = (row) => String(row?.createdBy ?? '').trim();
const matchesCreator = (row, creator) => {
  if (creator === CREATOR_ANY) return true;
  if (creator === NO_CREATOR) return creatorOf(row) === '';
  return creatorOf(row) === creator;
};


const OrderView = ({
  bookdata,
  onUpdateRow,
  onBookingAdded,
  paginationServer = false,
  paginationTotalRows = 0,
  paginationDefaultPage = 1,
  paginationResetDefaultPage = false,
  paginationPerPage = 50,
  progressPending = false,
  onChangePage,
  onChangeRowsPerPage,
  initialFilter = FILTER_ALL,
}) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState("");
  const [postponedDate, setPostponedDate] = useState("");
  const [approveComments, setApproveComments] = useState("");
  // Payment dialog (separate from the status dialog: it has its own endpoint and roles).
  const [paymentRow, setPaymentRow] = useState(null);
  const [paymentStatus, setPaymentStatus] = useState(PAYMENT_STATUS.UNPAID); // 'UN' | 'PD'
  const [paymentMode, setPaymentMode] = useState("");                         // 'ON' | 'CA' when paid
  const [transactionId, setTransactionId] = useState("");                     // optional, online only
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [approveSaving, setApproveSaving] = useState(false);
  const [approveError, setApproveError] = useState("");
  const [toast, setToast] = useState("");
  // Filter chips and search: they work on the bookings loaded on this page only.
  const [statusFilter, setStatusFilter] = useState(initialFilter);
  const [search, setSearch] = useState("");
  const [creatorFilter, setCreatorFilter] = useState(CREATOR_ANY);
  const [formCityData, setFdata] = useState([]);
  const [toCityData, setTdata] = useState([]);
  // Commission column / details: Admin, Operator and agent logins (the server sends only what they may see).
  const showCommission = canSeeCommission();

  // Audit columns are hidden by default; users can turn them on via the gear menu.
  const AUDIT_COLUMNS = ['Created Date', 'Created By', 'Last Updated Date', 'Last Updated By'];
  const COL_PREF_KEY = 'allBookingsHiddenColumns';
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

  const handleApprove = (row) => {
    setSelectedRow(row);
    setApproveError("");
    setDialogOpen(true); // Open the dialog
  };

  // ---- Payment dialog ----------------------------------------------------------
  const openPaymentDialog = (row) => {
    const st = normPaymentStatus(row.paymentStatus);
    setPaymentRow(row);
    setPaymentStatus(st);
    setPaymentMode(st === PAYMENT_STATUS.PAID ? normPaymentMode(row.paymentMode) : "");
    setTransactionId(row.paymentTransactionId ?? "");
    setPaymentError("");
  };

  const closePaymentDialog = () => {
    if (paymentSaving) return;
    setPaymentRow(null);
    setPaymentError("");
  };

  const paymentModeMissing = paymentStatus === PAYMENT_STATUS.PAID && !paymentMode;
  const isOnlinePaid = paymentStatus === PAYMENT_STATUS.PAID && paymentMode === PAYMENT_MODE.ONLINE;
  const paymentUnchanged = !!paymentRow
    && paymentStatus === normPaymentStatus(paymentRow.paymentStatus)
    && (paymentStatus !== PAYMENT_STATUS.PAID || paymentMode === normPaymentMode(paymentRow.paymentMode))
    && (!isOnlinePaid || transactionId.trim() === (paymentRow.paymentTransactionId ?? ""));

  const handlePaymentSubmit = async () => {
    if (paymentSaving || !paymentRow || paymentModeMissing) return;
    const row = paymentRow;
    setPaymentError("");
    setPaymentSaving(true);
    try {
      const result = await userService.updatePayment(
        row.id, paymentStatus, paymentStatus === PAYMENT_STATUS.PAID ? paymentMode : undefined,
        isOnlinePaid ? transactionId : undefined);
      const patch = {
        paymentStatus: result?.paymentStatus ?? paymentStatus,
        paymentMode: result
          ? (result.paymentMode ?? null)
          : (paymentStatus === PAYMENT_STATUS.PAID ? paymentMode : null),
        paymentTransactionId: result
          ? (result.paymentTransactionId ?? null)
          : (isOnlinePaid && transactionId.trim() ? transactionId.trim() : null),
      };
      if (result?.lastUpdatedBy) patch.lastUpdatedBy = result.lastUpdatedBy;
      if (result?.lastUpdateDate) patch.lastUpdateDate = result.lastUpdateDate;
      onUpdateRow(row.id, patch);
      setToast(`${row.trackId ?? 'Booking'} marked ${paymentText(patch)}`);
      setPaymentSaving(false);
      setPaymentRow(null);
    } catch (error) {
      logError("Payment update failed", error);
      setPaymentError(getFriendlyErrorMessage(error, "Failed to update the payment. Please try again."));
      setPaymentSaving(false);
    }
  };

  const handleCloseDialog = () => {
    if (approveSaving) return;
    setDialogOpen(false); // Close the dialog
    setSelectedRow(null); // Clear the selected row
    setSelectedStatus(""); // Reset the selected status
    setPostponedDate("");
    setApproveComments("");
    setApproveError("");
  };

  // "Postponed" requires a postponed date; Cancelled / On Hold / No Response require a reason.
  const isPostponed = selectedStatus === STATUS.PP;
  const reasonRequired = REASON_REQUIRED.includes(selectedStatus);

  // Local-time YYYY-MM-DD for a Date.
  const toDateStr = (d) => {
    const x = new Date(d);
    x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
    return x.toISOString().split("T")[0];
  };
  const todayStr = toDateStr(new Date());


  const handleSubmit = async () => {
    if (approveSaving || !selectedRow) return; // guards against a double click
    setApproveError("");
    const row = selectedRow;
    const approveStatus = selectedStatus;
    try {
      setApproveSaving(true);
      const result = await userService.approveBookings(
        row.id,
        row.status, // current (tracking) status
        approveStatus,
        approveStatus === STATUS.PP ? postponedDate : "",
        trimStr(approveComments),
      );
      // Update the row from the server's reply where it has the fields, else from what was sent.
      const newStatus = result?.bookingStatus ?? result?.status ?? approveStatus;
      const patch = { status: newStatus };
      if (result?.lastUpdatedBy) patch.lastUpdatedBy = result.lastUpdatedBy;
      if (result?.lastUpdateDate) patch.lastUpdateDate = result.lastUpdateDate;
      onUpdateRow(row.id, patch);
      setToast(`${row.trackId ?? 'Booking'} moved to ${getBookingStatus(newStatus).label}`);
      setApproveSaving(false);
      setDialogOpen(false);
      setSelectedRow(null);
      setSelectedStatus("");
      setPostponedDate("");
      setApproveComments("");
    } catch (error) {
      logError("Status update failed", error);
      // Keep the dialog open with the choice made.
      setApproveError(getFriendlyErrorMessage(error, "Failed to update the booking status. Please try again."));
      setApproveSaving(false);
    }
  };

  const canUpdatePayment = canUpdatePaymentUser();
  // Adding and editing bookings is for Admin, Operator and Booking Agent (backend: BOOKING_WRITE);
  // a City Manager only moves the status and records payments.
  const canWriteBookings = !isCityManagerOnlyUser();
  // The "Created by" filter is for Admins only.
  const showCreatorFilter = isAdminUser();

  const handleStatusChange = (event) => {
    setSelectedStatus(event.target.value);
    setApproveError("");
    if (event.target.value !== STATUS.PP) setPostponedDate("");
  };
  // Paging is done on the server, so column sorting (which would only sort the rows on screen) is off.
  const columns = [
    {
      name: "Actions",
      cell: (row) => {
        const canUpdate = allowedNextStatuses(row).length > 0;
        return (
          <div style={{ display: 'flex', gap: '4px' }}>
            <Tooltip title={canUpdate ? 'Update booking status' : 'No status change available to you for this booking'}>
              <span>
                <Button onClick={() => handleApprove(row)} className="btnRed" sx={{ fontSize: '10px' }}
                  disabled={!canUpdate}>
                  Approve
                </Button>
              </span>
            </Tooltip>
            {canWriteBookings && (
              <EditBooking row={row} onUpdated={onUpdateRow} fromCities={formCityData} toCities={toCityData} />
            )}
            {canUpdatePayment && (
              <Tooltip title={isPaid(row) ? `${paymentText(row)}: update payment` : 'Unpaid: record payment'}>
                <Button onClick={() => openPaymentDialog(row)} size="small" variant="contained"
                  color={isPaid(row) ? 'success' : 'error'}
                  sx={{ fontSize: '10px', minWidth: 0, px: 1, boxShadow: 'none' }}>
                  Payment
                </Button>
              </Tooltip>
            )}
          </div>
        );
      },
      ignoreRowClick: true,
      allowOverflow: true,
      button: true,
      minWidth: canUpdatePayment && canWriteBookings ? '250px' : '180px',
    },
    {
      name: 'Name',
      selector: row => row.senderName,
      grow: 2,
      minWidth: '160px',
    },
    {
      name: 'Booking Date',
      cell: row => (bookingDatePassed(row) ? (
        <span style={{ color: '#dc3545', fontWeight: 600 }} title="Booking date passed before pickup">
          {formatDate(row.bookingDate)} (passed)
        </span>
      ) : formatDate(row.bookingDate)),
      minWidth: '150px',
    },
    {
      name: "Booking Status",
      cell: (row) => {
        const status = getBookingStatus(row.status);
        return (
          <div>
            <span style={{ color: status.color, fontWeight: "bold" }}>{status.label}</span>
            {postponedDateReached(row) && (
              <div style={{ fontSize: 11, color: '#b45309', fontWeight: 600 }}>
                Postponed to {formatDate(row.postponedDate)}: due
              </div>
            )}
          </div>
        );
      },
      grow: 2,
      minWidth: '170px',
    },
    {
      name: 'Mobile Number',
      cell: row => <ContactLinks mobile={row.senderMobileNumber} />,
      minWidth: '190px',
    },
    {
      name: 'From',
      selector: row => row.fromLocation,
      minWidth: '140px',
    },
    {
      name: 'To',
      selector: row => row.toLocation,
      minWidth: '140px',
    },
    {
      name: 'Total',
      cell: row => rupees(row.priceDetails?.totalCharges ?? row.totalCharges),
      right: true,
      minWidth: '120px',
    },
    {
      name: 'Payment',
      cell: row => (
        <Chip size="small" label={paymentText(row)}
          color={isPaid(row) ? 'success' : 'default'}
          variant={isPaid(row) ? 'filled' : 'outlined'} />
      ),
      minWidth: '130px',
    },
    {
      // The booking agent's short code (KCG, BZA, INTLIZEN …), or Online / Offline when there is none.
      name: 'Agent / Channel',
      selector: row => agentChannelText(row),
      cell: row => <AgentChannel row={row} />,
      sortable: true,
      minWidth: '130px',
    },
    // Commission: only sent by the server to Admin / Operator and the vendor's own agent logins.
    ...(showCommission ? [{
      name: 'Commission',
      cell: row => (row.agentCommission != null ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {rupees(row.agentCommission)} <CommissionStatusChip code={row.commissionStatus} />
        </span>
      ) : '-'),
      minWidth: '170px',
    }] : []),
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

  const getServiceType = (data) => {
    const pickup = isDoorPickup(data) ? 'Door' : 'Station';
    const delivery = isDoorDelivery(data) ? 'Door' : 'Station';
    return pickup + ' - ' + delivery;
  };

  // The full door address (older bookings: joined from their parts); a label when none is on file.
  const getFromAddress = (data) => {
    if (!isDoorPickup(data)) return 'Station';
    return fromAddressText(data.fromAdress) || 'Contact Customer for Pickup address';
  };

  const getToAddress = (data) => {
    if (!isDoorDelivery(data)) return 'Station';
    return toAddressText(data.toAdress) || 'Contact Customer for Delivery address';
  };

  // Labels returned by the address helpers when there is no real address to copy.
  const NON_ADDRESS_LABELS = [
    'Station',
    'Contact Customer for Pickup address',
    'Contact Customer for Delivery address',
  ];
  const isRealAddress = (value) => !!value && !NON_ADDRESS_LABELS.includes(value);

  const copyToClipboard = async (text) => {
    if (!text) return false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      return true;
    } catch (err) {
      logError('Copy failed', err);
      return false;
    }
  };

  const CopyButton = ({ value }) => {
    const [copied, setCopied] = useState(false);

    const handleCopy = async () => {
      const ok = await copyToClipboard((value ?? '').toString());
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    };

    return (
      <Tooltip title={copied ? 'Copied' : 'Copy'}>
        <IconButton onClick={handleCopy} size="small" sx={{ ml: 0.5, p: '2px' }}>
          {copied
            ? <CheckIcon sx={{ fontSize: 14, color: 'green' }} />
            : <ContentCopyIcon sx={{ fontSize: 14 }} />}
        </IconButton>
      </Tooltip>
    );
  };

  // Falls back to an empty string so missing fields don't print "undefined".
  const val = (v) => (v === null || v === undefined || v === '' ? '' : v);

  const buildShareText = (data) => {
    // Insurance: either scheme counts; name the ones taken.
    const schemes = [
      data.damageScheme === 'Y' ? 'Damage' : null,
      data.assureScheme === 'Y' ? 'Assure' : null,
    ].filter(Boolean);
    const insurance = schemes.length ? `Yes (${schemes.join(', ')})` : 'No';
    const dateOfShipment = val(formatDate(data.bookingDate));
    const bikeCc = trimStr(data.bikeCC ?? data.bikeCc ?? data.vehicleCc ?? data.cc);
    const bikeNumber = trimStr(data.bikeNumber ?? data.vehicleNumber ?? data.bikeRegNo);
    const total = rupees(data.priceDetails?.totalCharges ?? data.totalCharges);
    const price = total ? `${total} (incl. GST)` : '';
    const email = trimStr(data.senderEmail);

    // Details the booking is missing go under "Required Details" for the customer to send;
    // Bike Condition is never recorded, so it is always asked.
    const required = [
      ...(email ? [] : ['Email : ']),
      ...(bikeCc === '' ? ['Bike cc : '] : []),
      ...(bikeNumber === '' ? ['Bike Number : '] : []),
      'Bike Condition : Yes/No',
    ];

    return [
      `Date Of Shipment : ${dateOfShipment}`,
      `Name : ${val(data.senderName)}`,
      `Mobile Number : ${val(data.senderMobileNumber)}`,
      ...(email ? [`Email : ${email}`] : []),
      `From Location : ${val(data.fromLocation)}`,
      `To Location : ${val(data.toLocation)}`,
      `Service Type : ${getServiceType(data)} (Including Packing)`,
      `Insurance Opted : ${insurance}`,
      ...(bikeCc !== '' ? [`Bike cc : ${bikeCc}`] : []),
      ...(bikeNumber !== '' ? [`Bike Number : ${bikeNumber}`] : []),
      `Price : ${price}`,
      '',
      'Required Details:',
      ...required,
      '',
      'Pickup Address:',
      `${getFromAddress(data)}`,
      '',
      'Delivery Address :',
      `${getToAddress(data)}`,
      '',
      'Note: Bike RC & Aadhar soft copies are required',
      '',
      'Thanks',
      'movemybike.in',
      'Customer Support : 99000 49918',
    ].join('\n');
  };

  // Normalises an Indian mobile number to the wa.me format (91XXXXXXXXXX).
  const toWhatsAppNumber = (mobile) => {
    const digits = (mobile ?? '').toString().replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10) return '91' + digits;
    if (digits.length === 12 && digits.startsWith('91')) return digits;
    return digits;
  };

  const ShareButton = ({ data }) => {
    const [anchorEl, setAnchorEl] = useState(null);
    const [copied, setCopied] = useState(false);
    const open = Boolean(anchorEl);

    const openMenu = (e) => setAnchorEl(e.currentTarget);
    const closeMenu = () => setAnchorEl(null);

    const handleCopy = async () => {
      closeMenu();
      const ok = await copyToClipboard(buildShareText(data));
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    };

    const handleWhatsApp = () => {
      closeMenu();
      const number = toWhatsAppNumber(data.senderMobileNumber);
      const text = encodeURIComponent(buildShareText(data));
      const url = number
        ? `https://wa.me/${number}?text=${text}`
        : `https://wa.me/?text=${text}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    };

    return (
      <>
        <Tooltip title={copied ? 'Details copied' : 'Share booking details'}>
          <Button
            onClick={openMenu}
            size="small"
            startIcon={copied ? <CheckIcon sx={{ color: 'green' }} /> : <ShareIcon />}
            sx={{ fontSize: '11px' }}
          >
            {copied ? 'Copied' : 'Share'}
          </Button>
        </Tooltip>
        <Menu anchorEl={anchorEl} open={open} onClose={closeMenu}>
          <MenuItem onClick={handleWhatsApp}>
            <ListItemIcon><WhatsAppIcon fontSize="small" sx={{ color: '#25D366' }} /></ListItemIcon>
            <ListItemText>Send on WhatsApp</ListItemText>
          </MenuItem>
          <MenuItem onClick={handleCopy}>
            <ListItemIcon><ContentCopyIcon fontSize="small" /></ListItemIcon>
            <ListItemText>Copy details</ListItemText>
          </MenuItem>
        </Menu>
      </>
    );
  };

  const ExpandedComponent = ({ data }) => {
    const fromAddress = getFromAddress(data);
    const toAddress = getToAddress(data);
    return (
      <DetailPanel
        title={`Service Type : ${getServiceType(data)}`}
        action={<ShareButton data={data} />}
      >
        <DetailRow label="From Address">
          <b>{fromAddress}</b>
          {isRealAddress(fromAddress) && <CopyButton value={fromAddress} />}
        </DetailRow>
        <DetailRow label="To Address">
          <b>{toAddress}</b>
          {isRealAddress(toAddress) && <CopyButton value={toAddress} />}
        </DetailRow>
        <DetailRow label="Track ID">
          <b>{data.trackId || '-'}</b>
          {data.trackId && <CopyButton value={data.trackId} />}
        </DetailRow>
        <DetailRow label="Booking Date"><b>{formatDate(data.bookingDate) || '-'}</b></DetailRow>
        {data.status === STATUS.PP && (
          <DetailRow label="Postponed To"><b>{formatDate(data.postponedDate) || '-'}</b></DetailRow>
        )}
        <DetailRow label="Bike Number">
          <b>{data.bikeNumber || '-'}</b>
          {data.bikeNumber && <CopyButton value={data.bikeNumber} />}
        </DetailRow>
        <DetailRow label="Bike CC"><b>{data.bikeCC ?? data.bikeCc ?? '-'}</b></DetailRow>
        <DetailRow label="Schemes">
          <b>
            {[data.damageScheme === 'Y' ? 'Damage' : null, data.assureScheme === 'Y' ? 'Assure' : null]
              .filter(Boolean).join(', ') || 'None'}
          </b>
        </DetailRow>
        <DetailRow label="Created Date"><b>{formatDate(data.createDate)}</b></DetailRow>
        <DetailRow label="Ph Number">
          <b><ContactLinks mobile={data.senderMobileNumber} /></b>
          {data.senderMobileNumber && <CopyButton value={data.senderMobileNumber} />}
        </DetailRow>
        <DetailRow label="Email">
          <b>{data.senderEmail ? <a href={`mailto:${data.senderEmail}`}>{data.senderEmail}</a> : '-'}</b>
        </DetailRow>
        <DetailRow label="Total Amt"><b>{rupees(data.priceDetails?.totalCharges ?? data.totalCharges) || '-'}</b></DetailRow>
        <DetailRow label="Payment">
          <b style={{ color: isPaid(data) ? '#198754' : undefined }}>{paymentText(data)}</b>
        </DetailRow>
        {data.paymentTransactionId && (
          <DetailRow label="Transaction ID"><b>{data.paymentTransactionId}</b></DetailRow>
        )}
        <DetailRow label="Agent / Channel"><b>{agentChannelLongText(data) || '-'}</b></DetailRow>
        {showCommission && data.agentCommission != null && (
          <DetailRow label="Commission">
            <b>{rupees(data.agentCommission)}</b>{' '}
            ({commissionStatusOf(data.commissionStatus)?.label || '-'}
            {data.commissionPaidOn ? `, paid ${formatDate(data.commissionPaidOn)}` : ''}
            {data.commissionPaidRef ? `, ref ${data.commissionPaidRef}` : ''})
          </DetailRow>
        )}
      </DetailPanel>
    )
  };

  // ---- Chips, search, CSV ----------------------------------------------------
  const loadedRows = bookdata || [];
  const filterChips = [
    { key: FILTER_ALL, label: 'All', count: loadedRows.length },
    { key: FILTER_ATTENTION, label: 'Needs attention', count: loadedRows.filter(needsAttention).length, color: '#dc3545' },
    ...ALL_BOOKING_STATUSES
      .map((s) => ({ key: s.code, label: s.label, color: s.color,
        count: loadedRows.filter((r) => r.status === s.code).length }))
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

  const CSV_COLUMNS = [
    { header: 'Track ID', value: (r) => r.trackId },
    { header: 'Status', value: (r) => getBookingStatus(r.status).label },
    { header: 'Name', value: (r) => r.senderName },
    { header: 'Mobile Number', value: (r) => r.senderMobileNumber },
    { header: 'Email', value: (r) => r.senderEmail },
    { header: 'From', value: (r) => r.fromLocation },
    { header: 'To', value: (r) => r.toLocation },
    { header: 'Booking Date', value: (r) => formatDate(r.bookingDate) },
    { header: 'Service Type', value: (r) => getServiceType(r) },
    { header: 'Pickup Address', value: (r) => getFromAddress(r) },
    { header: 'Delivery Address', value: (r) => getToAddress(r) },
    { header: 'Bike Number', value: (r) => r.bikeNumber },
    { header: 'Bike CC', value: (r) => r.bikeCC ?? r.bikeCc },
    { header: 'Damage Scheme', value: (r) => (r.damageScheme === 'Y' ? 'Yes' : 'No') },
    { header: 'Assure Scheme', value: (r) => (r.assureScheme === 'Y' ? 'Yes' : 'No') },
    { header: 'GST', value: (r) => r.priceDetails?.taxamt },
    { header: 'Total', value: (r) => r.priceDetails?.totalCharges ?? r.totalCharges },
    { header: 'Payment Status', value: (r) => (isPaid(r) ? 'Paid' : 'Unpaid') },
    { header: 'Payment Mode', value: (r) => (isPaid(r) ? paymentModeLabel(r.paymentMode) : '') },
    { header: 'Agent / Channel', value: (r) => agentChannelText(r) },
    { header: 'Agent Name', value: (r) => r.bookingAgentName },
    ...(showCommission ? [
      { header: 'Commission (Rs)', value: (r) => r.agentCommission },
      { header: 'Commission Status', value: (r) => commissionStatusOf(r.commissionStatus)?.label },
    ] : []),
    { header: 'Created Date', value: (r) => formatDate(r.createDate) },
    { header: 'Created By', value: (r) => r.createdBy },
    { header: 'Last Updated Date', value: (r) => formatDate(r.lastUpdateDate) },
    { header: 'Last Updated By', value: (r) => r.lastUpdatedBy },
  ];
  const handleExport = () => {
    downloadCsv(`bookings-${dayjs().format('YYYY-MM-DD-HHmm')}.csv`, filteredRows, CSV_COLUMNS);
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

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: 4 }}>
        {filterChips.map((c) => {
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
          ? `Showing ${filteredRows.length} of ${loadedRows.length} bookings on this page. Filters, search and export apply to this page only.`
          : 'Filters, search and export apply to the bookings on this page only.'}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '8px' }}>
        {/* City Managers don't export booking data (customer details) to files. */}
        {canWriteBookings && (
          <Tooltip title={filtering ? 'Download the filtered bookings as CSV' : 'Download the bookings on this page as CSV'}>
            <span>
              <Button size="small" startIcon={<FileDownloadIcon />} onClick={handleExport}
                disabled={filteredRows.length === 0} sx={{ fontSize: '11px' }}>
                Export CSV
              </Button>
            </span>
          </Tooltip>
        )}
        {canWriteBookings && (
          <AddEnquirypopup fdata={formCityData} tdata={toCityData} bType="booking" onAdded={onBookingAdded} />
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
          title={<span>ALL Bookings<CountBadge count={paginationServer ? paginationTotalRows : loadedRows.length} /></span>}
          columns={visibleColumns}
          data={filteredRows}
          noDataComponent={filtering
            ? <div className="p-3">No bookings on this page match the filter or search.</div>
            : <div className="p-3">There are no bookings to display.</div>}
          conditionalRowStyles={[
            { when: (row) => needsAttention(row), style: { backgroundColor: '#fdecea' } },
          ]}
          expandableRows expandableRowsComponent={ExpandedComponent}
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

      {/* Dialog for Approve */}
      <Dialog open={dialogOpen} onClose={handleCloseDialog} fullWidth maxWidth="sm">
        <DialogTitle sx={{ pb: 0.5 }}>Update Booking Status</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {selectedRow?.trackId ? <><strong>{selectedRow.trackId}</strong> · </> : null}
            {selectedRow?.senderName ? <>{selectedRow.senderName} · </> : null}
            Current status:{' '}
            <strong style={{ color: getBookingStatus(selectedRow?.status).color }}>
              {getBookingStatus(selectedRow?.status).label}
            </strong>
          </Typography>

          <Stack spacing={2.5}>
            <FormControl fullWidth size="small">
              <InputLabel id="approve-status-label">Status</InputLabel>
              <Select
                labelId="approve-status-label"
                label="Status"
                value={selectedStatus}
                onChange={handleStatusChange}
                displayEmpty
              >
                <MenuItem value="" disabled>
                  Select Status
                </MenuItem>
                {/* The booking's current status is hidden. "Ready for Pickup" (RP)
                    only shows for door pickups, "Out for Delivery" (OD) only for
                    door deliveries. */}
                {allowedNextStatuses(selectedRow)
                  .map(({ code, label }) => (
                    <MenuItem key={code} value={code}>
                      {label}
                    </MenuItem>
                  ))}
              </Select>
            </FormControl>

            {isPostponed && (
              <Box
                sx={{
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 1,
                  p: 2,
                  bgcolor: "action.hover",
                }}
              >
                <Typography
                  variant="subtitle2"
                  sx={{ mb: 1.5, color: "warning.dark" }}
                >
                  Postponement details
                </Typography>
                <Stack spacing={2}>
                  <LocalizationProvider dateAdapter={AdapterDayjs}>
                    <DatePicker
                      label="Postponed Date"
                      value={postponedDate ? dayjs(postponedDate) : null}
                      onChange={(val) =>
                        setPostponedDate(val ? val.format("YYYY-MM-DD") : "")
                      }
                      minDate={dayjs()}
                      disablePast
                      format="DD-MM-YYYY"
                      slotProps={{
                        textField: {
                          size: "small",
                          fullWidth: true,
                          required: true,
                          error: !postponedDate,
                          helperText: !postponedDate
                            ? "Please select a future date"
                            : " ",
                        },
                      }}
                    />
                  </LocalizationProvider>
                </Stack>
              </Box>
            )}

            {/* Comments for every status; a reason is required for Cancelled / On Hold / No Response. */}
            {selectedStatus && (
              <TextField
                label={reasonRequired ? "Reason (required)" : "Comments (optional)"}
                placeholder={reasonRequired ? "Why is this booking being moved to this status?" : "Add a note about this change"}
                fullWidth
                multiline
                minRows={2}
                maxRows={4}
                size="small"
                value={approveComments}
                onChange={(e) => setApproveComments(e.target.value)}
                error={reasonRequired && !trimStr(approveComments)}
                helperText={reasonRequired && !trimStr(approveComments) ? "Enter a reason" : " "}
              />
            )}
            {approveError && <Alert severity="error">{approveError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={handleCloseDialog} disabled={approveSaving}>Cancel</Button>
          <Button
            onClick={handleSubmit}
            variant="contained"
            color="primary"
            startIcon={approveSaving ? <CircularProgress size={14} color="inherit" /> : null}
            disabled={
              approveSaving ||
              !selectedStatus ||
              (isPostponed && (!postponedDate || postponedDate < todayStr)) ||
              (reasonRequired && !trimStr(approveComments))
            }
          >
            {approveSaving ? 'Saving...' : 'Update Status'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog for Payment */}
      <Dialog open={!!paymentRow} onClose={closePaymentDialog} fullWidth maxWidth="xs">
        <DialogTitle sx={{ pb: 0.5 }}>Record Payment</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {paymentRow?.trackId ? <><strong>{paymentRow.trackId}</strong> · </> : null}
            {paymentRow?.senderName ? <>{paymentRow.senderName} · </> : null}
            Total: <strong>{rupees(paymentRow?.priceDetails?.totalCharges ?? paymentRow?.totalCharges) || '-'}</strong>
          </Typography>
          <Stack spacing={2}>
            <FormControl>
              <FormLabel id="payment-status-label" sx={{ fontSize: 13 }}>Payment received</FormLabel>
              <RadioGroup row aria-labelledby="payment-status-label" value={paymentStatus}
                onChange={(e) => {
                  setPaymentStatus(e.target.value);
                  if (e.target.value !== PAYMENT_STATUS.PAID) setPaymentMode("");
                  setPaymentError("");
                }}>
                <FormControlLabel value={PAYMENT_STATUS.PAID} control={<Radio size="small" />} label="Paid" />
                <FormControlLabel value={PAYMENT_STATUS.UNPAID} control={<Radio size="small" />} label="Unpaid" />
              </RadioGroup>
            </FormControl>
            {paymentStatus === PAYMENT_STATUS.PAID && (
              <FormControl error={paymentModeMissing}>
                <FormLabel id="payment-mode-label" sx={{ fontSize: 13 }}>Payment mode</FormLabel>
                <RadioGroup row aria-labelledby="payment-mode-label" value={paymentMode}
                  onChange={(e) => { setPaymentMode(e.target.value); setPaymentError(""); }}>
                  {PAYMENT_MODES.map((m) => (
                    <FormControlLabel key={m.code} value={m.code} control={<Radio size="small" />} label={m.label} />
                  ))}
                </RadioGroup>
                {paymentModeMissing && (
                  <Typography variant="caption" color="error">Select Online or Cash</Typography>
                )}
              </FormControl>
            )}
            {/* Online, not yet paid: a UPI QR for the customer to scan, with the amount filled in. */}
            {isOnlinePaid && paymentRow && !isPaid(paymentRow) && (() => {
              const total = paymentRow.priceDetails?.totalCharges ?? paymentRow.totalCharges;
              return (
                <Box sx={{ textAlign: 'center', border: '1px solid #e0e0e0', borderRadius: 2, p: 2 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
                    Customer: scan to pay {rupees(total) || ''}
                  </Typography>
                  <Box sx={{ display: 'inline-block', p: 1, bgcolor: '#fff' }}>
                    <QRCodeSVG value={upiPaymentLink({ amount: total, note: UPI_PAYMENT_NOTE })}
                      size={200} level="M" includeMargin
                      title={`UPI payment to ${UPI_PAYEE_NAME}`} />
                  </Box>
                  <Typography variant="caption" display="block" sx={{ mt: 0.5 }}>
                    <strong>{UPI_ID}</strong><br />{UPI_PAYEE_NAME}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                    Any UPI app: GPay, PhonePe, Paytm, BHIM. After paying, enter the transaction ID from
                    the customer's app below.
                  </Typography>
                </Box>
              );
            })()}
            {isOnlinePaid && (
              <TextField size="small" fullWidth autoComplete="off"
                label="Transaction ID (optional)"
                placeholder="UPI / bank reference"
                value={transactionId}
                inputProps={{ maxLength: 100 }}
                onChange={(e) => { setTransactionId(e.target.value); setPaymentError(""); }} />
            )}
            {paymentError && <Alert severity="error">{paymentError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closePaymentDialog} disabled={paymentSaving}>Cancel</Button>
          <Button
            onClick={handlePaymentSubmit}
            variant="contained"
            color="primary"
            startIcon={paymentSaving ? <CircularProgress size={14} color="inherit" /> : null}
            disabled={paymentSaving || paymentModeMissing || paymentUnchanged}
          >
            {paymentSaving ? 'Saving...' : 'Save Payment'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" onClose={() => setToast('')} sx={{ width: '100%' }}>{toast}</Alert>
      </Snackbar>
    </>
  );
}

export { FILTER_ATTENTION };
export default OrderView;