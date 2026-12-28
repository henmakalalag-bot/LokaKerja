import type {
  DocumentEvidence,
  EvidenceKind,
  EvidenceWorkflowStage,
  SheetCell,
  SheetModel,
  SlideModel,
  WorkbookData,
} from '../types/workspace';

export interface EvidenceSummary {
  total: number;
  photos: number;
  videos: number;
  notes: number;
  videoLinks: number;
  draftCount: number;
  verifiedCount: number;
  includedCount: number;
  totalDurationSec: number;
  totalSizeBytes: number;
  readinessPercent: number;
}

export const WORKFLOW_STAGE_LABELS: Record<EvidenceWorkflowStage, string> = {
  draft: 'Pengumpulan',
  verified: 'Terverifikasi',
  included: 'Masuk Laporan',
};

export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  photo: 'Foto',
  video: 'Video',
  note: 'Catatan',
  video_link: 'Tautan Video',
};

export function getNextWorkflowStage(stage: EvidenceWorkflowStage): EvidenceWorkflowStage {
  if (stage === 'draft') return 'verified';
  if (stage === 'verified') return 'included';
  return 'included';
}

export function getPreviousWorkflowStage(stage: EvidenceWorkflowStage): EvidenceWorkflowStage {
  if (stage === 'included') return 'verified';
  if (stage === 'verified') return 'draft';
  return 'draft';
}

