// Booking payment codes (mirror the backend's BookingPaymentStatus and PaymentMode enums;
// GET /v1/admin/payment/codes returns the same pairs).

export const PAYMENT_STATUS = { UNPAID: 'UN', PAID: 'PD' };
export const PAYMENT_MODE = { ONLINE: 'ON', CASH: 'CA' };

// "Payment pending" only counts bookings whose bike is handed over: Delivered or Completed.
export const PAYMENT_DUE_STATUSES = ['DL', 'CL'];

export const PAYMENT_STATUSES = [
  { code: PAYMENT_STATUS.UNPAID, label: 'Unpaid' },
  { code: PAYMENT_STATUS.PAID, label: 'Paid' },
];
export const PAYMENT_MODES = [
  { code: PAYMENT_MODE.ONLINE, label: 'Online' },
  { code: PAYMENT_MODE.CASH, label: 'Cash' },
];

// Bookings saved before the payment columns existed may have a null status: treat as unpaid.
export const normPaymentStatus = (v) =>
  String(v ?? '').trim().toUpperCase() === PAYMENT_STATUS.PAID ? PAYMENT_STATUS.PAID : PAYMENT_STATUS.UNPAID;

export const normPaymentMode = (v) => {
  const s = String(v ?? '').trim().toUpperCase();
  return PAYMENT_MODES.some((m) => m.code === s) ? s : '';
};

export const isPaid = (row) => normPaymentStatus(row?.paymentStatus) === PAYMENT_STATUS.PAID;

export const paymentModeLabel = (code) =>
  PAYMENT_MODES.find((m) => m.code === normPaymentMode(code))?.label || '';

// "Paid (Cash)" / "Paid" / "Unpaid"
export const paymentText = (row) => {
  if (!isPaid(row)) return 'Unpaid';
  const mode = paymentModeLabel(row?.paymentMode);
  return mode ? `Paid (${mode})` : 'Paid';
};
