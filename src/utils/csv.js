// Build a CSV file in the browser and download it.
//
// columns: [{ header: 'Track ID', value: (row) => row.trackId }, ...]

// A cell starting with = + - @ (or tab / carriage return) is run as a formula by Excel and
// Google Sheets. Customer-entered text (names, addresses) could do that, so prefix it with '.
const neutraliseFormula = (s) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

const csvCell = (v) => {
  if (v === undefined || v === null) return '';
  const s = neutraliseFormula(String(v));
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCsv = (rows, columns) => {
  const lines = [columns.map((c) => csvCell(c.header)).join(',')];
  (rows || []).forEach((row) => {
    lines.push(columns.map((c) => csvCell(c.value(row))).join(','));
  });
  return lines.join('\r\n');
};

export const downloadCsv = (filename, rows, columns) => {
  // The BOM makes Excel read the file as UTF-8 (₹ and non-English names display correctly).
  const blob = new Blob(['﻿' + toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
