import React, { useState } from 'react';
import {
  Dialog, DialogActions, DialogContent, DialogTitle, Button, TextField,
  FormControl, InputLabel, Select, MenuItem, FormControlLabel, Switch, Checkbox,
  Alert, InputAdornment, CircularProgress,
} from "@mui/material";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { BOOKING_TYPES, calculateBookingPrice, GST_RATE } from "../utils/bookingPrice";
import { logError } from "../utils/logError";
import "../App.css";

// Backend stores the active flag as a char: '1' = active, '0' = inactive.
export const isActiveStatus = (status) =>
  status === 1 || status === '1' || status === true;

// A price change bigger than this (either way) asks for a second look: catches typos like 31000.
const BIG_CHANGE = 0.3;

const rupees = (n) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

// The current price of a price record (field names vary a little between endpoints).
export const priceOf = (row) =>
  row?.priceValue ?? row?.price ?? row?.Price ?? row?.frieghtCharges ?? row?.freightCharges ?? row?.amount ?? '';

// A 404 / 405 means the server has no such endpoint (yet), not a network problem.
const saveErrorMessage = (err, isAdd) => {
  const status = err?.response?.status;
  if (isAdd && (status === 404 || status === 405)) {
    return 'Adding prices is not available on the server yet (POST /v1/admin/addprice). Ask the backend team to enable it.';
  }
  if (status === 409) return err?.response?.data?.message || 'A price for this route already exists.';
  return getFriendlyErrorMessage(err, 'Failed to save the price. Please try again.');
};

/**
 * Add / Edit dialog for the price (freight) between a From city and a To city.
 *
 * mode="edit" (default): `row` is a price record from GET /v1/admin/fromcityprice; only
 *   priceId, priceValue and status are sent (PUT /v1/admin/updatepice). The route stays fixed.
 * mode="add": From/To city dropdowns (POST /v1/admin/addprice). `fromCities` / `toCities` are the
 *   option lists, `defaultFromCityId` pre-selects the city shown on the page, and
 *   `pricedToCityNames` (for that From city) hides routes that already have a price.
 * onToast(message): success message for the page to show.
 */
