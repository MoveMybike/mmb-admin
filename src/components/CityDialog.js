import React, { useState } from 'react';
import {
  Dialog, DialogActions, DialogContent, DialogTitle, Button, TextField, FormControlLabel, Switch,
  Alert, CircularProgress,
} from "@mui/material";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { logError } from "../utils/logError";
import "../App.css";

// The backend sends the active flag as 1 / '1' / true.
export const isActiveCity = (status) => status === 1 || status === '1' || status === true;

const SHORT_CODE_RE = /^[A-Z]{2,4}$/;

// "  new   delhi " -> "New Delhi". Mixed-case names the user typed on purpose ("McLeod Ganj") are kept.
export const tidyCityName = (raw) => {
  const s = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!s) return s;
  const allOneCase = s === s.toLowerCase() || s === s.toUpperCase();
  return allOneCase ? s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : s;
};

const sameText = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/**
 * Add / Edit dialog for a From or To city.
 *  config: { label: 'From' | 'To', nameKey, codeKey, add(payload), update(payload) }
 *  city: the row being edited (omit for Add). Edit vs Add is decided by the city's id.
 *  existing: all cities of this kind, for the duplicate name / short code checks.
 *  onSaved(message): called after a successful save (the page reloads its list).
 *  renderTrigger(open): renders the button that opens the dialog.
 */
const CityDialog = ({ config, city, existing = [], onSaved, renderTrigger }) => {
  const isEdit = city != null && city.id !== undefined && city.id !== null && city.id !== '';
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [active, setActive] = useState(true);
  const [position, setPosition] = useState('');
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  const originalName = isEdit ? (city[config.nameKey] ?? '') : '';
  const originalCode = isEdit ? (city[config.codeKey] ?? '') : '';
  const originalActive = isEdit ? isActiveCity(city.status) : true;
  const originalPosition = isEdit && city.displayOrder != null ? String(city.displayOrder) : '';

  // Fill the form from the city every time the dialog opens (so a cancelled edit never comes back).
  const handleOpen = () => {
    setName(originalName);
    setCode(String(originalCode).toUpperCase());
    setActive(originalActive);
    setPosition(originalPosition);
    setErrors({});
    setSaveError('');
    setOpen(true);
  };
  const handleClose = () => {
    if (saving) return;
    setOpen(false);
  };

  const others = existing.filter((c) => !isEdit || String(c.id) !== String(city.id));
  const tidyName = tidyCityName(name);
  const trimmedCode = code.trim();
  const unchanged = isEdit && tidyName === tidyCityName(originalName)
    && trimmedCode === String(originalCode).trim().toUpperCase() && active === originalActive
    && position.trim() === originalPosition;
  const deactivating = isEdit && originalActive && !active;

  const validate = () => {
    const e = {};
    if (!tidyName) e.name = 'Enter the city name';
    else if (others.some((c) => sameText(c[config.nameKey], tidyName))) {
      e.name = `${tidyName} is already in the ${config.label} city list`;
    }
    if (!trimmedCode) e.code = 'Enter the short code';
    // Existing codes that predate this rule can be kept as they are; new or changed ones must follow it.
    else if (trimmedCode !== String(originalCode).trim().toUpperCase() && !SHORT_CODE_RE.test(trimmedCode)) {
      e.code = '2 to 4 capital letters, e.g. BLR';
    } else if (others.some((c) => sameText(c[config.codeKey], trimmedCode))) {
      const owner = others.find((c) => sameText(c[config.codeKey], trimmedCode));
      e.code = `${trimmedCode} is already used by ${owner?.[config.nameKey] || 'another city'}`;
    }
    if (position.trim() !== '' && !(Number(position) >= 1)) e.position = 'Enter 1 or more, or leave blank';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (saving) return; // guards against a double click adding the city twice
    setSaveError('');
    if (!validate()) return;
    const payload = {
      [config.nameKey]: tidyName,
      [config.codeKey]: trimmedCode,
      status: active ? 1 : 0,
      // Drop-down position (1 = first); blank = not set, shown after the numbered cities.
      displayOrder: position.trim() === '' ? null : Number(position),
      ...(isEdit ? { id: city.id } : {}),
    };
    try {
      setSaving(true);
      await (isEdit ? config.update(payload) : config.add(payload));
      setOpen(false);
      if (onSaved) onSaved(isEdit ? `${tidyName} updated` : `${tidyName} added to ${config.label} cities`);
    } catch (err) {
      logError('Failed to save city', err);
      // Keep the dialog open with what was entered, and show the server's reason when it gives one.
      setSaveError(getFriendlyErrorMessage(err, 'Failed to save the city. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {renderTrigger(handleOpen)}
      <Dialog fullWidth maxWidth="xs" open={open} onClose={handleClose}>
        <DialogTitle>{isEdit ? `Edit ${config.label} City` : `Add ${config.label} City`}</DialogTitle>
        <DialogContent className='mt-3'>
          <div className="row">
            <div className="form-group col-md-7">
              <TextField fullWidth variant="standard" label="City name" margin="normal" autoComplete="off"
                autoFocus value={name}
                onChange={(e) => { setName(e.target.value); setErrors((x) => ({ ...x, name: '' })); }}
                onBlur={() => setName(tidyCityName(name))}
                error={!!errors.name} helperText={errors.name || ' '} />
            </div>
            <div className="form-group col-md-5">
              <TextField fullWidth variant="standard" label="Short code" margin="normal" autoComplete="off"
                value={code} inputProps={{ maxLength: 4, style: { textTransform: 'uppercase' } }}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''));
                  setErrors((x) => ({ ...x, code: '' }));
                }}
                error={!!errors.code} helperText={errors.code || 'e.g. BLR'} />
            </div>
            <div className="form-group col-md-7">
              <TextField fullWidth variant="standard" label="Drop-down position" margin="normal" autoComplete="off"
                value={position} inputProps={{ inputMode: 'numeric', maxLength: 4 }}
                onChange={(e) => {
                  setPosition(e.target.value.replace(/\D/g, ''));
                  setErrors((x) => ({ ...x, position: '' }));
                }}
                error={!!errors.position}
                helperText={errors.position || '1 = first in the city list. Blank = after the numbered cities.'} />
            </div>
            <div className="form-group col-12">
              <FormControlLabel
                control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />}
                label={active ? 'Active' : 'Inactive'} />
            </div>
            {deactivating && (
              <div className="col-12">
                <Alert severity="warning" sx={{ py: 0 }}>
                  {config.label === 'From'
                    ? `Customers won't be able to book from ${tidyName || 'this city'}, and its prices stop being offered.`
                    : `Customers won't be able to book to ${tidyName || 'this city'}.`}
                </Alert>
              </div>
            )}
            {saveError && <div className="col-12"><Alert severity="error" sx={{ mt: 1 }}>{saveError}</Alert></div>}
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleSubmit} className="btnRed" disabled={saving || unchanged}
            startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}>
            {saving ? 'Saving...' : isEdit ? 'Save' : 'Add City'}
          </Button>
          <Button onClick={handleClose} className="btnRed-outlined" disabled={saving}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default CityDialog;
