import type { CadData, DocType, SheetModel, SlidesData, WorkbookData } from '../types/workspace';

export const DEFAULT_WORD_HTML = `<h1>Judul Dokumen Baru</h1>
<p>Mulai menulis laporan, spesifikasi proyek, atau notulen rapat bersama tim Anda secara real-time. Semua perubahan disimpan otomatis ke penyimpanan cloud dan tersedia saat offline.</p>
<h2>Ringkasan Eksekutif</h2>
<p>Tambahkan tujuan utama, ruang lingkup, serta indikator keberhasilan di bagian ini.</p>
<h2>Tindak Lanjut</h2>
<ul>
  <li>Tetapkan penanggung jawab untuk setiap langkah kerja.</li>
  <li>Tautkan tugas proyek di menu Manajemen Tugas agar progres terpantau.</li>
  <li>Ekspor ke format Microsoft Word (.docx) atau simpan langsung ke Google Drive.</li>
</ul>`;

export function createDefaultWorkbook(): WorkbookData {
  const sheet: SheetModel = {
    name: 'Ringkasan',
    rows: 24,
    cols: 10,
    cells: {
      A1: { raw: 'Komponen', bold: true },
      B1: { raw: 'Departemen', bold: true },
      C1: { raw: 'Anggaran', bold: true, align: 'right' },
      D1: { raw: 'Realisasi', bold: true, align: 'right' },
      E1: { raw: 'Selisih', bold: true, align: 'right' },
      A2: { raw: 'Operasional Cloud' },
      B2: { raw: 'Rekayasa' },
      C2: { raw: '25000000', format: 'currency', align: 'right' },
      D2: { raw: '21500000', format: 'currency', align: 'right' },
      E2: { raw: '=C2-D2', format: 'currency', align: 'right' },
      A3: { raw: 'Kampanye Digital' },
      B3: { raw: 'Pemasaran' },
      C3: { raw: '40000000', format: 'currency', align: 'right' },
      D3: { raw: '38200000', format: 'currency', align: 'right' },
      E3: { raw: '=C3-D3', format: 'currency', align: 'right' },
      A4: { raw: 'Pelatihan Tim' },
      B4: { raw: 'SDM' },
      C4: { raw: '15000000', format: 'currency', align: 'right' },
      D4: { raw: '12000000', format: 'currency', align: 'right' },
      E4: { raw: '=C4-D4', format: 'currency', align: 'right' },
      A6: { raw: 'Total', bold: true },
      C6: { raw: '=SUM(C2:C4)', bold: true, format: 'currency', align: 'right' },
      D6: { raw: '=SUM(D2:D4)', bold: true, format: 'currency', align: 'right' },
      E6: { raw: '=SUM(E2:E4)', bold: true, format: 'currency', align: 'right' },
      A7: { raw: 'Rata-rata', bold: true },
      C7: { raw: '=AVERAGE(C2:C4)', format: 'currency', align: 'right' },
      D7: { raw: '=AVERAGE(D2:D4)', format: 'currency', align: 'right' },
      E7: { raw: '=AVERAGE(E2:E4)', format: 'currency', align: 'right' },
    },
  };
  return {
    activeSheetIndex: 0,
    sheetOrder: ['Ringkasan'],
    sheets: {
      Ringkasan: sheet,
    },
  };
}

