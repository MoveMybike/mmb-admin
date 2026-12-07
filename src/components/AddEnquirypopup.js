import React, { useContext, useEffect, useState } from 'react';
import {
  Dialog, DialogActions, DialogContent, DialogTitle, Button, Select, MenuItem, TextField,
  InputLabel, FormControl, FormHelperText, FormControlLabel, Switch, Alert, Snackbar,
  InputAdornment, CircularProgress,
} from "@mui/material";
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import "../App.css";
import CustomSelect from './SelectComponent';
import { UserContext, UserDispatchContext, newBookingDefaults } from "../Context/MyContext";
import { BOOKING_TYPES, bookingTypeInfo, toAmount, GST_RATE, calculateBookingPrice } from "../utils/bookingPrice";
import { getLoggedInUserName } from "../utils/currentUser";
import { logError } from "../utils/logError";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/; // accepts .in, .co.in, .io, .com …
const MOBILE_RE = /^[6-9]\d{9}$/;                 // Indian mobile: 10 digits starting 6–9
const ZIP_RE = /^\d{6}$/;

const PICKUP_ADDRESS_FIELDS = [
  ["streetDoorpick", "Street"],
  ["cityDoorpick", "City"],
  ["stateDoorpick", "State"],
  ["zipDoorpick", "Zip"],
];
const DELIVERY_ADDRESS_FIELDS = [
  ["streetDoordel", "Street"],
  ["cityDoordel", "City"],
  ["stateDoordel", "State"],
  ["zipDoordel", "Zip"],
];

