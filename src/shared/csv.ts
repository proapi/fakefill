/** A small RFC 4180 CSV parser: quoted fields, "" escapes, CRLF/LF, and a , ; or tab delimiter (detected). */
import { t } from './i18n';

export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  let best = ',';
  let bestCount = 0;
  for (const d of [',', ';', '\t']) {
    // Count delimiters outside quotes.
    let count = 0;
    let quoted = false;
    for (const ch of firstLine) {
      if (ch === '"') quoted = !quoted;
      else if (ch === d && !quoted) count++;
    }
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // byte order mark
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else {
        field += ch;
      }
      i++;
      continue;
    }
    if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      if (ch === '\r' && src[i + 1] === '\n') i++;
    } else {
      field += ch;
    }
    i++;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  // Drop blank lines.
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export interface Dataset {
  id: string;
  name: string;
  columns: string[];
  rows: string[][];
}

/** First row = column names. Throws when there is no data row. */
export function datasetFromCsv(name: string, text: string, id = 'ds:' + Date.now().toString(36)): Dataset {
  const all = parseCsv(text);
  if (all.length < 2) throw new Error(t('The CSV needs a header row and at least one data row.'));
  const columns = all[0].map((c, i) => c.trim() || 'Column ' + (i + 1));
  const rows = all.slice(1).map((r) => columns.map((_, i) => r[i] ?? ''));
  return { id, name: name.trim(), columns, rows };
}