const EditPrice = ({
  row = {},
  mode = 'edit',
  fromCities = [],
  toCities = [],
  defaultFromCityId = '',
  pricedToCityNames = [],
  onUpdated,
  onAdded,
  onToast,
}) => {
  const isAdd = mode === 'add';

  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [active, setActive] = useState(true);
  const [fromCityId, setFromCityId] = useState('');
  const [toCityId, setToCityId] = useState('');
  const [addReturn, setAddReturn] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const priceId = row.priceId ?? row.id;
  const fromCityName = row.fromCityName ?? row.fromLocation ?? '';
  const toCityName = row.toCityName ?? row.toLocation ?? '';
  const currentPrice = priceOf(row);

  // From and To cities are separate lists with their own ids, so the same city is matched by name.
  const cityName = (list, id) => (list.find((c) => String(c.id) === String(id))?.location ?? '');
  const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const cityIdByName = (list, name) => list.find((c) => sameName(c.location, name))?.id;

  const handleOpen = () => {
    if (isAdd) {
      setFromCityId(defaultFromCityId || '');
      setToCityId('');
      setPrice('');
      setActive(true);
      setAddReturn(false);
    } else {
      setPrice((currentPrice ?? '').toString());
      setActive(isActiveStatus(row.status));
    }
    setError('');
    setOpen(true);
  };

  const handleClose = () => {
    if (saving) return;
    setOpen(false);
    setError('');
  };

  // Whole rupees above zero: ₹0 would make bookings treat the route as "no listed price".
  const priceText = String(price).trim();
  const priceValid = /^\d+$/.test(priceText) && Number(priceText) > 0;
  const numeric = priceValid ? Number(priceText) : null;

  // To City choices: not the From city, and (for the city on the page) not an already priced route.
  const sameCityAsPage = String(fromCityId) === String(defaultFromCityId);
  const fromName = cityName(fromCities, fromCityId);
  const takenTo = new Set((sameCityAsPage ? pricedToCityNames : []).map((n) => String(n).trim().toLowerCase()));
  const toChoices = toCities.filter((c) =>
    !sameName(c.location, fromName) && !takenTo.has(String(c.location || '').trim().toLowerCase()));

  // Edit: what changes.
  const oldNumber = Number(currentPrice);
  const priceChanged = !isAdd && numeric !== null && numeric !== oldNumber;
  const statusChanged = !isAdd && active !== isActiveStatus(row.status);
  const unchanged = !isAdd && !priceChanged && !statusChanged;
  const changePct = priceChanged && oldNumber > 0 ? (numeric - oldNumber) / oldNumber : null;
  const bigChange = changePct !== null && Math.abs(changePct) > BIG_CHANGE;

  const handleSubmit = async () => {
    if (saving) return;
    setError('');
    if (!priceValid) {
      setError('Enter the price in whole rupees, more than 0.');
      return;
    }
    if (isAdd && (!fromCityId || !toCityId)) {
      setError('Select both From City and To City.');
      return;
    }
    if (isAdd && sameName(cityName(fromCities, fromCityId), cityName(toCities, toCityId))) {
      setError('From City and To City cannot be the same.');
      return;
    }

    const status = active ? '1' : '0';
    try {
      setSaving(true);
      if (isAdd) {
        const payload = { fromCityId: Number(fromCityId), toCityId: Number(toCityId), priceValue: numeric, status };
        const created = await userService.addPrice(payload);
        let message = `Price added: ${cityName(fromCities, fromCityId)} → ${cityName(toCities, toCityId)} ${rupees(numeric)}`;
        if (addReturn) {
          // The return route is a separate price. Its cities are looked up by name in the other
          // list (From and To cities have different ids). If it fails, say so but keep the first one.
          const toName = cityName(toCities, toCityId);
          const returnFromId = cityIdByName(fromCities, toName);
          const returnToId = cityIdByName(toCities, fromName);
          if (returnFromId === undefined || returnToId === undefined) {
            message += `. Return route not added: ${returnFromId === undefined ? toName : fromName} is not in the ${returnFromId === undefined ? 'From' : 'To'} city list.`;
          } else {
            try {
              await userService.addPrice({ ...payload, fromCityId: Number(returnFromId), toCityId: Number(returnToId) });
              message += ' (and the return route)';
            } catch (err) {
              message += `. Return route not added: ${saveErrorMessage(err, true)}`;
            }
          }
        }
        if (onToast) onToast(message);
        if (onAdded) onAdded(created ?? payload);
      } else {
        // The update endpoint only accepts these three fields; the route stays fixed.
        // The response has no city names, so the table keeps them when it merges the row.
        const payload = { priceId, priceValue: numeric, status };
        const updated = await userService.updatePrice(payload);
        if (onToast) onToast(`Price updated: ${fromCityName} → ${toCityName} ${rupees(numeric)}${active ? '' : ' (inactive)'}`);
        if (onUpdated) onUpdated(updated ?? payload);
      }
      setOpen(false);
    } catch (err) {
      logError('Failed to save price', err);
      // Keep the dialog open with what was entered.
      setError(saveErrorMessage(err, isAdd));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {isAdd ? (
        <Button variant="outlined" color="error" onClick={handleOpen} sx={{ mb: 1 }}>
          Add Price
        </Button>
      ) : (
        <Button className="btnRed-outlined" onClick={handleOpen} sx={{ fontSize: '10px' }}>
          Edit
        </Button>
      )}

      <Dialog fullWidth maxWidth="sm" open={open} onClose={handleClose}>
        <DialogTitle>{isAdd ? 'Add Price' : 'Edit Price'}</DialogTitle>
        <DialogContent className='mt-3'>
          <div className="row">
            {isAdd ? (
              <>
                <div className="form-group col-md-6">
                  <FormControl fullWidth variant="standard" margin="normal">
                    <InputLabel id="add-from-city">From City</InputLabel>
                    <Select labelId="add-from-city" value={fromCityId}
                      onChange={(e) => { setFromCityId(e.target.value); setToCityId(''); setError(''); }}>
                      {fromCities.map((c) => (
                        <MenuItem key={c.id} value={c.id}>{c.location}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </div>
                <div className="form-group col-md-6">
                  <FormControl fullWidth variant="standard" margin="normal" disabled={!fromCityId}>
                    <InputLabel id="add-to-city">To City</InputLabel>
                    <Select labelId="add-to-city" value={toCityId}
                      onChange={(e) => { setToCityId(e.target.value); setError(''); }}>
                      {toChoices.length === 0 && <MenuItem value="" disabled>No unpriced cities left</MenuItem>}
                      {toChoices.map((c) => (
                        <MenuItem key={c.id} value={c.id}>{c.location}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  {sameCityAsPage && takenTo.size > 0 && (
                    <div className="text-muted" style={{ fontSize: 12 }}>
                      Cities that already have a price are not listed: edit those in the table.
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="form-group col-md-6">
                  <TextField fullWidth variant="standard" label="From City" margin="normal"
                    value={fromCityName} InputProps={{ readOnly: true }} />
                </div>
                <div className="form-group col-md-6">
                  <TextField fullWidth variant="standard" label="To City" margin="normal"
                    value={toCityName} InputProps={{ readOnly: true }} />
                </div>
              </>
            )}

            <div className="form-group col-md-6">
              <TextField fullWidth variant="standard" label="Freight price" margin="normal"
                autoComplete="off" value={price}
                inputProps={{ inputMode: 'numeric', maxLength: 7 }}
                InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                onChange={(e) => { setPrice(e.target.value.replace(/\D/g, '')); setError(''); }}
                error={!!priceText && !priceValid}
                helperText={!!priceText && !priceValid ? 'Whole rupees, more than 0' : ' '}
                autoFocus />
            </div>
            <div className="form-group col-md-6 d-flex align-items-center">
              <FormControlLabel
                control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />}
                label={active ? 'Active (used for bookings)' : 'Inactive'}
              />
            </div>

            {/* Edit: the change, with a second look at big jumps */}
            {priceChanged && (
              <div className="col-12">
                <Alert severity={bigChange ? 'warning' : 'info'} sx={{ py: 0 }}>
                  {rupees(oldNumber)} → <b>{rupees(numeric)}</b>
                  {changePct !== null && ` (${changePct >= 0 ? '+' : '−'}${Math.abs(changePct * 100).toFixed(1)}%)`}
                  {bigChange && ' · This is a big change: please check the amount.'}
                </Alert>
              </div>
            )}

            {/* What the customer pays with this freight */}
            {numeric !== null && (
              <div className="col-12 mt-2">
                <div style={{ fontSize: 13, fontWeight: 600 }}>Customer pays (incl. GST {GST_RATE * 100}%)</div>
                <table className="table table-sm mb-0" style={{ maxWidth: 360, fontSize: 13 }}>
                  <tbody>
                    {BOOKING_TYPES.map((t) => (
                      <tr key={t.value}>
                        <td>{t.label}</td>
                        <td className="text-right">{rupees(calculateBookingPrice(numeric, t.value).totalCharges)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {isAdd && (
              <div className="col-12 mt-2">
                <FormControlLabel
                  control={<Checkbox checked={addReturn} onChange={(e) => setAddReturn(e.target.checked)} />}
                  label={fromCityId && toCityId
                    ? `Also add the return route (${cityName(toCities, toCityId)} → ${cityName(fromCities, fromCityId)}) at the same price`
                    : 'Also add the return route at the same price'} />
              </div>
            )}

            {error && <div className="col-12"><Alert severity="error" sx={{ mt: 1 }}>{error}</Alert></div>}
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleSubmit} className="btnRed" disabled={saving || unchanged}
            startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}>
            {saving ? 'Saving...' : isAdd ? 'Add Price' : 'Save'}
          </Button>
          <Button onClick={handleClose} className="btnRed-outlined" disabled={saving}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default EditPrice;
