import React from 'react';

// 10-digit Indian mobile (keeps the last 10 digits of +91… / 0… forms), or null.
export const mobileDigits = (v) => {
  const d = String(v ?? '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : null;
};

// The mobile number as a call link, with a WhatsApp chat link next to it.
// Anything that is not a recognisable mobile number is shown as plain text.
const ContactLinks = ({ mobile }) => {
  const d = mobileDigits(mobile);
  if (!d) return <span>{mobile}</span>;
  return (
    <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
      <a href={`tel:+91${d}`} title="Call">{d}</a>
      <a href={`https://wa.me/91${d}`} target="_blank" rel="noopener noreferrer" title="WhatsApp"
        style={{ fontSize: 11, color: '#198754' }}>WhatsApp</a>
    </span>
  );
};

export default ContactLinks;
