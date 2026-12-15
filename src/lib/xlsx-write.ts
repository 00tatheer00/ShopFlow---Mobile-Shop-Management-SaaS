import { zipSync, strToU8 } from 'fflate';

/**
 * Small .xlsx writer (no extra package): styled header, borders, striped rows,
 * Rs number format, frozen header, filter buttons, totals row, print setup.
 */
export type ColType = 'text' | 'money' | 'int';
export interface SheetColumn { header: string; type?: ColType; width?: number; total?: boolean }
export type Cell = string | number | null | undefined;
export interface SheetTable { name: string; title: string; columns: SheetColumn[]; rows: Cell[][] }

// Style ids (cellXfs order below)
const S = { title: 1, sub: 2, head: 3, text: 4, money: 5, int: 6, textZ: 7, moneyZ: 8, intZ: 9, totLabel: 10, totMoney: 11, totInt: 12 };

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;Rs&quot;\\ #,##0;[Red]\\-&quot;Rs&quot;\\ #,##0"/></numFmts>
<fonts count="5">
<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="16"/><color rgb="FF3730A3"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF4F46E5"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE0E7FF"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="3">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>
<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="medium"><color rgb="FF4F46E5"/></top><bottom style="medium"><color rgb="FF4F46E5"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="13">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="49" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="3" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="4" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="4" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="3" fontId="4" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const esc = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function colName(i: number): string {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const strCell = (ref: string, v: string, st: number) => `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
const numCell = (ref: string, v: number, st: number) => `<c r="${ref}" s="${st}"><v>${Number.isFinite(v) ? v : 0}</v></c>`;

function sheetXml(t: SheetTable, subtitle: string): string {
  const cols = t.columns;
  const last = colName(Math.max(0, cols.length - 1));
  const HEAD = 4; // title, subtitle, blank, header
  const first = HEAD + 1;
  const lastData = HEAD + t.rows.length;

  // Column widths from the longest value (capped)
  const widths = cols.map((c, i) => {
    if (c.width) return c.width;
    let w = c.header.length + 4;
    for (let r = 0; r < Math.min(t.rows.length, 2000); r++) {
      const v = t.rows[r][i];
      const len = v == null ? 0 : c.type === 'money' ? String(Math.round(Number(v))).length + 6 : String(v).length;
      if (len + 2 > w) w = len + 2;
    }
    return Math.min(Math.max(w, c.type === 'money' ? 12 : 8), 48);
  });

  const out: string[] = [];
  out.push(`<row r="1" ht="26" customHeight="1">${strCell('A1', t.title, S.title)}</row>`);
  out.push(`<row r="2">${strCell('A2', subtitle, S.sub)}</row>`);
  out.push(`<row r="${HEAD}" ht="30" customHeight="1">${cols.map((c, i) => strCell(`${colName(i)}${HEAD}`, c.header, S.head)).join('')}</row>`);

  t.rows.forEach((row, ri) => {
    const r = first + ri;
    const z = ri % 2 === 1;
    const cells = cols.map((c, i) => {
      const ref = `${colName(i)}${r}`;
      const v = row[i];
      if (c.type === 'money' || c.type === 'int') {
        if (v === null || v === undefined || v === '') return strCell(ref, '', z ? S.textZ : S.text);
        const n = Number(v);
        return numCell(ref, n, c.type === 'money' ? (z ? S.moneyZ : S.money) : z ? S.intZ : S.int);
      }
      return strCell(ref, v == null ? '' : String(v), z ? S.textZ : S.text);
    });
    out.push(`<row r="${r}">${cells.join('')}</row>`);
  });

  const hasTotals = t.rows.length > 0 && cols.some((c) => c.total);
  if (hasTotals) {
    const r = lastData + 1;
    const cells = cols.map((c, i) => {
      const ref = `${colName(i)}${r}`;
      if (i === 0) return strCell(ref, `Total · ${t.rows.length} ${t.rows.length === 1 ? 'row' : 'rows'}`, S.totLabel);
      if (!c.total) return strCell(ref, '', S.totLabel);
      const sum = t.rows.reduce((a, row) => a + (Number(row[i]) || 0), 0);
      const L = colName(i);
      return `<c r="${ref}" s="${c.type === 'money' ? S.totMoney : S.totInt}"><f>SUM(${L}${first}:${L}${lastData})</f><v>${sum}</v></c>`;
    });
    out.push(`<row r="${r}" ht="20" customHeight="1">${cells.join('')}</row>`);
  }

  const filter = t.rows.length ? `<autoFilter ref="A${HEAD}:${last}${lastData}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${last}${Math.max(HEAD, lastData + (hasTotals ? 1 : 0))}"/>
<sheetViews><sheetView workbookViewId="0" zoomScale="100"><pane ySplit="${HEAD}" topLeftCell="A${first}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${first}" sqref="A${first}"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${out.join('')}</sheetData>
${filter}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
<headerFooter><oddFooter>&amp;L${esc(t.title)}&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter>
</worksheet>`;
}

/** Sheet names: max 31 chars, no []:*?/\ and unique. */
function safeNames(tables: SheetTable[]): string[] {
  const seen = new Set<string>();
  return tables.map((t) => {
    const base = t.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Sheet';
    let n = base;
    let k = 2;
    while (seen.has(n.toLowerCase())) n = `${base.slice(0, 28)} ${k++}`;
    seen.add(n.toLowerCase());
    return n;
  });
}

/** Builds a styled .xlsx workbook. `subtitle` goes under every sheet title. */
export function buildXlsx(tables: SheetTable[], subtitle: string): Uint8Array {
  const names = safeNames(tables);
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView activeTab="0"/></bookViews>
<sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
<definedNames>${names
      .map((n, i) => (tables[i].rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(n.replace(/'/g, "''"))}'!$A$4:$${colName(tables[i].columns.length - 1)}$${4 + tables[i].rows.length}</definedName>` : ''))
      .join('')}${names.map((n, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(n.replace(/'/g, "''"))}'!$4:$4</definedName>`).join('')}</definedNames>
</workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
<Relationship Id="rId${tables.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`),
    'xl/styles.xml': strToU8(STYLES),
  };
  tables.forEach((t, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(t, subtitle));
  });
  return zipSync(files, { level: 6 });
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
