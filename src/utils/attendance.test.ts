import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  buildAttendanceDocId,
  buildAttendanceExportRows,
  buildEmployeeIndividualRecap,
  buildPeriodExportRows,
  computeAttendanceSummary,
  computePeriodRecap,
  formatClockTime,
  formatShiftDuration,
  getMonthRange,
  getTodayDateKey,
  getUserWorkGroup,
  getWeekRange,
  isPermanentAdmin,
  isUserAttendanceAdmin,
  mergeEmployeeRoster,
} from './attendance';
import type {
  AttendanceRecord,
  EmployeeRecord,
  TeamMember,
  TeamRoleRecord,
} from '../types/workspace';

test('getTodayDateKey formats local date as YYYY-MM-DD', () => {
  const d = new Date(2026, 11, 5, 23, 55, 0);
  assert.equal(getTodayDateKey(d), '2026-12-05');
});

test('buildAttendanceDocId builds deterministic employeeId_date key', () => {
  assert.equal(buildAttendanceDocId('usr_123', '2026-12-27'), 'usr_123_2026-12-27');
});

test('getWeekRange returns Monday through Sunday around the given date', () => {
  // 2026-12-27 is a Sunday
  const week = getWeekRange('2026-12-27');
  assert.equal(week.start, '2026-12-21');
  assert.equal(week.end, '2026-12-27');
  assert.equal(week.days.length, 7);
});

test('getMonthRange returns first through last day of the month', () => {
  const month = getMonthRange('2026-12-15');
  assert.equal(month.start, '2026-12-01');
  assert.equal(month.end, '2026-12-31');
  assert.equal(month.totalDays, 31);
});

test('isUserAttendanceAdmin and getUserWorkGroup enforce bootstrap and assigned roles', () => {
  const roles: TeamRoleRecord[] = [
    { uid: 'u_hr', displayName: 'HR Admin', workGroup: 'office', role: 'admin', updatedByUid: 'u_owner' },
    { uid: 'u_field', displayName: 'Teknisi', workGroup: 'field', role: 'member', updatedByUid: 'u_owner' },
  ];
  assert.equal(isPermanentAdmin(BOOTSTRAP_ADMIN_EMAIL), true);
  assert.equal(isPermanentAdmin('HENMAKALALAG@GMAIL.COM'), true);
  assert.equal(isPermanentAdmin('hr@company.com'), false);
  assert.equal(isUserAttendanceAdmin(BOOTSTRAP_ADMIN_EMAIL, roles, 'u_owner'), true);
  assert.equal(isUserAttendanceAdmin('hr@company.com', roles, 'u_hr'), true);
  assert.equal(isUserAttendanceAdmin('field@company.com', roles, 'u_field'), false);
  assert.equal(getUserWorkGroup(roles, 'u_field'), 'field');
  assert.equal(getUserWorkGroup(roles, 'u_hr'), 'office');
  assert.equal(getUserWorkGroup(roles, 'u_unknown'), 'office');
});

test('mergeEmployeeRoster applies teamRoles workGroup and deduplicates manual entries', () => {
  const accounts: TeamMember[] = [
    {
      uid: 'uid_budi',
      displayName: 'Budi Santoso',
      department: 'Rekayasa',
      initials: 'BS',
      color: '#2563EB',
    },
    {
      uid: 'uid_siti',
      displayName: 'Siti Rahma',
      department: 'Produk',
      initials: 'SR',
      color: '#16A34A',
    },
  ];
  const manuals: EmployeeRecord[] = [
    {
      id: 'emp_1',
      name: '  budi   santoso ',
      department: 'Operasional',
      workGroup: 'field',
      position: 'Lead Engineer',
      initials: 'BS',
      color: '#D97706',
      active: true,
      createdBy: 'uid_budi',
    },
    {
      id: 'emp_2',
      name: 'Andi Wijaya',
      department: 'Operasional',
      workGroup: 'field',
      position: 'Teknisi Lapangan',
      initials: 'AW',
      color: '#0891B2',
      active: true,
      createdBy: 'uid_budi',
    },
  ];
  const roles: TeamRoleRecord[] = [
    {
      uid: 'uid_budi',
      displayName: 'Budi Santoso',
      workGroup: 'field',
      role: 'member',
      updatedByUid: 'uid_admin',
    },
  ];

  const merged = mergeEmployeeRoster(accounts, manuals, roles);
  assert.equal(merged.length, 3);
  const budi = merged.find((m) => m.id === 'uid_budi');
  assert.ok(budi);
  assert.equal(budi.workGroup, 'field');
  assert.equal(budi.department, 'Rekayasa');
  assert.equal(budi.position, 'Lead Engineer');

  const siti = merged.find((m) => m.id === 'uid_siti');
  assert.ok(siti);
  assert.equal(siti.workGroup, 'office');

  const andi = merged.find((m) => m.id === 'emp_2');
  assert.ok(andi);
  assert.equal(andi.workGroup, 'field');
});

