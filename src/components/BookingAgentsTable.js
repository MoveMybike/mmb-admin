import React from "react";
import { useNavigate } from "react-router-dom";
import DataTable from "react-data-table-component";
import {
  Alert, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, InputAdornment, MenuItem, Snackbar, Switch, TextField,
} from "@mui/material";
import SideNavComponent from "./SideNavComponent";
import { AgentChip, rupees } from "./AgentChannel";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { logError } from "../utils/logError";

// Booking Agents (vendors) page, admin only: each vendor has a short code shown on its bookings
// (KCG, BZA, INTLIZEN …) and a flat commission per booking.

const CODE_RE = /^[A-Z0-9]{2,10}$/;
const MOBILE_RE = /^\d{10}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const GSTIN_RE = /^[0-9A-Z]{15}$/;

const EMPTY = {
  shortCode: '', name: '', cityId: '', contactPerson: '', mobile: '', email: '', gstin: '',
  commissionAmount: '', active: true,
};

const isActive = (a) => String(a?.status || 'Y').toUpperCase() !== 'N';

/** Add / Edit dialog. agent = the row being edited (omit for Add). */
function AgentDialog({ agent, existing, cities, onSaved, renderTrigger }) {
  const isEdit = Boolean(agent?.id);
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState(EMPTY);
  const [errors, setErrors] = React.useState({});
  const [saveError, setSaveError] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  const handleOpen = () => {
    setForm(isEdit ? {
      shortCode: agent.shortCode || '',
      name: agent.name || '',
      cityId: agent.cityId ?? '',
      contactPerson: agent.contactPerson || '',
      mobile: agent.mobile || '',
      email: agent.email || '',
      gstin: agent.gstin || '',
      commissionAmount: agent.commissionAmount == null ? '' : String(agent.commissionAmount),
      active: isActive(agent),
    } : EMPTY);
    setErrors({});
    setSaveError('');
    setOpen(true);
  };
  const close = () => { if (!saving) setOpen(false); };
  const set = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: '' }));
  };

  const validate = () => {
    const e = {};
    const code = form.shortCode.trim();
    if (!CODE_RE.test(code)) e.shortCode = '2 to 10 capital letters or digits, e.g. KCG';
    else if (existing.some((a) => a.id !== agent?.id && String(a.shortCode).toUpperCase() === code)) {
      e.shortCode = `${code} is already used by another vendor`;
    }
    if (!form.name.trim()) e.name = 'Enter the vendor name';
    if (form.mobile && !MOBILE_RE.test(form.mobile)) e.mobile = '10 digits';
    if (form.email && !EMAIL_RE.test(form.email.trim())) e.email = 'Enter a valid email';
    if (form.gstin && !GSTIN_RE.test(form.gstin.trim())) e.gstin = '15 letters / digits';
    if (form.commissionAmount === '' || !(Number(form.commissionAmount) >= 0)) {
      e.commissionAmount = 'Enter the commission per booking (0 or more)';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (saving || !validate()) return;
    const payload = {
      shortCode: form.shortCode.trim(),
      name: form.name.trim(),
      cityId: form.cityId === '' ? null : form.cityId,
      contactPerson: form.contactPerson.trim(),
      mobile: form.mobile.trim(),
      email: form.email.trim(),
      gstin: form.gstin.trim(),
      commissionAmount: Number(form.commissionAmount),
      status: form.active ? 'Y' : 'N',
    };
    const rateChanged = isEdit && Number(agent.commissionAmount || 0) !== payload.commissionAmount;
    if (rateChanged && !window.confirm(
      `Change ${payload.shortCode}'s commission from ${rupees(agent.commissionAmount)} to ${rupees(payload.commissionAmount)}?`
      + '\n\nOnly new bookings get the new amount. Existing bookings keep theirs.')) {
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await (isEdit ? userService.updateAgent(agent.id, payload) : userService.addAgent(payload));
      setOpen(false);
      onSaved(isEdit ? `${payload.shortCode} updated` : `${payload.shortCode} added`);
    } catch (err) {
      logError('Failed to save booking agent', err);
      setSaveError(getFriendlyErrorMessage(err, 'Failed to save the booking agent. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const err = (k) => (errors[k] ? { error: true, helperText: errors[k] } : {});

  return (
    <>
      {renderTrigger(handleOpen)}
      <Dialog fullWidth maxWidth="sm" open={open} onClose={close}>
        <DialogTitle>{isEdit ? `Edit Booking Agent ${agent.shortCode}` : 'Add Booking Agent'}</DialogTitle>
        <DialogContent>
          <div className="row">
            <div className="col-md-4">
              <TextField fullWidth variant="standard" margin="normal" label="Short code" autoFocus
                value={form.shortCode} inputProps={{ maxLength: 10 }}
                onChange={(e) => set('shortCode', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                helperText={errors.shortCode || 'e.g. KCG, BZA, INTLIZEN'} error={!!errors.shortCode} />
            </div>
            <div className="col-md-8">
              <TextField fullWidth variant="standard" margin="normal" label="Vendor name"
                value={form.name} inputProps={{ maxLength: 150 }}
                onChange={(e) => set('name', e.target.value)}
                helperText={errors.name || 'e.g. Intelizen Infra & Logistics Pvt Ltd'} error={!!errors.name} />
            </div>
            <div className="col-md-6">
              <TextField select fullWidth variant="standard" margin="normal" label="City"
                value={form.cityId} onChange={(e) => set('cityId', e.target.value)} helperText=" ">
                <MenuItem value="">-</MenuItem>
                {cities.map((c) => <MenuItem key={c.id} value={c.id}>{c.fromLocation}</MenuItem>)}
              </TextField>
            </div>
            <div className="col-md-6">
              <TextField fullWidth variant="standard" margin="normal" label="Commission per booking"
                value={form.commissionAmount}
                InputProps={{ startAdornment: <InputAdornment position="start">₹</InputAdornment> }}
                inputProps={{ inputMode: 'numeric', maxLength: 6 }}
                onChange={(e) => set('commissionAmount', e.target.value.replace(/\D/g, ''))}
                helperText={errors.commissionAmount || 'Earned when a booking is delivered and the customer has paid, e.g. 50 or 100'}
                error={!!errors.commissionAmount} />
            </div>
            <div className="col-md-6">
              <TextField fullWidth variant="standard" margin="normal" label="Contact person"
                value={form.contactPerson} inputProps={{ maxLength: 100 }}
                onChange={(e) => set('contactPerson', e.target.value)} helperText=" " />
            </div>
            <div className="col-md-6">
              <TextField fullWidth variant="standard" margin="normal" label="Mobile"
                value={form.mobile} inputProps={{ inputMode: 'numeric', maxLength: 10 }}
                onChange={(e) => set('mobile', e.target.value.replace(/\D/g, ''))}
                {...err('mobile')} helperText={errors.mobile || ' '} />
            </div>
            <div className="col-md-6">
              <TextField fullWidth variant="standard" margin="normal" label="Email"
                value={form.email} inputProps={{ maxLength: 100 }}
                onChange={(e) => set('email', e.target.value)} {...err('email')} helperText={errors.email || ' '} />
            </div>
            <div className="col-md-6">
              <TextField fullWidth variant="standard" margin="normal" label="GSTIN"
                value={form.gstin} inputProps={{ maxLength: 15 }}
                onChange={(e) => set('gstin', e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ''))}
                {...err('gstin')} helperText={errors.gstin || ' '} />
            </div>
            <div className="col-12">
              <FormControlLabel
                control={<Switch checked={form.active} onChange={(e) => set('active', e.target.checked)} />}
                label={form.active ? 'Active' : 'Inactive (no new bookings can be assigned)'} />
            </div>
            {saveError && <div className="col-12"><Alert severity="error">{saveError}</Alert></div>}
          </div>
        </DialogContent>
        <DialogActions>
          <Button className="btnRed" onClick={handleSubmit} disabled={saving}
            startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}>
            {saving ? 'Saving...' : isEdit ? 'Save' : 'Add'}
          </Button>
          <Button className="btnRed-outlined" onClick={close} disabled={saving}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function BookingAgentsTable() {
  const navigate = useNavigate();
  const [agents, setAgents] = React.useState();
  const [cities, setCities] = React.useState([]);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState('');
  const [toast, setToast] = React.useState('');

  const load = React.useCallback(() => {
    setLoading(true);
    setLoadError('');
    userService.getAgents()
      .then((list) => setAgents(Array.isArray(list) ? list : []))
      .catch((error) => {
        logError('Failed to load booking agents', error);
        setAgents((a) => a ?? []);
        setLoadError(getFriendlyErrorMessage(error, 'Unable to load the booking agents.'));
      })
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    load();
    Promise.resolve(userService.getFromCities())
      .then((res) => setCities(Array.isArray(res) ? res : res?.content || []))
      .catch((error) => logError('Failed to load cities', error));
  }, [load]);

  const all = agents || [];
  const saved = (message) => { setToast(message); load(); };

  const columns = [
    { name: 'Code', selector: (a) => a.shortCode, cell: (a) => <AgentChip code={a.shortCode} name={a.name} />,
      sortable: true, width: '120px' },
    { name: 'Vendor name', selector: (a) => a.name, sortable: true, grow: 2, minWidth: '200px', wrap: true },
    { name: 'City', selector: (a) => a.cityName || '-', sortable: true, minWidth: '110px' },
    { name: 'Commission / booking', selector: (a) => a.commissionAmount ?? 0, format: (a) => rupees(a.commissionAmount),
      sortable: true, minWidth: '150px' },
    { name: 'Logins', selector: (a) => a.loginCount ?? 0, sortable: true, width: '90px' },
    { name: 'Bookings', selector: (a) => a.bookingCount ?? 0, sortable: true, width: '100px' },
    { name: 'Contact', selector: (a) => [a.contactPerson, a.mobile].filter(Boolean).join(' · ') || '-',
      minWidth: '160px', wrap: true },
    { name: 'Status', selector: (a) => (isActive(a) ? 1 : 0), sortable: true, width: '100px',
      cell: (a) => (isActive(a)
        ? <Chip size="small" label="Active" sx={{ bgcolor: '#198754', color: '#fff' }} />
        : <Chip size="small" label="Inactive" />) },
    {
      name: 'Actions',
      cell: (a) => (
        <div style={{ display: 'flex', gap: 6 }}>
          <AgentDialog agent={a} existing={all} cities={cities} onSaved={saved}
            renderTrigger={(open) => (
              <Button className="btnRed-outlined" onClick={open} sx={{ fontSize: '10px' }}>Edit</Button>
            )} />
          <Button size="small" sx={{ fontSize: '10px' }}
            onClick={() => navigate(`/commission?agentId=${encodeURIComponent(a.id)}`)}>Commission</Button>
        </div>
      ),
      ignoreRowClick: true,
      allowOverflow: true,
      button: true,
      minWidth: '190px',
    },
  ];

  return (
    <div className='row p-1 pt-5'>
      <div className='col-md-2'><SideNavComponent /></div>
      <div className='col-md-10'>
        {loadError && (
          <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
            <span>{loadError}</span>
            <button className="btn btn-sm btn-outline-danger" onClick={load}>Retry</button>
          </div>
        )}
        <div className="d-flex flex-wrap align-items-center mt-2" style={{ gap: 16 }}>
          <div style={{ fontSize: 14 }}>
            <b>{all.length}</b> booking agent{all.length === 1 ? '' : 's'}
            {' · '}<span style={{ color: '#198754' }}>{all.filter(isActive).length} active</span>
          </div>
          <div className="text-muted" style={{ fontSize: 12 }}>
            Link agent logins to a vendor in User Management. Their bookings show the vendor's code.
          </div>
          <div style={{ marginLeft: 'auto' }}>
            <AgentDialog existing={all} cities={cities} onSaved={saved}
              renderTrigger={(open) => (
                <Button className="btnRed" onClick={open} style={{ padding: '4px 16px' }}>Add Booking Agent</Button>
              )} />
          </div>
        </div>
        <div className="table-scroll">
          <DataTable
            title="Booking Agents"
            columns={columns}
            data={all}
            progressPending={loading && agents === undefined}
            noDataComponent={<div className="p-3">No booking agents yet. Use Add Booking Agent to add one.</div>}
            pagination
            paginationPerPage={50}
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

export default BookingAgentsTable;
