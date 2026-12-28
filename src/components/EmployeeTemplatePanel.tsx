import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  HardHat,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEPARTMENTS,
  type Department,
  type SyncedEmployee,
  type WorkGroup,
} from '../types/workspace';
import {
  EMPLOYEE_ROLE_TEMPLATES,
  buildEmployeeTemplateXlsxBlob,
  parseEmployeeImportBuffer,
  type EmployeeTemplateEntry,
  type ParsedEmployeeImport,
} from '../utils/employeeTemplate';
import { WORK_GROUP_META, normalizeEmployeeName } from '../utils/attendance';
import { addManualEmployee } from '../services/firestoreRepo';
import { LIMITS } from '../utils/validation';

interface EmployeeTemplatePanelProps {
  isAdmin: boolean;
  adminUid: string;
  roster: SyncedEmployee[];
  onNotify: (msg: string) => void;
}

interface DraftRow {
  id: string;
  name: string;
  department: Department;
  workGroup: WorkGroup;
  position: string;
}

export function EmployeeTemplatePanel({
  isAdmin,
  adminUid,
  roster,
  onNotify,
}: EmployeeTemplatePanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [parsed, setParsed] = useState<ParsedEmployeeImport | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');

  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [savingDrafts, setSavingDrafts] = useState(false);

  // Hard UI guard: never render template management to non-admins
  if (!isAdmin) return null;

  const existingNames = roster.map((r) => r.name);

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBlankTemplate = async () => {
    setDownloading(true);
    try {
      const blob = await buildEmployeeTemplateXlsxBlob();
      downloadBlob(blob, 'template-daftar-karyawan-lokakerja.xlsx');
      onNotify('Template Excel daftar karyawan berhasil diunduh.');
    } catch {
      onNotify('Gagal membuat template Excel.');
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadCurrentRoster = async () => {
    setDownloading(true);
    try {
      const blob = await buildEmployeeTemplateXlsxBlob(roster);
      downloadBlob(blob, 'daftar-karyawan-aktif-lokakerja.xlsx');
      onNotify(`Daftar ${roster.length} karyawan aktif berhasil diekspor.`);
    } catch {
      onNotify('Gagal mengekspor daftar karyawan aktif.');
    } finally {
      setDownloading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    setUploadedFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const result = await parseEmployeeImportBuffer(buffer, existingNames);
      setParsed(result);
      if (result.validEntries.length === 0) {
        onNotify('Tidak ada nama karyawan baru yang siap diimpor dari file tersebut.');
      }
    } catch {
      setParsed(null);
      onNotify('Gagal membaca file. Pastikan formatnya .xlsx, .xls, atau .csv.');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const saveEntriesBatch = async (entries: EmployeeTemplateEntry[]): Promise<number> => {
    let created = 0;
    for (const entry of entries) {
      await addManualEmployee({
        name: entry.name,
        department: entry.department,
        workGroup: entry.workGroup,
        position: entry.position,
        createdBy: adminUid,
      });
      created += 1;
    }
    return created;
  };

  const handleConfirmImport = async () => {
    if (!parsed || parsed.validEntries.length === 0) return;
    setImporting(true);
    try {
      const count = await saveEntriesBatch(parsed.validEntries);
      onNotify(`${count} karyawan berhasil diimpor dan disinkronkan ke daftar absensi.`);
      setParsed(null);
      setUploadedFileName('');
    } catch {
      onNotify('Sebagian atau seluruh data gagal diimpor. Periksa koneksi & hak akses admin.');
    } finally {
      setImporting(false);
    }
  };

  const loadRolePreset = (presetId: string) => {
    const preset = EMPLOYEE_ROLE_TEMPLATES.find((t) => t.id === presetId);
    if (!preset) return;
    const rows: DraftRow[] = preset.rows.map((r, i) => ({
      id: `${preset.id}_${Date.now()}_${i}`,
      name: '',
      department: r.department,
      workGroup: preset.workGroup,
      position: r.position,
    }));
    setDraftRows(rows);
    onNotify(`Template "${preset.title}" dimuat. Isi nama karyawan lalu klik Simpan.`);
  };

  const addEmptyDraftRow = (workGroup: WorkGroup) => {
    setDraftRows((prev) => [
      ...prev,
      {
        id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: '',
        department: 'Operasional',
        workGroup,
        position: '',
      },
    ]);
  };

  const handleSaveDraftRows = async () => {
    const existingSet = new Set(existingNames.map((n) => normalizeEmployeeName(n)));
    const entries: EmployeeTemplateEntry[] = [];
    let skipped = 0;

    for (const row of draftRows) {
      const cleanName = row.name.trim();
      if (!cleanName) continue;
      const norm = normalizeEmployeeName(cleanName);
      if (existingSet.has(norm)) {
        skipped += 1;
        continue;
      }
      existingSet.add(norm);
      entries.push({
        name: cleanName,
        department: row.department,
        workGroup: row.workGroup,
        position: row.position.trim() || undefined,
      });
    }

    if (entries.length === 0) {
      onNotify(
        skipped > 0
          ? 'Semua nama yang diisi sudah ada di daftar karyawan.'
          : 'Isi minimal satu nama karyawan sebelum menyimpan.'
      );
      return;
    }

    setSavingDrafts(true);
    try {
      const saved = await saveEntriesBatch(entries);
      setDraftRows([]);
      onNotify(
        skipped > 0
          ? `${saved} karyawan ditambahkan (${skipped} duplikat dilewati).`
          : `${saved} karyawan dari template berhasil disimpan ke daftar absensi.`
      );
    } catch {
      onNotify('Gagal menyimpan daftar karyawan dari template.');
    } finally {
      setSavingDrafts(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Admin-only banner */}
      <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Template Daftar Karyawan (Khusus Admin)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              Unduh template Excel, impor massal daftar karyawan kantor &amp; lapangan, atau gunakan template posisi cepat. Halaman ini tersembunyi sepenuhnya dari non-admin.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadBlankTemplate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Template (.xlsx)
          </button>
          <button
            type="button"
            disabled={downloading || roster.length === 0}
            onClick={handleDownloadCurrentRoster}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Ekspor Daftar Aktif
          </button>
        </div>
      </div>

      {/* Excel/CSV Bulk Import */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Impor dari File Template (.xlsx / .csv)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Kolom didukung: Nama Lengkap, Departemen, Kelompok Kerja (Kantor / Lapangan), dan Jabatan.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {parsing ? 'Membaca file...' : 'Pilih File Template'}
            </button>
          </div>
        </div>

        {parsed && (
          <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="font-medium text-slate-700 dark:text-slate-200">
                Pratinjau <strong>{uploadedFileName}</strong>: {parsed.validEntries.length} siap diimpor
                {parsed.skippedDuplicates.length > 0
                  ? ` · ${parsed.skippedDuplicates.length} duplikat dilewati`
                  : ''}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setParsed(null);
                    setUploadedFileName('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={importing || parsed.validEntries.length === 0}
                  onClick={handleConfirmImport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {importing ? 'Mengimpor...' : `Impor ${parsed.validEntries.length} Karyawan`}
                </button>
              </div>
            </div>

            {parsed.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                {parsed.warnings.map((w, i) => (
                  <p key={i} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            {parsed.validEntries.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-left text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-medium">Nama Lengkap</th>
                      <th className="px-3 py-2 font-medium">Kelompok</th>
                      <th className="px-3 py-2 font-medium">Departemen</th>
                      <th className="px-3 py-2 font-medium">Jabatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsed.validEntries.map((entry, idx) => (
                      <tr key={`${entry.name}_${idx}`}>
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">{entry.name}</td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-0.5 rounded border font-medium ${WORK_GROUP_META[entry.workGroup].badgeClass}`}>
                            {WORK_GROUP_META[entry.workGroup].shortLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{entry.department}</td>
                        <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{entry.position || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Starter Position Presets */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Template Cepat Posisi Kantor &amp; Lapangan
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pilih kerangka jabatan di bawah ini, lalu ketik nama asli karyawan untuk ditambahkan sekaligus tanpa duplikasi.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          {EMPLOYEE_ROLE_TEMPLATES.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => loadRolePreset(preset.id)}
              className="text-left rounded-xl border border-slate-200 dark:border-slate-700 p-4 hover:border-blue-400 dark:hover:border-blue-600 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                {preset.workGroup === 'field' ? (
                  <HardHat className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                ) : (
                  <Briefcase className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                )}
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  {preset.title}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {preset.description}
              </p>
              <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400 mt-2">
                Muat {preset.rows.length} baris posisi
              </p>
            </button>
          ))}
        </div>

        {draftRows.length > 0 && (
          <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="space-y-2">
              {draftRows.map((row) => (
                <div
                  key={row.id}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-lg border border-slate-100 dark:border-slate-800 p-2.5 bg-slate-50/60 dark:bg-slate-950/40"
                >
                  <input
                    type="text"
                    maxLength={LIMITS.displayName}
                    value={row.name}
                    onChange={(e) =>
                      setDraftRows((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, name: e.target.value } : r))
                      )
                    }
                    placeholder="Isi nama karyawan..."
                    className="md:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <select
                    value={row.workGroup}
                    onChange={(e) =>
                      setDraftRows((prev) =>
                        prev.map((r) =>
                          r.id === row.id ? { ...r, workGroup: e.target.value as WorkGroup } : r
                        )
                      )
                    }
                    aria-label="Kelompok kerja"
                    className="md:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    <option value="office">Kantor</option>
                    <option value="field">Lapangan</option>
                  </select>
                  <select
                    value={row.department}
                    onChange={(e) =>
                      setDraftRows((prev) =>
                        prev.map((r) =>
                          r.id === row.id ? { ...r, department: e.target.value as Department } : r
                        )
                      )
                    }
                    aria-label="Departemen"
                    className="md:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    maxLength={LIMITS.position}
                    value={row.position}
                    onChange={(e) =>
                      setDraftRows((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, position: e.target.value } : r))
                      )
                    }
                    placeholder="Jabatan"
                    className="md:col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <div className="md:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setDraftRows((prev) => prev.filter((r) => r.id !== row.id))}
                      aria-label="Hapus baris draf"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => addEmptyDraftRow('office')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Baris Kantor
                </button>
                <button
                  type="button"
                  onClick={() => addEmptyDraftRow('field')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Baris Lapangan
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraftRows([])}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Bersihkan
                </button>
                <button
                  type="button"
                  disabled={savingDrafts}
                  onClick={handleSaveDraftRows}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {savingDrafts ? 'Menyimpan...' : 'Simpan ke Daftar Karyawan'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
