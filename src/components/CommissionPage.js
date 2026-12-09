import React from "react";
import { useSearchParams } from "react-router-dom";
import DataTable from "react-data-table-component";
import dayjs from "dayjs";
import {
  Alert, Button, Card, CardActionArea, CardContent, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, MenuItem, Snackbar, TextField,
} from "@mui/material";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import SideNavComponent from "./SideNavComponent";
import { AgentChip, CommissionStatusChip, COMMISSION_STATUSES, commissionStatusOf, rupees } from "./AgentChannel";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { BOOKING_STATUS_BY_CODE } from "../constants/bookingStatus";
import { isAdmin, isAgentOnly } from "../common/roles";
import { downloadCsv } from "../utils/csv";
import { logError } from "../utils/logError";

// Commission page.
//  - Admin / Operator: any vendor. Admin selects Earned bookings and marks them paid (with a reference).
//  - Booking agent login: their own vendor only, read-only.
// The commission is a flat amount per booking, payable once the booking is Delivered AND the
// customer's payment is Paid.

const fmtDate = (v) => (v ? dayjs(v).format('DD-MMM-YYYY') : '');
const statusLabel = (code) => BOOKING_STATUS_BY_CODE[code]?.label || code || '';

function PayDialog({ open, rows, onClose, onPaid }) {
  const [paidOn, setPaidOn] = React.useState(dayjs().format('YYYY-MM-DD'));
  const [reference, setReference] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  const total = rows.reduce((s, r) => s + (r.commission || 0), 0);
  const vendors = [...new Set(rows.map((r) => r.agentCode))];

  React.useEffect(() => {
    if (open) { setPaidOn(dayjs().format('YYYY-MM-DD')); setReference(''); setError(''); }
  }, [open]);

  const submit = async () => {
    if (!reference.trim()) { setError('Enter the payment reference (UPI / NEFT number)'); return; }
    if (!paidOn || dayjs(paidOn).isAfter(dayjs(), 'day')) { setError('Paid date cannot be in the future'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await userService.payCommissions({
        bookingIds: rows.map((r) => r.bookingId), paidOn, reference: reference.trim(),
      });
      onPaid(`${res?.paidCount ?? rows.length} bookings marked paid · ${rupees(total)}`);
    } catch (err) {
      logError('Failed to mark commission paid', err);
      setError(getFriendlyErrorMessage(err, 'Failed to mark the commission paid. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} fullWidth maxWidth="xs">
      <DialogTitle>Mark commission as paid</DialogTitle>
      <DialogContent>
        <div style={{ fontSize: 14 }}>
          <b>{rows.length}</b> booking{rows.length === 1 ? '' : 's'} · <b>{rupees(total)}</b>
          {vendors.length > 0 && <> · {vendors.join(', ')}</>}
        </div>
        {vendors.length > 1 && (
          <Alert severity="warning" sx={{ mt: 1, py: 0 }}>
            The selection has more than one vendor. Usually you pay one vendor at a time.
          </Alert>
        )}
        <TextField fullWidth variant="standard" margin="normal" type="date" label="Paid on"
          InputLabelProps={{ shrink: true }} value={paidOn} onChange={(e) => setPaidOn(e.target.value)}
          inputProps={{ max: dayjs().format('YYYY-MM-DD') }} />
        <TextField fullWidth variant="standard" margin="normal" label="Payment reference (UPI / NEFT no.)"
          value={reference} inputProps={{ maxLength: 100 }} autoFocus
          onChange={(e) => setReference(e.target.value)} />
        {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button className="btnRed" onClick={submit} disabled={saving}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}>
          {saving ? 'Saving...' : 'Mark as Paid'}
        </Button>
        <Button className="btnRed-outlined" onClick={onClose} disabled={saving}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}

function CommissionPage() {
  const [searchParams] = useSearchParams();
  const admin = isAdmin();
  const agentOnly = isAgentOnly();

  const [agents, setAgents] = React.useState([]);
  const [agentId, setAgentId] = React.useState(searchParams.get('agentId') || '');
  // Admin starts on what is payable; everyone else on everything.
  const [status, setStatus] = React.useState(admin ? 'ER' : '');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [perPage, setPerPage] = React.useState(100);

  const [data, setData] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [selected, setSelected] = React.useState([]);
  const [clearToggle, setClearToggle] = React.useState(false);
  const [payOpen, setPayOpen] = React.useState(false);
  const [toast, setToast] = React.useState('');

  React.useEffect(() => {
    if (agentOnly) return; // an agent login only ever sees its own vendor
    userService.getAgents()
      .then((list) => setAgents(Array.isArray(list) ? list : []))
      .catch((err) => logError('Failed to load booking agents', err));
  }, [agentOnly]);

  const load = React.useCallback(() => {
    setLoading(true);
    setError('');
    userService.getCommissions({ agentId, status, fromDate, toDate, dateField: 'BOOKING' }, page - 1, perPage)
      .then(setData)
      .catch((err) => {
        logError('Failed to load commission', err);
        setError(getFriendlyErrorMessage(err, 'Unable to load the commission.'));
        setData(null);
      })
      .finally(() => {
        setLoading(false);
        setSelected([]);
        setClearToggle((t) => !t);
      });
  }, [agentId, status, fromDate, toDate, page, perPage]);

  React.useEffect(() => { load(); }, [load]);

  const rows = data?.page?.content || [];
  const totals = data?.totals || {};
  const resetPage = (fn) => (e) => { fn(e.target.value); setPage(1); };

  const columns = [
    { name: 'Track ID', selector: (r) => r.trackId, sortable: true, minWidth: '140px' },
    { name: 'Booking Date', selector: (r) => r.bookingDate || '', format: (r) => fmtDate(r.bookingDate),
      sortable: true, minWidth: '120px' },
    { name: 'Route', selector: (r) => `${r.fromLocation || ''} → ${r.toLocation || ''}`, minWidth: '170px', wrap: true },
    { name: 'Sender', selector: (r) => r.senderName || '', minWidth: '120px', wrap: true },
    { name: 'Booking Status', selector: (r) => statusLabel(r.bookingStatus), sortable: true, minWidth: '140px' },
    { name: 'Agent', selector: (r) => r.agentCode || '',
      cell: (r) => (r.agentCode ? <AgentChip code={r.agentCode} name={r.agentName} /> : '-'), minWidth: '110px' },
    { name: 'Commission', selector: (r) => r.commission, format: (r) => rupees(r.commission), sortable: true,
      right: true, minWidth: '110px' },
    { name: 'Status', selector: (r) => r.commissionStatus, cell: (r) => <CommissionStatusChip code={r.commissionStatus} />,
      sortable: true, minWidth: '120px' },
    { name: 'Paid On', selector: (r) => r.paidOn || '', format: (r) => fmtDate(r.paidOn), minWidth: '110px' },
    { name: 'Reference', selector: (r) => r.paidRef || '', minWidth: '130px', wrap: true },
  ];

  const handleExport = () => {
    downloadCsv(`commission-${dayjs().format('YYYY-MM-DD')}.csv`, rows, [
      { header: 'Track ID', value: (r) => r.trackId },
      { header: 'Booking Date', value: (r) => fmtDate(r.bookingDate) },
      { header: 'From', value: (r) => r.fromLocation },
      { header: 'To', value: (r) => r.toLocation },
      { header: 'Sender', value: (r) => r.senderName },
      { header: 'Booking Status', value: (r) => statusLabel(r.bookingStatus) },
      { header: 'Agent Code', value: (r) => r.agentCode },
      { header: 'Agent', value: (r) => r.agentName },
      { header: 'Commission (Rs)', value: (r) => r.commission },
      { header: 'Commission Status', value: (r) => commissionStatusOf(r.commissionStatus)?.label },
      { header: 'Paid On', value: (r) => fmtDate(r.paidOn) },
      { header: 'Reference', value: (r) => r.paidRef },
    ]);
  };

  const selectedTotal = selected.reduce((s, r) => s + (r.commission || 0), 0);

  return (
    <div className='row p-1 pt-5'>
      <div className='col-md-2'><SideNavComponent /></div>
      <div className='col-md-10'>
        <h5 className="mt-2">Commission{agentOnly ? ' - my bookings' : ''}</h5>

        {/* Totals per status for the chosen vendor and dates; click one to filter by it. */}
        <div className="d-flex flex-wrap" style={{ gap: 12 }}>
          {COMMISSION_STATUSES.map((s) => (
            <Card key={s.code} variant="outlined"
              sx={{ minWidth: 170, borderColor: status === s.code ? '#dc3545' : undefined }}>
              <CardActionArea onClick={() => { setStatus(status === s.code ? '' : s.code); setPage(1); }}>
                <CardContent sx={{ py: 1.2 }}>
                  <div className="text-muted" style={{ fontSize: 12 }}>{s.label}</div>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>{rupees(totals[s.code]?.amount)}</div>
                  <div className="text-muted" style={{ fontSize: 12 }}>
                    {totals[s.code]?.count ?? 0} booking{totals[s.code]?.count === 1 ? '' : 's'} · {s.hint}
                  </div>
                </CardContent>
              </CardActionArea>
            </Card>
          ))}
        </div>

        <div className="d-flex flex-wrap align-items-end mt-3" style={{ gap: 16 }}>
          {!agentOnly && (
            <TextField select variant="standard" label="Booking Agent" value={agentId} sx={{ minWidth: 220 }}
              onChange={resetPage(setAgentId)}>
              <MenuItem value="">All agents</MenuItem>
              {agents.map((a) => (
                <MenuItem key={a.id} value={String(a.id)}>{a.shortCode} - {a.name}</MenuItem>
              ))}
            </TextField>
          )}
          <TextField select variant="standard" label="Status" value={status} sx={{ minWidth: 140 }}
            onChange={resetPage(setStatus)}>
            <MenuItem value="">All</MenuItem>
            {COMMISSION_STATUSES.map((s) => <MenuItem key={s.code} value={s.code}>{s.label}</MenuItem>)}
          </TextField>
          <TextField variant="standard" type="date" label="Booking date from" InputLabelProps={{ shrink: true }}
            value={fromDate} onChange={resetPage(setFromDate)} />
          <TextField variant="standard" type="date" label="to" InputLabelProps={{ shrink: true }}
            value={toDate} onChange={resetPage(setToDate)} />
          {(fromDate || toDate) && (
            <Button size="small" onClick={() => { setFromDate(''); setToDate(''); setPage(1); }}>Clear dates</Button>
          )}
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
            <Button size="small" startIcon={<FileDownloadIcon />} onClick={handleExport} disabled={!rows.length}>
              Export CSV
            </Button>
            {admin && (
              <Button className="btnRed" disabled={!selected.length} onClick={() => setPayOpen(true)}
                style={{ padding: '4px 16px' }}>
                Mark as Paid{selected.length ? ` (${selected.length} · ${rupees(selectedTotal)})` : ''}
              </Button>
            )}
          </div>
        </div>
        {admin && (
          <div className="text-muted" style={{ fontSize: 12 }}>
            Only Earned commission can be selected and paid: the booking is delivered, the customer has paid,
            and the commission has not been paid out yet.
          </div>
        )}
        {error && (
          <div className="alert alert-danger d-flex justify-content-between align-items-center mt-2" role="alert">
            <span>{error}</span>
            <button className="btn btn-sm btn-outline-danger" onClick={load}>Retry</button>
          </div>
        )}

        <div className="table-scroll">
          <DataTable
            columns={columns}
            data={rows}
            keyField="bookingId"
            progressPending={loading && !data}
            noDataComponent={<div className="p-3">No bookings with a booking agent match this filter.</div>}
            selectableRows={admin}
            selectableRowDisabled={(r) => r.commissionStatus !== 'ER'}
            onSelectedRowsChange={({ selectedRows }) => setSelected(selectedRows)}
            clearSelectedRows={clearToggle}
            pagination
            paginationServer
            paginationTotalRows={data?.page?.totalCount || 0}
            paginationDefaultPage={page}
            paginationPerPage={perPage}
            paginationRowsPerPageOptions={[50, 100, 200, 500]}
            onChangePage={setPage}
            onChangeRowsPerPage={(n, p) => { setPerPage(n); setPage(p); }}
            highlightOnHover
          />
        </div>
      </div>

      <PayDialog open={payOpen} rows={selected} onClose={() => setPayOpen(false)}
        onPaid={(message) => { setPayOpen(false); setToast(message); load(); }} />
      <Snackbar open={!!toast} autoHideDuration={5000} onClose={() => setToast('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity="success" onClose={() => setToast('')} sx={{ width: '100%' }}>{toast}</Alert>
      </Snackbar>
    </div>
  );
}

export default CommissionPage;
