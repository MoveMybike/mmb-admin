import React from 'react';
import { Chip, Tooltip } from '@mui/material';
import { bookingChannelLabel, bookingChannelColor } from '../constants/bookingChannel';

// The "Agent / Channel" of a booking: the booking agent's (vendor's) short code when it came from
// one (KCG, BZA, INTLIZEN …), otherwise the channel as before (Online / Offline).

// Same vendor = same colour everywhere, picked from the code.
const AGENT_COLORS = ['#6f42c1', '#0d6efd', '#198754', '#d63384', '#fd7e14', '#20c997', '#6610f2', '#795548'];
const colorFor = (code) => {
  const s = String(code || '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) % 997;
  return AGENT_COLORS[h % AGENT_COLORS.length];
};

/** Text for lists, CSV and share text: "INTLIZEN", "Online", "Offline" or ''. */
export const agentChannelText = (row) =>
  row?.bookingAgentCode || bookingChannelLabel(row?.bookingChannel);

/** Longer text for details: "INTLIZEN - Intelizen Infra & Logistics Pvt Ltd" or "Online". */
export const agentChannelLongText = (row) =>
  (row?.bookingAgentCode
    ? `${row.bookingAgentCode}${row.bookingAgentName ? ` - ${row.bookingAgentName}` : ''}`
    : bookingChannelLabel(row?.bookingChannel));

/** A vendor's code as a coloured chip, with the full name on hover. */
export const AgentChip = ({ code, name, size = 'small' }) => (
  <Tooltip title={name || code}>
    <Chip size={size} label={code}
      sx={{ bgcolor: colorFor(code), color: '#fff', fontWeight: 600, letterSpacing: 0.3 }} />
  </Tooltip>
);

/** The cell: the vendor chip, or the Online / Offline chip, or '-'. */
const AgentChannel = ({ row }) => {
  if (row?.bookingAgentCode) {
    return <AgentChip code={row.bookingAgentCode} name={row.bookingAgentName} />;
  }
  const label = bookingChannelLabel(row?.bookingChannel);
  return label
    ? <Chip size="small" variant="outlined" label={label} color={bookingChannelColor(row?.bookingChannel)} />
    : '-';
};

export default AgentChannel;

/** Rupees for commission amounts: "₹100". */
export const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

/** Commission status codes (backend CommissionStatus). */
export const COMMISSION_STATUSES = [
  { code: 'PE', label: 'Pending', color: 'default', hint: 'Not delivered yet, or customer payment not received' },
  { code: 'ER', label: 'Earned', color: 'success', hint: 'Delivered and customer paid: payable to the vendor' },
  { code: 'PD', label: 'Paid', color: 'primary', hint: 'Paid to the vendor' },
  { code: 'NA', label: 'Not payable', color: 'error', hint: 'Booking cancelled' },
];
export const commissionStatusOf = (code) => COMMISSION_STATUSES.find((s) => s.code === code);

export const CommissionStatusChip = ({ code }) => {
  const s = commissionStatusOf(code);
  if (!s) return '-';
  return (
    <Tooltip title={s.hint}>
      <Chip size="small" label={s.label} color={s.color} variant={s.code === 'PE' ? 'outlined' : 'filled'} />
    </Tooltip>
  );
};
