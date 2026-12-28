import DOMPurify from 'dompurify';
import { Document as DocxDocument, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import PptxGenJS from 'pptxgenjs';
import * as XLSX from 'xlsx';
import type { SheetCell, SheetModel, SlideModel, SlidesData, WorkbookData } from '../types/workspace';
import { evaluateCellValue, makeCellKey } from './formulaEngine';

export function sanitizeHtmlContent(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
      'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'span', 'div', 'a', 'img',
    ],
    ALLOWED_ATTR: ['href', 'colspan', 'rowspan', 'style', 'src', 'alt', 'width', 'height'],
    ALLOW_DATA_ATTR: false,
  });
}

// ------------------------------------------------------------------
// Microsoft Word (.docx) Import & Export
// ------------------------------------------------------------------
export async function importDocxArrayBuffer(buffer: ArrayBuffer): Promise<string> {
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
  return sanitizeHtmlContent(result.value || '<p></p>');
}

export async function exportWordToDocxBlob(title: string, html: string): Promise<Blob> {
  const safeHtml = sanitizeHtmlContent(html);
  const parser = new DOMParser();
  const doc = parser.parseFromString(safeHtml, 'text/html');
  const paragraphs: Paragraph[] = [];

  const nodes = Array.from(doc.body.children);
  if (nodes.length === 0) {
    paragraphs.push(new Paragraph({ text: doc.body.textContent || title }));
  } else {
    for (const el of nodes) {
      const tag = el.tagName.toLowerCase();
      const text = (el.textContent || '').trim();
      if (tag === 'h1') {
        paragraphs.push(new Paragraph({ text, heading: HeadingLevel.HEADING_1 }));
      } else if (tag === 'h2') {
        paragraphs.push(new Paragraph({ text, heading: HeadingLevel.HEADING_2 }));
      } else if (tag === 'h3') {
        paragraphs.push(new Paragraph({ text, heading: HeadingLevel.HEADING_3 }));
      } else if (tag === 'ul' || tag === 'ol') {
        const items = Array.from(el.querySelectorAll('li'));
        for (const li of items) {
          paragraphs.push(
            new Paragraph({
              text: (li.textContent || '').trim(),
              bullet: tag === 'ul' ? { level: 0 } : undefined,
            })
          );
        }
      } else if (tag === 'blockquote') {
        paragraphs.push(
          new Paragraph({
            children: [new TextRun({ text, italics: true })],
            indent: { left: 480 },
          })
        );
      } else if (tag === 'table') {
        const rows = Array.from(el.querySelectorAll('tr'));
        for (const row of rows) {
          const cells = Array.from(row.querySelectorAll('th, td')).map((c) => (c.textContent || '').trim());
          paragraphs.push(new Paragraph({ text: cells.join('  |  ') }));
        }
      } else {
        const runs: TextRun[] = [];
        el.childNodes.forEach((child) => {
          if (child.nodeType === Node.TEXT_NODE) {
            if (child.textContent) runs.push(new TextRun(child.textContent));
          } else if (child.nodeType === Node.ELEMENT_NODE) {
            const cEl = child as HTMLElement;
            const cTag = cEl.tagName.toLowerCase();
            runs.push(
              new TextRun({
                text: cEl.textContent || '',
                bold: cTag === 'strong' || cTag === 'b',
                italics: cTag === 'em' || cTag === 'i',
                underline: cTag === 'u' ? {} : undefined,
                strike: cTag === 's',
              })
            );
          }
        });
        paragraphs.push(new Paragraph({ children: runs.length > 0 ? runs : [new TextRun(text)] }));
      }
    }
  }

  const docx = new DocxDocument({
    creator: 'LokaKerja',
    title,
    sections: [{ children: paragraphs }],
  });
  return Packer.toBlob(docx);
}

