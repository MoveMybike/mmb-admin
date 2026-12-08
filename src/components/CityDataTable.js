import React from "react";
import { useNavigate } from "react-router-dom";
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
import SideNavComponent from "./SideNavComponent";
import CityDialog, { isActiveCity } from "./CityDialog";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { downloadCsv } from "../utils/csv";
import { logError } from "../utils/logError";

const AUDIT_COLUMNS = ['Created Date', 'Created By', 'Last Updated Date', 'Last Updated By'];
// The Price page reopens on this From city (see PriceDataTable).
const PRICE_PAGE_CITY_KEY = 'pricePageFromCity';

const fmtDateTime = (value) => {
  if (!value) return '';
  const d = dayjs(value);
  return d.isValid() ? d.format(String(value).includes('T') ? 'DD/MM/YYYY HH:mm' : 'DD/MM/YYYY') : String(value);
};

/**
 * The From City and To City pages (same layout, different list).
 *  config: { label: 'From' | 'To', title, nameKey, codeKey, load(), add(payload), update(payload),
 *            prefKey (localStorage key for hidden columns) }
 */
function CityDataTable({ config }) {
  const navigate = useNavigate();
  const [cities, setCities] = React.useState();
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all'); // all | active | inactive
  const [search, setSearch] = React.useState('');
  const [toast, setToast] = React.useState('');
  const [togglingId, setTogglingId] = React.useState(null);
  const [colMenuAnchor, setColMenuAnchor] = React.useState(null);
  const [hiddenColumns, setHiddenColumns] = React.useState(() => {
    try {
      const saved = localStorage.getItem(config.prefKey);
      return saved ? JSON.parse(saved) : AUDIT_COLUMNS;
    } catch (e) {
      return AUDIT_COLUMNS;
    }
  });

  React.useEffect(() => {
    try { localStorage.setItem(config.prefKey, JSON.stringify(hiddenColumns)); } catch (e) { /* ignore */ }
  }, [hiddenColumns, config.prefKey]);

  const load = React.useCallback(() => {
    setLoading(true);
    setLoadError('');
    config.load()
      .then((result) => setCities(Array.isArray(result) ? result : (result?.content || [])))
      .catch((error) => {
        logError(`Failed to load ${config.label} cities`, error);
        setCities((c) => c ?? []);
        setLoadError(getFriendlyErrorMessage(error, `Unable to load the ${config.label} city list.`));
      })
      .finally(() => setLoading(false));
  }, [config]);

  React.useEffect(() => { load(); }, [load]);

  // After a save: refresh the list in place and say what happened (no page reload).
  const handleSaved = (message) => {
    setToast(message);
    load();
  };

  const nameOf = (c) => c[config.nameKey] ?? '';
  const codeOf = (c) => c[config.codeKey] ?? '';

  // Quick Activate / Deactivate from the row (same fields as the Edit dialog).
  const toggleActive = async (city) => {
    const activate = !isActiveCity(city.status);
    if (!activate && !window.confirm(config.label === 'From'
      ? `Deactivate ${nameOf(city)}? Customers won't be able to book from it, and its prices stop being offered.`
      : `Deactivate ${nameOf(city)}? Customers won't be able to book to it.`)) {
      return;
    }
    setTogglingId(city.id);
    try {
      await config.update({
        [config.nameKey]: nameOf(city),
        [config.codeKey]: codeOf(city),
        status: activate ? 1 : 0,
        displayOrder: city.displayOrder ?? null, // sent as is: the server clears a missing position
        id: city.id,
      });
      setCities((list) => (list || []).map((c) => (c.id === city.id ? { ...c, status: activate ? 1 : 0 } : c)));
      setToast(`${nameOf(city)} ${activate ? 'activated' : 'deactivated'}`);
    } catch (error) {
      logError('Failed to change city status', error);
      setLoadError(getFriendlyErrorMessage(error, 'Failed to change the status. Please try again.'));
    } finally {
      setTogglingId(null);
    }
  };

  // Open the Price page on this From city.
  const openPrices = (city) => {
    try { localStorage.setItem(PRICE_PAGE_CITY_KEY, String(city.id)); } catch (e) { /* ignore */ }
    navigate('/prices');
  };

  // In the server's order: the drop-down position, then the order cities were added.
  const all = cities || [];
  const activeCount = all.filter((c) => isActiveCity(c.status)).length;
  const q = search.trim().toLowerCase();
  const rows = all.filter((c) => {
    if (statusFilter === 'active' && !isActiveCity(c.status)) return false;
    if (statusFilter === 'inactive' && isActiveCity(c.status)) return false;
    return !q || String(nameOf(c)).toLowerCase().includes(q) || String(codeOf(c)).toLowerCase().includes(q);
  });
  const filtering = statusFilter !== 'all' || q !== '';

  const columns = [
    {
      name: 'Position',
      // Unset positions sort after the numbered ones, as in the drop-down.
      selector: (c) => (c.displayOrder == null ? Number.MAX_SAFE_INTEGER : c.displayOrder),
      format: (c) => (c.displayOrder == null ? '-' : c.displayOrder),
      sortable: true,
      width: '100px',
    },
    {
      name: 'Name',
      selector: (c) => nameOf(c),
      sortable: true,
      grow: 2,
      minWidth: '160px',
    },
    {
      name: 'Short Code',
      selector: (c) => codeOf(c),
      cell: (c) => <b>{codeOf(c)}</b>,
      sortable: true,
      minWidth: '110px',
    },
    {
      name: 'Status',
      selector: (c) => (isActiveCity(c.status) ? 1 : 0),
      cell: (c) => {
        const active = isActiveCity(c.status);
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Chip size="small" label={active ? 'Active' : 'Inactive'}
              sx={active ? { bgcolor: '#198754', color: '#fff' } : { bgcolor: '#e0e0e0', color: '#555' }} />
            <Tooltip title={active ? 'Deactivate' : 'Activate'}>
              <span>
                <Switch size="small" checked={active} disabled={togglingId === c.id}
                  onChange={() => toggleActive(c)} inputProps={{ 'aria-label': active ? 'Deactivate' : 'Activate' }} />
              </span>
            </Tooltip>
          </span>
        );
      },
      sortable: true,
      minWidth: '170px',
    },
    { name: 'Created Date', selector: (c) => fmtDateTime(c.createDate), minWidth: '150px' },
    { name: 'Created By', selector: (c) => c.createdBy || '', minWidth: '120px' },
    { name: 'Last Updated Date', selector: (c) => fmtDateTime(c.lastUpdateDate), minWidth: '150px' },
    { name: 'Last Updated By', selector: (c) => c.lastUpdatedBy || '', minWidth: '130px' },
    {
      name: 'Actions',
      cell: (c) => (
        <div style={{ display: 'flex', gap: 6 }}>
          <CityDialog config={config} city={c} existing={all} onSaved={handleSaved}
            renderTrigger={(open) => (
              <Button className="btnRed-outlined" onClick={open} sx={{ fontSize: '10px' }}>Edit</Button>
            )} />
          {config.label === 'From' && (
            <Tooltip title={`Prices from ${nameOf(c)}`}>
              <Button size="small" onClick={() => openPrices(c)} sx={{ fontSize: '10px' }}>Prices</Button>
            </Tooltip>
          )}
        </div>
      ),
      ignoreRowClick: true,
      allowOverflow: true,
      button: true,
      minWidth: config.label === 'From' ? '160px' : '100px',
    },
  ];
  const visibleColumns = columns.filter((c) => !hiddenColumns.includes(c.name));
  const toggleColumn = (name) =>
    setHiddenColumns((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));

  const handleExport = () => {
    downloadCsv(`${config.label.toLowerCase()}-cities-${dayjs().format('YYYY-MM-DD')}.csv`, rows, [
      { header: 'Position', value: (c) => c.displayOrder ?? '' },
      { header: 'Name', value: nameOf },
      { header: 'Short Code', value: codeOf },
      { header: 'Status', value: (c) => (isActiveCity(c.status) ? 'Active' : 'Inactive') },
      { header: 'Created Date', value: (c) => fmtDateTime(c.createDate) },
      { header: 'Created By', value: (c) => c.createdBy },
      { header: 'Last Updated Date', value: (c) => fmtDateTime(c.lastUpdateDate) },
      { header: 'Last Updated By', value: (c) => c.lastUpdatedBy },
    ]);
  };

  return (
    <div className='row p-1 pt-5'>
      <div className='col-md-2'>
        <SideNavComponent />
      </div>
      <div className='col-md-10'>
        {loadError && (
          <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
            <span>{loadError}</span>
            <button className="btn btn-sm btn-outline-danger" onClick={load}>Retry</button>
          </div>
        )}

        {/* Toolbar: summary, status, search, export, columns, add */}
        <div className="d-flex flex-wrap align-items-end mt-2" style={{ gap: 16 }}>
          <div style={{ fontSize: 14 }}>
            <b>{all.length}</b> {config.label} cit{all.length === 1 ? 'y' : 'ies'}
            {' · '}<span style={{ color: '#198754' }}>{activeCount} active</span>
            {all.length - activeCount > 0 && <> · {all.length - activeCount} inactive</>}
          </div>
          <FormControl variant="standard" sx={{ minWidth: 130 }}>
            <InputLabel id="city-status-filter">Status</InputLabel>
            <Select labelId="city-status-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <MenuItem value="all">All</MenuItem>
              <MenuItem value="active">Active</MenuItem>
              <MenuItem value="inactive">Inactive</MenuItem>
            </Select>
          </FormControl>
          <TextField size="small" variant="standard" placeholder="Search name or short code"
            value={search} onChange={(e) => setSearch(e.target.value)} sx={{ minWidth: 220 }}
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
            <CityDialog config={config} existing={all} onSaved={handleSaved}
              renderTrigger={(open) => (
                <Button className="btnRed" onClick={open} style={{ padding: '4px 16px' }}>Add City</Button>
              )} />
          </div>
        </div>
        {filtering && (
          <div className="text-muted" style={{ fontSize: 12 }}>Showing {rows.length} of {all.length} cities.</div>
        )}

        <div className="table-scroll">
          <DataTable
            title={config.title}
            columns={visibleColumns}
            data={rows}
            progressPending={loading && cities === undefined}
            noDataComponent={<div className="p-3">{filtering
              ? 'No cities match the filter or search.'
              : `No ${config.label} cities yet. Use Add City to add one.`}</div>}
            // No default sort: rows stay in the server's (drop-down) order. Clicking a
            // column header still sorts by that column.
            pagination
            paginationPerPage={50}
            paginationRowsPerPageOptions={[25, 50, 100]}
            highlightOnHover
          />
        </div>
      </div>

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" onClose={() => setToast('')} sx={{ width: '100%' }}>{toast}</Alert>
      </Snackbar>
    </div>
  );
}

export default CityDataTable;
