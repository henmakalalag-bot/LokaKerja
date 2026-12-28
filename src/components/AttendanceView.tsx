import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  HardHat,
  Lock,
  LogOut,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  DEPARTMENTS,
  type AccessRole,
  type AttendancePeriod,
  type AttendanceRecord,
  type AttendanceStatus,
  type Department,
  type SyncedEmployee,
  type UserProfilePrivate,
  type WorkGroup,
} from '../types/workspace';
import {
  ATTENDANCE_STATUS_META,
  BOOTSTRAP_ADMIN_EMAIL,
  WORK_GROUP_META,
  computeAttendanceSummary,
  computePeriodRecap,
  exportAttendanceToXlsxBlob,
  exportPeriodAttendanceToXlsxBlob,
  formatClockTime,
  formatReadableDateId,
  formatShiftDuration,
  formatTotalMinutes,
  getMonthRange,
  getTodayDateKey,
  getWeekRange,
} from '../utils/attendance';
import {
  addManualEmployee,
  checkOutAttendance,
  deleteManualEmployee,
  markAttendance,
  setTeamRole,
  subscribeAttendanceByDate,
  subscribeAttendanceByRange,
  updateManualEmployee,
} from '../services/firestoreRepo';
import { ConfirmDialog } from './ConfirmDialog';
import { EmployeeTemplatePanel } from './EmployeeTemplatePanel';
import { IndividualAttendanceRecap } from './IndividualAttendanceRecap';
import { AllowedEmailsPanel } from './AllowedEmailsPanel';
import { LIMITS } from '../utils/validation';

interface AttendanceViewProps {
  profile: UserProfilePrivate;
  userEmail?: string | null;
  isAdmin: boolean;
  canDeleteFiles?: boolean;
  myWorkGroup: WorkGroup;
  roster: SyncedEmployee[];
  todayRecords: AttendanceRecord[];
  onRefreshRoster: () => Promise<SyncedEmployee[]>;
  onNotify: (msg: string) => void;
}

type AdminTab = AttendancePeriod | 'individual' | 'template' | 'access' | 'emails';

const STATUS_OPTIONS: AttendanceStatus[] = ['present', 'late', 'permission', 'sick'];

