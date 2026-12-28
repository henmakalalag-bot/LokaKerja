import { DEPARTMENTS, type Department, type SyncedEmployee, type WorkGroup } from '../types/workspace';
import { WORK_GROUP_META, normalizeEmployeeName } from './attendance';
import { LIMITS, sanitizeText } from './validation';

export interface EmployeeTemplateEntry {
  name: string;
  department: Department;
  workGroup: WorkGroup;
  position?: string;
}

export interface ParsedEmployeeImport {
  validEntries: EmployeeTemplateEntry[];
  skippedDuplicates: string[];
  warnings: string[];
}

export interface RoleTemplatePreset {
  id: string;
  title: string;
  description: string;
  workGroup: WorkGroup;
  rows: Array<{ department: Department; position: string }>;
}

export const EMPLOYEE_ROLE_TEMPLATES: RoleTemplatePreset[] = [
  {
    id: 'office_core',
    title: 'Template Posisi Pekerja Kantor',
    description: 'Struktur dasar tim administrasi dan operasional kantor. Isi nama karyawan asli sebelum disimpan.',
    workGroup: 'office',
    rows: [
      { department: 'SDM', position: 'Staf Administrasi & SDM' },
      { department: 'Keuangan', position: 'Staf Keuangan' },
      { department: 'Operasional', position: 'Koordinator Operasional' },
      { department: 'Produk', position: 'Analis Produk' },
      { department: 'Pemasaran', position: 'Staf Pemasaran' },
    ],
  },
  {
    id: 'field_core',
    title: 'Template Posisi Pekerja Lapangan',
    description: 'Struktur dasar tim lapangan yang terkunci ke mode absensi. Isi nama karyawan asli sebelum disimpan.',
    workGroup: 'field',
    rows: [
      { department: 'Operasional', position: 'Supervisor Lapangan' },
      { department: 'Operasional', position: 'Teknisi Lapangan' },
      { department: 'Rekayasa', position: 'Inspektur / Pengawas Mutu' },
      { department: 'Operasional', position: 'Petugas Logistik' },
      { department: 'Rekayasa', position: 'Operator Peralatan' },
    ],
  },
];

function matchDepartment(raw: unknown): { dept: Department; matched: boolean } {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return { dept: 'Operasional', matched: true };
  const exact = DEPARTMENTS.find((d) => d.toLowerCase() === s);
  if (exact) return { dept: exact, matched: true };
  if (s.includes('rekayasa') || s.includes('teknik') || s.includes('eng')) {
    return { dept: 'Rekayasa', matched: true };
  }
  if (s.includes('produk') || s.includes('product')) return { dept: 'Produk', matched: true };
  if (s.includes('pasar') || s.includes('market') || s.includes('sales')) {
    return { dept: 'Pemasaran', matched: true };
  }
  if (s.includes('uang') || s.includes('finance') || s.includes('akun')) {
    return { dept: 'Keuangan', matched: true };
  }
  if (s.includes('sdm') || s.includes('hr') || s.includes('admin')) {
    return { dept: 'SDM', matched: true };
  }
  if (s.includes('operas') || s.includes('lapang') || s.includes('ops')) {
    return { dept: 'Operasional', matched: true };
  }
  return { dept: 'Operasional', matched: false };
}

function matchWorkGroup(raw: unknown): WorkGroup {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('lapang') || s.includes('field') || s.includes('luar')) return 'field';
  return 'office';
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const found = keys.find((k) => k.trim().toLowerCase() === cand);
    if (found !== undefined) return row[found];
  }
  for (const cand of candidates) {
    const found = keys.find((k) => k.trim().toLowerCase().includes(cand));
    if (found !== undefined) return row[found];
  }
  return undefined;
}