export function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatVideoDuration(seconds?: number): string {
  const total = Math.max(0, Math.round(Number(seconds || 0)));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatBytesCompact(bytes?: number): string {
  const n = Math.max(0, Number(bytes || 0));
  if (n === 0) return '-';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function computeEvidenceSummary(items: DocumentEvidence[]): EvidenceSummary {
  const summary: EvidenceSummary = {
    total: items.length,
    photos: 0,
    videos: 0,
    notes: 0,
    videoLinks: 0,
    draftCount: 0,
    verifiedCount: 0,
    includedCount: 0,
    totalDurationSec: 0,
    totalSizeBytes: 0,
    readinessPercent: 0,
  };

  for (const item of items) {
    if (item.kind === 'photo') summary.photos += 1;
    else if (item.kind === 'video') summary.videos += 1;
    else if (item.kind === 'note') summary.notes += 1;
    else if (item.kind === 'video_link') summary.videoLinks += 1;

    if (item.workflowStage === 'draft') summary.draftCount += 1;
    else if (item.workflowStage === 'verified') summary.verifiedCount += 1;
    else if (item.workflowStage === 'included') summary.includedCount += 1;

    if (item.durationSec && Number.isFinite(item.durationSec)) {
      summary.totalDurationSec += Math.max(0, item.durationSec);
    }
    if (item.fileSizeBytes && Number.isFinite(item.fileSizeBytes)) {
      summary.totalSizeBytes += Math.max(0, item.fileSizeBytes);
    }
  }

  if (summary.total > 0) {
    const weighted = summary.verifiedCount * 0.6 + summary.includedCount * 1.0;
    summary.readinessPercent = Math.round((weighted / summary.total) * 100);
  }

  return summary;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTimestampValue(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'object' && 'toMillis' in (raw as Record<string, unknown>)) {
    const fn = (raw as { toMillis: () => number }).toMillis;
    if (typeof fn === 'function') return fn.call(raw);
  }
  return 0;
}

export function formatEvidenceDate(raw: unknown): string {
  const ms = getTimestampValue(raw);
  if (!ms) return 'Baru saja';
  return new Date(ms).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildEvidenceReportHtml(
  docTitle: string,
  items: DocumentEvidence[],
  options: { maxEmbeddedImages?: number; maxHtmlLength?: number; includeDateHeader?: boolean } = {}
): string {
  const maxImages = options.maxEmbeddedImages ?? 2;
  const maxLen = options.maxHtmlLength ?? 95000;
  const summary = computeEvidenceSummary(items);
  const generatedLabel = formatEvidenceDate(Date.now());

  const parts: string[] = [];
  parts.push(`<h2>Lampiran Dokumentasi &amp; Bukti Video</h2>`);
  parts.push(
    `<p><strong>Dokumen:</strong> ${escapeHtml(docTitle)} &nbsp;|&nbsp; <strong>Total Bukti:</strong> ${summary.total} item (${summary.photos} foto, ${summary.videos + summary.videoLinks} video, ${summary.notes} catatan) &nbsp;|&nbsp; <strong>Durasi Video:</strong> ${formatVideoDuration(summary.totalDurationSec)}${options.includeDateHeader !== false ? ` &nbsp;|&nbsp; <strong>Disusun:</strong> ${escapeHtml(generatedLabel)}` : ''}</p>`
  );

  parts.push(
    `<table><thead><tr><th>No</th><th>Jenis</th><th>Judul</th><th>Tahap</th><th>Pelapor</th><th>Durasi / Ukuran</th><th>Catatan &amp; Tautan</th></tr></thead><tbody>`
  );

  items.forEach((item, idx) => {
    const link = item.driveUrl || item.externalUrl;
    const safeLink = link ? normalizeHttpUrl(link) : null;
    const detailParts: string[] = [];
    if (item.notes) detailParts.push(escapeHtml(item.notes));
    if (item.sectionRef) detailParts.push(`Bagian: ${escapeHtml(item.sectionRef)}`);
    if (safeLink) {
      detailParts.push(`<a href="${escapeHtml(safeLink)}">Buka tautan media</a>`);
    } else if (item.kind === 'video') {
      detailParts.push(`Tersimpan di arsip lokal file (${escapeHtml(item.fileName || 'video')})`);
    }
    const metaInfo =
      item.kind === 'video' || item.kind === 'video_link'
        ? `${formatVideoDuration(item.durationSec)} / ${formatBytesCompact(item.fileSizeBytes)}`
        : formatBytesCompact(item.fileSizeBytes);

    parts.push(
      `<tr><td>${idx + 1}</td><td>${escapeHtml(EVIDENCE_KIND_LABELS[item.kind])}</td><td><strong>${escapeHtml(item.title)}</strong></td><td>${escapeHtml(WORKFLOW_STAGE_LABELS[item.workflowStage])}</td><td>${escapeHtml(item.authorName)}</td><td>${escapeHtml(metaInfo)}</td><td>${detailParts.join('<br/>') || '-'}</td></tr>`
    );
  });

  parts.push(`</tbody></table>`);

  // Embed up to maxImages compact visual previews without exceeding Firestore wordHtml cap
  let embedded = 0;
  for (const item of items) {
    if (embedded >= maxImages) break;
    const src = item.posterDataUrl || item.mediaDataUrl;
    if (!src || !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(src)) continue;
    const snippet = `<h3>${escapeHtml(EVIDENCE_KIND_LABELS[item.kind])}: ${escapeHtml(item.title)}</h3><p><img src="${src}" alt="${escapeHtml(item.title)}" style="max-width:520px;border-radius:8px;"/></p>${item.notes ? `<p>${escapeHtml(item.notes)}</p>` : ''}`;
    if (parts.join('\n').length + snippet.length <= maxLen) {
      parts.push(snippet);
      embedded += 1;
    }
  }

  return parts.join('\n');
}

export function mergeEvidenceSheetIntoWorkbook(
  workbook: WorkbookData,
  items: DocumentEvidence[]
): WorkbookData {
  const sheetName = 'Dokumentasi';
  const headers = [
    'No',
    'Jenis',
    'Judul',
    'Tahap Alur',
    'Bagian File',
    'Durasi',
    'Ukuran',
    'Pelapor',
    'Waktu',
    'Catatan',
    'Tautan',
  ];

  const cells: Record<string, SheetCell> = {};
  const colLetter = (index: number) => String.fromCharCode(65 + index);

  headers.forEach((h, c) => {
    cells[`${colLetter(c)}1`] = { raw: h, bold: true, align: 'left' };
  });

  items.forEach((item, idx) => {
    const r = idx + 2;
    const link = item.driveUrl || item.externalUrl || '';
    const values = [
      String(idx + 1),
      EVIDENCE_KIND_LABELS[item.kind],
      item.title,
      WORKFLOW_STAGE_LABELS[item.workflowStage],
      item.sectionRef || '-',
      item.kind === 'video' || item.kind === 'video_link' ? formatVideoDuration(item.durationSec) : '-',
      formatBytesCompact(item.fileSizeBytes),
      item.authorName,
      formatEvidenceDate(item.createdAt),
      item.notes || '-',
      link || (item.hasLocalBlob ? 'Tersimpan lokal di perangkat' : '-'),
    ];
    values.forEach((v, c) => {
      cells[`${colLetter(c)}${r}`] = { raw: v, align: c === 0 ? 'center' : 'left' };
    });
  });

  const summaryRow = items.length + 3;
  const summary = computeEvidenceSummary(items);
  cells[`A${summaryRow}`] = { raw: 'RINGKASAN', bold: true };
  cells[`B${summaryRow}`] = { raw: `${summary.total} item`, bold: true };
  cells[`C${summaryRow}`] = {
    raw: `Foto: ${summary.photos}, Video: ${summary.videos + summary.videoLinks}, Catatan: ${summary.notes}`,
    bold: true,
  };
  cells[`D${summaryRow}`] = { raw: `Kesiapan: ${summary.readinessPercent}%`, bold: true };
  cells[`F${summaryRow}`] = { raw: formatVideoDuration(summary.totalDurationSec), bold: true };

  const newSheet: SheetModel = {
    name: sheetName,
    rows: Math.max(20, items.length + 8),
    cols: Math.max(11, headers.length),
    cells,
  };

  const sheetOrder = workbook.sheetOrder.includes(sheetName)
    ? workbook.sheetOrder
    : [...workbook.sheetOrder, sheetName];

  return {
    ...workbook,
    sheetOrder,
    activeSheetIndex: sheetOrder.indexOf(sheetName),
    sheets: {
      ...workbook.sheets,
      [sheetName]: newSheet,
    },
  };
}

export function buildEvidenceSummarySlide(
  docTitle: string,
  items: DocumentEvidence[]
): SlideModel {
  const summary = computeEvidenceSummary(items);
  const id = `slide_ev_${Date.now().toString(36)}`;
  const bulletLines = items.slice(0, 6).map((item, idx) => {
    const dur = item.kind === 'video' ? ` (${formatVideoDuration(item.durationSec)})` : '';
    const ref = item.sectionRef ? ` · ${item.sectionRef}` : '';
    return `${idx + 1}. [${EVIDENCE_KIND_LABELS[item.kind]}] ${item.title}${dur}${ref} — ${WORKFLOW_STAGE_LABELS[item.workflowStage]}`;
  });

  if (bulletLines.length === 0) {
    bulletLines.push('Belum ada dokumentasi yang dipilih untuk laporan ini.');
  }

  return {
    id,
    title: 'Dokumentasi & Bukti Video',
    subtitle: `${docTitle} · ${summary.total} bukti (${summary.photos} foto, ${summary.videos + summary.videoLinks} video, kesiapan ${summary.readinessPercent}%)`,
    layout: 'bullets',
    notes: `Ringkasan otomatis alur dokumentasi.\nTotal durasi video: ${formatVideoDuration(summary.totalDurationSec)}\nTerverifikasi: ${summary.verifiedCount}\nMasuk Laporan: ${summary.includedCount}\n\n${items
      .map((i) => `- ${i.title}: ${i.notes || 'Tidak ada catatan'}`)
      .join('\n')}`,
    elements: [
      {
        id: `${id}_body`,
        kind: 'text',
        x: 6,
        y: 28,
        w: 88,
        h: 62,
        text: bulletLines.join('\n'),
        fontSize: 16,
      },
    ],
  };
}
