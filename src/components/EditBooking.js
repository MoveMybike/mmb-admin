import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Button, TextField,
  Select, MenuItem, FormControl, InputLabel, FormControlLabel, Switch, Checkbox,
  Tabs, Tab, Box, Badge, Alert, Snackbar, Autocomplete, InputAdornment, Chip,
} from "@mui/material";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { ALL_BOOKING_STATUSES } from "../constants/bookingStatus";
import { logError } from "../utils/logError";
import { fromAddressText, toAddressText, ADDRESS_MAX } from "../utils/address";
import { isAdmin, isAdminOrOperator } from "../common/roles";
import { loadAgentsOnce } from "./AgentFilterSelect";
import { agentChannelLongText, CommissionStatusChip } from "./AgentChannel";
import "../App.css";

const PICKUP_OPTIONS = { 201: "Station", 202: "Door" };
const DELIVERY_OPTIONS = { 209: "Station", 208: "Door" };
const DOOR_PICKUP = 202;
const DOOR_DELIVERY = 208;
const STATION_PICKUP = 201;
const STATION_DELIVERY = 209; // older bookings may store 207: anything that is not Door is Station
const GST_RATE = 0.18;
// Charge for a door pickup or a door delivery, as used when a booking is created.
const DOOR_SERVICE_CHARGE = 600;

// Mirrors the backend status rules (BookingEditor):
// - terminal bookings accept only a reason;
// - route, booking date, addresses and service type change only while Open, Confirmed or Postponed;
// - charges and damage/assurance schemes change only while Open or Confirmed.
const TERMINAL_STATUSES = ['CL', 'CN', 'DL'];
const ROUTE_STATUSES = ['OP', 'BC', 'PP'];
const PRICE_STATUSES = ['OP', 'BC'];

// Each address is one free-text field holding the full address.
const FROM_ADDRESS_KEY = 'addressDoorpick';
const TO_ADDRESS_KEY = 'addressDoordel';
// The charge components the user can edit. Tax and total are calculated by the server.
const PRICE_COMPONENTS = [
  ["frieghtCharges", "Freight Charges"],
  ["pickupCharge", "Pickup Charge"],
  ["deliveryCharge", "Delivery Charge"],
  ["doordelCharge", "Door Delivery Charge"],
  ["damageCharge", "Damage Charge"],
];
// Flat store discount, subtracted from the sum of PRICE_COMPONENTS before GST.
const DISCOUNT_FIELD = ["discountAmount", "Store Discount"];
const ALL_PRICE_FIELDS = [...PRICE_COMPONENTS, DISCOUNT_FIELD];

// Which tab each validated field lives on, so errors can mark the tab. Reason sits below the tabs.
const FIELD_TAB = {
  senderName: 0, senderMobileNumber: 0, senderEmail: 0,
  fromLocation: 0, toLocation: 0, bookingDate: 0,
  bikeNumber: 1, bikeCC: 1,
  [FROM_ADDRESS_KEY]: 2, [TO_ADDRESS_KEY]: 2,
  agentCommission: 3,
  ...Object.fromEntries(ALL_PRICE_FIELDS.map(([k]) => [k, 3])),
};

// Human labels for the "what changed" summary.
const CHANGE_LABELS = {
  senderName: 'Sender Name', senderEmail: 'Email', senderMobileNumber: 'Mobile',
  bikeNumber: 'Bike Number', bikeCC: 'Bike CC',
  fromLocation: 'From Location', toLocation: 'To Location', bookingDate: 'Booking Date',
  damageScheme: 'Damage Scheme', assureScheme: 'Assure Scheme',
  doorPickup: 'Pickup Type', doorDelivery: 'Delivery Type',
  fromAdress: 'Pickup Address', toAdress: 'Delivery Address', reason: 'Reason',
  bookingAgentId: 'Booking Agent', agentCommission: 'Commission',
};

// Deep-ish clone so edits don't mutate the table row until save succeeds.
const cloneBooking = (row) => ({
  ...row,
  // The form edits the single full-address text (built from the old parts for older bookings).
  fromAdress: { [FROM_ADDRESS_KEY]: fromAddressText(row.fromAdress) },
  toAdress: { [TO_ADDRESS_KEY]: toAddressText(row.toAdress) },
  // Charges missing on the booking (e.g. deliveryCharge, never set by Add Booking) start at 0.
  priceDetails: {
    ...(row.priceDetails || {}),
    ...Object.fromEntries(ALL_PRICE_FIELDS.map(([k]) => [k, priceValue(row.priceDetails?.[k])])),
  },
});

// A charge for comparison: blank or missing counts as 0.
function priceValue(v) {
  return norm(v) === '' ? '0' : norm(v);
}

// Blank and missing are the same thing when comparing values.
const norm = (v) => (v === undefined || v === null ? '' : String(v).trim());

// Only what changed is sent: null = unchanged, '' = clear the value, otherwise the new value.
const changed = (current, original) =>
  norm(current) === norm(original) ? null : norm(current);