// ------------------------------------------------------------------
// Microsoft Excel (.xlsx / .csv) Import & Export
// ------------------------------------------------------------------
export function importXlsxArrayBuffer(buffer: ArrayBuffer): WorkbookData {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetOrder = wb.SheetNames.slice(0, 12);
  const sheets: Record<string, SheetModel> = {};

  for (const name of sheetOrder) {
    const ws = wb.Sheets[name];
    const ref = ws['!ref'];
    const range = ref ? XLSX.utils.decode_range(ref) : { s: { r: 0, c: 0 }, e: { r: 19, c: 7 } };
    const rows = Math.min(Math.max(range.e.r + 5, 20), 60);
    const cols = Math.min(Math.max(range.e.c + 3, 8), 16);
    const cells: Record<string, SheetCell> = {};

    for (let r = range.s.r; r <= Math.min(range.e.r, rows - 1); r++) {
      for (let c = range.s.c; c <= Math.min(range.e.c, cols - 1); c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cellObj = ws[addr];
        if (!cellObj) continue;
        const key = makeCellKey(r, c);
        if (cellObj.f) {
          cells[key] = { raw: `=${cellObj.f}` };
        } else if (cellObj.v !== undefined && cellObj.v !== null) {
          cells[key] = { raw: String(cellObj.v) };
        }
      }
    }
    sheets[name] = { name, rows, cols, cells };
  }

  if (sheetOrder.length === 0) {
    sheetOrder.push('Sheet1');
    sheets.Sheet1 = { name: 'Sheet1', rows: 20, cols: 8, cells: {} };
  }

  return { activeSheetIndex: 0, sheetOrder, sheets };
}

export function exportWorkbookToXlsxBlob(workbook: WorkbookData): Blob {
  const wb = XLSX.utils.book_new();
  for (const name of workbook.sheetOrder) {
    const sheet = workbook.sheets[name];
    if (!sheet) continue;
    const data: (string | number)[][] = [];
    for (let r = 0; r < sheet.rows; r++) {
      const rowArr: (string | number)[] = [];
      let hasData = false;
      for (let c = 0; c < sheet.cols; c++) {
        const key = makeCellKey(r, c);
        const val = evaluateCellValue(sheet, key);
        rowArr.push(val);
        if (val !== '') hasData = true;
      }
      if (hasData || r < 5) data.push(rowArr);
    }
    const ws = XLSX.utils.aoa_to_sheet(data);
    // Attach formula metadata where cells start with '='
    for (const [key, cell] of Object.entries(sheet.cells)) {
      if (cell.raw.startsWith('=')) {
        const existing = ws[key];
        if (existing) {
          existing.f = cell.raw.slice(1);
        }
      }
    }
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function exportRowsToXlsxBlob(sheetName: string, rows: Record<string, string | number>[]): Blob {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function exportRowsToCsvBlob(rows: Record<string, string | number>[]): Blob {
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  return new Blob([csv], { type: 'text/csv;charset=utf-8;' });
}

// ------------------------------------------------------------------
// Microsoft PowerPoint (.pptx) Import & Export
// ------------------------------------------------------------------
export async function importPptxArrayBuffer(buffer: ArrayBuffer): Promise<SlidesData> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = parseInt(/slide(\d+)\.xml/i.exec(a)?.[1] || '0', 10);
      const nb = parseInt(/slide(\d+)\.xml/i.exec(b)?.[1] || '0', 10);
      return na - nb;
    });

  const slides: SlideModel[] = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const xml = await zip.files[slideFiles[i]].async('string');
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');
    const textNodes = Array.from(doc.getElementsByTagName('a:t'))
      .map((n) => (n.textContent || '').trim())
      .filter(Boolean);
    const title = textNodes[0] || `Slide ${i + 1}`;
    const rest = textNodes.slice(1);
    slides.push({
      id: `slide_${i + 1}`,
      title: title.slice(0, 120),
      subtitle: i === 0 ? (rest[0] || '').slice(0, 160) : '',
      layout: i === 0 ? 'title' : 'bullets',
      notes: '',
      elements:
        rest.length > 0 && i > 0
          ? [
              {
                id: `el_${i}_1`,
                kind: 'text',
                x: 8,
                y: 28,
                w: 84,
                h: 60,
                text: rest.join('\n').slice(0, 1500),
                fontSize: 18,
              },
            ]
          : [],
    });
  }

  if (slides.length === 0) {
    slides.push({
      id: 'slide_1',
      title: 'Presentasi Diimpor',
      subtitle: 'Tambahkan konten slide Anda',
      layout: 'title',
      notes: '',
      elements: [],
    });
  }

  return { theme: 'slate', slides };
}