const trim = (v) => (v === undefined || v === null ? '' : String(v).trim());
const isOtherCity = (id) => id === 0;
const formatAmount = (n) => toAmount(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const round2 = (n) => Math.round(n * 100) / 100;

const findCity = (cities, name) => {
  const n = trim(name).toLowerCase();
  return n ? (cities || []).find((c) => trim(c.location).toLowerCase() === n) : undefined;
};

// The enquiry's quoted price (enqPrice) as a number, or 0.
const quotedPriceOf = (enquiry) => toAmount(enquiry?.enqPrice);

// A booking form pre-filled from an enquiry, plus notes about anything that had to change.
// A city that is not in the city list becomes "Other" (id 0) with its name kept, so the total
// must be entered by hand instead of silently converting at ₹0.
const bookingFromEnquiry = (enquiry, fromCities, toCities) => {
  const notes = [];
  const from = findCity(fromCities, enquiry.fromCity);
  const to = findCity(toCities, enquiry.toCity);
  const cityFields = (city, name, idKey, locKey, codeKey, label) => {
    if (city) return { [idKey]: city.id, [locKey]: city.location, [codeKey]: city.shortcode };
    if (!trim(name)) return {};
    notes.push(`${label} city "${trim(name)}" is not in the city list: it is set as "Other" and the total must be entered.`);
    return { [idKey]: 0, [locKey]: trim(name), [codeKey]: ' ' };
  };

  const d = dayjs(enquiry.bookingDate);
  let bookingDate = new Date();
  if (d.isValid() && !d.isBefore(dayjs(), 'day')) bookingDate = d.toDate();
  else if (d.isValid()) notes.push(`The enquiry's booking date (${d.format('DD/MM/YYYY')}) has passed: it is set to today.`);

  const quoted = quotedPriceOf(enquiry);
  const base = newBookingDefaults();
  return {
    notes,
    form: {
      ...base,
      senderName: trim(enquiry.senderName),
      senderMobileNumber: trim(enquiry.senderMobileNumber).replace(/\D/g, '').slice(-10),
      senderEmail: trim(enquiry.senderEmail),
      ...cityFields(from, enquiry.fromCity, 'fromCityId', 'fromLocation', 'fromCityShortCode', 'From'),
      ...cityFields(to, enquiry.toCity, 'toCityId', 'toLocation', 'toCityShortcode', 'To'),
      bookingDate,
      serviceType: bookingTypeInfo(enquiry.serviceType) ? String(enquiry.serviceType) : '',
      // With an "Other" city the total is typed in: start from the quoted price.
      priceDetails: { ...base.priceDetails, totalCharges: (!from || !to) && quoted > 0 ? quoted : 0 },
    },
  };
};

// Props:
//  bType: 'booking' (Add Booking), 'pBooking' (Add Enquiry) or 'cBooking' (Convert an enquiry).
//  onAdded(result): called after a successful save; without it the page reloads.
//  Convert mode is opened by the parent: pass `open`, `onClose` and the `enquiry` row.
const AddEnquirypopup = ({ fdata, tdata, bType, onAdded, enquiry, open: openProp, onClose, buttonLabel = 'ADD' }) => {
  const userDetails = useContext(UserContext);
  const setUserDetails = useContext(UserDispatchContext);
  const controlled = openProp !== undefined;
  const [openState, setOpenState] = useState(false);
  const open = controlled ? !!openProp : openState;
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [toast, setToast] = useState('');
  const [convertNotes, setConvertNotes] = useState([]);
  const [useQuoted, setUseQuoted] = useState(false);
  // Add Enquiry: the price quoted to the customer; '' = use the calculated total.
  const [enqPriceInput, setEnqPriceInput] = useState('');

  const isConvert = bType === 'cBooking';
  const quoted = isConvert ? quotedPriceOf(enquiry) : 0;

  // Convert mode: fill the form from the enquiry each time the dialog opens.
  useEffect(() => {
    if (!controlled || !openProp || !enquiry) return;
    const { form, notes } = bookingFromEnquiry(enquiry, fdata, tdata);
    setUserDetails(form);
    setConvertNotes(notes);
    setUseQuoted(false);
    setErrors({});
    setSaveError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openProp, enquiry]);

  // ---- Price: freight lookup and totals, while this dialog is open --------
  // (Several forms can be mounted on one page; only the open one works on the shared form.)
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const { fromCityId, toCityId } = userDetails;
    if (fromCityId && toCityId) {
      userService.getFromAndToCitiesPrice(fromCityId, toCityId)
        .then((data) => {
          if (cancelled) return; // a newer city pair was picked meanwhile
          const freight = toAmount(data);
          setUserDetails((prev) => ({
            ...prev,
            // No listed price: clear the old route's totals so the user enters a fresh total.
            priceDetails: freight > 0
              ? { ...prev.priceDetails, frieghtCharges: freight }
              : { ...prev.priceDetails, frieghtCharges: 0, serviceCharge: 0, taxamt: 0, totalCharges: 0 },
          }));
        })
        .catch((error) => logError('Failed to fetch price details', error));
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userDetails.fromCityId, userDetails.toCityId]);

  // Service charge, GST and total from freight + booking type. pickupType/deliveryType and the
  // per-leg charges are sent as before (1 / 0); the door charge is in serviceCharge.
  useEffect(() => {
    if (!open) return;
    if (!(userDetails.fromCityId && userDetails.toCityId)) return;
    if (toAmount(userDetails.priceDetails?.frieghtCharges) === 0) return; // total is entered by hand
    const calculated = calculateBookingPrice(userDetails.priceDetails.frieghtCharges, userDetails.serviceType);
    setUserDetails((prev) => ({
      ...prev,
      pickupType: 1,
      deliveryType: 1,
      priceDetails: { ...prev.priceDetails, ...calculated, pickupCharge: 0, doordelCharge: 0 },
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userDetails.serviceType, userDetails.priceDetails?.frieghtCharges,
    userDetails.fromCityId, userDetails.toCityId]);

  const isBooking = bType === 'booking' || bType === 'cBooking';
  const type = bookingTypeInfo(userDetails.serviceType);
  const price = userDetails.priceDetails || {};
  const fromOther = isOtherCity(userDetails.fromCityId);
  const toOther = isOtherCity(userDetails.toCityId);
  const bothKnownCities = !!(userDetails.fromCityId && userDetails.toCityId);
  const noRoutePrice = bothKnownCities && toAmount(price.frieghtCharges) === 0;
  // The total is typed in by hand when the route has no listed price ("Other" city or none found).
  const manualPrice = fromOther || toOther || noRoutePrice;

  const clearError = (...keys) => setErrors((e) => {
    if (!keys.some((k) => e[k])) return e;
    const next = { ...e };
    keys.forEach((k) => delete next[k]);
    return next;
  });

  const setField = (name, value) => {
    setUserDetails((prev) => ({ ...prev, [name]: value }));
    clearError(name);
  };
  const setAddress = (group, name, value) => {
    setUserDetails((prev) => ({ ...prev, [group]: { ...(prev[group] || {}), [name]: value } }));
    clearError(name);
  };
  const setManualTotal = (value) => {
    setUserDetails((prev) => ({
      ...prev,
      priceDetails: { ...prev.priceDetails, totalCharges: value === '' ? '' : Number(value) },
    }));
    clearError('totalCharges');
  };

  const handleOpen = () => {
    // A date left over from an earlier session can be in the past: start from today.
    setUserDetails((prev) => {
      const d = dayjs(prev.bookingDate);
      return !d.isValid() || d.isBefore(dayjs(), 'day') ? { ...prev, bookingDate: new Date() } : prev;
    });
    setErrors({});
    setSaveError('');
    setOpenState(true);
  };

  // Close and clear the shared form (also after a successful save).
  const closeDialog = () => {
    if (controlled) { if (onClose) onClose(); } else setOpenState(false);
    setUserDetails(newBookingDefaults());
    setErrors({});
    setSaveError('');
    setConvertNotes([]);
    setUseQuoted(false);
    setEnqPriceInput('');
  };
  const handleClose = () => {
    if (saving) return;
    closeDialog();
  };

  // Convert with "use enquiry price": the quoted total is kept and split back into GST and
  // freight (service charge unchanged), so the saved breakdown still adds up to the total.
  const quotedBreakdown = () => {
    const taxamt = round2(quoted - quoted / (1 + GST_RATE));
    const serviceCharge = toAmount(userDetails.priceDetails?.serviceCharge);
    return {
      frieghtCharges: Math.max(0, round2(quoted - taxamt - serviceCharge)),
      serviceCharge,
      taxamt,
      totalCharges: quoted,
    };
  };
  const applyQuoted = isConvert && useQuoted && quoted > 0;

  const validate = () => {
    const e = {};
    const fromName = trim(userDetails.fromLocation);
    const toName = trim(userDetails.toLocation);

    if (userDetails.fromCityId === undefined || userDetails.fromCityId === null || !fromName) {
      e.fromLocation = 'Select the From city';
    } else if (fromOther && (!fromName || fromName === 'Other')) {
      e.otherFromLocation = 'Enter the From city name';
    }
    if (userDetails.toCityId === undefined || userDetails.toCityId === null || !toName) {
      e.toLocation = 'Select the To city';
    } else if (toOther && (!toName || toName === 'Other')) {
      e.otherToLocation = 'Enter the To city name';
    }
    if (!e.fromLocation && !e.toLocation && !e.otherFromLocation && !e.otherToLocation
        && fromName.toLowerCase() === toName.toLowerCase()) {
      e.toLocation = 'To city must be different from the From city';
    }

    const date = dayjs(userDetails.bookingDate);
    if (!userDetails.bookingDate || !date.isValid()) e.bookingDate = 'Select the booking date';
    else if (date.isBefore(dayjs(), 'day')) e.bookingDate = 'Booking date cannot be in the past';

    if (!trim(userDetails.senderName)) e.senderName = 'Enter the sender name';
    if (!MOBILE_RE.test(trim(userDetails.senderMobileNumber))) {
      e.senderMobileNumber = 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9';
    }
    const email = trim(userDetails.senderEmail);
    if (email && !EMAIL_RE.test(email)) e.senderEmail = 'Enter a valid email address';
    if (!type) e.serviceType = 'Select the booking type';

    if (type?.doorPickup && trim(userDetails.fromAdress?.zipDoorpick)
        && !ZIP_RE.test(trim(userDetails.fromAdress.zipDoorpick))) {
      e.zipDoorpick = 'Zip must be 6 digits';
    }
    if (type?.doorDelivery && trim(userDetails.toAdress?.zipDoordel)
        && !ZIP_RE.test(trim(userDetails.toAdress.zipDoordel))) {
      e.zipDoordel = 'Zip must be 6 digits';
    }
    if (isBooking) {
      if (manualPrice && !(toAmount(price.totalCharges) > 0)) {
        e.totalCharges = 'Enter the total price for this route';
      }
    } else if (trim(enqPriceInput) !== '') {
      if (!(toAmount(enqPriceInput) > 0)) e.enqPrice = 'Enter a price greater than 0';
    } else if (manualPrice) {
      e.enqPrice = 'Enter the enquiry price for this route';
    }

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  // Same body as before, with clean values: trimmed text and the booking date as a plain
  // YYYY-MM-DD (a Date object is sent as UTC, which in India is the previous day).
  const buildPayload = () => ({
    ...userDetails,
    senderName: trim(userDetails.senderName),
    senderEmail: trim(userDetails.senderEmail),
    senderMobileNumber: trim(userDetails.senderMobileNumber),
    fromLocation: trim(userDetails.fromLocation),
    toLocation: trim(userDetails.toLocation),
    bikeNumber: trim(userDetails.bikeNumber) || null,
    bikeCC: trim(userDetails.bikeCC) || null,
    bookingDate: dayjs(userDetails.bookingDate).format('YYYY-MM-DD'),
    ...(applyQuoted && !manualPrice
      ? { priceDetails: { ...userDetails.priceDetails, ...quotedBreakdown() } }
      : {}),
  });

  const handleSubmit = async () => {
    if (saving) return; // guards against a double click creating two bookings
    setSaveError('');
    if (!validate()) return;
    const payload = buildPayload();
    try {
      setSaving(true);
      let result;
      let message;
      if (bType === 'booking') {
        // Add booking from the All Bookings page -> POST /addbooking
        result = await userService.addBooking(payload);
        message = 'Booking added successfully';
      } else if (isConvert) {
        // POST /bookingconvert?enquiryID=… : the enquiry id is required to link the booking.
        result = await userService.convertBooking(payload, enquiry?.id);
        const track = result?.trackId ?? result?.booking?.trackId;
        message = track ? `Booking ${track} created from the enquiry` : 'Booking created from the enquiry';
      } else {
        // POST /v1/admin/addeq: the enquiry price goes in enqPrice, and the signed-in admin
        // is recorded as the creator and last updater.
        const userName = getLoggedInUserName();
        const enqPrice = trim(enqPriceInput) !== ''
          ? toAmount(enqPriceInput)
          : toAmount(payload.priceDetails?.totalCharges);
        result = await userService.addEnquiry({
          ...payload,
          // With no listed route price the entered enquiry price is also the total.
          ...(manualPrice ? { priceDetails: { ...payload.priceDetails, totalCharges: enqPrice } } : {}),
          enqPrice,
          ...(userName ? { createdBy: userName, updatedBy: userName, lastUpdatedBy: userName } : {}),
        });
        message = 'Enquiry added successfully';
      }
      closeDialog();
      setToast(message);
      if (onAdded) onAdded(result);
      else setTimeout(() => window.location.reload(), 1500); // no in-place update: reload after the message
    } catch (error) {
      logError("Failed to add booking", error);
      // Keep the dialog open with everything entered.
      setSaveError(getFriendlyErrorMessage(error, isConvert
        ? "Failed to convert the enquiry. Please try again."
        : "Failed to save. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const err = (key) => (errors[key] ? { error: true, helperText: errors[key] } : {});

  const addressFields = (title, group, fields) => (
    <>
      <div className="col-12 mt-3"><b>{title}</b>
        <span className="text-muted" style={{ fontSize: 13 }}> (leave blank to contact the customer for it)</span>
      </div>
      {fields.map(([name, label]) => {
        const isZip = name.startsWith('zip');
        return (
          <div className="form-group col-md-3" key={name}>
            <TextField fullWidth variant="standard" margin="normal" autoComplete="off" label={label}
              value={userDetails[group]?.[name] ?? ''}
              inputProps={isZip ? { inputMode: 'numeric', maxLength: 6 } : undefined}
              onChange={(e) => setAddress(group, name, isZip ? e.target.value.replace(/\D/g, '') : e.target.value)}
              {...err(name)} />
          </div>
        );
      })}
    </>
  );

  return (
    <>
      {!controlled && <Button className='btnRed' onClick={handleOpen}>{buttonLabel}</Button>}
      <Dialog fullWidth maxWidth="md" open={open} onClose={handleClose}>
        <DialogTitle>
          {isConvert ? 'Convert Enquiry to Booking' : isBooking ? 'Add Booking' : 'Add Booking Enquiry'}
        </DialogTitle>
        <DialogContent className='mt-2'>
          {convertNotes.map((n) => (
            <Alert key={n} severity="warning" sx={{ mb: 1 }}>{n}</Alert>
          ))}
          <div className="row">
            {/* Route and date */}
            <div className="form-group col-md-4">
              <CustomSelect options={fdata} fieldtype="fromCityId" value1="fromLocation" sh="fromCityShortCode"
                error={errors.fromLocation} onPicked={() => clearError('fromLocation', 'toLocation')} />
            </div>
            <div className="form-group col-md-4">
              <CustomSelect options={tdata} fieldtype="toCityId" value1="toLocation" sh="toCityShortcode"
                error={errors.toLocation} onPicked={() => clearError('toLocation')} />
            </div>
            <div className="form-group col-md-4">
              <LocalizationProvider dateAdapter={AdapterDayjs}>
                <DatePicker label="Booking Date"
                  value={userDetails.bookingDate ? dayjs(userDetails.bookingDate) : null}
                  onChange={(v) => setField('bookingDate', v)}
                  minDate={dayjs()}
                  format="DD/MM/YYYY"
                  slotProps={{ textField: { variant: "standard", fullWidth: true, margin: 'normal', ...err('bookingDate') } }}
                />
              </LocalizationProvider>
            </div>
            {fromOther ? (
              <div className="form-group col-md-4">
                <TextField fullWidth variant="standard" label="Other From City" margin="normal" autoComplete='off'
                  value={userDetails.fromLocation !== 'Other' ? userDetails.fromLocation ?? '' : ''}
                  onChange={(e) => { setField('fromLocation', e.target.value); clearError('otherFromLocation', 'toLocation'); }}
                  {...err('otherFromLocation')} />
              </div>
            ) : null}
            {toOther ? (
              <div className="form-group col-md-4">
                <TextField fullWidth variant="standard" label="Other To City" margin="normal" autoComplete='off'
                  value={userDetails.toLocation !== 'Other' ? userDetails.toLocation ?? '' : ''}
                  onChange={(e) => { setField('toLocation', e.target.value); clearError('otherToLocation', 'toLocation'); }}
                  {...err('otherToLocation')} />
              </div>
            ) : null}

            {/* Customer */}
            <div className="form-group col-md-4">
              <TextField fullWidth variant="standard" label="Sender Name" margin="normal" autoComplete='off'
                value={userDetails.senderName ?? ''} onChange={(e) => setField('senderName', e.target.value)}
                {...err('senderName')} />
            </div>
            <div className="form-group col-md-4">
              <TextField fullWidth variant="standard" label="Mobile Number" margin="normal" autoComplete='off'
                value={userDetails.senderMobileNumber ?? ''}
                inputProps={{ inputMode: 'numeric', maxLength: 10 }}
                onChange={(e) => setField('senderMobileNumber', e.target.value.replace(/\D/g, ''))}
                {...err('senderMobileNumber')} />
            </div>
            <div className="form-group col-md-4">
              <TextField fullWidth variant="standard" label="Email (optional)" type="email" margin="normal" autoComplete='off'
                value={userDetails.senderEmail ?? ''} onChange={(e) => setField('senderEmail', e.target.value)}
                {...err('senderEmail')} />
            </div>

            {/* Bike and service */}
            <div className="form-group col-md-4">
              <TextField fullWidth variant="standard" label="Bike Number (optional)" margin="normal" autoComplete='off'
                value={userDetails.bikeNumber ?? ''}
                onChange={(e) => setField('bikeNumber', e.target.value.toUpperCase().replace(/\s+/g, ''))} />
            </div>
            <div className="form-group col-md-4">
              <TextField fullWidth variant="standard" label="Bike CC (optional)" margin="normal" autoComplete='off'
                value={userDetails.bikeCC ?? ''} inputProps={{ inputMode: 'numeric', maxLength: 4 }}
                onChange={(e) => setField('bikeCC', e.target.value.replace(/\D/g, ''))} />
            </div>
            <div className="form-group col-md-4">
              <FormControl fullWidth margin="normal" variant="standard" error={!!errors.serviceType}>
                <InputLabel id="booking-type-label">Booking Type</InputLabel>
                <Select labelId="booking-type-label" value={userDetails.serviceType || ''}
                  onChange={(e) => setField('serviceType', e.target.value)}>
                  {BOOKING_TYPES.map((t) => <MenuItem key={t.value} value={t.value}>{t.label}</MenuItem>)}
                </Select>
                {errors.serviceType ? <FormHelperText>{errors.serviceType}</FormHelperText> : null}
              </FormControl>
            </div>
            <div className="col-12 d-flex" style={{ gap: 16 }}>
              <FormControlLabel label="Damage Scheme" control={
                <Switch checked={userDetails.damageScheme === 'Y'}
                  onChange={(e) => setField('damageScheme', e.target.checked ? 'Y' : 'N')} />} />
              <FormControlLabel label="Assure Scheme" control={
                <Switch checked={userDetails.assureScheme === 'Y'}
                  onChange={(e) => setField('assureScheme', e.target.checked ? 'Y' : 'N')} />} />
            </div>

            {/* Door addresses, only for the door legs of the chosen booking type */}
            {type?.doorPickup ? addressFields('Pickup Address', 'fromAdress', PICKUP_ADDRESS_FIELDS) : null}
            {type?.doorDelivery ? addressFields('Delivery Address', 'toAdress', DELIVERY_ADDRESS_FIELDS) : null}

            {/* Price */}
            <div className="col-12 mt-3"><b>Price</b></div>
            {manualPrice ? (
              <>
                <div className="col-12">
                  <Alert severity="info" sx={{ mt: 1 }}>
                    {noRoutePrice
                      ? 'No listed price for this route. Enter the total price (including GST).'
                      : 'This route uses an "Other" city. Enter the total price (including GST).'}
                  </Alert>
                </div>
                {isBooking && (
                  <div className="form-group col-md-4">
                    <TextField fullWidth variant="standard" margin="normal" type="number" label="Total (incl. GST)"
                      value={price.totalCharges ?? ''} onChange={(e) => setManualTotal(e.target.value)}
                      InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                      inputProps={{ min: 0 }} {...err('totalCharges')} />
                  </div>
                )}
              </>
            ) : bothKnownCities ? (() => {
              const shown = applyQuoted ? quotedBreakdown() : price;
              return (
                <div className="col-md-6">
                  <table className="table table-sm mt-2 mb-0">
                    <tbody>
                      <tr><td>Freight</td><td className="text-right">₹{formatAmount(shown.frieghtCharges)}</td></tr>
                      <tr>
                        <td>Door service {type ? `(${type.label})` : ''}</td>
                        <td className="text-right">₹{formatAmount(shown.serviceCharge)}</td>
                      </tr>
                      <tr><td>GST ({GST_RATE * 100}%)</td><td className="text-right">₹{formatAmount(shown.taxamt)}</td></tr>
                      <tr>
                        <td><b>Total{applyQuoted ? ' (enquiry price)' : ''}</b></td>
                        <td className="text-right"><b>₹{formatAmount(shown.totalCharges)}</b></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })() : (
              <div className="col-12 text-muted mt-1">Select both cities to see the price.</div>
            )}
            {/* Add Enquiry: the price quoted to the customer */}
            {!isBooking && (
              <div className="form-group col-md-4">
                <TextField fullWidth variant="standard" margin="normal" type="number"
                  label={manualPrice ? 'Enquiry Price (incl. GST)' : 'Enquiry Price (optional)'}
                  value={enqPriceInput}
                  onChange={(e) => { setEnqPriceInput(e.target.value); clearError('enqPrice'); }}
                  InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                  inputProps={{ min: 0 }}
                  {...(errors.enqPrice
                    ? err('enqPrice')
                    : {
                      helperText: !manualPrice && bothKnownCities
                        ? `Leave blank to use the calculated total (₹${formatAmount(price.totalCharges)})`
                        : undefined,
                    })} />
              </div>
            )}
            {/* Convert: the price quoted in the enquiry, and the option to keep it */}
            {isConvert && (
              <div className="col-md-6 mt-2">
                <div>Enquiry price: <b>{quoted > 0 ? `₹${formatAmount(quoted)}` : 'not set'}</b></div>
                {quoted > 0 && bothKnownCities && !manualPrice && (
                  <>
                    <FormControlLabel
                      control={<Switch checked={useQuoted} onChange={(e) => setUseQuoted(e.target.checked)} />}
                      label="Use the enquiry price as the booking total" />
                    {!useQuoted && Math.round(quoted * 100) !== Math.round(toAmount(price.totalCharges) * 100) && (
                      <div className="text-muted" style={{ fontSize: 13 }}>
                        Differs from the calculated price (₹{formatAmount(price.totalCharges)}).
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {saveError && <Alert severity="error" sx={{ mt: 2 }}>{saveError}</Alert>}
          {Object.keys(errors).length > 0 && (
            <div className="text-danger mt-2">Fix the highlighted fields.</div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleSubmit} className="btnRed" disabled={saving}
            startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}>
            {saving ? 'Saving...' : isConvert ? 'Convert to Booking' : 'Submit'}
          </Button>
          <Button onClick={handleClose} className="btnRed-outlined" disabled={saving}>Close</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" onClose={() => setToast('')} sx={{ width: '100%' }}>{toast}</Alert>
      </Snackbar>
    </>
  );
};

export default AddEnquirypopup;