// The address object to send ({ [key]: text }); null when the address did not change.
const changedAddress = (current, original, key) => {
  const v = changed(current, original);
  return v === null ? null : { [key]: v };
};

const statusLabel = (code) => ALL_BOOKING_STATUSES.find((s) => s.code === code)?.label ?? code;
// Same colour the status column in the bookings table uses; neutral grey for unknown codes.
const statusColor = (code) => ALL_BOOKING_STATUSES.find((s) => s.code === code)?.color ?? '#6c757d';

// Today's date in the browser's local time zone (toISOString would give the UTC date).
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const findCityId = (cities, name) => {
  const n = norm(name).toLowerCase();
  if (!n) return null;
  return (cities || []).find((c) => norm(c.location).toLowerCase() === n)?.id ?? null;
};

const priceNumber = (form, key) => Number(norm(form.priceDetails?.[key])) || 0;

// A door pickup with no address on file means the customer still has to be contacted for it.
const initialContactCustomer = (row) =>
  Number(row.pickupType) === DOOR_PICKUP && !fromAddressText(row.fromAdress);

// Same rule for the delivery side: a door delivery with no address on file.
const initialContactCustomerDelivery = (row) =>
  Number(row.deliveryType) === DOOR_DELIVERY && !toAddressText(row.toAdress);

// Builds the BookingEditRequest body (only what changed) plus a summary of the changes.
// autoRate: the commission rate of the agent just picked (filled into the form automatically).
const buildPayload = (form, row, { contactCustomer, contactCustomerDelivery, autoRate }) => {
  const isDoorPickup = Number(form.pickupType) === DOOR_PICKUP;
  const isDoorDelivery = Number(form.deliveryType) === DOOR_DELIVERY;
  // Only a Door <-> Station switch is a change; station codes differ between older and newer bookings.
  const pickupChanged = isDoorPickup !== (Number(row.pickupType) === DOOR_PICKUP);
  const deliveryChanged = isDoorDelivery !== (Number(row.deliveryType) === DOOR_DELIVERY);

  const payload = {
    bookingId: row.id ?? row.bookingId,
    senderName: changed(form.senderName, row.senderName),
    senderEmail: changed(form.senderEmail, row.senderEmail),
    senderMobileNumber: changed(form.senderMobileNumber, row.senderMobileNumber),
    bikeNumber: changed(form.bikeNumber, row.bikeNumber),
    bikeCC: changed(form.bikeCC, row.bikeCC),
    fromLocation: changed(form.fromLocation, row.fromLocation),
    toLocation: changed(form.toLocation, row.toLocation),
    bookingDate: changed(form.bookingDate, row.bookingDate),
    damageScheme: changed(form.damageScheme, row.damageScheme),
    assureScheme: changed(form.assureScheme, row.assureScheme),
    // The backend takes door/hub as booleans; null leaves the service type unchanged.
    doorPickup: pickupChanged ? isDoorPickup : null,
    doorDelivery: deliveryChanged ? isDoorDelivery : null,
    // Door pickup saved without an address: the customer is contacted for it instead.
    contactCustomerPickup: isDoorPickup && contactCustomer ? true : null,
    contactCustomerDelivery: isDoorDelivery && contactCustomerDelivery ? true : null,
    // Reads from and writes to mmb_booking.reason: only sent when it differs from the stored value.
    reason: changed(form.reason, row.reason),
    // Address edits only count for a door service whose address is not left to the customer.
    fromAdress: isDoorPickup && !contactCustomer
      ? changedAddress(form.fromAdress?.[FROM_ADDRESS_KEY], fromAddressText(row.fromAdress), FROM_ADDRESS_KEY) : null,
    toAdress: isDoorDelivery && !contactCustomerDelivery
      ? changedAddress(form.toAdress?.[TO_ADDRESS_KEY], toAddressText(row.toAdress), TO_ADDRESS_KEY) : null,
    priceDetails: null,
    // Booking agent: 0 = no agent. Commission: sent only when changed by hand (a new agent's own rate
    // is applied by the server, so picking an agent alone needs no reason).
    bookingAgentId: null,
    agentCommission: null,
  };

  const agentBefore = row.bookingAgentId ? String(row.bookingAgentId) : '';
  const agentAfter = form.bookingAgentId ? String(form.bookingAgentId) : '';
  const agentChanged = agentAfter !== agentBefore;
  if (agentChanged) payload.bookingAgentId = agentAfter ? Number(agentAfter) : 0;
  const commissionAfter = norm(form.agentCommission);
  const commissionIsAutoRate = agentChanged && commissionAfter === norm(autoRate);
  if (agentAfter && commissionAfter !== '' && commissionAfter !== norm(row.agentCommission) && !commissionIsAutoRate) {
    payload.agentCommission = Number(commissionAfter);
  }

  const priceChanged = ALL_PRICE_FIELDS.some(
    ([k]) => priceValue(form.priceDetails?.[k]) !== priceValue(row.priceDetails?.[k]));
  const routeChanged = payload.fromLocation !== null || payload.toLocation !== null;
  const routeOrServiceChanged = routeChanged || pickupChanged || deliveryChanged;
  // The backend recalculates totals from the components, so send all of them whenever any of them
  // (or the route / service type) changes.
  if (priceChanged || routeOrServiceChanged) {
    payload.priceDetails = Object.fromEntries(
      ALL_PRICE_FIELDS.map(([k]) => [k, norm(form.priceDetails?.[k])]));
  }

  const changes = Object.entries(CHANGE_LABELS)
    .filter(([k]) => payload[k] !== null)
    .map(([, label]) => label);
  if (priceChanged) changes.push('Price');

  return {
    payload,
    changes,
    priceChanged,
    routeChanged,
    pickupChanged,
    deliveryChanged,
    // Changes that affect money or schedule must say why.
    needsReason: priceChanged || routeOrServiceChanged || payload.bookingDate !== null
      || payload.agentCommission !== null,
  };
};

