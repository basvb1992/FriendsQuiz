export type Delimiter = ';' | ',' | '\t';

const formulaStart = /^[=+\-@\t\r]/;

// A cell that starts like a formula gets a leading apostrophe, so a spreadsheet program shows it as text instead of running it.
const protect = (value: string) => formulaStart.test(value) ? `'${value}` : value;

export function writeCsv(rows: (string | number | null)[][], delimiter: Delimiter): string {
  const cell = (value: string | number | null) => {
    const text = value === null ? '' : protect(String(value));
    return text.includes(delimiter) || /["\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  // The byte order mark lets Excel recognise the UTF-8 encoding, which keeps accents and emoji intact.
  return '\ufeff' + rows.map(row => row.map(cell).join(delimiter)).join('\r\n') + '\r\n';
}

// UTF-8 first; Dutch and Spanish Excel often saves CSV as Windows-1252, which is not valid UTF-8 as soon as an accent appears.
export function decodeCsv(bytes: Uint8Array): string {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { text = new TextDecoder('windows-1252').decode(bytes); }
  return text.replace(/^\ufeff/, '');
}

function detectDelimiter(text: string): Delimiter {
  const counts: Record<Delimiter, number> = { ';': 0, ',': 0, '\t': 0 };
  let quoted = false;
  for (const char of text.slice(0, 4000)) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === '\n') break;
    else if (!quoted && char in counts) counts[char as Delimiter]++;
  }
  return counts[';'] >= counts[','] && counts[';'] >= counts['\t'] && counts[';'] > 0 ? ';'
    : counts['\t'] > counts[','] ? '\t' : ',';
}

export function readCsv(text: string, maxRows = 2000, maxColumns = 60): string[][] {
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  const endValue = () => { if (row.length < maxColumns) row.push(value); value = ''; };
  const endRow = () => {
    endValue();
    if (rows.length < maxRows) rows.push(row);
    row = [];
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { value += '"'; index++; }
      else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"' && value === '') quoted = true;
    else if (char === delimiter) endValue();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++;
      endRow();
    } else value += char;
  }
  if (value !== '' || row.length > 0) endRow();
  return rows;
}

// Undoes protect(): only an apostrophe in front of a formula character was added by the export.
export const unprotect = (value: string) => /^'[=+\-@]/.test(value) ? value.slice(1) : value;
