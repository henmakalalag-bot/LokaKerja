import type {
  AccessRole,
  AttendanceRecord,
  AttendanceStatus,
  EmployeeRecord,
  SyncedEmployee,
  TeamMember,
  TeamRoleRecord,
  WorkGroup,
} from '../types/workspace';
import { getInitials, pickColorFromUid } from './validation';

export const BOOTSTRAP_ADMIN_EMAIL = 'henmakalalag@gmail.com';

export interface AttendanceStatusMeta {
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
}

export const ATTENDANCE_STATUS_META: Record<AttendanceStatus, AttendanceStatusMeta> = {
  present: {
    label: 'Hadir',
    shortLabel: 'Hadir',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    dotClass: 'bg-emerald-500',
  },
  late: {
    label: 'Terlambat',
    shortLabel: 'Telat',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    dotClass: 'bg-amber-500',
  },
  permission: {
    label: 'Izin',
    shortLabel: 'Izin',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
    dotClass: 'bg-sky-500',
  },
  sick: {
    label: 'Sakit',
    shortLabel: 'Sakit',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    dotClass: 'bg-rose-500',
  },
};

export const WORK_GROUP_META: Record<
  WorkGroup,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  office: {
    label: 'Pekerja Kantor',
    shortLabel: 'Kantor',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
  },
  field: {
    label: 'Pekerja Lapangan',
    shortLabel: 'Lapangan',
    badgeClass:
      'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800',
  },
};

export function isPermanentAdmin(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL);
}

export function isUserAttendanceAdmin(
  email: string | null | undefined,
  teamRoles: TeamRoleRecord[],
  uid: string
): boolean {
  if (isPermanentAdmin(email)) return true;
  return teamRoles.some((r) => r.uid === uid && r.role === 'admin');
}

export function getUserWorkGroup(teamRoles: TeamRoleRecord[], uid: string): WorkGroup {
  return teamRoles.find((r) => r.uid === uid)?.workGroup || 'office';
}

export function getTodayDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDate(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function getWeekRange(dateKey: string): {
  start: string;
  end: string;
  label: string;
  days: string[];
} {
  const base = parseLocalDate(dateKey);
  const dow = base.getDay(); // 0=Sun..6=Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(base);
  monday.setDate(base.getDate() + diffToMonday);

  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    days.push(getTodayDateKey(cur));
  }
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const startLabel = monday.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  const endLabel = sunday.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return {
    start: days[0],
    end: days[6],
    label: `${startLabel} – ${endLabel}`,
    days,
  };
}

export function getMonthRange(dateKey: string): {
  start: string;
  end: string;
  label: string;
  totalDays: number;
} {
  const base = parseLocalDate(dateKey);
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const last = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  const label = first.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  return {
    start: getTodayDateKey(first),
    end: getTodayDateKey(last),
    label,
    totalDays: last.getDate(),
  };
}

export function buildAttendanceDocId(employeeId: string, dateKey: string): string {
  return `${employeeId}_${dateKey}`;
}

export function normalizeEmployeeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Merges live team accounts (users_public), admin-managed team roles (office/field/admin),
 * and manual employee roster entries.
 */
