import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  Lock,
  Pencil,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  AttendanceStatus,
  SyncedEmployee,
  UserProfilePrivate,
} from '../types/workspace';
import {
  ATTENDANCE_STATUS_META,
  WORK_GROUP_META,
  buildEmployeeIndividualRecap,
  exportIndividualAttendanceToXlsxBlob,
  formatTotalMinutes,
  getMonthRange,
  getTodayDateKey,
  type IndividualRecapDayRow,
} from '../utils/attendance';
import {
  deleteAttendanceRecord,
  markAttendance,
  subscribeAttendanceByRange,
} from '../services/firestoreRepo';
import { ConfirmDialog } from './ConfirmDialog';
import { LIMITS } from '../utils/validation';

interface IndividualAttendanceRecapProps {
  profile: UserProfilePrivate;
  isAdmin: boolean;
  canDeleteFiles?: boolean;
  roster: SyncedEmployee[];
  selectedEmployeeId: string;
  onSelectEmployee: (employeeId: string) => void;
  onNotify: (msg: string) => void;
}

const STATUS_OPTIONS: AttendanceStatus[] = ['present', 'late', 'permission', 'sick'];

export function IndividualAttendanceRecap({
  profile,
  isAdmin,
  canDeleteFiles = false,
  roster,
  selectedEmployeeId,
  onSelectEmployee,
  onNotify,
}: IndividualAttendanceRecapProps) {
  const defaultMonth = useMemo(() => getTodayDateKey().slice(0, 7), []);
  const [monthKey, setMonthKey] = useState(defaultMonth);
  const [showFullMonth, setShowFullMonth] = useState(false);
  const [monthRecords, setMonthRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Admin-only edit modal state
  const [editRow, setEditRow] = useState<IndividualRecapDayRow | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('present');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Permanent-admin-only delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<IndividualRecapDayRow | null>(null);

  const monthRange = useMemo(() => getMonthRange(`${monthKey}-01`), [monthKey]);

  const selectedEmployee = useMemo(() => {
    if (roster.length === 0) return null;
    return (
      roster.find((e) => e.id === selectedEmployeeId) ||
      roster.find((e) => e.id === profile.uid) ||
      roster[0]
    );
  }, [roster, selectedEmployeeId, profile.uid]);

  useEffect(() => {
    if (!monthKey) return;
    setLoading(true);
    const unsub = subscribeAttendanceByRange(monthRange.start, monthRange.end, (items) => {
      setMonthRecords(items);
      setLoading(false);
    });
    return () => unsub();
  }, [monthKey, monthRange.start, monthRange.end]);

  const recap = useMemo(() => {
    if (!selectedEmployee) return null;
    return buildEmployeeIndividualRecap(selectedEmployee, monthRecords, monthKey, showFullMonth);
  }, [selectedEmployee, monthRecords, monthKey, showFullMonth]);

  const handleExport = async () => {
    if (!recap) return;
    setExporting(true);
    try {
      const blob = await exportIndividualAttendanceToXlsxBlob(recap, monthRange.label);
      const safeName = recap.employee.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const filename = `rekap-absensi-${safeName || 'karyawan'}-${monthKey}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(`Rekap individu diunduh: ${filename}`);
    } catch {
      onNotify('Gagal mengekspor rekap individu ke Excel.');
    } finally {
      setExporting(false);
    }
  };

  const openEditModal = (row: IndividualRecapDayRow) => {
    if (!isAdmin) return;
    setEditRow(row);
    setEditStatus(row.record?.status || 'present');
    setEditNote(row.record?.note || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !selectedEmployee || !editRow) return;
    setSavingEdit(true);
    try {
      await markAttendance({
        employeeId: selectedEmployee.id,
        employeeName: selectedEmployee.name,
        department: selectedEmployee.department,
        workGroup: selectedEmployee.workGroup,
        dateKey: editRow.date,
        status: editStatus,
        note: editNote.trim(),
        recordedByUid: profile.uid,
        recordedByName: profile.displayName,
        existingRecord: editRow.record,
        preserveCheckIn: true,
      });
      onNotify(
        `Rekap ${selectedEmployee.name} tanggal ${editRow.date} diperbarui: ${ATTENDANCE_STATUS_META[editStatus].label}.`
      );
      setEditRow(null);
    } catch {
      onNotify('Gagal memperbarui catatan absensi.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteDay = async () => {
    if (!canDeleteFiles || !deleteTarget?.record) return;
    try {
      await deleteAttendanceRecord(deleteTarget.record.id);
      onNotify(
        `Catatan absensi ${selectedEmployee?.name || ''} tanggal ${deleteTarget.date} dihapus.`
      );
    } catch {
      onNotify('Gagal menghapus catatan absensi.');
    } finally {
      setDeleteTarget(null);
    }
  };

  const officeEmployees = useMemo(
    () => roster.filter((e) => e.workGroup === 'office'),
    [roster]
  );
  const fieldEmployees = useMemo(
    () => roster.filter((e) => e.workGroup === 'field'),
    [roster]
  );

  if (roster.length === 0 || !selectedEmployee || !recap) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
        <User className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
          Belum ada daftar karyawan yang tersedia.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-md">
            <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={selectedEmployee.id}
              onChange={(e) => onSelectEmployee(e.target.value)}
              aria-label="Pilih karyawan untuk rekap individu"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {officeEmployees.length > 0 && (
                <optgroup label={`Pekerja Kantor (${officeEmployees.length})`}>
                  {officeEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} — {emp.department}
                      {emp.position ? ` (${emp.position})` : ''}
                    </option>
                  ))}
                </optgroup>
              )}
              {fieldEmployees.length > 0 && (
                <optgroup label={`Pekerja Lapangan (${fieldEmployees.length})`}>
                  {fieldEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} — {emp.department}
                      {emp.position ? ` (${emp.position})` : ''}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="relative flex items-center">
            <Calendar className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value || defaultMonth)}
              aria-label="Pilih bulan rekap individu"
              className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowFullMonth(false)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition cursor-pointer ${
                !showFullMonth
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Hari Tercatat
            </button>
            <button
              type="button"
              onClick={() => setShowFullMonth(true)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition cursor-pointer ${
                showFullMonth
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Kalender Bulan Penuh
            </button>
          </div>

          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Ekspor Excel
          </button>
        </div>
      </div>

      {/* Employee Profile Header Card with Read-Only Lock Indicator */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {selectedEmployee.photoURL ? (
            <img
              src={selectedEmployee.photoURL}
              alt={selectedEmployee.name}
              className="w-12 h-12 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-semibold text-white shrink-0"
              style={{ backgroundColor: selectedEmployee.color }}
            >
              {selectedEmployee.initials}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                {selectedEmployee.name}
              </h2>
              {selectedEmployee.id === profile.uid && (
                <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  Anda
                </span>
              )}
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded border ${WORK_GROUP_META[selectedEmployee.workGroup].badgeClass}`}
              >
                {WORK_GROUP_META[selectedEmployee.workGroup].label}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {selectedEmployee.department}
              {selectedEmployee.position ? ` · ${selectedEmployee.position}` : ''}
              {' · '}Periode {monthRange.label}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {isAdmin ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              Mode Admin · Dapat Mengubah
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Lock className="w-3.5 h-3.5" />
              Terkunci · Hanya Admin yang dapat mengubah
            </span>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 p-3.5">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Hadir</p>
          <p className="text-2xl font-semibold text-emerald-800 dark:text-emerald-200 mt-1 tabular-nums">
            {recap.present}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 p-3.5">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Terlambat</p>
          <p className="text-2xl font-semibold text-amber-800 dark:text-amber-200 mt-1 tabular-nums">
            {recap.late}
          </p>
        </div>
        <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/30 p-3.5">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-300">Izin</p>
          <p className="text-2xl font-semibold text-sky-800 dark:text-sky-200 mt-1 tabular-nums">
            {recap.permission}
          </p>
        </div>
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/30 p-3.5">
          <p className="text-xs font-medium text-rose-700 dark:text-rose-300">Sakit</p>
          <p className="text-2xl font-semibold text-rose-800 dark:text-rose-200 mt-1 tabular-nums">
            {recap.sick}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Jam Kerja</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {formatTotalMinutes(recap.totalMinutes)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tingkat Hadir</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {recap.totalMarked > 0 ? `${recap.ratePercent}%` : '-'}
          </p>
        </div>
      </div>

      {/* Day-by-Day Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Memuat rekap individu {monthRange.label}...
          </div>
        ) : recap.rows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Belum ada catatan absensi untuk {selectedEmployee.name} pada bulan {monthRange.label}.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih &ldquo;Kalender Bulan Penuh&rdquo; untuk menampilkan seluruh tanggal di bulan ini.
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900">
              <tr>
                <th className="px-4 py-3 font-medium">Tanggal</th>
                <th className="px-3 py-3 font-medium hidden sm:table-cell">Hari</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 font-medium text-center">Masuk</th>
                <th className="px-3 py-3 font-medium text-center">Pulang</th>
                <th className="px-3 py-3 font-medium text-center">Durasi</th>
                <th className="px-3 py-3 font-medium hidden md:table-cell">Catatan</th>
                <th className="px-3 py-3 font-medium hidden lg:table-cell">Dicatat Oleh</th>
                {isAdmin && (
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {recap.rows.map((row) => (
                <tr
                  key={row.date}
                  className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                    !row.record ? 'text-slate-400 dark:text-slate-500' : ''
                  }`}
                >
                  <td className="px-4 py-3 font-medium tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">
                    {row.date}
                    <div className="sm:hidden text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      {row.dayLabel}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs hidden sm:table-cell whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {row.dayLabel}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {row.record ? (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-lg border ${ATTENDANCE_STATUS_META[row.record.status].badgeClass}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${ATTENDANCE_STATUS_META[row.record.status].dotClass}`}
                        />
                        {row.statusLabel}
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                        Belum Tercatat
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-center text-xs tabular-nums whitespace-nowrap">
                    {row.checkInText}
                  </td>
                  <td className="px-3 py-3 text-center text-xs tabular-nums whitespace-nowrap">
                    {row.checkOutText}
                  </td>
                  <td className="px-3 py-3 text-center text-xs tabular-nums whitespace-nowrap">
                    {row.durationText}
                  </td>
                  <td className="px-3 py-3 text-xs hidden md:table-cell max-w-[240px] truncate text-slate-600 dark:text-slate-300">
                    {row.noteText}
                  </td>
                  <td className="px-3 py-3 text-xs hidden lg:table-cell whitespace-nowrap text-slate-500 dark:text-slate-400">
                    {row.recordedByText}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Ubah
                        </button>
                        {canDeleteFiles && row.record && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            title="Hapus catatan tanggal ini"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Admin-only Edit Day Modal */}
      {isAdmin && editRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Ubah Absensi · {selectedEmployee.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {editRow.dayLabel} ({editRow.date})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditRow(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Status Kehadiran
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {STATUS_OPTIONS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setEditStatus(st)}
                      className={`py-1.5 px-2 text-xs font-medium rounded-lg border transition cursor-pointer ${
                        editStatus === st
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {ATTENDANCE_STATUS_META[st].shortLabel}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan / Keterangan
                </label>
                <textarea
                  rows={3}
                  maxLength={LIMITS.attendanceNote}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Contoh: Koreksi absensi oleh admin, dinas luar, atau surat dokter..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditRow(null)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={canDeleteFiles && Boolean(deleteTarget?.record)}
        title="Hapus Catatan Absensi?"
        description={`Catatan absensi ${selectedEmployee.name} tanggal ${deleteTarget?.date || ''} akan dihapus secara permanen.`}
        confirmLabel="Hapus"
        danger
        onConfirm={handleDeleteDay}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