test('computeAttendanceSummary computes accurate counts and rate', () => {
  const roster = mergeEmployeeRoster(
    [
      { uid: 'u1', displayName: 'A', department: 'Produk', initials: 'A', color: '#2563EB' },
      { uid: 'u2', displayName: 'B', department: 'Produk', initials: 'B', color: '#2563EB' },
      { uid: 'u3', displayName: 'C', department: 'Produk', initials: 'C', color: '#2563EB' },
      { uid: 'u4', displayName: 'D', department: 'Produk', initials: 'D', color: '#2563EB' },
      { uid: 'u5', displayName: 'E', department: 'Produk', initials: 'E', color: '#2563EB' },
    ],
    []
  );
  const records: AttendanceRecord[] = [
    { id: 'u1_2026-12-27', employeeId: 'u1', employeeName: 'A', department: 'Produk', workGroup: 'office', date: '2026-12-27', status: 'present', recordedByUid: 'u1', recordedByName: 'A' },
    { id: 'u2_2026-12-27', employeeId: 'u2', employeeName: 'B', department: 'Produk', workGroup: 'office', date: '2026-12-27', status: 'late', recordedByUid: 'u1', recordedByName: 'A' },
    { id: 'u3_2026-12-27', employeeId: 'u3', employeeName: 'C', department: 'Produk', workGroup: 'field', date: '2026-12-27', status: 'permission', recordedByUid: 'u1', recordedByName: 'A' },
    { id: 'u4_2026-12-27', employeeId: 'u4', employeeName: 'D', department: 'Produk', workGroup: 'field', date: '2026-12-27', status: 'sick', recordedByUid: 'u1', recordedByName: 'A' },
  ];

  const summary = computeAttendanceSummary(roster, records);
  assert.deepEqual(summary, {
    total: 5,
    present: 1,
    late: 1,
    permission: 1,
    sick: 1,
    unmarked: 1,
    attendanceRate: 40,
  });
});

test('computePeriodRecap aggregates multi-day attendance and total shift hours', () => {
  const roster = mergeEmployeeRoster(
    [{ uid: 'u1', displayName: 'Raka', department: 'Operasional', initials: 'RK', color: '#2563EB' }],
    []
  );
  const d1In = new Date(2026, 11, 21, 8, 0, 0).getTime();
  const d1Out = new Date(2026, 11, 21, 16, 0, 0).getTime();
  const d2In = new Date(2026, 11, 22, 8, 30, 0).getTime();
  const d2Out = new Date(2026, 11, 22, 17, 0, 0).getTime();
  const records: AttendanceRecord[] = [
    { id: 'u1_2026-12-21', employeeId: 'u1', employeeName: 'Raka', department: 'Operasional', workGroup: 'field', date: '2026-12-21', status: 'present', checkInAt: d1In, checkOutAt: d1Out, recordedByUid: 'u1', recordedByName: 'Raka' },
    { id: 'u1_2026-12-22', employeeId: 'u1', employeeName: 'Raka', department: 'Operasional', workGroup: 'field', date: '2026-12-22', status: 'late', checkInAt: d2In, checkOutAt: d2Out, recordedByUid: 'u1', recordedByName: 'Raka' },
    { id: 'u1_2026-12-23', employeeId: 'u1', employeeName: 'Raka', department: 'Operasional', workGroup: 'field', date: '2026-12-23', status: 'permission', recordedByUid: 'admin', recordedByName: 'Admin' },
  ];

  const recap = computePeriodRecap(roster, records);
  assert.equal(recap.length, 1);
  assert.equal(recap[0].present, 1);
  assert.equal(recap[0].late, 1);
  assert.equal(recap[0].permission, 1);
  assert.equal(recap[0].totalMarked, 3);
  assert.equal(recap[0].totalMinutes, 990);
  assert.equal(recap[0].ratePercent, 67);

  const exportRows = buildPeriodExportRows(recap, '21 Des – 27 Des 2026');
  assert.equal(exportRows[0]['Total Jam Kerja'], '16j 30m');
});

