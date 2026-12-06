// Where a booking / enquiry was captured (mirrors the backend's BookingChannel enum,
// field "bookingChannel" on booking and enquiry responses).
//   ON = Online  - the customer booked on the website / app
//   OF = Offline - staff captured it at the hub / phone / walk-in
// Records created before the field existed have no channel (null).

export const BOOKING_CHANNEL = { ONLINE: 'ON', OFFLINE: 'OF' };

export const BOOKING_CHANNELS = [
  { code: BOOKING_CHANNEL.ONLINE, label: 'Online', color: 'info' },
  { code: BOOKING_CHANNEL.OFFLINE, label: 'Offline', color: 'warning' },
];

const channelOf = (code) => {
  const s = String(code ?? '').trim().toUpperCase();
  return BOOKING_CHANNELS.find((c) => c.code === s) || null;
};

// "Online" / "Offline", or '' when the record has no channel.
export const bookingChannelLabel = (code) => channelOf(code)?.label || '';

// MUI Chip colour for the channel; 'default' when unknown.
export const bookingChannelColor = (code) => channelOf(code)?.color || 'default';
