import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

// A small reader and writer for the part of .xlsx that a quiz needs: sheets of text and numbers,
// a few cell styles, frozen headers and drop-down lists. Formulas in a file we read are never evaluated; only the stored values count.
export type Cell = string | number | null;
export type SheetStyle = 'header' | 'title' | 'heading' | 'note' | 'text' | 'example';
export type Validation =
  | { sqref: string; type: 'list'; formula: string; title: string; message: string }
  | { sqref: string; type: 'whole'; min: number; max: number; title: string; message: string };
export type SheetSpec = {
  name: string;
  rows: Cell[][];
  widths: number[];
  style?: (row: number, column: number) => SheetStyle | undefined;
  freezeHeader?: boolean;
  hidden?: boolean;
  validations?: Validation[];
};
export type ReadSheet = { name: string; rows: string[][] };

export const maxCells = 200_000;
const maxRows = 2000;
const maxColumns = 60;
const maxPartBytes = 20_000_000;

const styleIndex: Record<SheetStyle, number> = { header: 1, title: 2, heading: 3, note: 4, text: 5, example: 6 };
const mainNamespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationshipsNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const escapeXml = (value: string) => value
  .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function columnName(index: number) {
  let name = '';
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) name = String.fromCharCode(65 + (value - 1) % 26) + name;
  return name;
}