export function mergeEmployeeRoster(
  teamMembers: TeamMember[],
  manualEmployees: EmployeeRecord[],
  teamRoles: TeamRoleRecord[] = []
): SyncedEmployee[] {
  const roleByUid = new Map<string, TeamRoleRecord>();
  for (const roleRec of teamRoles) {
    roleByUid.set(roleRec.uid, roleRec);
  }

  const byNormalizedName = new Map<string, SyncedEmployee>();
  const byId = new Map<string, SyncedEmployee>();

  for (const member of teamMembers) {
    const cleanName = member.displayName.trim();
    if (!cleanName) continue;
    const roleMeta = roleByUid.get(member.uid);
    const workGroup: WorkGroup = roleMeta?.workGroup || 'office';
    const role: AccessRole = roleMeta?.role || 'member';
    const synced: SyncedEmployee = {
      id: member.uid,
      name: cleanName,
      department: member.department,
      workGroup,
      role,
      initials: member.initials || getInitials(cleanName),
      color: member.color || pickColorFromUid(member.uid),
      photoURL: member.photoURL || undefined,
      source: 'account',
      linkedUid: member.uid,
    };
    byId.set(synced.id, synced);
    byNormalizedName.set(normalizeEmployeeName(cleanName), synced);
  }

  for (const emp of manualEmployees) {
    if (!emp.active) continue;
    const cleanName = emp.name.trim();
    if (!cleanName) continue;
    const norm = normalizeEmployeeName(cleanName);
    const existingAccount = byNormalizedName.get(norm);
    if (existingAccount && existingAccount.source === 'account') {
      if (!existingAccount.position && emp.position) {
        existingAccount.position = emp.position;
      }
      if (!existingAccount.manualRecordId) {
        existingAccount.manualRecordId = emp.id;
      }
      continue;
    }
    if (byId.has(emp.id)) continue;

    const synced: SyncedEmployee = {
      id: emp.id,
      name: cleanName,
      department: emp.department,
      workGroup: emp.workGroup || 'office',
      role: 'member',
      position: emp.position || undefined,
      initials: emp.initials || getInitials(cleanName),
      color: emp.color || pickColorFromUid(emp.id),
      source: 'manual',
      manualRecordId: emp.id,
      createdBy: emp.createdBy,
    };
    byId.set(synced.id, synced);
    byNormalizedName.set(norm, synced);
  }

  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export interface AttendanceSummary {
  total: number;
  present: number;
  late: number;
  permission: number;
  sick: number;
  unmarked: number;
  attendanceRate: number;
}

export function computeAttendanceSummary(
  roster: SyncedEmployee[],
  records: AttendanceRecord[]
): AttendanceSummary {
  const byEmployeeId = new Map<string, AttendanceRecord>();
  for (const rec of records) {
    byEmployeeId.set(rec.employeeId, rec);
  }

  let present = 0;
  let late = 0;
  let permission = 0;
  let sick = 0;
  let unmarked = 0;

  for (const emp of roster) {
    const rec = byEmployeeId.get(emp.id);
    if (!rec) {
      unmarked += 1;
      continue;
    }
    if (rec.status === 'present') present += 1;
    else if (rec.status === 'late') late += 1;
    else if (rec.status === 'permission') permission += 1;
    else if (rec.status === 'sick') sick += 1;
    else unmarked += 1;
  }

  const total = roster.length;
  const attendanceRate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;

  return { total, present, late, permission, sick, unmarked, attendanceRate };
}

export interface PeriodRecapRow {
  employee: SyncedEmployee;
  present: number;
  late: number;
  permission: number;
  sick: number;
  totalMarked: number;
  totalMinutes: number;
  ratePercent: number;
}

export function computePeriodRecap(
  roster: SyncedEmployee[],
  records: AttendanceRecord[]
): PeriodRecapRow[] {
  const byEmp = new Map<string, AttendanceRecord[]>();
  for (const rec of records) {
    const list = byEmp.get(rec.employeeId) || [];
    list.push(rec);
    byEmp.set(rec.employeeId, list);
  }

  return roster.map((employee) => {
    const list = byEmp.get(employee.id) || [];
    let present = 0;
    let late = 0;
    let permission = 0;
    let sick = 0;
    let totalMinutes = 0;

    for (const rec of list) {
      if (rec.status === 'present') present += 1;
      else if (rec.status === 'late') late += 1;
      else if (rec.status === 'permission') permission += 1;
      else if (rec.status === 'sick') sick += 1;
      if (rec.checkInAt && rec.checkOutAt && rec.checkOutAt > rec.checkInAt) {
        totalMinutes += Math.round((rec.checkOutAt - rec.checkInAt) / 60000);
      }
    }

    const totalMarked = present + late + permission + sick;
    const ratePercent = totalMarked > 0 ? Math.round(((present + late) / totalMarked) * 100) : 0;

    return {
      employee,
      present,
      late,
      permission,
      sick,
      totalMarked,
      totalMinutes,
      ratePercent,
    };
  });
}

export function formatTotalMinutes(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return '-';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}j`;
  return `${hours}j ${minutes}m`;
}

export function formatClockTime(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '-';
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatShiftDuration(checkInAt?: number, checkOutAt?: number): string {
  if (!checkInAt || !checkOutAt || checkOutAt <= checkInAt) return '-';
  const totalMinutes = Math.round((checkOutAt - checkInAt) / 60000);
  if (totalMinutes < 1) return '<1m';
  return formatTotalMinutes(totalMinutes);
}

export function formatReadableDateId(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function buildAttendanceExportRows(
  roster: SyncedEmployee[],
  records: AttendanceRecord[],
  dateKey: string
): Array<Record<string, string>> {
  const byEmployeeId = new Map<string, AttendanceRecord>();
  for (const rec of records) {
    byEmployeeId.set(rec.employeeId, rec);
  }

  return roster.map((emp, index) => {
    const rec = byEmployeeId.get(emp.id);
    return {
      No: String(index + 1),
      Tanggal: dateKey,
      'Nama Karyawan': emp.name,
      Kelompok: WORK_GROUP_META[emp.workGroup].label,
      Departemen: emp.department,
      Jabatan: emp.position || '-',
      Sumber: emp.source === 'account' ? 'Akun Tim' : 'Daftar Manual',
      Status: rec ? ATTENDANCE_STATUS_META[rec.status].label : 'Belum Absen',
      'Jam Masuk': formatClockTime(rec?.checkInAt),
      'Jam Pulang': formatClockTime(rec?.checkOutAt),
      Durasi: formatShiftDuration(rec?.checkInAt, rec?.checkOutAt),
      Catatan: rec?.note || '-',
      'Dicatat Oleh': rec?.recordedByName || '-',
    };
  });
}

export function buildPeriodExportRows(
  rows: PeriodRecapRow[],
  periodLabel: string
): Array<Record<string, string>> {
  return rows.map((row, index) => ({
    No: String(index + 1),
    Periode: periodLabel,
    'Nama Karyawan': row.employee.name,
    Kelompok: WORK_GROUP_META[row.employee.workGroup].label,
    Departemen: row.employee.department,
    Jabatan: row.employee.position || '-',
    Hadir: String(row.present),
    Terlambat: String(row.late),
    Izin: String(row.permission),
    Sakit: String(row.sick),
    'Total Hari Tercatat': String(row.totalMarked),
    'Total Jam Kerja': formatTotalMinutes(row.totalMinutes),
    'Tingkat Hadir': `${row.ratePercent}%`,
  }));
}

export async function exportAttendanceToXlsxBlob(
  dateKey: string,
  roster: SyncedEmployee[],
  records: AttendanceRecord[]
): Promise<Blob> {
  const XLSX = await import('xlsx');
  const rows = buildAttendanceExportRows(roster, records, dateKey);
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 26 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 15 },
    { wch: 14 },
    { wch: 11 },
    { wch: 11 },
    { wch: 10 },
    { wch: 28 },
    { wch: 20 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Absensi Harian');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function exportPeriodAttendanceToXlsxBlob(
  periodLabel: string,
  sheetName: string,
  rows: PeriodRecapRow[]
): Promise<Blob> {
  const XLSX = await import('xlsx');
  const exportRows = buildPeriodExportRows(rows, periodLabel);
  const ws = XLSX.utils.json_to_sheet(exportRows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 26 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 8 },
    { wch: 10 },
    { wch: 8 },
    { wch: 8 },
    { wch: 16 },
    { wch: 15 },
    { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export interface IndividualRecapDayRow {
  date: string;
  dayLabel: string;
  record?: AttendanceRecord;
  statusLabel: string;
  checkInText: string;
  checkOutText: string;
  durationText: string;
  noteText: string;
  recordedByText: string;
}

export interface IndividualAttendanceRecapData {
  employee: SyncedEmployee;
  monthKey: string;
  present: number;
  late: number;
  permission: number;
  sick: number;
  totalMarked: number;
  totalMinutes: number;
  ratePercent: number;
  rows: IndividualRecapDayRow[];
}

export function buildEmployeeIndividualRecap(
  employee: SyncedEmployee,
  records: AttendanceRecord[],
  monthKey: string,
  includeAllMonthDays = false
): IndividualAttendanceRecapData {
  const empRecords = records.filter((r) => r.employeeId === employee.id);
  const byDate = new Map<string, AttendanceRecord>();
  let present = 0;
  let late = 0;
  let permission = 0;
  let sick = 0;
  let totalMinutes = 0;

  for (const rec of empRecords) {
    byDate.set(rec.date, rec);
    if (rec.status === 'present') present += 1;
    else if (rec.status === 'late') late += 1;
    else if (rec.status === 'permission') permission += 1;
    else if (rec.status === 'sick') sick += 1;
    if (rec.checkInAt && rec.checkOutAt && rec.checkOutAt > rec.checkInAt) {
      totalMinutes += Math.round((rec.checkOutAt - rec.checkInAt) / 60000);
    }
  }

  let dateKeys: string[];
  if (includeAllMonthDays) {
    const [y, m] = monthKey.split('-').map(Number);
    const daysInMonth = new Date(y || 2026, m || 1, 0).getDate();
    dateKeys = Array.from({ length: daysInMonth }, (_, idx) => {
      const dd = String(idx + 1).padStart(2, '0');
      return `${monthKey}-${dd}`;
    });
  } else {
    dateKeys = Array.from(byDate.keys()).sort((a, b) => b.localeCompare(a));
  }

  const rows: IndividualRecapDayRow[] = dateKeys.map((date) => {
    const rec = byDate.get(date);
    const dayDate = parseLocalDate(date);
    const dayLabel = dayDate.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    });
    return {
      date,
      dayLabel,
      record: rec,
      statusLabel: rec ? ATTENDANCE_STATUS_META[rec.status].label : 'Belum Tercatat',
      checkInText: formatClockTime(rec?.checkInAt),
      checkOutText: formatClockTime(rec?.checkOutAt),
      durationText: formatShiftDuration(rec?.checkInAt, rec?.checkOutAt),
      noteText: rec?.note || '-',
      recordedByText: rec?.recordedByName || '-',
    };
  });

  const totalMarked = present + late + permission + sick;
  const ratePercent = totalMarked > 0 ? Math.round(((present + late) / totalMarked) * 100) : 0;

  return {
    employee,
    monthKey,
    present,
    late,
    permission,
    sick,
    totalMarked,
    totalMinutes,
    ratePercent,
    rows,
  };
}

export async function exportIndividualAttendanceToXlsxBlob(
  recap: IndividualAttendanceRecapData,
  monthLabel: string
): Promise<Blob> {
  const XLSX = await import('xlsx');
  const summaryRows = [
    { Keterangan: 'Nama Karyawan', Nilai: recap.employee.name },
    { Keterangan: 'Kelompok Kerja', Nilai: WORK_GROUP_META[recap.employee.workGroup].label },
    { Keterangan: 'Departemen', Nilai: recap.employee.department },
    { Keterangan: 'Jabatan', Nilai: recap.employee.position || '-' },
    { Keterangan: 'Periode Bulan', Nilai: monthLabel },
    { Keterangan: 'Hadir', Nilai: String(recap.present) },
    { Keterangan: 'Terlambat', Nilai: String(recap.late) },
    { Keterangan: 'Izin', Nilai: String(recap.permission) },
    { Keterangan: 'Sakit', Nilai: String(recap.sick) },
    { Keterangan: 'Total Hari Tercatat', Nilai: String(recap.totalMarked) },
    { Keterangan: 'Total Jam Kerja', Nilai: formatTotalMinutes(recap.totalMinutes) },
    { Keterangan: 'Tingkat Kehadiran', Nilai: `${recap.ratePercent}%` },
  ];

  const detailRows = recap.rows.map((row, idx) => ({
    No: String(idx + 1),
    Tanggal: row.date,
    Hari: row.dayLabel,
    Status: row.statusLabel,
    'Jam Masuk': row.checkInText,
    'Jam Pulang': row.checkOutText,
    Durasi: row.durationText,
    Catatan: row.noteText,
    'Dicatat Oleh': row.recordedByText,
  }));

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 22 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  wsDetail['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 18 },
    { wch: 15 },
    { wch: 11 },
    { wch: 11 },
    { wch: 10 },
    { wch: 28 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Rincian Harian');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