const TabPanel = ({ value, index, children }) => (
  <Box hidden={value !== index} sx={{ pt: 2 }}>
    {value === index && <div className="row">{children}</div>}
  </Box>
);

const rupee = { startAdornment: <InputAdornment position="start">₹</InputAdornment> };

const EditBooking = ({ row, onUpdated, fromCities = [], toCities = [] }) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(0);
  const [form, setForm] = useState(cloneBooking(row));
  const [priceEditable, setPriceEditable] = useState(false);
  const [contactCustomer, setContactCustomer] = useState(false);
  const [contactCustomerDelivery, setContactCustomerDelivery] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [routeNotice, setRouteNotice] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const [toast, setToast] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const lookupId = useRef(0);
  const freightAutoFilled = useRef(false);

  // Stored status decides what may be edited (the status itself is changed via approval, not here).
  const isTerminal = TERMINAL_STATUSES.includes(row.status);
  const canEditRoute = ROUTE_STATUSES.includes(row.status);
  const canEditPrice = PRICE_STATUSES.includes(row.status);

  // Address fields follow the service type: pickup address only for door pickup, delivery address only for door delivery.
  const isDoorPickup = Number(form.pickupType) === DOOR_PICKUP;
  const isDoorDelivery = Number(form.deliveryType) === DOOR_DELIVERY;

  // A new booking date can only be today or later, even if the current one is in the past.
  const today = localToday();

  const fromCityNames = useMemo(
    () => [...new Set((fromCities || []).map((c) => c.location).filter(Boolean))], [fromCities]);
  const toCityNames = useMemo(
    () => [...new Set((toCities || []).map((c) => c.location).filter(Boolean))], [toCities]);

  // Booking agent and commission: Admin / Operator change the agent, only Admin the commission.
  // Neither can change once the commission has been paid.
  const canPickAgent = isAdminOrOperator();
  const canEditCommission = isAdmin();
  const commissionPaid = Boolean(row.commissionPaidOn);
  const [agents, setAgents] = useState([]);
  const [autoRate, setAutoRate] = useState(null);
  useEffect(() => {
    if (open && canPickAgent) loadAgentsOnce().then(setAgents);
  }, [open, canPickAgent]);
  const handleAgentChange = (value) => {
    const agent = agents.find((a) => String(a.id) === String(value));
    const rate = agent ? String(agent.commissionAmount ?? 0) : '';
    setAutoRate(agent ? rate : null);
    setForm((f) => ({ ...f, bookingAgentId: value || null, agentCommission: agent ? rate : null }));
  };

  const summary = buildPayload(form, row, { contactCustomer, contactCustomerDelivery, autoRate });
  const hasChanges = summary.changes.length > 0;
  // The customer email is only for price or booking date changes (a route or service type change
  // changes the price too). The server sends it only if the total or the date really changed.
  const emailWorthy = summary.priceChanged || summary.routeChanged || summary.pickupChanged
    || summary.deliveryChanged || summary.payload.bookingDate !== null;
  const customerEmail = norm(form.senderEmail);
  const canSendEmail = emailWorthy && !!customerEmail;

  const setField = (name, value) =>
    setForm((f) => ({ ...f, [name]: value }));
  const setNested = (group, name, value) =>
    setForm((f) => ({ ...f, [group]: { ...f[group], [name]: value } }));

  // When the route changes, look up the standard freight for the new route and open the price tab for review.
  useEffect(() => {
    if (!open || !canEditRoute) return;
    const routeChanged = norm(form.fromLocation) !== norm(row.fromLocation)
      || norm(form.toLocation) !== norm(row.toLocation);
    const requestId = ++lookupId.current;

    if (!routeChanged) {
      setRouteNotice('');
      if (freightAutoFilled.current) {
        freightAutoFilled.current = false;
        setNested('priceDetails', 'frieghtCharges', row.priceDetails?.frieghtCharges ?? '');
      }
      return;
    }
    if (!canEditPrice) {
      setRouteNotice(`Route changed. Charges cannot be edited while the booking is ${statusLabel(row.status)}.`);
      return;
    }
    setPriceEditable(true);
    const fromId = findCityId(fromCities, form.fromLocation);
    const toId = findCityId(toCities, form.toLocation);
    if (!fromId || !toId) {
      setRouteNotice('Route changed. This route is not in the price list: enter Freight Charges manually in Price Details.');
      return;
    }
    setRouteNotice('Route changed. Looking up Freight Charges…');
    userService.getFromAndToCitiesPrice(fromId, toId).then((data) => {
      if (requestId !== lookupId.current) return; // a newer route was chosen meanwhile
      const freight = Number(data);
      if (data !== undefined && data !== null && data !== '' && Number.isFinite(freight)) {
        freightAutoFilled.current = true;
        setNested('priceDetails', 'frieghtCharges', String(Math.round(freight)));
        setRouteNotice(`Route changed. Freight Charges set to ₹${Math.round(freight)} from the price list: review Price Details.`);
      } else {
        setRouteNotice('Route changed. No price found for this route: enter Freight Charges manually in Price Details.');
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.fromLocation, form.toLocation]);

  const handleOpen = () => {
    setForm(cloneBooking(row));
    setAutoRate(null);
    setErrors({});
    setFormError('');
    setSaveError('');
    setRouteNotice('');
    freightAutoFilled.current = false;
    setTab(0);
    setPriceEditable(false);
    setSendEmail(false);
    setContactCustomer(initialContactCustomer(row));
    setContactCustomerDelivery(initialContactCustomerDelivery(row));
    setOpen(true);
  };
  const closeNow = () => {
    lookupId.current++; // ignore any price lookup still in flight
    setConfirmClose(false);
    setOpen(false);
  };
  const handleClose = () => {
    if (saving) return;
    if (hasChanges) setConfirmClose(true);
    else closeNow();
  };

  // Changing pickup/delivery type moves its charge with it (same rule as booking creation:
  // door = ₹600, station = ₹0). Going back to the booking's original type restores its original charge.
  const handleServiceTypeChange = (name, value) => {
    setField(name, value);
    if (!canEditPrice) return;
    setPriceEditable(true);
    const isPickup = name === 'pickupType';
    const chargeKey = isPickup ? 'pickupCharge' : 'doordelCharge';
    const doorCode = isPickup ? DOOR_PICKUP : DOOR_DELIVERY;
    // Compare Door vs Station, not raw codes: older bookings store other station codes (e.g. 207).
    const newIsDoor = Number(value) === doorCode;
    const originalIsDoor = Number(isPickup ? row.pickupType : row.deliveryType) === doorCode;
    const charge = newIsDoor === originalIsDoor
      ? norm(row.priceDetails?.[chargeKey]) || '0' // back to the original type: original charge
      : (newIsDoor ? DOOR_SERVICE_CHARGE : 0);     // Door = ₹600, Station = ₹0
    setNested('priceDetails', chargeKey, String(charge));
  };

  const validate = (payload) => {
    const e = {};
    // Validate only what is being sent, so a legacy value the user did not touch never blocks a save.
    if (payload.senderName === '') e.senderName = 'Sender name is required';
    if (payload.senderEmail && !/^\S+@\S+\.\S+$/.test(payload.senderEmail)) {
      e.senderEmail = 'Enter a valid email address';
    }
    if (payload.senderMobileNumber !== null && !/^\d{10}$/.test(payload.senderMobileNumber)) {
      e.senderMobileNumber = 'Mobile number must be 10 digits';
    }
    if (payload.fromLocation === '') e.fromLocation = 'From location is required';
    if (payload.toLocation === '') e.toLocation = 'To location is required';
    if (norm(form.fromLocation) && norm(form.fromLocation).toLowerCase() === norm(form.toLocation).toLowerCase()
        && (payload.fromLocation !== null || payload.toLocation !== null)) {
      e.toLocation = 'To location must differ from From location';
    }
    if (payload.bookingDate === '') e.bookingDate = 'Booking date is required';
    else if (payload.bookingDate !== null && payload.bookingDate < today) {
      e.bookingDate = 'Booking date must be today or a later date';
    }
    // A door service must have a full address unless the customer is to be contacted for it.
    if (isDoorPickup && !contactCustomer && !norm(form.fromAdress?.[FROM_ADDRESS_KEY])) {
      e[FROM_ADDRESS_KEY] = 'Enter the full pickup address, or turn on "Contact customer"';
    }
    if (isDoorDelivery && !contactCustomerDelivery && !norm(form.toAdress?.[TO_ADDRESS_KEY])) {
      e[TO_ADDRESS_KEY] = 'Enter the full delivery address, or turn on "Contact customer"';
    }
    if (payload.priceDetails) {
      ALL_PRICE_FIELDS.forEach(([k, label]) => {
        if (!/^\d+$/.test(norm(form.priceDetails?.[k]))) e[k] = `${label} must be a whole number of zero or more`;
      });
      if (!e[DISCOUNT_FIELD[0]]) {
        const chargeTotal = PRICE_COMPONENTS.reduce((sum, [k]) => sum + priceNumber(form, k), 0);
        if (priceNumber(form, DISCOUNT_FIELD[0]) > chargeTotal) {
          e[DISCOUNT_FIELD[0]] = `Cannot exceed the charge total (₹${chargeTotal})`;
        }
      }
    }
    if (summary.needsReason && !norm(form.reason)) {
      e.reason = 'A reason is required when price, route, service type or booking date changes';
    } else if (summary.needsReason && payload.reason === null && norm(form.reason) === norm(row.reason)) {
      e.reason = 'Enter a new reason for this change';
    }
    return e;
  };

  // The row merge for the table: the values just saved, overlaid with whatever booking data the server returned.
  const buildRowPatch = (payload, updated) => {
    const patch = {};
    ['senderName', 'senderEmail', 'senderMobileNumber', 'bikeNumber', 'bikeCC', 'fromLocation',
      'toLocation', 'bookingDate', 'damageScheme', 'assureScheme', 'reason'].forEach((k) => {
      if (payload[k] !== null) patch[k] = payload[k];
    });
    if (payload.doorPickup !== null) patch.pickupType = Number(form.pickupType);
    if (payload.doorDelivery !== null) patch.deliveryType = Number(form.deliveryType);
    // The server drops the old address parts when the full address is saved, so the row does too.
    if (payload.fromAdress) patch.fromAdress = { ...payload.fromAdress };
    if (payload.toAdress) patch.toAdress = { ...payload.toAdress };
    if (payload.priceDetails) patch.priceDetails = { ...(row.priceDetails || {}), ...payload.priceDetails };

    const server = updated?.booking
      ?? (updated && (updated.id !== undefined || updated.bookingId !== undefined) ? updated : null);
    if (server) {
      const { changedFields, ...rest } = server;
      Object.assign(patch, rest);
    }
    return patch;
  };

  const handleSubmit = async () => {
    setFormError('');
    setSaveError('');
    const { payload } = summary;

    if (!hasChanges) {
      setErrors({});
      setFormError('No changes to save');
      return;
    }
    const e = validate(payload);
    setErrors(e);
    const firstKey = Object.keys(e)[0];
    if (firstKey) {
      if (FIELD_TAB[firstKey] !== undefined) setTab(FIELD_TAB[firstKey]);
      setFormError('Fix the highlighted fields');
      return;
    }

    if (payload.priceDetails) {
      payload.priceDetails = Object.fromEntries(
        ALL_PRICE_FIELDS.map(([k]) => [k, priceNumber(form, k)]));
    }

    const emailRequested = sendEmail && canSendEmail;
    try {
      setSaving(true);
      const updated = await userService.updateBooking(
        emailRequested ? { ...payload, sendEmail: true } : payload);
      const changedFields = updated?.changedFields ?? [];
      const rowKey = row.id ?? row.bookingId;
      if (onUpdated) onUpdated(rowKey, buildRowPatch(payload, updated));
      let emailNote = '';
      if (emailRequested) {
        if (updated?.emailQueued === true) emailNote = ` Email sent to ${customerEmail}.`;
        else if (updated?.emailQueued === false) emailNote = ' No email sent: the total price and booking date did not change.';
        // undefined: a server without the email option; say nothing rather than guess.
      }
      setToast(changedFields.length
        ? `Booking ${row.trackId ?? ''} updated: ${changedFields.join(', ')}.${emailNote}`
        : `No changes were made.${emailNote}`);
      closeNow();
    } catch (err) {
      logError('Failed to update booking', err);
      // Keep the dialog open so the edits are not lost.
      setSaveError(getFriendlyErrorMessage(err, 'Failed to update booking. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const fieldError = (name) => (errors[name] ? { error: true, helperText: errors[name] } : {});

  // Simple text field bound to a top-level form key.
  const text = (name, label, extra = {}, transform = (v) => v) => (
    <div className="form-group col-md-4" key={name}>
      <TextField fullWidth variant="standard" margin="normal" autoComplete="off" label={label}
        value={form[name] ?? ''} onChange={(e) => setField(name, transform(e.target.value))}
        {...fieldError(name)} {...extra} />
    </div>
  );

  const cityField = (name, label, options) => (
    <div className="form-group col-md-4" key={name}>
      <Autocomplete
        freeSolo
        options={options}
        disabled={!canEditRoute}
        value={form[name] ?? ''}
        inputValue={form[name] ?? ''}
        onInputChange={(e, v) => setField(name, v ?? '')}
        renderInput={(params) => (
          <TextField {...params} fullWidth variant="standard" margin="normal" label={label}
            {...fieldError(name)} />
        )}
      />
    </div>
  );

  const addressSection = (title, name, group, isDoor, contact, setContact, kind) => (
    <>
      <h6 className="mt-3"><b>{title}</b></h6>
      {!isDoor ? (
        <div className="text-muted mb-2">Station {kind}: no address needed.</div>
      ) : (
        <>
          <div className="mb-2">
            <FormControlLabel
              control={<Switch checked={contact} disabled={!canEditRoute}
                onChange={(e) => setContact(e.target.checked)} />}
              label={`Contact customer for the ${kind} address`} />
            {contact && (
              <div className="text-muted" style={{ fontSize: 13 }}>
                The customer will be contacted for the address; the address below is not saved.
              </div>
            )}
          </div>
          <div className="form-group">
            <TextField fullWidth multiline minRows={2} maxRows={5} variant="standard" margin="normal"
              autoComplete="off" label="Full address"
              placeholder="House / street, landmark, locality, city, state, pin code"
              value={form[group]?.[name] ?? ''} disabled={!canEditRoute || contact}
              inputProps={{ maxLength: ADDRESS_MAX }}
              onChange={(e) => setNested(group, name, e.target.value)}
              {...fieldError(name)} />
          </div>
        </>
      )}
    </>
  );

  // Live estimate of the new totals; the server makes the final calculation.
  const chargeTotal = PRICE_COMPONENTS.reduce((sum, [k]) => sum + priceNumber(form, k), 0);
  const taxable = Math.max(0, chargeTotal - priceNumber(form, DISCOUNT_FIELD[0]));
  const estTax = Math.round(taxable * GST_RATE * 100) / 100;
  const estTotal = Math.round((taxable + estTax) * 100) / 100;

  const tabHasError = (index) => Object.keys(errors).some((k) => FIELD_TAB[k] === index);
  const tabLabel = (label, index) => (
    <Badge color="error" variant="dot" invisible={!tabHasError(index)}>
      <span style={{ paddingRight: 6 }}>{label}</span>
    </Badge>
  );

  const notices = [];
  if (routeNotice) notices.push(routeNotice);
  if ((summary.pickupChanged || summary.deliveryChanged) && canEditPrice) {
    notices.push(`Service type changed: Pickup Charge ₹${priceNumber(form, 'pickupCharge')}, `
      + `Door Delivery Charge ₹${priceNumber(form, 'doordelCharge')}. New total ≈ ₹${estTotal}. Review in Price Details.`);
  }

  return (
    <>
      <Button className="btnRed-outlined" onClick={handleOpen} sx={{ fontSize: '10px' }}>
        Edit
      </Button>

      <Dialog fullWidth maxWidth="md" open={open} onClose={handleClose}>
        <DialogTitle>
          Edit Booking {form.trackId ? `- ${form.trackId}` : ''}
          <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap' }}>
            <Chip size="small" label={`Status: ${statusLabel(row.status)}`}
              sx={{
                bgcolor: statusColor(row.status),
                color: '#fff',
                fontWeight: 600,
                border: '1px solid rgba(255,255,255,0.7)',
              }} />
            <Chip size="small" label={`Total: ₹${row.totalCharges ?? '-'}`}
              sx={{ bgcolor: '#fff', color: '#58151b', fontWeight: 700 }} />
          </Box>
        </DialogTitle>
        <DialogContent className="mt-2">
          {isTerminal && (
            <Alert severity="warning" sx={{ mb: 1 }}>
              This booking is {statusLabel(row.status)} and can no longer be edited. You can still record a reason
              {canPickAgent ? ' and change the booking agent / commission (Price Details tab)' : ''}.
            </Alert>
          )}
          {!isTerminal && !canEditRoute && (
            <Alert severity="info" sx={{ mb: 1 }}>
              Route, booking date, addresses and service type are locked while the booking is {statusLabel(row.status)}.
            </Alert>
          )}
          {notices.map((n) => (
            <Alert key={n} severity="info" sx={{ mb: 1 }}>{n}</Alert>
          ))}

          <Tabs
            value={tab}
            onChange={(e, v) => setTab(v)}
            variant="scrollable"
            scrollButtons="auto"
          >
            <Tab label={tabLabel('Shipment Information', 0)} />
            <Tab label={tabLabel('Items Details', 1)} />
            <Tab label={tabLabel('Address Details', 2)} />
            <Tab label={tabLabel('Price Details', 3)} />
          </Tabs>

          {/* Tab 1 - Shipment Information */}
          <TabPanel value={tab} index={0}>
            {text('senderName', 'Sender Name', { disabled: isTerminal })}
            {text('senderMobileNumber', 'Mobile Number', {
              disabled: isTerminal,
              inputProps: { inputMode: 'numeric', maxLength: 10 },
            }, (v) => v.replace(/\D/g, ''))}
            {text('senderEmail', 'Email', { disabled: isTerminal, type: 'email' })}

            {cityField('fromLocation', 'From Location', fromCityNames)}
            {cityField('toLocation', 'To Location', toCityNames)}
            <div className="form-group col-md-4">
              <TextField fullWidth variant="standard" margin="normal" type="date" label="Booking Date"
                InputLabelProps={{ shrink: true }}
                inputProps={{ min: today }}
                value={form.bookingDate ?? ''} disabled={!canEditRoute}
                onChange={(e) => setField('bookingDate', e.target.value)}
                {...fieldError('bookingDate')} />
            </div>

            <div className="form-group col-md-4">
              <FormControl fullWidth variant="standard" margin="normal">
                <InputLabel id="edit-pickup">Pickup Type</InputLabel>
                <Select labelId="edit-pickup" value={isDoorPickup ? DOOR_PICKUP : STATION_PICKUP} disabled={!canEditRoute}
                  onChange={(e) => handleServiceTypeChange('pickupType', e.target.value)}>
                  {Object.entries(PICKUP_OPTIONS).map(([k, v]) => (
                    <MenuItem key={k} value={Number(k)}>{v}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </div>
            <div className="form-group col-md-4">
              <FormControl fullWidth variant="standard" margin="normal">
                <InputLabel id="edit-delivery">Delivery Type</InputLabel>
                <Select labelId="edit-delivery" value={isDoorDelivery ? DOOR_DELIVERY : STATION_DELIVERY} disabled={!canEditRoute}
                  onChange={(e) => handleServiceTypeChange('deliveryType', e.target.value)}>
                  {Object.entries(DELIVERY_OPTIONS).map(([k, v]) => (
                    <MenuItem key={k} value={Number(k)}>{v}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </div>
            <div className="form-group col-md-4 d-flex align-items-end" style={{ gap: '12px' }}>
              <FormControlLabel
                control={<Switch checked={form.damageScheme === 'Y'} disabled={!canEditPrice}
                  onChange={(e) => setField('damageScheme', e.target.checked ? 'Y' : 'N')} />}
                label="Damage Scheme" />
              <FormControlLabel
                control={<Switch checked={form.assureScheme === 'Y'} disabled={!canEditPrice}
                  onChange={(e) => setField('assureScheme', e.target.checked ? 'Y' : 'N')} />}
                label="Assure Scheme" />
            </div>
          </TabPanel>

          {/* Tab 2 - Items Details */}
          <TabPanel value={tab} index={1}>
            {text('bikeNumber', 'Bike Number', { disabled: isTerminal },
              (v) => v.toUpperCase().replace(/\s+/g, ''))}
            {text('bikeCC', 'Bike CC', {
              disabled: isTerminal,
              inputProps: { inputMode: 'numeric' },
            })}
          </TabPanel>

          {/* Tab 3 - Address Details */}
          <TabPanel value={tab} index={2}>
            <div className="col-12">
              {addressSection('Pickup Address (From)', FROM_ADDRESS_KEY, 'fromAdress',
                isDoorPickup, contactCustomer, setContactCustomer, 'pickup')}
              {addressSection('Delivery Address (To)', TO_ADDRESS_KEY, 'toAdress',
                isDoorDelivery, contactCustomerDelivery, setContactCustomerDelivery, 'delivery')}
            </div>
          </TabPanel>

          {/* Tab 4 - Price Details (locked by default; toggle to edit) */}
          <TabPanel value={tab} index={3}>
            <div className="col-12 d-flex justify-content-end">
              <FormControlLabel
                control={<Switch checked={priceEditable} disabled={!canEditPrice}
                  onChange={(e) => setPriceEditable(e.target.checked)} />}
                label="Edit price details"
                labelPlacement="start"
              />
            </div>
            {ALL_PRICE_FIELDS.map(([name, label]) => (
              <div className="form-group col-md-3" key={name}>
                <TextField fullWidth variant="standard" margin="normal" type="number" label={label}
                  value={form.priceDetails?.[name] ?? ''}
                  onChange={(e) => setNested('priceDetails', name, e.target.value)}
                  disabled={!canEditPrice || !priceEditable}
                  InputProps={rupee}
                  inputProps={{ min: 0, step: 1 }}
                  {...fieldError(name)} />
              </div>
            ))}
            <div className="col-12 mt-3">
              <table className="table table-sm" style={{ maxWidth: 420 }}>
                <thead>
                  <tr><th /><th className="text-right">Current</th><th className="text-right">New (estimate)</th></tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Tax (GST 18%)</td>
                    <td className="text-right">₹{row.priceDetails?.taxamt ?? '-'}</td>
                    <td className="text-right">₹{estTax}</td>
                  </tr>
                  <tr>
                    <td><b>Total</b></td>
                    <td className="text-right">₹{row.totalCharges ?? '-'}</td>
                    <td className="text-right"><b>₹{estTotal}</b></td>
                  </tr>
                </tbody>
              </table>
              <div className="text-muted" style={{ fontSize: 12 }}>
                The server calculates the final tax and total when you save.
              </div>
            </div>

            {/* Booking agent and its commission (not part of the customer's price). */}
            <div className="col-12 mt-2"><b>Booking Agent &amp; Commission</b></div>
            {commissionPaid && (
              <div className="col-12">
                <Alert severity="info" sx={{ py: 0 }}>
                  Commission paid on {row.commissionPaidOn}
                  {row.commissionPaidRef ? ` (ref ${row.commissionPaidRef})` : ''}: the agent and commission are locked.
                </Alert>
              </div>
            )}
            <div className="form-group col-md-6">
              {canPickAgent ? (
                <TextField select fullWidth variant="standard" margin="normal" label="Booking Agent"
                  value={form.bookingAgentId ? String(form.bookingAgentId) : ''} disabled={commissionPaid}
                  onChange={(e) => handleAgentChange(e.target.value)}
                  helperText="Picking an agent applies its commission rate">
                  <MenuItem value="">None (Online / Offline)</MenuItem>
                  {agents.filter((a) => a.status !== 'N' || String(a.id) === String(row.bookingAgentId)).map((a) => (
                    <MenuItem key={a.id} value={String(a.id)}>{a.shortCode} - {a.name}</MenuItem>
                  ))}
                </TextField>
              ) : (
                <TextField fullWidth variant="standard" margin="normal" label="Booking Agent / Channel"
                  value={agentChannelLongText(row) || '-'} disabled />
              )}
            </div>
            <div className="form-group col-md-6">
              {form.bookingAgentId ? (
                <TextField fullWidth variant="standard" margin="normal" label="Commission for this booking"
                  value={form.agentCommission ?? ''} disabled={!canEditCommission || commissionPaid}
                  InputProps={{
                    ...rupee,
                    endAdornment: row.commissionStatus && String(form.bookingAgentId) === String(row.bookingAgentId)
                      ? <InputAdornment position="end"><CommissionStatusChip code={row.commissionStatus} /></InputAdornment>
                      : null,
                  }}
                  inputProps={{ inputMode: 'numeric', maxLength: 6 }}
                  onChange={(e) => setField('agentCommission', e.target.value.replace(/\D/g, ''))}
                  helperText={canEditCommission
                    ? 'Change only for a special case: a reason is required'
                    : 'Set by the admin'}
                  {...fieldError('agentCommission')} />
              ) : (
                <div className="text-muted" style={{ fontSize: 13, marginTop: 28 }}>No commission: no booking agent.</div>
              )}
            </div>
          </TabPanel>

          {/* Reason: below the tabs so it is visible from every tab */}
          <div className="row mt-2">
            <div className="col-12">
              <TextField fullWidth variant="standard" margin="normal" autoComplete="off" multiline
                label={summary.needsReason ? 'Reason for change (required)' : 'Reason for change (optional)'}
                value={form.reason ?? ''} onChange={(e) => setField('reason', e.target.value)}
                {...fieldError('reason')} />
            </div>
            <div className="col-12">
              <FormControlLabel
                control={<Checkbox checked={sendEmail && canSendEmail} disabled={!canSendEmail || saving}
                  onChange={(e) => setSendEmail(e.target.checked)} />}
                label="Send email notification to the customer" />
              <div className="text-muted" style={{ fontSize: 12, marginTop: -4 }}>
                {!emailWorthy
                  ? 'Available when the price or the booking date changes.'
                  : !customerEmail
                    ? 'This booking has no email address.'
                    : `The customer (${customerEmail}) is emailed the old and new price and/or booking date.`}
              </div>
            </div>
          </div>

          {saveError && <Alert severity="error" sx={{ mt: 1 }}>{saveError}</Alert>}
          {formError && <div className="text-danger mt-2">{formError}</div>}
        </DialogContent>
        <DialogActions sx={{ px: 3 }}>
          <Box sx={{ flex: 1, fontSize: 13, color: 'text.secondary' }}>
            {hasChanges
              ? `${summary.changes.length} change${summary.changes.length > 1 ? 's' : ''}: ${summary.changes.join(', ')}`
              : 'No changes yet'}
          </Box>
          <Button onClick={handleSubmit} className="btnRed" disabled={saving || !hasChanges}>
            {saving ? 'Saving...' : 'Submit'}
          </Button>
          <Button onClick={handleClose} className="btnRed-outlined" disabled={saving}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={confirmClose} onClose={() => setConfirmClose(false)}>
        <DialogTitle>Discard changes?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            You have unsaved changes: {summary.changes.join(', ')}.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmClose(false)} className="btnRed-outlined">Keep editing</Button>
          <Button onClick={closeNow} className="btnRed">Discard</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" onClose={() => setToast('')} sx={{ width: '100%' }}>{toast}</Alert>
      </Snackbar>
    </>
  );
};

export default EditBooking;
