import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEvidenceReportHtml,
  buildEvidenceSummarySlide,
  computeEvidenceSummary,
  formatBytesCompact,
  formatVideoDuration,
  getNextWorkflowStage,
  getPreviousWorkflowStage,
  mergeEvidenceSheetIntoWorkbook,
  normalizeHttpUrl,
} from './evidenceReport.ts';
import type { DocumentEvidence, WorkbookData } from '../types/workspace.ts';

const sampleItems: DocumentEvidence[] = [
  {
    id: 'ev_1',
    docId: 'doc_1',
    authorId: 'u_1',
    authorName: 'Budi Santoso',
    authorInitials: 'BS',
    kind: 'photo',
    title: 'Foto Rak Gudang <Utama>',
    notes: 'Kondisi bersih & rapi',
    sectionRef: 'Bagian 2',
    workflowStage: 'included',
    fileSizeBytes: 153600,
    posterDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    hasLocalBlob: false,
    createdAt: 1700000000000,
  },
  {
    id: 'ev_2',
    docId: 'doc_1',
    authorId: 'u_2',
    authorName: 'Siti Rahma',
    authorInitials: 'SR',
    kind: 'video',
    title: 'Uji Mesin Produksi',
    notes: 'Berjalan lancar tanpa getaran',
    workflowStage: 'verified',
    durationSec: 125,
    fileSizeBytes: 4 * 1024 * 1024,
    driveUrl: 'https://drive.google.com/file/d/abc/view',
    hasLocalBlob: true,
    createdAt: 1700000300000,
  },
  {
    id: 'ev_3',
    docId: 'doc_1',
    authorId: 'u_1',
    authorName: 'Budi Santoso',
    authorInitials: 'BS',
    kind: 'note',
    title: 'Catatan Revisi QA',
    workflowStage: 'draft',
    hasLocalBlob: false,
    createdAt: 1700000600000,
  },
];

describe('evidenceReport', () => {
  it('computes workflow summary and readiness percent accurately', () => {
    const s = computeEvidenceSummary(sampleItems);
    assert.equal(s.total, 3);
    assert.equal(s.photos, 1);
    assert.equal(s.videos, 1);
    assert.equal(s.notes, 1);
    assert.equal(s.draftCount, 1);
    assert.equal(s.verifiedCount, 1);
    assert.equal(s.includedCount, 1);
    assert.equal(s.totalDurationSec, 125);
    assert.equal(s.readinessPercent, 53);
  });

  it('handles workflow stage transitions cleanly', () => {
    assert.equal(getNextWorkflowStage('draft'), 'verified');
    assert.equal(getNextWorkflowStage('verified'), 'included');
    assert.equal(getNextWorkflowStage('included'), 'included');
    assert.equal(getPreviousWorkflowStage('included'), 'verified');
    assert.equal(getPreviousWorkflowStage('verified'), 'draft');
    assert.equal(getPreviousWorkflowStage('draft'), 'draft');
  });

  it('formats durations, byte sizes, and validates URLs safely', () => {
    assert.equal(formatVideoDuration(125), '02:05');
    assert.equal(formatVideoDuration(3661), '1:01:01');
    assert.equal(formatBytesCompact(153600), '150.0 KB');
    assert.equal(formatBytesCompact(2 * 1024 * 1024), '2.0 MB');
    assert.equal(normalizeHttpUrl('https://drive.google.com/file/d/abc'), 'https://drive.google.com/file/d/abc');
    assert.equal(normalizeHttpUrl('javascript:alert(1)'), null);
  });

  it('escapes HTML safely in Word report output and embeds valid image', () => {
    const html = buildEvidenceReportHtml('Laporan Q1', sampleItems);
    assert.ok(html.includes('&lt;Utama&gt;'));
    assert.ok(!html.includes('<Utama>'));
    assert.ok(html.includes('https://drive.google.com/file/d/abc/view'));
    assert.ok(html.includes('data:image/jpeg;base64,/9j/4AAQSkZJRg=='));
  });

  it('creates/updates Dokumentasi worksheet in Excel workbook', () => {
    const wb: WorkbookData = {
      activeSheetIndex: 0,
      sheetOrder: ['Utama'],
      sheets: { Utama: { name: 'Utama', rows: 20, cols: 8, cells: {} } },
    };
    const next = mergeEvidenceSheetIntoWorkbook(wb, sampleItems);
    assert.ok(next.sheetOrder.includes('Dokumentasi'));
    assert.equal(next.activeSheetIndex, 1);
    assert.equal(next.sheets.Dokumentasi.cells.C2.raw, 'Foto Rak Gudang <Utama>');
    assert.equal(next.sheets.Dokumentasi.cells.F3.raw, '02:05');
  });

  it('builds PowerPoint summary slide with video durations and speaker notes', () => {
    const slide = buildEvidenceSummarySlide('Laporan Operasional', sampleItems);
    assert.equal(slide.layout, 'bullets');
    assert.ok(slide.subtitle.includes('3 bukti'));
    assert.ok(slide.elements[0].text.includes('02:05'));
    assert.ok(slide.notes.includes('Total durasi video: 02:05'));
  });
});
