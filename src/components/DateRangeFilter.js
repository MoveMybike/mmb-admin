import React from 'react';
import dayjs from 'dayjs';
import { FormControl, InputLabel, MenuItem, Select, TextField, IconButton, Tooltip } from '@mui/material';
import ClearIcon from '@mui/icons-material/Clear';

// Date filter for the booking / enquiry lists. The server does the filtering (the lists are
// paged), so this only works out a from/to pair and sends it as
//   fromDate=YYYY-MM-DD & toDate=YYYY-MM-DD & dateField=CREATED|BOOKING
// Weeks run Monday to Sunday.

const FMT = 'YYYY-MM-DD';

export const DATE_PRESETS = [
  { key: 'ALL', label: 'All dates' },
  { key: 'LAST_ONE_MONTH', label: 'Last one month' },
  { key: 'TODAY', label: 'Today' },
  { key: 'YESTERDAY', label: 'Yesterday' },
  { key: 'THIS_WEEK', label: 'This week' },
  { key: 'LAST_WEEK', label: 'Last week' },
  { key: 'THIS_MONTH', label: 'This month' },
  { key: 'LAST_MONTH', label: 'Last month' },
  { key: 'CUSTOM', label: 'Custom range' },
];

export const DATE_FIELDS = [
  { key: 'CREATED', label: 'Created date' },
  { key: 'BOOKING', label: 'Booking date' },
];

export const EMPTY_DATE_FILTER = { preset: 'ALL', from: '', to: '', field: 'CREATED' };

// What the booking / enquiry lists open with: created in the last month (worked out when called,
// so a page left open over midnight gets today's range on its next mount).
export const defaultDateFilter = () => ({
  preset: 'LAST_ONE_MONTH', ...presetRange('LAST_ONE_MONTH'), field: 'CREATED',
});

const mondayOf = (d) => d.subtract((d.day() + 6) % 7, 'day').startOf('day');

// { from, to } as YYYY-MM-DD strings for a preset ('' = open end).
export const presetRange = (key, today = dayjs()) => {
  const t = today.startOf('day');
  switch (key) {
    // One month back from today, up to today (e.g. 8 Nov – 8 Dec).
    case 'LAST_ONE_MONTH': return { from: t.subtract(1, 'month').format(FMT), to: t.format(FMT) };
    case 'TODAY': return { from: t.format(FMT), to: t.format(FMT) };
    case 'YESTERDAY': {
      const y = t.subtract(1, 'day');
      return { from: y.format(FMT), to: y.format(FMT) };
    }
    case 'THIS_WEEK': {
      const m = mondayOf(t);
      return { from: m.format(FMT), to: m.add(6, 'day').format(FMT) };
    }
    case 'LAST_WEEK': {
      const m = mondayOf(t).subtract(7, 'day');
      return { from: m.format(FMT), to: m.add(6, 'day').format(FMT) };
    }
    case 'THIS_MONTH': return { from: t.startOf('month').format(FMT), to: t.endOf('month').format(FMT) };
    case 'LAST_MONTH': {
      const lm = t.subtract(1, 'month');
      return { from: lm.startOf('month').format(FMT), to: lm.endOf('month').format(FMT) };
    }
    default: return { from: '', to: '' };
  }
};

const rangeInvalid = (f) => !!(f.from && f.to && f.from > f.to);

// Query parameters for the list endpoints; {} when no date filter applies.
export const dateFilterParams = (f) => {
  if (!f || f.preset === 'ALL' || rangeInvalid(f) || (!f.from && !f.to)) return {};
  const params = { dateField: f.field };
  if (f.from) params.fromDate = f.from;
  if (f.to) params.toDate = f.to;
  return params;
};

const show = (s) => (s ? dayjs(s).format('DD/MM/YYYY') : '…');

// A filter set to one preset (worked out now), e.g. presetFilter('TODAY').
export const presetFilter = (key, field = 'CREATED') => ({ preset: key, ...presetRange(key), field });

/**
 * Controlled: `value` is { preset, from, to, field }; `onChange` gets the next value.
 * `showField` hides the Created / Booking date choice when false.
 * `presets` limits the choices to those keys (default: all). Without 'ALL' among them there is
 * no "clear" button, since the filter can't be cleared to all dates.
 */
const DateRangeFilter = ({ value = EMPTY_DATE_FILTER, onChange, showField = true, presets }) => {
  const options = presets ? DATE_PRESETS.filter((p) => presets.includes(p.key)) : DATE_PRESETS;
  const canClear = !presets || presets.includes('ALL');
  const set = (patch) => onChange({ ...value, ...patch });

  const handlePreset = (e) => {
    const preset = e.target.value;
    if (preset === 'CUSTOM') {
      // Start the custom range from whatever was showing, so it can be adjusted.
      set({ preset });
    } else {
      set({ preset, ...presetRange(preset) });
    }
  };

  const invalid = rangeInvalid(value);
  const active = value.preset !== 'ALL' && (value.from || value.to) && !invalid;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
      <FormControl size="small" sx={{ minWidth: 150 }}>
        <InputLabel id="date-preset-label">Date</InputLabel>
        <Select labelId="date-preset-label" label="Date" value={value.preset} onChange={handlePreset}>
          {options.map((p) => <MenuItem key={p.key} value={p.key}>{p.label}</MenuItem>)}
        </Select>
      </FormControl>

      {showField && (
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <InputLabel id="date-field-label">Filter by</InputLabel>
          <Select labelId="date-field-label" label="Filter by" value={value.field}
            onChange={(e) => set({ field: e.target.value })}>
            {DATE_FIELDS.map((f) => <MenuItem key={f.key} value={f.key}>{f.label}</MenuItem>)}
          </Select>
        </FormControl>
      )}

      {value.preset === 'CUSTOM' && (
        <>
          <TextField size="small" type="date" label="From" value={value.from}
            onChange={(e) => set({ from: e.target.value })}
            InputLabelProps={{ shrink: true }} error={invalid} />
          <TextField size="small" type="date" label="To" value={value.to}
            onChange={(e) => set({ to: e.target.value })}
            InputLabelProps={{ shrink: true }} error={invalid}
            helperText={invalid ? 'To must be on or after From' : undefined} />
        </>
      )}

      {active && (
        <span style={{ fontSize: 12, color: '#555' }}>
          {DATE_FIELDS.find((f) => f.key === value.field)?.label}: {show(value.from)} – {show(value.to)}
        </span>
      )}

      {canClear && value.preset !== 'ALL' && (
        <Tooltip title="Clear date filter">
          <IconButton size="small" onClick={() => onChange({ ...EMPTY_DATE_FILTER, field: value.field })}>
            <ClearIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      )}
    </div>
  );
};

export default DateRangeFilter;