test('formatClockTime, formatShiftDuration, and export rows work cleanly', () => {
  const start = new Date(2026, 11, 27, 8, 5, 0).getTime();
  const end = new Date(2026, 11, 27, 16, 20, 0).getTime();
  assert.equal(formatClockTime(start), '08:05');
  assert.equal(formatShiftDuration(start, end), '8j 15m');

  const roster = mergeEmployeeRoster(
    [{ uid: 'u1', displayName: 'Dewi', department: 'Keuangan', initials: 'DE', color: '#16A34A' }],
    []
  );
  const rows = buildAttendanceExportRows(roster, [], '2026-12-27');
  assert.equal(rows[0].Kelompok, 'Pekerja Kantor');
  assert.equal(rows[0].Status, 'Belum Absen');
});

test('buildEmployeeIndividualRecap isolates employee records and supports full month view', () => {
  const roster = mergeEmployeeRoster(
    [
      { uid: 'u1', displayName: 'Raka', department: 'Operasional', initials: 'RK', color: '#2563EB' },
      { uid: 'u2', displayName: 'Dina', department: 'Keuangan', initials: 'DN', color: '#16A34A' },
    ],
    []
  );
  const raka = roster.find((e) => e.id === 'u1')!;
  const records: AttendanceRecord[] = [
    {
      id: 'u1_2026-12-03',
      employeeId: 'u1',
      employeeName: 'Raka',
      department: 'Operasional',
      workGroup: 'field',
      date: '2026-12-03',
      status: 'present',
      checkInAt: new Date(2026, 11, 3, 8, 0).getTime(),
      checkOutAt: new Date(2026, 11, 3, 16, 0).getTime(),
      recordedByUid: 'u1',
      recordedByName: 'Raka',
    },
    {
      id: 'u1_2026-12-10',
      employeeId: 'u1',
      employeeName: 'Raka',
      department: 'Operasional',
      workGroup: 'field',
      date: '2026-12-10',
      status: 'sick',
      note: 'Demam',
      recordedByUid: 'admin',
      recordedByName: 'Admin',
    },
    {
      id: 'u2_2026-12-03',
      employeeId: 'u2',
      employeeName: 'Dina',
      department: 'Keuangan',
      workGroup: 'office',
      date: '2026-12-03',
      status: 'present',
      recordedByUid: 'u2',
      recordedByName: 'Dina',
    },
  ];

  const compact = buildEmployeeIndividualRecap(raka, records, '2026-12', false);
  assert.equal(compact.rows.length, 2);
  assert.equal(compact.present, 1);
  assert.equal(compact.sick, 1);
  assert.equal(compact.totalMinutes, 480);
  assert.equal(compact.ratePercent, 50);

  const fullMonth = buildEmployeeIndividualRecap(raka, records, '2026-12', true);
  assert.equal(fullMonth.rows.length, 31);
  assert.equal(fullMonth.rows[2].statusLabel, 'Hadir');
  assert.equal(fullMonth.rows[0].statusLabel, 'Belum Tercatat');
});
