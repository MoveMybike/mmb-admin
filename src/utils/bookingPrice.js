// Price rules for a new booking, shared by the Add Booking and Convert Booking screens.
//
// Booking Type (serviceType): '1' Door-Door, '2' Door-Hub, '3' Hub-Door, '4' Hub-Hub.
// Each door leg costs ₹600; GST is 18% of freight + service charge.

export const GST_RATE = 0.18;
export const DOOR_LEG_CHARGE = 600;

export const BOOKING_TYPES = [
  { value: '1', label: 'Door - Door', doorPickup: true, doorDelivery: true },
  { value: '2', label: 'Door - Hub', doorPickup: true, doorDelivery: false },
  { value: '3', label: 'Hub - Door', doorPickup: false, doorDelivery: true },
  { value: '4', label: 'Hub - Hub', doorPickup: false, doorDelivery: false },
];

export const bookingTypeInfo = (serviceType) =>
  BOOKING_TYPES.find((t) => t.value === String(serviceType ?? '')) || null;

const round2 = (n) => Math.round(n * 100) / 100;

// Freight from the price list may arrive as a number, a numeric string, or nothing (lookup failed).
export const toAmount = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const calculateBookingPrice = (freight, serviceType) => {
  const type = bookingTypeInfo(serviceType);
  const frieghtCharges = toAmount(freight);
  const serviceCharge = type
    ? (type.doorPickup ? DOOR_LEG_CHARGE : 0) + (type.doorDelivery ? DOOR_LEG_CHARGE : 0)
    : 0;
  const taxamt = round2((frieghtCharges + serviceCharge) * GST_RATE);
  const totalCharges = round2(frieghtCharges + serviceCharge + taxamt);
  return { frieghtCharges, serviceCharge, taxamt, totalCharges };
};
