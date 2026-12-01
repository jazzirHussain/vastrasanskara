// The marketing weekly sheet: the Excel template, and a file's rows read against it.
import ExcelJS from 'exceljs';
import { MARKETING_COLUMNS, MARKETING_PLATFORMS, parseMarketingRow } from '@vs/shared';
import { businessRule } from '../../core/errors.js';
import { safeCell } from '@vs/shared/reports/csv.js';
import { ImportFileError, readImportFile } from '../imports/sheets.js';

const norm = (h) => String(h ?? '').trim().toLowerCase();

/**
 * "Weekly" (headings only, so an untouched template saves nothing) and "How to fill" (a line per
 * column, then an example row whose notes start EXAMPLE).
 */
export async function marketingTemplate() {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Vastrasanskara';
  const ws = wb.addWorksheet('Weekly', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = MARKETING_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: Math.min(Math.max(c.header.length + 4, 14), 30) }));
  ws.getRow(1).font = { bold: true };
  const platformCol = ws.getColumn(2).letter;
  ws.dataValidations.add(`${platformCol}2:${platformCol}500`, {
    type: 'list',
    allowBlank: false,
    formulae: [`"${MARKETING_PLATFORMS.join(',')}"`],
    showErrorMessage: true,
    error: `Choose one of: ${MARKETING_PLATFORMS.join(', ')}`,
  });
  const help = wb.addWorksheet('How to fill');
  help.columns = [
    { header: 'Column', key: 'column', width: 24 },
    { header: 'Required', key: 'required', width: 10 },
    { header: 'What to write', key: 'help', width: 70 },
  ];
  help.getRow(1).font = { bold: true };
  help.addRow({ column: 'One row per account per week', help: 'Fill one row for each platform and handle for each week. The same handle on Instagram and Facebook is two rows.' });
  for (const c of MARKETING_COLUMNS) help.addRow({ column: c.header, required: c.required ? 'Yes' : '', help: safeCell(c.help) });
  help.addRow([]);
  help.addRow(['Example row (the layout of one row on the Weekly sheet; these are not real numbers)']).font = { bold: true };
  help.addRow(MARKETING_COLUMNS.map((c) => c.header)).font = { bold: true };
  help.addRow(MARKETING_COLUMNS.map((c) => c.example));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Reads a file against the template: `[{ rowNo, data, errors }]` (data is null for a row with
 * errors). Columns are found by heading, in any order; example rows are left out and headings with
 * no rows read as no rows. Throws a business rule error for a bad file.
 */
export async function readMarketingFile(buffer) {
  let file;
  try {
    file = await readImportFile(buffer, { allowNoRows: true });
  } catch (err) {
    if (err instanceof ImportFileError) throw businessRule(err.code, err.message);
    throw err;
  }
  const { headers, rows } = file;
  const index = new Map(headers.map((h, i) => [norm(h), i]));
  const missing = MARKETING_COLUMNS.filter((c) => c.required && !index.has(norm(c.header))).map((c) => c.header);
  if (missing.length) {
    throw businessRule('MARKETING_HEADINGS', `The file is missing these columns: ${missing.join(', ')}. Download the template and use its headings.`);
  }
  return rows
    .map(({ rowNo, cells }) => {
      const byKey = {};
      for (const c of MARKETING_COLUMNS) {
        const i = index.get(norm(c.header));
        byKey[c.key] = i === undefined ? null : cells[i] ?? null;
      }
      return { rowNo, ...parseMarketingRow(byKey) };
    })
    .filter((r) => !r.example)
    .map(({ rowNo, data, errors }) => ({ rowNo, data, errors }));
}