export function AttendanceView({
  profile,
  userEmail,
  isAdmin,
  canDeleteFiles = false,
  myWorkGroup,
  roster,
  todayRecords,
  onRefreshRoster,
  onNotify,
}: AttendanceViewProps) {
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const [activeTab, setActiveTab] = useState<AdminTab>('daily');
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [individualEmpId, setIndividualEmpId] = useState<string>(profile.uid);
  const [groupFilter, setGroupFilter] = useState<'all' | WorkGroup>('all');
  const [deptFilter, setDeptFilter] = useState<'all' | Department>('all');
  const [search, setSearch] = useState('');

  const [dateRecords, setDateRecords] = useState<AttendanceRecord[]>([]);
  const [rangeRecords, setRangeRecords] = useState<AttendanceRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);

  const [busyEmpId, setBusyEmpId] = useState<string | null>(null);
  const [busyRoleUid, setBusyRoleUid] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Add / edit manual employee modal (Admin only)
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<SyncedEmployee | null>(null);
  const [empName, setEmpName] = useState('');
  const [empDept, setEmpDept] = useState<Department>(profile.department);
  const [empGroup, setEmpGroup] = useState<WorkGroup>('field');
  const [empPosition, setEmpPosition] = useState('');
  const [savingEmp, setSavingEmp] = useState(false);

  // Note modal (Admin only)
  const [noteTarget, setNoteTarget] = useState<{
    emp: SyncedEmployee;
    record?: AttendanceRecord;
  } | null>(null);
  const [noteText, setNoteText] = useState('');
  const [noteStatus, setNoteStatus] = useState<AttendanceStatus>('permission');

  // Delete manual employee confirmation (Admin only)
  const [deleteTarget, setDeleteTarget] = useState<SyncedEmployee | null>(null);

  const weekRange = useMemo(() => getWeekRange(selectedDate), [selectedDate]);
  const monthRange = useMemo(() => getMonthRange(selectedDate), [selectedDate]);

  const activeDailyRecords = selectedDate === todayKey ? todayRecords : dateRecords;

  // Daily date listener (for non-today dates)
  useEffect(() => {
    if (activeTab !== 'daily' || selectedDate === todayKey) {
      setLoadingRecords(false);
      return;
    }
    setLoadingRecords(true);
    const unsub = subscribeAttendanceByDate(selectedDate, (items) => {
      setDateRecords(items);
      setLoadingRecords(false);
    });
    return () => unsub();
  }, [activeTab, selectedDate, todayKey]);

  // Weekly / Monthly range listener
  useEffect(() => {
    if (activeTab !== 'weekly' && activeTab !== 'monthly') return;
    const range = activeTab === 'weekly' ? weekRange : monthRange;
    setLoadingRecords(true);
    const unsub = subscribeAttendanceByRange(range.start, range.end, (items) => {
      setRangeRecords(items);
      setLoadingRecords(false);
    });
    return () => unsub();
  }, [activeTab, weekRange, monthRange]);

  const dailyRecordByEmpId = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of activeDailyRecords) map.set(r.employeeId, r);
    return map;
  }, [activeDailyRecords]);

  const myTodayRecord = useMemo(
    () => todayRecords.find((r) => r.employeeId === profile.uid),
    [todayRecords, profile.uid]
  );

  const officeCount = useMemo(
    () => roster.filter((e) => e.workGroup === 'office').length,
    [roster]
  );
  const fieldCount = useMemo(
    () => roster.filter((e) => e.workGroup === 'field').length,
    [roster]
  );

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roster.filter((emp) => {
      if (groupFilter !== 'all' && emp.workGroup !== groupFilter) return false;
      if (deptFilter !== 'all' && emp.department !== deptFilter) return false;
      if (q) {
        const hay = `${emp.name} ${emp.department} ${emp.position || ''} ${WORK_GROUP_META[emp.workGroup].label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roster, groupFilter, deptFilter, search]);

  const dailySummary = useMemo(
    () => computeAttendanceSummary(filteredRoster, activeDailyRecords),
    [filteredRoster, activeDailyRecords]
  );

  const periodRecapRows = useMemo(
    () => computePeriodRecap(filteredRoster, rangeRecords),
    [filteredRoster, rangeRecords]
  );

  const accountEmployees = useMemo(
    () => roster.filter((e) => e.source === 'account'),
    [roster]
  );

  const canSelfCheckInToday = !myTodayRecord;
  const canSelfCheckOutToday =
    Boolean(myTodayRecord) &&
    (myTodayRecord?.status === 'present' || myTodayRecord?.status === 'late') &&
    !myTodayRecord?.checkOutAt;

  const handleSelfAttendance = async () => {
    setBusyEmpId(profile.uid);
    try {
      const displayName = profile.displayName || 'Pengguna';
      if (canSelfCheckOutToday && myTodayRecord) {
        await checkOutAttendance({
          employeeId: profile.uid,
          employeeName: displayName,
          department: profile.department,
          workGroup: myWorkGroup,
          dateKey: todayKey,
          recordedByUid: profile.uid,
          recordedByName: displayName,
          existingRecord: myTodayRecord,
          isAdminAction: isAdmin,
        });
        onNotify(`Jam pulang ${displayName} berhasil dicatat.`);
      } else if (canSelfCheckInToday || isAdmin) {
        await markAttendance({
          employeeId: profile.uid,
          employeeName: displayName,
          department: profile.department,
          workGroup: myWorkGroup,
          dateKey: todayKey,
          status: 'present',
          recordedByUid: profile.uid,
          recordedByName: displayName,
          existingRecord: myTodayRecord,
          preserveCheckIn: true,
        });
        onNotify(`Absensi hadir ${displayName} berhasil dicatat.`);
      }
    } catch {
      onNotify('Gagal menyimpan absensi Anda. Silakan coba lagi.');
    } finally {
      setBusyEmpId(null);
    }
  };

  const handleAdminMarkStatus = async (
    emp: SyncedEmployee,
    status: AttendanceStatus,
    note?: string
  ) => {
    if (!isAdmin) return;
    setBusyEmpId(emp.id);
    try {
      await markAttendance({
        employeeId: emp.id,
        employeeName: emp.name,
        department: emp.department,
        workGroup: emp.workGroup,
        dateKey: selectedDate,
        status,
        note,
        recordedByUid: profile.uid,
        recordedByName: profile.displayName,
        existingRecord: dailyRecordByEmpId.get(emp.id),
        preserveCheckIn: true,
      });
      onNotify(`Absensi ${emp.name} tercatat: ${ATTENDANCE_STATUS_META[status].label}.`);
    } catch {
      onNotify(`Gagal memperbarui absensi ${emp.name}.`);
    } finally {
      setBusyEmpId(null);
    }
  };

  const handleCheckOut = async (emp: SyncedEmployee, record: AttendanceRecord) => {
    const isSelf = emp.id === profile.uid;
    if (!isAdmin && !isSelf) return;
    setBusyEmpId(emp.id);
    try {
      await checkOutAttendance({
        employeeId: emp.id,
        employeeName: emp.name,
        department: emp.department,
        workGroup: emp.workGroup,
        dateKey: selectedDate,
        recordedByUid: profile.uid,
        recordedByName: profile.displayName,
        existingRecord: record,
        isAdminAction: isAdmin,
      });
      onNotify(`Jam pulang ${emp.name} berhasil dicatat.`);
    } catch {
      onNotify(`Gagal mencatat jam pulang ${emp.name}.`);
    } finally {
      setBusyEmpId(null);
    }
  };

  const handleSyncRoster = async () => {
    if (!isAdmin) return;
    setSyncing(true);
    try {
      const latestRoster = await onRefreshRoster();
      const byId = new Map(latestRoster.map((e) => [e.id, e]));
      let updatedNames = 0;

      for (const rec of activeDailyRecords) {
        const synced = byId.get(rec.employeeId);
        if (!synced) continue;
        if (
          rec.employeeName !== synced.name ||
          rec.department !== synced.department ||
          rec.workGroup !== synced.workGroup
        ) {
          await markAttendance({
            employeeId: synced.id,
            employeeName: synced.name,
            department: synced.department,
            workGroup: synced.workGroup,
            dateKey: selectedDate,
            status: rec.status,
            note: rec.note,
            recordedByUid: profile.uid,
            recordedByName: profile.displayName,
            existingRecord: rec,
            preserveCheckIn: true,
          });
          updatedNames += 1;
        }
      }

      onNotify(
        updatedNames > 0
          ? `Sinkronisasi selesai: ${updatedNames} data absensi disesuaikan dengan daftar karyawan.`
          : `Sinkronisasi selesai: ${latestRoster.length} nama karyawan sudah terbaru.`
      );
    } catch {
      onNotify('Gagal menyinkronkan daftar karyawan.');
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateRole = async (
    emp: SyncedEmployee,
    workGroup: WorkGroup,
    role: AccessRole
  ) => {
    if (!isAdmin || !emp.linkedUid) return;
    setBusyRoleUid(emp.linkedUid);
    try {
      await setTeamRole({
        uid: emp.linkedUid,
        displayName: emp.name,
        workGroup,
        role,
        updatedByUid: profile.uid,
      });
      onNotify(
        `Akses ${emp.name} diperbarui: ${
          role === 'admin' ? 'Tim Administrasi' : WORK_GROUP_META[workGroup].label
        }.`
      );
    } catch {
      onNotify(`Gagal memperbarui akses ${emp.name}.`);
    } finally {
      setBusyRoleUid(null);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      let blob: Blob;
      let filename: string;
      if (activeTab === 'daily') {
        blob = await exportAttendanceToXlsxBlob(selectedDate, filteredRoster, activeDailyRecords);
        filename = `absensi-harian-${selectedDate}.xlsx`;
      } else if (activeTab === 'weekly') {
        blob = await exportPeriodAttendanceToXlsxBlob(
          weekRange.label,
          'Absensi Mingguan',
          periodRecapRows
        );
        filename = `absensi-mingguan-${weekRange.start}_${weekRange.end}.xlsx`;
      } else {
        blob = await exportPeriodAttendanceToXlsxBlob(
          monthRange.label,
          'Absensi Bulanan',
          periodRecapRows
        );
        filename = `absensi-bulanan-${monthRange.start.slice(0, 7)}.xlsx`;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(`Rekap berhasil diunduh: ${filename}`);
    } catch {
      onNotify('Gagal mengekspor rekap absensi ke Excel.');
    } finally {
      setExporting(false);
    }
  };

  const openAddEmployee = () => {
    if (!isAdmin) return;
    setEditingEmp(null);
    setEmpName('');
    setEmpDept(profile.department);
    setEmpGroup(groupFilter === 'all' ? 'field' : groupFilter);
    setEmpPosition('');
    setShowEmpModal(true);
  };

  const openEditEmployee = (emp: SyncedEmployee) => {
    if (!isAdmin || !emp.manualRecordId) return;
    setEditingEmp(emp);
    setEmpName(emp.name);
    setEmpDept(emp.department);
    setEmpGroup(emp.workGroup);
    setEmpPosition(emp.position || '');
    setShowEmpModal(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !empName.trim()) return;
    setSavingEmp(true);
    try {
      if (editingEmp?.manualRecordId) {
        await updateManualEmployee(editingEmp.manualRecordId, {
          name: empName.trim(),
          department: empDept,
          workGroup: empGroup,
          position: empPosition.trim(),
        });
        onNotify(`Data karyawan ${empName.trim()} berhasil diperbarui.`);
      } else {
        await addManualEmployee({
          name: empName.trim(),
          department: empDept,
          workGroup: empGroup,
          position: empPosition.trim() || undefined,
          createdBy: profile.uid,
        });
        onNotify(
          `${empName.trim()} ditambahkan ke kelompok ${WORK_GROUP_META[empGroup].label}.`
        );
      }
      setShowEmpModal(false);
    } catch {
      onNotify('Gagal menyimpan data karyawan.');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleDeleteEmployee = async () => {
    if (!canDeleteFiles || !deleteTarget?.manualRecordId) return;
    try {
      await deleteManualEmployee(deleteTarget.manualRecordId);
      onNotify(`${deleteTarget.name} dihapus dari daftar karyawan.`);
    } catch {
      onNotify('Gagal menghapus karyawan.');
    } finally {
      setDeleteTarget(null);
    }
  };

  const openNoteModal = (emp: SyncedEmployee, record?: AttendanceRecord) => {
    if (!isAdmin) return;
    setNoteTarget({ emp, record });
    setNoteStatus(record?.status || 'permission');
    setNoteText(record?.note || '');
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !noteTarget) return;
    await handleAdminMarkStatus(noteTarget.emp, noteStatus, noteText.trim());
    setNoteTarget(null);
  };

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Absensi Karyawan
            </h1>
            {isAdmin ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                Tim Administrasi
              </span>
            ) : myWorkGroup === 'field' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                <HardHat className="w-3.5 h-3.5" />
                Pekerja Lapangan
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                <Briefcase className="w-3.5 h-3.5" />
                Pekerja Kantor
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isAdmin
              ? `Kelola absensi harian, mingguan, dan bulanan untuk ${officeCount} pekerja kantor & ${fieldCount} pekerja lapangan.`
              : 'Tekan tombol absen pribadi Anda dan pantau rekap kehadiran harian, mingguan, serta bulanan. Perubahan daftar hanya oleh Tim Administrasi.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab !== 'access' && activeTab !== 'template' && activeTab !== 'individual' && activeTab !== 'emails' && (
            <div className="relative flex items-center">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || todayKey)}
                aria-label="Pilih tanggal referensi absensi"
                className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          {isAdmin && activeTab === 'daily' && (
            <button
              type="button"
              onClick={handleSyncRoster}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              Sinkronkan Nama
            </button>
          )}

          {(activeTab === 'daily' || activeTab === 'weekly' || activeTab === 'monthly') && (
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting || filteredRoster.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Ekspor Excel
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={openAddEmployee}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Tambah Karyawan
            </button>
          )}
        </div>
      </div>

      {/* Dedicated Personal Attendance Button Card (easy for Field & Office workers) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              myWorkGroup === 'field'
                ? 'bg-orange-50 text-orange-600 dark:bg-orange-950/50 dark:text-orange-400'
                : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
            }`}
          >
            {myWorkGroup === 'field' ? (
              <HardHat className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              Tombol Absen Anda · {profile.displayName}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {myTodayRecord ? (
                <>
                  Status hari ini:{' '}
                  <strong className="font-medium text-slate-800 dark:text-slate-200">
                    {ATTENDANCE_STATUS_META[myTodayRecord.status].label}
                  </strong>
                  {' · '}Masuk: {formatClockTime(myTodayRecord.checkInAt)}
                  {myTodayRecord.checkOutAt
                    ? ` · Pulang: ${formatClockTime(myTodayRecord.checkOutAt)}`
                    : ''}
                </>
              ) : (
                `Hari ini (${todayKey}) Anda belum menekan tombol absen masuk.`
              )}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {canSelfCheckInToday ? (
            <button
              type="button"
              disabled={busyEmpId === profile.uid}
              onClick={handleSelfAttendance}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Absen Hadir Sekarang
            </button>
          ) : canSelfCheckOutToday ? (
            <button
              type="button"
              disabled={busyEmpId === profile.uid}
              onClick={handleSelfAttendance}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white disabled:opacity-60 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Absen Pulang Sekarang
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <Lock className="w-3.5 h-3.5" />
              Absensi hari ini terkunci
            </div>
          )}
        </div>
      </div>

      {/* Period Navigation Tabs (Harian / Mingguan / Bulanan / Rekap Individu / Admin tabs) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {(
            [
              { id: 'daily', label: 'Harian' },
              { id: 'weekly', label: 'Mingguan' },
              { id: 'monthly', label: 'Bulanan' },
              { id: 'individual', label: 'Rekap Individu' },
              ...(isAdmin
                ? [
                    { id: 'template', label: 'Template Karyawan' },
                    { id: 'access', label: 'Tim & Akses' },
                    { id: 'emails', label: 'Email Terdaftar' },
                  ]
                : []),
            ] as { id: AdminTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {activeTab === 'daily'
            ? formatReadableDateId(selectedDate)
            : activeTab === 'weekly'
              ? `Minggu: ${weekRange.label}`
              : activeTab === 'monthly'
                ? `Bulan: ${monthRange.label}`
                : activeTab === 'individual'
                  ? 'Rekap kehadiran masing-masing karyawan (terkunci untuk non-admin)'
                  : activeTab === 'template'
                    ? 'Khusus Admin: unduh, impor massal & template posisi karyawan'
                    : activeTab === 'emails'
                      ? 'Khusus Admin: kelola alamat email yang diizinkan mengakses aplikasi'
                      : 'Hanya Tim Administrasi yang dapat mengubah kelompok kerja & hak akses'}
        </p>
      </div>

      {/* Work Group Separator Tabs + Filters */}
      {(activeTab === 'daily' || activeTab === 'weekly' || activeTab === 'monthly') && (
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setGroupFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition cursor-pointer ${
                groupFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              Semua ({roster.length})
            </button>
            <button
              type="button"
              onClick={() => setGroupFilter('office')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition cursor-pointer ${
                groupFilter === 'office'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              Pekerja Kantor ({officeCount})
            </button>
            <button
              type="button"
              onClick={() => setGroupFilter('field')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition cursor-pointer ${
                groupFilter === 'field'
                  ? 'bg-orange-600 text-white border-orange-600'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <HardHat className="w-3.5 h-3.5" />
              Pekerja Lapangan ({fieldCount})
            </button>
          </div>

          <div className="flex flex-1 flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama karyawan, jabatan, atau departemen..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value as 'all' | Department)}
              aria-label="Filter departemen"
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">Semua Departemen</option>
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* DAILY TAB */}
      {activeTab === 'daily' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Ditampilkan</p>
              <p className="text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">{dailySummary.total}</p>
              <p className="text-xs text-slate-400 mt-0.5">{dailySummary.attendanceRate}% tingkat hadir</p>
            </div>
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 p-4">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Hadir</p>
              <p className="text-2xl font-semibold text-emerald-800 dark:text-emerald-200 mt-1 tabular-nums">{dailySummary.present}</p>
              <p className="text-xs text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">Tepat waktu</p>
            </div>
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 p-4">
              <p className="text-xs font-medium text-amber-700 dark:text-amber-300">Terlambat</p>
              <p className="text-2xl font-semibold text-amber-800 dark:text-amber-200 mt-1 tabular-nums">{dailySummary.late}</p>
              <p className="text-xs text-amber-600/80 dark:text-amber-400/80 mt-0.5">Hadir terlambat</p>
            </div>
            <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/30 p-4">
              <p className="text-xs font-medium text-sky-700 dark:text-sky-300">Izin / Sakit</p>
              <p className="text-2xl font-semibold text-sky-800 dark:text-sky-200 mt-1 tabular-nums">
                {dailySummary.permission + dailySummary.sick}
              </p>
              <p className="text-xs text-sky-600/80 dark:text-sky-400/80 mt-0.5">
                {dailySummary.permission} izin · {dailySummary.sick} sakit
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 col-span-2 sm:col-span-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Belum Absen</p>
              <p className="text-2xl font-semibold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">{dailySummary.unmarked}</p>
              <p className="text-xs text-slate-400 mt-0.5">Menunggu konfirmasi</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {loadingRecords ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Memuat data absensi tanggal {selectedDate}...
              </div>
            ) : filteredRoster.length === 0 ? (
              <div className="p-10 text-center">
                <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Tidak ada karyawan pada filter ini
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRoster.map((emp) => {
                  const rec = dailyRecordByEmpId.get(emp.id);
                  const isBusy = busyEmpId === emp.id;
                  const isMe = emp.id === profile.uid;
                  const isToday = selectedDate === todayKey;
                  const canCheckOut =
                    Boolean(rec) &&
                    (rec?.status === 'present' || rec?.status === 'late') &&
                    !rec?.checkOutAt;
                  const canEditManual = isAdmin && Boolean(emp.manualRecordId) && emp.source === 'manual';

                  return (
                    <div
                      key={emp.id}
                      className="p-4 flex flex-col xl:flex-row xl:items-center gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0 xl:w-[270px] shrink-0">
                        {emp.photoURL ? (
                          <img
                            src={emp.photoURL}
                            alt={emp.name}
                            className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div
                            className="w-10 h-10 rounded-full flex items-center justify-center text-xs font-semibold text-white shrink-0"
                            style={{ backgroundColor: emp.color }}
                          >
                            {emp.initials}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                setIndividualEmpId(emp.id);
                                setActiveTab('individual');
                              }}
                              title={`Lihat rekap individu ${emp.name}`}
                              className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate text-left cursor-pointer"
                            >
                              {emp.name}
                            </button>
                            {isMe && (
                              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                                Anda
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span
                              className={`text-[11px] font-medium px-1.5 py-0.5 rounded border ${WORK_GROUP_META[emp.workGroup].badgeClass}`}
                            >
                              {WORK_GROUP_META[emp.workGroup].shortLabel}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {emp.department}
                              {emp.position ? ` · ${emp.position}` : ''}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 xl:flex-1">
                        {rec ? (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border ${ATTENDANCE_STATUS_META[rec.status].badgeClass}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${ATTENDANCE_STATUS_META[rec.status].dotClass}`}
                            />
                            {ATTENDANCE_STATUS_META[rec.status].label}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            Belum Absen
                          </span>
                        )}

                        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            Masuk: <strong className="font-medium">{formatClockTime(rec?.checkInAt)}</strong>
                          </span>
                          <span>
                            Pulang: <strong className="font-medium">{formatClockTime(rec?.checkOutAt)}</strong>
                          </span>
                          {rec?.checkInAt && rec?.checkOutAt && (
                            <span className="text-slate-400">
                              ({formatShiftDuration(rec.checkInAt, rec.checkOutAt)})
                            </span>
                          )}
                        </div>

                        {rec?.note && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 italic truncate max-w-xs">
                            &ldquo;{rec.note}&rdquo;
                          </p>
                        )}
                      </div>

                      {/* Actions strictly gated by RBAC */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {isAdmin ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAdminMarkStatus(emp, 'present')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                                rec?.status === 'present'
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Absen Hadir
                            </button>

                            {canCheckOut && rec && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleCheckOut(emp, rec)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 transition cursor-pointer disabled:opacity-50"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                Pulang
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAdminMarkStatus(emp, 'late')}
                              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                                rec?.status === 'late'
                                  ? 'bg-amber-500 text-white border-amber-500'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-amber-50 hover:text-amber-700'
                              }`}
                            >
                              Telat
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAdminMarkStatus(emp, 'permission')}
                              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                                rec?.status === 'permission'
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-sky-50 hover:text-sky-700'
                              }`}
                            >
                              Izin
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAdminMarkStatus(emp, 'sick')}
                              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                                rec?.status === 'sick'
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700'
                              }`}
                            >
                              Sakit
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openNoteModal(emp, rec)}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                            >
                              Catatan
                            </button>

                            {canEditManual && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditEmployee(emp)}
                                  title="Ubah data karyawan"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {canDeleteFiles && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(emp)}
                                    title="Hapus dari daftar"
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </>
                        ) : isMe && isToday && !rec ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={handleSelfAttendance}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Absen Hadir
                          </button>
                        ) : isMe && isToday && canCheckOut && rec ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCheckOut(emp, rec)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 transition cursor-pointer disabled:opacity-50"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            Absen Pulang
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                            <Lock className="w-3 h-3" />
                            Hanya Admin
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* WEEKLY & MONTHLY RECAP TABS */}
      {(activeTab === 'weekly' || activeTab === 'monthly') && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {loadingRecords ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Memuat rekap absensi {activeTab === 'weekly' ? 'mingguan' : 'bulanan'}...
            </div>
          ) : periodRecapRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Tidak ada data karyawan pada filter ini.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900">
                <tr>
                  <th className="px-4 py-3 font-medium">Nama Karyawan</th>
                  <th className="px-3 py-3 font-medium">Kelompok</th>
                  <th className="px-3 py-3 font-medium hidden md:table-cell">Departemen</th>
                  <th className="px-3 py-3 font-medium text-center text-emerald-700 dark:text-emerald-400">Hadir</th>
                  <th className="px-3 py-3 font-medium text-center text-amber-700 dark:text-amber-400">Telat</th>
                  <th className="px-3 py-3 font-medium text-center text-sky-700 dark:text-sky-400">Izin</th>
                  <th className="px-3 py-3 font-medium text-center text-rose-700 dark:text-rose-400">Sakit</th>
                  <th className="px-3 py-3 font-medium text-center">Total Jam</th>
                  <th className="px-4 py-3 font-medium text-right">Kehadiran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {periodRecapRows.map((row) => (
                  <tr key={row.employee.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-semibold text-white shrink-0"
                          style={{ backgroundColor: row.employee.color }}
                        >
                          {row.employee.initials}
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              setIndividualEmpId(row.employee.id);
                              setActiveTab('individual');
                            }}
                            title={`Lihat rekap individu ${row.employee.name}`}
                            className="font-medium text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 truncate text-left cursor-pointer"
                          >
                            {row.employee.name}
                          </button>
                          {row.employee.position && (
                            <p className="text-[11px] text-slate-400 truncate">
                              {row.employee.position}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded border whitespace-nowrap ${WORK_GROUP_META[row.employee.workGroup].badgeClass}`}
                      >
                        {WORK_GROUP_META[row.employee.workGroup].shortLabel}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400 hidden md:table-cell">
                      {row.employee.department}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {row.present}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                      {row.late}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                      {row.permission}
                    </td>
                    <td className="px-3 py-3 text-center font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                      {row.sick}
                    </td>
                    <td className="px-3 py-3 text-center text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      {formatTotalMinutes(row.totalMinutes)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                      {row.totalMarked > 0 ? `${row.ratePercent}%` : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* INDIVIDUAL RECAP TAB (READ-ONLY FOR NON-ADMIN) */}
      {activeTab === 'individual' && (
        <IndividualAttendanceRecap
          profile={profile}
          isAdmin={isAdmin}
          canDeleteFiles={canDeleteFiles}
          roster={roster}
          selectedEmployeeId={individualEmpId}
          onSelectEmployee={setIndividualEmpId}
          onNotify={onNotify}
        />
      )}

      {/* ADMIN-ONLY EMPLOYEE TEMPLATE TAB */}
      {isAdmin && activeTab === 'template' && (
        <EmployeeTemplatePanel
          isAdmin={isAdmin}
          adminUid={profile.uid}
          roster={roster}
          onNotify={onNotify}
        />
      )}

      {/* ADMIN-ONLY ALLOWED EMAILS TAB */}
      {isAdmin && activeTab === 'emails' && (
        <AllowedEmailsPanel
          profile={profile}
          isAdmin={isAdmin}
          canDeleteFiles={canDeleteFiles}
          onNotify={onNotify}
        />
      )}

      {/* ADMIN-ONLY TEAM & ACCESS TAB */}
      {isAdmin && activeTab === 'access' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Pemisahan Pekerja Kantor, Pekerja Lapangan &amp; Tim Administrasi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Akun yang ditetapkan sebagai <strong>Pekerja Lapangan</strong> hanya dapat membuka tombol absen pribadi serta melihat rekap harian, mingguan, dan bulanan tanpa akses ubah data.
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {accountEmployees.map((emp) => {
              const isSelfOwner =
                emp.linkedUid === profile.uid &&
                userEmail?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
              const isBusy = busyRoleUid === emp.linkedUid;
              const currentSelection =
                emp.role === 'admin' ? 'admin' : emp.workGroup;

              return (
                <div
                  key={emp.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold text-white shrink-0"
                      style={{ backgroundColor: emp.color }}
                    >
                      {emp.initials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {emp.name}
                        {isSelfOwner && (
                          <span className="ml-2 text-[11px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            Admin Utama
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {emp.department} · Akun Tim
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy || isSelfOwner}
                      onClick={() => handleUpdateRole(emp, 'office', 'member')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                        currentSelection === 'office'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-indigo-50'
                      }`}
                    >
                      <Briefcase className="w-3.5 h-3.5" />
                      Pekerja Kantor
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || isSelfOwner}
                      onClick={() => handleUpdateRole(emp, 'field', 'member')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                        currentSelection === 'field'
                          ? 'bg-orange-600 text-white border-orange-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-orange-50'
                      }`}
                    >
                      <HardHat className="w-3.5 h-3.5" />
                      Pekerja Lapangan
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || isSelfOwner}
                      onClick={() => handleUpdateRole(emp, 'office', 'admin')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                        currentSelection === 'admin' || isSelfOwner
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-blue-50'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Tim Administrasi
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add/Edit Manual Employee Modal (Admin only) */}
      {isAdmin && showEmpModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingEmp ? 'Ubah Data Karyawan' : 'Tambah Karyawan ke Daftar'}
              </h2>
              <button
                type="button"
                onClick={() => setShowEmpModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEmployee} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Lengkap Karyawan
                </label>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.displayName}
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kelompok Kerja
                  </label>
                  <select
                    value={empGroup}
                    onChange={(e) => setEmpGroup(e.target.value as WorkGroup)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="office">Pekerja Kantor</option>
                    <option value="field">Pekerja Lapangan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Departemen
                  </label>
                  <select
                    value={empDept}
                    onChange={(e) => setEmpDept(e.target.value as Department)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Jabatan (opsional)
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.position}
                  value={empPosition}
                  onChange={(e) => setEmpPosition(e.target.value)}
                  placeholder="Contoh: Teknisi Lapangan"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEmpModal(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEmp || !empName.trim()}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {savingEmp ? 'Menyimpan...' : editingEmp ? 'Simpan' : 'Tambahkan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Attendance Note Modal (Admin only) */}
      {isAdmin && noteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Catatan Absensi · {noteTarget.emp.name}
              </h2>
              <button
                type="button"
                onClick={() => setNoteTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveNote} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Status
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {STATUS_OPTIONS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setNoteStatus(st)}
                      className={`py-1.5 px-2 text-xs font-medium rounded-lg border transition cursor-pointer ${
                        noteStatus === st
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
                  Keterangan / Catatan
                </label>
                <textarea
                  rows={3}
                  maxLength={LIMITS.attendanceNote}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Contoh: Dinas luar kota, surat dokter, atau koreksi jam masuk..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNoteTarget(null)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
                >
                  Simpan Absensi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={canDeleteFiles && Boolean(deleteTarget)}
        title="Hapus Karyawan dari Daftar?"
        description={`Karyawan "${deleteTarget?.name || ''}" akan dihapus dari daftar. Riwayat absensi sebelumnya tetap tersimpan.`}
        confirmLabel="Hapus"
        danger
        onConfirm={handleDeleteEmployee}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