export async function exportSlidesToPptxBlob(title: string, data: SlidesData): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = title;
  pptx.author = 'LokaKerja';

  const bgMap: Record<SlidesData['theme'], { bg: string; fg: string; muted: string; accent: string }> = {
    slate: { bg: '0F172A', fg: 'F8FAFC', muted: '94A3B8', accent: '2563EB' },
    cobalt: { bg: '1E3A8A', fg: 'F8FAFC', muted: 'BFDBFE', accent: '60A5FA' },
    light: { bg: 'F8FAFC', fg: '0F172A', muted: '475569', accent: '2563EB' },
    emerald: { bg: '064E3B', fg: 'F0FDF4', muted: 'A7F3D0', accent: '34D399' },
  };
  const palette = bgMap[data.theme] || bgMap.slate;

  for (const slideModel of data.slides) {
    const slide = pptx.addSlide();
    slide.background = { color: palette.bg };

    if (slideModel.layout === 'title') {
      slide.addText(slideModel.title, {
        x: 0.8,
        y: 1.9,
        w: 8.4,
        h: 1.2,
        fontSize: 34,
        bold: true,
        color: palette.fg,
      });
      if (slideModel.subtitle) {
        slide.addText(slideModel.subtitle, {
          x: 0.8,
          y: 3.1,
          w: 8.4,
          h: 0.8,
          fontSize: 18,
          color: palette.muted,
        });
      }
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.8,
        y: 1.65,
        w: 1.2,
        h: 0.08,
        fill: { color: palette.accent },
      });
    } else {
      slide.addText(slideModel.title, {
        x: 0.6,
        y: 0.45,
        w: 8.8,
        h: 0.7,
        fontSize: 26,
        bold: true,
        color: palette.fg,
      });
      if (slideModel.subtitle) {
        slide.addText(slideModel.subtitle, {
          x: 0.6,
          y: 1.05,
          w: 8.8,
          h: 0.4,
          fontSize: 13,
          color: palette.muted,
        });
      }
      for (const el of slideModel.elements) {
        const x = (el.x / 100) * 10;
        const y = (el.y / 100) * 5.625;
        const w = (el.w / 100) * 10;
        const h = (el.h / 100) * 5.625;
        if (el.kind === 'metric') {
          slide.addShape(pptx.ShapeType.roundRect, {
            x,
            y,
            w,
            h,
            fill: { color: data.theme === 'light' ? 'FFFFFF' : '1E293B' },
            line: { color: palette.accent, width: 1 },
          });
          slide.addText(el.text, {
            x: x + 0.15,
            y: y + 0.35,
            w: w - 0.3,
            h: 0.9,
            fontSize: 28,
            bold: true,
            color: palette.fg,
            align: 'center',
          });
          if (el.subText) {
            slide.addText(el.subText, {
              x: x + 0.15,
              y: y + 1.25,
              w: w - 0.3,
              h: 0.6,
              fontSize: 12,
              color: palette.muted,
              align: 'center',
            });
          }
        } else {
          slide.addText(el.text, {
            x,
            y,
            w,
            h,
            fontSize: el.fontSize || 16,
            bold: el.bold,
            color: palette.fg,
            valign: 'top',
          });
        }
      }
    }

    if (slideModel.notes) {
      slide.addNotes(slideModel.notes);
    }
  }

  const out = await pptx.write({ outputType: 'blob' });
  return out as Blob;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
