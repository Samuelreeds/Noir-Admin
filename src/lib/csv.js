// CSV files for the admin exports (Reports, Customers).

/** One CSV cell: blanks stay blank, 0 and false are kept, objects become JSON, quotes are doubled. */
const csvCell = (value) => {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Rows (objects) to CSV text. Starts with a byte-order mark so Excel reads Khmer and other UTF-8 text correctly. */
export const toCSV = (rows) => {
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row || {})))];
  const lines = rows.map((row) => headers.map((h) => csvCell(row?.[h])).join(','));
  return '\uFEFF' + [headers.map(csvCell).join(','), ...lines].join('\r\n');
};

/** Saves CSV text as a file in the browser. */
export const downloadCSV = (text, filename) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
