// Tolerant CSV parsing: comma/semicolon/tab auto-detect, quoted fields,
// escaped quotes (""), CRLF and newlines inside quoted fields. Pure, no I/O.

function detectDelimiter(firstLine) {
  const counts = { ';': 0, ',': 0, '\t': 0 };
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch in counts) counts[ch] += 1;
  }
  // Brazilian Excel exports usually use ';'. Prefer it on ties.
  if (counts[';'] >= counts[','] && counts[';'] >= counts['\t'] && counts[';'] > 0) return ';';
  if (counts['\t'] > counts[',']) return '\t';
  return ',';
}

function parseRows(text, delimiter) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

/**
 * Parse CSV text with a header row into an array of raw objects
 * (header -> string value). Returns { records, headers, delimiter }.
 * Empty/unparseable text yields zero records.
 */
export function parseCsv(rawText) {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '');
  if (!text.trim()) return { records: [], headers: [], delimiter: null };
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  const delimiter = detectDelimiter(firstLine);
  const rows = parseRows(text, delimiter);
  if (rows.length < 1) return { records: [], headers: [], delimiter };
  const headers = rows[0].map((h) => h.trim());
  const records = rows.slice(1).map((cells) => {
    const record = {};
    headers.forEach((header, i) => {
      if (header) record[header] = (cells[i] ?? '').trim();
    });
    return record;
  });
  return { records, headers, delimiter };
}
