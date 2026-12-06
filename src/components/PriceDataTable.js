import React from "react";
import DataTable from 'react-data-table-component';
import {
  Alert, Button, Checkbox, Chip, Divider, FormControl, IconButton, InputAdornment, InputLabel,
  ListItemText, Menu, MenuItem, Select, Snackbar, Switch, TextField, Tooltip,
} from "@mui/material";
import SettingsIcon from "@mui/icons-material/Settings";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import dayjs from "dayjs";
import userService from "../services/user.service";
import SideNavComponent from "./SideNavComponent";
import EditPrice, { isActiveStatus, priceOf } from "./EditPrice";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { downloadCsv } from "../utils/csv";
import { logError } from "../utils/logError";

// Not sensitive (a city id): remembered so the page opens on the last city used.
const LAST_CITY_KEY = 'pricePageFromCity';
const COL_PREF_KEY = 'priceHiddenColumns';
const AUDIT_COLUMNS = ['Created Date', 'Created By', 'Last Updated Date', 'Last Updated By'];

// The backend field names vary a little between endpoints, so read each value through fallbacks.
const pick = (row, ...keys) => {
  for (const key of keys) {
    if (row[key] !== null && row[key] !== undefined && row[key] !== '') return row[key];
  }
  return '';
};
const toCityOf = (row) => pick(row, 'toCityName', 'toLocation', 'toCity');
const fromCityOf = (row) => pick(row, 'fromCityName', 'fromLocation', 'fromCity');
const rupees = (v) => {
  if (v === '' || v === null || v === undefined) return '';
  const n = Number(v);
  return Number.isFinite(n) ? `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : String(v);
};
// "2026-09-06T02:35:07" -> "06/09/2026 02:35"
const fmtDateTime = (value) => {
  if (!value) return '';
  const d = dayjs(value);
  return d.isValid() ? d.format(String(value).includes('T') ? 'DD/MM/YYYY HH:mm' : 'DD/MM/YYYY') : String(value);
};

function PriceDataTable() {
  const [prices, setPrices] = React.useState();
  const [fCity, setFCity] = React.useState('');
  const [fromCities, setFromCities] = React.useState([]);
  const [toCities, setToCities] = React.useState([]);
  const [citiesError, setCitiesError] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all'); // all | active | inactive
  const [search, setSearch] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');
  const [toast, setToast] = React.useState('');
  const [togglingId, setTogglingId] = React.useState(null);
  const [colMenuAnchor, setColMenuAnchor] = React.useState(null);
  const [hiddenColumns, setHiddenColumns] = React.useState(() => {
    try {
      const saved = localStorage.getItem(COL_PREF_KEY);
      return saved ? JSON.parse(saved) : AUDIT_COLUMNS;
    } catch (e) {
      return AUDIT_COLUMNS;
    }
  });

  React.useEffect(() => {
    try { localStorage.setItem(COL_PREF_KEY, JSON.stringify(hiddenColumns)); } catch (e) { /* ignore */ }
  }, [hiddenColumns]);

  const loadPrices = React.useCallback((fromCityId) => {
    setLoadError('');
    setLoading(true);
    userService.getPricesByFromCity(fromCityId)
      .then((result) => {
        setPrices(Array.isArray(result) ? result : (result?.content || []));
      })
      .catch((error) => {
        logError('Failed to load prices for from city', error);
        setPrices([]);
        setLoadError(getFriendlyErrorMessage(error, 'Unable to load price details.'));
      })
      .finally(() => setLoading(false));
  }, []);

  const selectFromCity = React.useCallback((fromCityId) => {
    setFCity(fromCityId);
    setPrices(undefined);
    setLoadError('');
    setSearch('');
    try {
      if (fromCityId) localStorage.setItem(LAST_CITY_KEY, String(fromCityId));
      else localStorage.removeItem(LAST_CITY_KEY);
    } catch (e) { /* ignore */ }
    if (fromCityId) loadPrices(fromCityId);
  }, [loadPrices]);

  // Cities (no artificial delay), then reopen the last city used if it still exists.
  const loadCities = React.useCallback(() => {
    setCitiesError('');
    userService.getFromAndToCities()
      .then((result) => {
        const from = result?.fromCities || [];
        setFromCities(from);
        setToCities(result?.toCities || []);
        let last = null;
        try { last = localStorage.getItem(LAST_CITY_KEY); } catch (e) { last = null; }
        const match = last && from.find((c) => String(c.id) === last);
        if (match) selectFromCity(match.id);
      })
      .catch((error) => {
        logError('Failed to load cities', error);
        setCitiesError(getFriendlyErrorMessage(error, 'Unable to load the city list.'));
      });
  }, [selectFromCity]);

  React.useEffect(() => { loadCities(); }, [loadCities]);

  // The backend updates the row identified by priceId, so match on that.
  const handlePriceUpdated = (updated) => {
    const updatedId = updated?.priceId ?? updated?.id;
    setPrices((rows) =>
      (rows || []).map((r) =>
        (r.priceId ?? r.id) === updatedId ? { ...r, ...updated } : r
      )
    );
  };

  // Reload so a new row shows with its server-generated priceId / names.
  const handlePriceAdded = () => {
    if (fCity) loadPrices(fCity);
  };

  // Quick Activate / Deactivate from the row (sends the same three fields as Edit).
  const toggleActive = async (row) => {
    const id = row.priceId ?? row.id;
    const activate = !isActiveStatus(row.status);
    if (!activate && !window.confirm(
      `Deactivate ${fromCityOf(row)} → ${toCityOf(row)}? New bookings on this route will no longer get this price.`)) {
      return;
    }
    setTogglingId(id);
    try {
      const payload = { priceId: id, priceValue: Number(priceOf(row)), status: activate ? '1' : '0' };
      const updated = await userService.updatePrice(payload);
      handlePriceUpdated(updated ?? payload);
      setToast(`${toCityOf(row)}: ${activate ? 'activated' : 'deactivated'}`);
    } catch (error) {
      logError('Failed to change price status', error);
      setLoadError(getFriendlyErrorMessage(error, 'Failed to change the status. Please try again.'));
    } finally {
      setTogglingId(null);
    }
  };

  const allRows = prices || [];
  const activeCount = allRows.filter((r) => isActiveStatus(r.status)).length;
  // Status filter and search on screen (the status is also sent to the server where supported).
  const rows = allRows.filter((r) => {
    if (statusFilter === 'active' && !isActiveStatus(r.status)) return false;
    if (statusFilter === 'inactive' && isActiveStatus(r.status)) return false;
    const q = search.trim().toLowerCase();
    return !q || String(toCityOf(r)).toLowerCase().includes(q);
  });
  const filtering = statusFilter !== 'all' || search.trim() !== '';
  const fromCityName = fromCities.find((c) => String(c.id) === String(fCity))?.location || '';

  const columns = [
    {
      name: 'To City',
      selector: row => toCityOf(row),
      sortable: true,
      grow: 2,
      minWidth: '160px',
    },
    {
      name: 'Price',
      selector: row => Number(priceOf(row)) || 0,
      cell: row => <b>{rupees(priceOf(row))}</b>,
      sortable: true,
      right: true,
      minWidth: '110px',
    },
    {
      name: 'Status',
      selector: row => (isActiveStatus(row.status) ? 1 : 0),
      cell: row => {
        const id = row.priceId ?? row.id;
        const active = isActiveStatus(row.status);
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Chip size="small" label={active ? 'Active' : 'Inactive'}
              sx={active ? { bgcolor: '#198754', color: '#fff' } : { bgcolor: '#e0e0e0', color: '#555' }} />
            <Tooltip title={active ? 'Deactivate' : 'Activate'}>
              <span>
                <Switch size="small" checked={active} disabled={togglingId === id}
                  onChange={() => toggleActive(row)} inputProps={{ 'aria-label': active ? 'Deactivate' : 'Activate' }} />
              </span>
            </Tooltip>
          </span>
        );
      },
      sortable: true,
      minWidth: '170px',
    },
    {
      name: 'Created Date',
      selector: row => fmtDateTime(row.createDate),
      minWidth: '150px',
    },
    {
      name: 'Created By',
      selector: row => pick(row, 'createdBy'),
      minWidth: '120px',
    },
    {
      name: 'Last Updated Date',
      selector: row => fmtDateTime(row.lastUpdateDate),
      minWidth: '150px',
    },
    {
      name: 'Last Updated By',
      selector: row => pick(row, 'lastUpdatedBy'),
      minWidth: '130px',
    },
    {
      name: 'Actions',
      cell: (row) => <EditPrice row={row} onUpdated={handlePriceUpdated} onToast={setToast} />,
      ignoreRowClick: true,
      allowOverflow: true,
      button: true,
      minWidth: '110px',
    },
  ];
  const visibleColumns = columns.filter((c) => !hiddenColumns.includes(c.name));
  const toggleColumn = (name) =>
    setHiddenColumns((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));

  const handleExport = () => {
    downloadCsv(`prices-${(fromCityName || 'city').replace(/\s+/g, '-')}-${dayjs().format('YYYY-MM-DD')}.csv`, rows, [
      { header: 'From City', value: (r) => fromCityOf(r) || fromCityName },
      { header: 'To City', value: (r) => toCityOf(r) },
      { header: 'Price', value: (r) => priceOf(r) },
      { header: 'Status', value: (r) => (isActiveStatus(r.status) ? 'Active' : 'Inactive') },
      { header: 'Created Date', value: (r) => fmtDateTime(r.createDate) },
      { header: 'Created By', value: (r) => pick(r, 'createdBy') },
      { header: 'Last Updated Date', value: (r) => fmtDateTime(r.lastUpdateDate) },
      { header: 'Last Updated By', value: (r) => pick(r, 'lastUpdatedBy') },
    ]);
  };

  return (
    <div className='row p-1 pt-5'>
      <div className='col-md-2'>
        <SideNavComponent />
      </div>
      <div className='col-md-10'>
        {citiesError && (
          <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
            <span>{citiesError}</span>
            <button className="btn btn-sm btn-outline-danger" onClick={loadCities}>Retry</button>
          </div>
        )}

        {/* From city + Add */}
        <div className="d-flex flex-wrap align-items-end mt-2" style={{ gap: 16 }}>
          <FormControl variant="standard" sx={{ minWidth: 240 }}>
            <InputLabel id="from-select-label">From City</InputLabel>
            <Select labelId="from-select-label" value={fCity}
              onChange={(e) => selectFromCity(e.target.value)}>
              <MenuItem value=""><em>Select a city</em></MenuItem>
              {fromCities.map((city) => (
                <MenuItem key={city.id} value={city.id}>{city.location}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <div style={{ marginLeft: 'auto' }}>
            <EditPrice
              mode="add"
              fromCities={fromCities}
              toCities={toCities}
              defaultFromCityId={fCity}
              pricedToCityNames={allRows.map(toCityOf)}
              onAdded={handlePriceAdded}
              onToast={setToast}
            />
          </div>
        </div>

        {!fCity && !citiesError && (
          <div className="text-muted mt-4">Select a From City to see and edit its route prices.</div>
        )}

        {loadError && (
          <Alert severity="error" className="mt-3" onClose={() => setLoadError('')}>
            {loadError}
          </Alert>
        )}

        {fCity && (
          <>
            {/* Summary, status filter, search, export, columns */}
            <div className="d-flex flex-wrap align-items-end mt-3" style={{ gap: 16 }}>
              <div style={{ fontSize: 14 }}>
                <b>{allRows.length}</b> route{allRows.length === 1 ? '' : 's'} from <b>{fromCityName}</b>
                {' · '}<span style={{ color: '#198754' }}>{activeCount} active</span>
                {allRows.length - activeCount > 0 && <> · {allRows.length - activeCount} inactive</>}
              </div>
              <FormControl variant="standard" sx={{ minWidth: 140 }}>
                <InputLabel id="status-filter-label">Status</InputLabel>
                <Select labelId="status-filter-label" value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}>
                  <MenuItem value="all">All</MenuItem>
                  <MenuItem value="active">Active</MenuItem>
                  <MenuItem value="inactive">Inactive</MenuItem>
                </Select>
              </FormControl>
              <TextField size="small" variant="standard" placeholder="Search To City"
                value={search} onChange={(e) => setSearch(e.target.value)} sx={{ minWidth: 200 }}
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
              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Button size="small" startIcon={<FileDownloadIcon />} onClick={handleExport}
                  disabled={rows.length === 0} sx={{ fontSize: '11px' }}>
                  Export CSV
                </Button>
                <Tooltip title="Show / hide columns">
                  <IconButton onClick={(e) => setColMenuAnchor(e.currentTarget)} size="small">
                    <SettingsIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Menu anchorEl={colMenuAnchor} open={Boolean(colMenuAnchor)} onClose={() => setColMenuAnchor(null)}>
                  {columns.filter((c) => c.name !== 'Actions').map((c) => (
                    <MenuItem key={c.name} dense onClick={() => toggleColumn(c.name)}>
                      <Checkbox size="small" checked={!hiddenColumns.includes(c.name)} />
                      <ListItemText>{c.name}</ListItemText>
                    </MenuItem>
                  ))}
                  <Divider />
                  <MenuItem dense onClick={() => { setHiddenColumns(AUDIT_COLUMNS); setColMenuAnchor(null); }}>
                    <ListItemText>Reset to default</ListItemText>
                  </MenuItem>
                </Menu>
              </div>
            </div>
            {filtering && (
              <div className="text-muted" style={{ fontSize: 12 }}>
                Showing {rows.length} of {allRows.length} routes.
              </div>
            )}

            <div className="table-scroll">
              <DataTable
                title={`Prices from ${fromCityName}`}
                columns={visibleColumns}
                data={rows}
                progressPending={loading}
                noDataComponent={<div className="p-3">{filtering
                  ? 'No routes match the filter or search.'
                  : 'No prices yet for this city. Use Add Price to add one.'}</div>}
                defaultSortFieldId={1}
                pagination
                paginationPerPage={50}
                paginationRowsPerPageOptions={[25, 50, 100]}
                highlightOnHover
              />
            </div>
          </>
        )}
      </div>

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" onClose={() => setToast('')} sx={{ width: '100%' }}>{toast}</Alert>
      </Snackbar>
    </div>
  );
}

export default PriceDataTable;
