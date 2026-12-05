import { unzipSync, strFromU8 } from 'fflate';

/**
 * Read the first sheet of an .xlsx file, or a .csv file, into rows of strings.
 * Small and dependency-light on purpose (only fflate for unzipping).
 */
export async function readSheet(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || file.type === 'text/csv') return parseCsv(await file.text());
  if (!name.endsWith('.xlsx')) throw new Error('Please choose an Excel (.xlsx) or CSV file.');
  const zip = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const xml = (path: string) => (zip[path] ? new DOMParser().parseFromString(strFromU8(zip[path]), 'application/xml') : null);

  const shared: string[] = [];
  const ss = xml('xl/sharedStrings.xml');
  ss?.querySelectorAll('si').forEach((si) => shared.push(Array.from(si.querySelectorAll('t')).map((t) => t.textContent || '').join('')));

  const sheetPath = Object.keys(zip)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))[0];
  const sheet = sheetPath ? xml(sheetPath) : null;
  if (!sheet) throw new Error('This Excel file has no sheet.');

  const rows: string[][] = [];
  sheet.querySelectorAll('sheetData > row').forEach((row) => {
    const out: string[] = [];
    row.querySelectorAll('c').forEach((c) => {
      const ref = c.getAttribute('r') || '';
      const col = colIndex(ref.replace(/\d+/g, ''));
      const t = c.getAttribute('t');
      const v = c.querySelector('v')?.textContent ?? '';
      let value = v;
      if (t === 's') value = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') value = Array.from(c.querySelectorAll('is t')).map((x) => x.textContent || '').join('');
      else if (t === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
      else if (/^\d+(\.\d+)?E\+\d+$/i.test(v)) value = BigInt(Math.round(Number(v))).toString(); // long numbers (IMEI) in Excel
      out[col >= 0 ? col : out.length] = value.trim();
    });
    rows.push(Array.from(out, (x) => x ?? ''));
  });
  return rows.filter((r) => r.some((x) => x !== ''));
}

function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some((x) => x !== ''));
}

/** CSV text that Excel opens correctly (BOM for Urdu, quotes where needed). */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
}
