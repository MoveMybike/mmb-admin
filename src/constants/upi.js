// UPI account customers pay into (from the company's bank QR: Andhra Pradesh Grameena Bank).
// Can be overridden per environment with REACT_APP_UPI_ID / REACT_APP_UPI_NAME in the .env files.
// CHECK BEFORE GOING LIVE: a wrong digit here sends customers' money to someone else.
export const UPI_ID = import.meta.env.REACT_APP_UPI_ID || '5892024650@myapgb';
export const UPI_PAYEE_NAME = import.meta.env.REACT_APP_UPI_NAME || 'INTELIZEN INFRA AND LOGISTICS PVT LTD';

// Payment message the customer sees in their UPI app (and on the statement).
export const UPI_PAYMENT_NOTE = 'MoveMyBike';

// A standard UPI payment link (NPCI "upi://pay"), read by GPay, PhonePe, Paytm, BHIM and bank apps.
//   amount: rupees; filled in so the customer doesn't type it (omitted when not a positive number).
//   note:   shown to the customer and on the statement (UPI_PAYMENT_NOTE).
export const upiPaymentLink = ({ amount, note } = {}) => {
  const params = [
    ['pa', UPI_ID],
    ['pn', UPI_PAYEE_NAME],
    ['cu', 'INR'],
  ];
  const n = Number(amount);
  if (Number.isFinite(n) && n > 0) params.push(['am', n.toFixed(2)]);
  if (note) params.push(['tn', String(note).slice(0, 50)]);
  // "@" stays as is: some UPI apps don't decode %40 in the payee address.
  const enc = (v) => encodeURIComponent(v).replace(/%40/g, '@');
  return `upi://pay?${params.map(([k, v]) => `${k}=${enc(v)}`).join('&')}`;
};