export function createDefaultSlides(): SlidesData {
  return {
    theme: 'slate',
    slides: [
      {
        id: 'slide_1',
        title: 'Presentasi Strategi Tim',
        subtitle: 'Tinjauan kuartalan lintas departemen · LokaKerja',
        layout: 'title',
        notes: 'Sampaikan tujuan utama rapat dan agenda pembahasan dalam 2 menit pertama.',
        elements: [],
      },
      {
        id: 'slide_2',
        title: 'Poin Fokus Utama',
        subtitle: 'Prioritas eksekusi yang disepakati bersama',
        layout: 'bullets',
        notes: 'Tekankan kolaborasi antar departemen Produk, Rekayasa, dan Pemasaran.',
        elements: [
          {
            id: 'el_1',
            kind: 'text',
            x: 8,
            y: 30,
            w: 84,
            h: 55,
            text: 'Sinkronisasi dokumen Office langsung dari Google Drive\nPercepatan penyelesaian tugas melalui pelacakan waktu terukur\nLaporan produktivitas otomatis setiap akhir pekan',
            fontSize: 18,
          },
        ],
      },
      {
        id: 'slide_3',
        title: 'Target Kinerja Kuartal Ini',
        subtitle: 'Indikator terukur untuk seluruh tim',
        layout: 'metric',
        notes: 'Tampilkan pencapaian aktual dibandingkan target kuartal.',
        elements: [
          {
            id: 'el_m1',
            kind: 'metric',
            x: 8,
            y: 34,
            w: 26,
            h: 40,
            text: '92%',
            subText: 'Ketepatan waktu proyek',
          },
          {
            id: 'el_m2',
            kind: 'metric',
            x: 37,
            y: 34,
            w: 26,
            h: 40,
            text: '3,4x',
            subText: 'Lebih cepat tinjau dokumen',
          },
          {
            id: 'el_m3',
            kind: 'metric',
            x: 66,
            y: 34,
            w: 26,
            h: 40,
            text: '100%',
            subText: 'Tersedia saat offline',
          },
        ],
      },
    ],
  };
}

export function createDefaultCadData(): CadData {
  return {
    units: 'mm',
    gridSize: 20,
    activeLayerId: 'layer_arch',
    layers: [
      { id: 'layer_arch', name: 'Arsitektur', color: '#38BDF8', visible: true },
      { id: 'layer_struct', name: 'Struktur', color: '#F59E0B', visible: true },
      { id: 'layer_mep', name: 'MEP / Utilitas', color: '#22C55E', visible: true },
      { id: 'layer_dim', name: 'Dimensi', color: '#F43F5E', visible: true },
      { id: 'layer_text', name: 'Anotasi', color: '#E2E8F0', visible: true },
    ],
    entities: [
      { id: 'cad_1', kind: 'rect', layerId: 'layer_arch', x1: 120, y1: 100, x2: 640, y2: 400, lineWidth: 2 },
      { id: 'cad_2', kind: 'line', layerId: 'layer_arch', x1: 380, y1: 100, x2: 380, y2: 400, lineWidth: 1.5 },
      { id: 'cad_3', kind: 'line', layerId: 'layer_arch', x1: 120, y1: 260, x2: 380, y2: 260, lineWidth: 1.5 },
      { id: 'cad_4', kind: 'circle', layerId: 'layer_struct', cx: 120, cy: 100, r: 8, lineWidth: 2 },
      { id: 'cad_5', kind: 'circle', layerId: 'layer_struct', cx: 640, cy: 100, r: 8, lineWidth: 2 },
      { id: 'cad_6', kind: 'circle', layerId: 'layer_struct', cx: 120, cy: 400, r: 8, lineWidth: 2 },
      { id: 'cad_7', kind: 'circle', layerId: 'layer_struct', cx: 640, cy: 400, r: 8, lineWidth: 2 },
      { id: 'cad_8', kind: 'dimension', layerId: 'layer_dim', x1: 120, y1: 60, x2: 640, y2: 60, text: '5200 mm' },
      { id: 'cad_9', kind: 'dimension', layerId: 'layer_dim', x1: 80, y1: 100, x2: 80, y2: 400, text: '3000 mm' },
      { id: 'cad_10', kind: 'text', layerId: 'layer_text', x1: 195, y1: 185, text: 'RUANG KERJA A', fontSize: 13 },
      { id: 'cad_11', kind: 'text', layerId: 'layer_text', x1: 195, y1: 335, text: 'RUANG RAPAT', fontSize: 13 },
      { id: 'cad_12', kind: 'text', layerId: 'layer_text', x1: 465, y1: 255, text: 'AREA PRODUKSI', fontSize: 14 },
    ],
  };
}

export function getDocExtension(type: DocType): string {
  if (type === 'word') return '.docx';
  if (type === 'excel') return '.xlsx';
  if (type === 'cad') return '.dxf';
  return '.pptx';
}

export function getDocMimeType(type: DocType): string {
  if (type === 'word') {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (type === 'excel') {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (type === 'cad') {
    return 'application/dxf';
  }
  return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
}

export function getDocTypeLabel(type: DocType): string {
  if (type === 'word') return 'Word';
  if (type === 'excel') return 'Excel';
  if (type === 'cad') return 'AutoCAD';
  return 'PowerPoint';
}
