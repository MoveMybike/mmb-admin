import React, { useContext, useState } from 'react';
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
import { BOOKING_TYPES, bookingTypeInfo, toAmount, GST_RATE } from "../utils/bookingPrice";
import { getLoggedInUserName } from "../utils/currentUser";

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

const AddEnquirypopup = ({ fdata, tdata, bType, onAdded }) => {
  const userDetails = useContext(UserContext);
  const setUserDetails = useContext(UserDispatchContext);
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [toast, setToast] = useState('');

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
    setOpen(true);
  };

  const handleClose = () => {
    if (saving) return;
    setOpen(false);
    setUserDetails(newBookingDefaults());
    setErrors({});
    setSaveError('');
  };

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
    if (!EMAIL_RE.test(trim(userDetails.senderEmail))) e.senderEmail = 'Enter a valid email address';
    if (!type) e.serviceType = 'Select the booking type';

    if (type?.doorPickup && trim(userDetails.fromAdress?.zipDoorpick)
        && !ZIP_RE.test(trim(userDetails.fromAdress.zipDoorpick))) {
      e.zipDoorpick = 'Zip must be 6 digits';
    }
    if (type?.doorDelivery && trim(userDetails.toAdress?.zipDoordel)
        && !ZIP_RE.test(trim(userDetails.toAdress.zipDoordel))) {
      e.zipDoordel = 'Zip must be 6 digits';
    }
    if (manualPrice && !(toAmount(price.totalCharges) > 0)) {
      e.totalCharges = 'Enter the total price for this route';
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
  });

  const handleSubmit = async () => {
    if (saving) return; // guards against a double click creating two bookings
    setSaveError('');
    if (!validate()) return;
    const payload = buildPayload();
    try {
      setSaving(true);
      if (bType === 'booking') {
        // Add booking from the All Bookings page -> POST /addbooking
        const created = await userService.addBooking(payload);
        setOpen(false);
        setUserDetails(newBookingDefaults());
        setToast('Booking added successfully');
        if (onAdded) onAdded(created);
        else window.location.reload();
        return;
      }
      if (bType === 'cBooking') {
        await userService.convertBooking(payload);
      } else {
        // POST /v1/admin/addeq: the enquiry price goes in enqPrice, and the signed-in admin
        // is recorded as the creator and last updater.
        const userName = getLoggedInUserName();
        await userService.addEnquiry({
          ...payload,
          enqPrice: toAmount(payload.priceDetails?.totalCharges),
          ...(userName ? { createdBy: userName, updatedBy: userName, lastUpdatedBy: userName } : {}),
        });
      }
      setOpen(false);
      setUserDetails(newBookingDefaults());
      setToast(isBooking ? 'Booking added successfully' : 'Enquiry added successfully');
      // These pages have no in-place update yet: reload once the message has been seen.
      setTimeout(() => window.location.reload(), 1500);
    } catch (error) {
      console.error("Failed to add booking", error);
      // Keep the dialog open with everything entered.
      setSaveError(getFriendlyErrorMessage(error, "Failed to add booking. Please try again."));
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
      <Button className='btnRed' onClick={handleOpen}>ADD</Button>
      <Dialog fullWidth maxWidth="md" open={open} onClose={handleClose}>
        <DialogTitle>{isBooking ? 'Add Booking' : 'Add Booking Enquiry'}</DialogTitle>
        <DialogContent className='mt-2'>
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
              <TextField fullWidth variant="standard" label="Email" type="email" margin="normal" autoComplete='off'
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
                <div className="form-group col-md-4">
                  <TextField fullWidth variant="standard" margin="normal" type="number" label="Total (incl. GST)"
                    value={price.totalCharges ?? ''} onChange={(e) => setManualTotal(e.target.value)}
                    InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                    inputProps={{ min: 0 }} {...err('totalCharges')} />
                </div>
              </>
            ) : bothKnownCities ? (
              <div className="col-md-6">
                <table className="table table-sm mt-2 mb-0">
                  <tbody>
                    <tr><td>Freight</td><td className="text-end">₹{formatAmount(price.frieghtCharges)}</td></tr>
                    <tr>
                      <td>Door service {type ? `(${type.label})` : ''}</td>
                      <td className="text-end">₹{formatAmount(price.serviceCharge)}</td>
                    </tr>
                    <tr><td>GST ({GST_RATE * 100}%)</td><td className="text-end">₹{formatAmount(price.taxamt)}</td></tr>
                    <tr><td><b>Total</b></td><td className="text-end"><b>₹{formatAmount(price.totalCharges)}</b></td></tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="col-12 text-muted mt-1">Select both cities to see the price.</div>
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
            {saving ? 'Saving...' : 'Submit'}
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