function columnIndex(reference: string) {
  const letters = /^[A-Z]+/i.exec(reference)?.[0].toUpperCase() ?? '';
  let index = 0;
  for (const letter of letters) index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="${mainNamespace}">
<fonts count="5">
<font><sz val="11"/><color rgb="FF2A1230"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="18"/><color rgb="FFB11F4B"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="12"/><color rgb="FF2A1230"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="10"/><color rgb="FF6B5A70"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF3036B5"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFBF3E4"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFF3C4"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFD9CFC0"/></left><right style="thin"><color rgb="FFD9CFC0"/></right><top style="thin"><color rgb="FFD9CFC0"/></top><bottom style="thin"><color rgb="FFD9CFC0"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function sheetXml(sheet: SheetSpec, selected: boolean) {
  const rows = sheet.rows.map((cells, rowIndex) => {
    const rendered = cells.map((value, columnIndexValue) => {
      const style = sheet.style?.(rowIndex, columnIndexValue);
      const reference = `${columnName(columnIndexValue)}${rowIndex + 1}`;
      const attributes = style ? ` s="${styleIndex[style]}"` : '';
      if (value === null || value === '') return style ? `<c r="${reference}"${attributes}/>` : '';
      if (typeof value === 'number') return `<c r="${reference}"${attributes}><v>${value}</v></c>`;
      return `<c r="${reference}"${attributes} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
    }).join('');
    return `<row r="${rowIndex + 1}">${rendered}</row>`;
  }).join('');
  const columns = sheet.widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('');
  const pane = sheet.freezeHeader ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>' : '';
  const validations = sheet.validations?.length ? `<dataValidations count="${sheet.validations.length}">${sheet.validations.map(validation => {
    const common = `allowBlank="1" showErrorMessage="1" errorStyle="warning" errorTitle="${escapeXml(validation.title)}" error="${escapeXml(validation.message)}" sqref="${validation.sqref}"`;
    return validation.type === 'list'
      ? `<dataValidation type="list" ${common}><formula1>${escapeXml(validation.formula)}</formula1></dataValidation>`
      : `<dataValidation type="whole" operator="between" ${common}><formula1>${validation.min}</formula1><formula2>${validation.max}</formula2></dataValidation>`;
  }).join('')}</dataValidations>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="${mainNamespace}"><sheetViews><sheetView workbookViewId="0"${selected ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${columns}</cols><sheetData>${rows}</sheetData>${validations}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;
}

export function writeXlsx(sheets: SheetSpec[], active = 0): Uint8Array {
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${
      sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relationshipsNamespace}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="${mainNamespace}" xmlns:r="${relationshipsNamespace}"><bookViews><workbookView activeTab="${active}"/></bookViews><sheets>${
      sheets.map((sheet, index) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}"${sheet.hidden ? ' state="hidden"' : ''} r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${
      sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${relationshipsNamespace}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')
    }<Relationship Id="rId${sheets.length + 1}" Type="${relationshipsNamespace}/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(stylesXml),
  };
  sheets.forEach((sheet, index) => { files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(sheetXml(sheet, index === active)); });
  return zipSync(files, { level: 6 });
}

const isZip = (data: Uint8Array) => data.length > 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 3 && data[3] === 4;
export const looksLikeXlsx = isZip;

function parseXml(bytes: Uint8Array | undefined) {
  if (!bytes) return null;
  const document = new DOMParser().parseFromString(strFromU8(bytes), 'application/xml');
  return document.getElementsByTagName('parsererror').length ? null : document;
}

const elements = (parent: Document | Element, name: string) => Array.from(parent.getElementsByTagNameNS('*', name));

function plainText(parent: Element) {
  return elements(parent, 't').filter(node => node.parentElement?.localName !== 'rPh').map(node => node.textContent ?? '').join('');
}

// Reads every sheet as rows of text. Returns null when the file is not a readable workbook.
export function readXlsx(data: Uint8Array): ReadSheet[] | null {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: file => file.originalSize <= maxPartBytes &&
        (file.name === 'xl/workbook.xml' || file.name === 'xl/_rels/workbook.xml.rels' || file.name === 'xl/sharedStrings.xml' ||
          /^xl\/worksheets\/[^/]+\.xml$/.test(file.name)),
    });
  } catch { return null; }
  const workbook = parseXml(files['xl/workbook.xml']);
  const relationships = parseXml(files['xl/_rels/workbook.xml.rels']);
  if (!workbook || !relationships) return null;
  const targets = new Map(elements(relationships, 'Relationship').map(node => {
    const target = node.getAttribute('Target') ?? '';
    return [node.getAttribute('Id') ?? '', target.startsWith('/') ? target.slice(1) : `xl/${target}`] as const;
  }));
  const shared = parseXml(files['xl/sharedStrings.xml']);
  const strings = shared ? elements(shared, 'si').map(plainText) : [];
  const sheets: ReadSheet[] = [];
  let cells = 0;
  for (const sheet of elements(workbook, 'sheet')) {
    const relation = sheet.getAttributeNS(relationshipsNamespace, 'id') ?? sheet.getAttribute('r:id') ?? '';
    const document = parseXml(files[targets.get(relation) ?? '']);
    if (!document) continue;
    const rows: string[][] = [];
    let sequence = 0;
    for (const row of elements(document, 'row')) {
      sequence = Number(row.getAttribute('r')) || sequence + 1;
      if (sequence > maxRows) break;
      const values: string[] = [];
      let next = 0;
      for (const cell of elements(row, 'c')) {
        if (cell.parentElement !== row) continue;
        const column = cell.getAttribute('r') ? columnIndex(cell.getAttribute('r')!) : next;
        next = column + 1;
        if (column < 0 || column >= maxColumns || ++cells > maxCells) continue;
        const type = cell.getAttribute('t');
        const stored = elements(cell, 'v')[0]?.textContent ?? '';
        const inline = elements(cell, 'is')[0];
        values[column] = type === 's' ? strings[Number(stored)] ?? ''
          : type === 'inlineStr' ? inline ? plainText(inline) : ''
          : type === 'b' ? stored === '1' ? 'TRUE' : 'FALSE'
          : type === 'e' ? ''
          : stored;
      }
      while (rows.length < sequence - 1) rows.push([]);
      rows[sequence - 1] = Array.from(values, value => value ?? '');
    }
    sheets.push({ name: sheet.getAttribute('name') ?? '', rows });
  }
  return sheets;
}