export function parseEmployeeRows(
  rawRows: Array<Record<string, unknown>>,
  existingNames: string[] = []
): ParsedEmployeeImport {
  const seen = new Set(existingNames.map((n) => normalizeEmployeeName(n)).filter(Boolean));
  const validEntries: EmployeeTemplateEntry[] = [];
  const skippedDuplicates: string[] = [];
  const warnings: string[] = [];

  rawRows.forEach((row, idx) => {
    const rawName = pickField(row, ['nama lengkap', 'nama karyawan', 'nama', 'name', 'full name']);
    const cleanName = sanitizeText(String(rawName ?? ''), LIMITS.displayName);
    if (!cleanName) return;

    // Skip template placeholder hint rows
    const lower = cleanName.toLowerCase();
    if (lower.startsWith('contoh:') || lower.startsWith('[isi nama')) return;

    const norm = normalizeEmployeeName(cleanName);
    if (seen.has(norm)) {
      skippedDuplicates.push(cleanName);
      return;
    }

    const rawDept = pickField(row, ['departemen', 'department', 'divisi']);
    const rawGroup = pickField(row, ['kelompok kerja', 'kelompok', 'tipe', 'work group', 'group']);
    const rawPos = pickField(row, ['jabatan', 'posisi', 'position', 'role']);

    const { dept, matched } = matchDepartment(rawDept);
    if (!matched && String(rawDept || '').trim()) {
      warnings.push(
        `Baris ${idx + 2} (${cleanName}): departemen "${String(rawDept).trim()}" disesuaikan ke Operasional.`
      );
    }

    const workGroup = matchWorkGroup(rawGroup);
    const position = sanitizeText(String(rawPos ?? ''), LIMITS.position);

    seen.add(norm);
    validEntries.push({
      name: cleanName,
      department: dept,
      workGroup,
      position: position || undefined,
    });
  });

  return { validEntries, skippedDuplicates, warnings };
}

export async function parseEmployeeImportBuffer(
  buffer: ArrayBuffer,
  existingNames: string[]
): Promise<ParsedEmployeeImport> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    return { validEntries: [], skippedDuplicates: [], warnings: ['File tidak memiliki sheet data.'] };
  }
  const ws = wb.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  return parseEmployeeRows(rawRows, existingNames);
}

export function buildTemplateSheetRows(roster?: SyncedEmployee[]): Array<Record<string, string>> {
  if (roster && roster.length > 0) {
    return roster.map((emp) => ({
      'Nama Lengkap': emp.name,
      Departemen: emp.department,
      'Kelompok Kerja': WORK_GROUP_META[emp.workGroup].shortLabel,
      Jabatan: emp.position || '',
    }));
  }
  return [
    {
      'Nama Lengkap': 'Contoh: Nama Karyawan Kantor',
      Departemen: 'SDM',
      'Kelompok Kerja': 'Kantor',
      Jabatan: 'Staf Administrasi',
    },
    {
      'Nama Lengkap': 'Contoh: Nama Karyawan Lapangan',
      Departemen: 'Operasional',
      'Kelompok Kerja': 'Lapangan',
      Jabatan: 'Teknisi Lapangan',
    },
  ];
}

export async function buildEmployeeTemplateXlsxBlob(roster?: SyncedEmployee[]): Promise<Blob> {
  const XLSX = await import('xlsx');
  const rows = buildTemplateSheetRows(roster);
  const wsData = XLSX.utils.json_to_sheet(rows);
  wsData['!cols'] = [{ wch: 30 }, { wch: 16 }, { wch: 18 }, { wch: 24 }];

  const guideRows = [
    { Kolom: 'Nama Lengkap', Keterangan: 'Wajib diisi. Baris berawalan "Contoh:" akan dilewati otomatis saat impor.' },
    { Kolom: 'Departemen', Keterangan: `Pilih salah satu: ${DEPARTMENTS.join(', ')}` },
    { Kolom: 'Kelompok Kerja', Keterangan: 'Isi "Kantor" (akses penuh sesuai peran) atau "Lapangan" (khusus tombol & daftar absensi).' },
    { Kolom: 'Jabatan', Keterangan: 'Opsional. Contoh: Supervisor Lapangan, Staf Keuangan, Teknisi.' },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 18 }, { wch: 76 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsData, 'Daftar Karyawan');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan Pengisian');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
