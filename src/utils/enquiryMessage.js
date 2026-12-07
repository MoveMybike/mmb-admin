import dayjs from 'dayjs';
import { bookingTypeInfo } from './bookingPrice';

// The text staff copy / send to a customer about their enquiry (Booking Enquiry page).
// Edit the wording, note or signature here.

const GREETING = ['Hi Sir,', '', 'Please find the below enquiry information for your reference.'];
const DOCUMENTS_NOTE = 'Note: Bike RC & Aadhar soft copies required';
const SIGNATURE = ['Thanks,', 'movemybike.in', 'Customer Support 9900049918'];

const text = (v) => (v === undefined || v === null ? '' : String(v).trim());
// 10-digit mobile (last 10 digits of +91… / 0… forms), or null.
export const mobileDigits = (v) => {
  const d = String(v ?? '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : null;
};
// 2026-12-06 -> 06-Dec-2026
const day = (v) => {
  const d = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? dayjs(v.slice(0, 10)) : null;
  return d && d.isValid() ? d.format('DD-MMM-YYYY') : text(v);
};
const price = (v) => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) && n > 0
    ? `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })} (Including Packing)`
    : '';
};

// The "Required information" lines are for the customer to fill in; values the enquiry already
// has are filled in for them to check. No email on the enquiry: "Email:" moves to the top of
// Required information.
export const enquiryMessage = (e) => {
  const email = text(e.senderEmail);
  return [
    ...GREETING,
    '',
    `Enquiry Date: ${day(e.bookingDate)}`,
    `Name: ${text(e.senderName)}`,
    `Mobile Number: ${mobileDigits(e.senderMobileNumber) || text(e.senderMobileNumber)}`,
    ...(email ? [`Email: ${email}`] : []),
    `From Location: ${text(e.fromCity)}`,
    `To Location: ${text(e.toCity)}`,
    `Service Type: ${bookingTypeInfo(e.serviceType)?.label || ''}`,
    // Fixed lines: the customer answers Yes or No.
    'Insurance opted: Yes/No',
    'Bike Condition: Yes/No',
    `Price: ${price(e.enqPrice)}`,
    '',
    'Required information:',
    ...(email ? [] : ['Email: ']),
    `Bike Number: ${text(e.bikeNumber)}`,
    `Bike CC: ${text(e.bikeCC)}`,
    'Pickup Address: ',
    'Delivery Address: ',
    '',
    DOCUMENTS_NOTE,
    '',
    ...SIGNATURE,
  ].join('\n');
};
