import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeKPIs,
  computeDepartmentBreakdown,
  computeDeadlineAlerts,
  formatDurationFromSeconds,
  formatMinutesCompact,
} from './analytics';
import type { TimeEntry, WorkspaceDoc, WorkspaceTask } from '../types/workspace';

const now = new Date('2026-12-27T10:00:00').getTime();

const tasks: WorkspaceTask[] = [
  {
    id: 't1',
    ownerId: 'u1',
    title: 'Selesai tepat waktu',
    department: 'Produk',
    status: 'done',
    priority: 'medium',
    visibility: 'team',
    dueDate: '2026-12-26',
    estimatedMinutes: 60,
    loggedMinutes: 90,
  },
  {
    id: 't2',
    ownerId: 'u1',
    title: 'Terlambat',
    department: 'Rekayasa',
    status: 'in_progress',
    priority: 'urgent',
    visibility: 'team',
    dueDate: '2026-12-24',
    estimatedMinutes: 120,
    loggedMinutes: 60,
  },
  {
    id: 't3',
    ownerId: 'u1',
    title: 'Jatuh tempo besok',
    department: 'Pemasaran',
    status: 'todo',
    priority: 'high',
    visibility: 'team',
    dueDate: '2026-12-28',
    estimatedMinutes: 45,
    loggedMinutes: 0,
  },
];

const entries: TimeEntry[] = [
  {
    id: 'e1',
    ownerId: 'u1',
    userName: 'Adi',
    taskId: 't1',
    taskTitle: 'Selesai tepat waktu',
    department: 'Produk',
    visibility: 'team',
    minutes: 90,
  },
  {
    id: 'e2',
    ownerId: 'u1',
    userName: 'Adi',
    taskId: 't2',
    taskTitle: 'Terlambat',
    department: 'Rekayasa',
    visibility: 'team',
    minutes: 60,
  },
];

const docs: WorkspaceDoc[] = [
  {
    id: 'd1',
    ownerId: 'u1',
    ownerName: 'Adi',
    title: 'Spesifikasi Q1',
    type: 'word',
    department: 'Produk',
    visibility: 'team',
    lastEditedBy: 'u1',
    lastEditedByName: 'Adi',
    version: 1,
  },
];

test('computeKPIs returns accurate rates and hours', () => {
  const kpi = computeKPIs(tasks, entries, docs, now);
  assert.equal(kpi.totalTasks, 3);
  assert.equal(kpi.completedTasks, 1);
  assert.equal(kpi.completionRate, 33);
  assert.equal(kpi.totalMinutes, 150);
  assert.equal(kpi.totalHours, 2.5);
  assert.equal(kpi.overdueTasks, 1);
  assert.equal(kpi.onTimeRate, 67);
  assert.equal(kpi.activeDocs, 1);
});

test('computeDepartmentBreakdown aggregates hours and counts', () => {
  const breakdown = computeDepartmentBreakdown(tasks, entries, docs);
  const produk = breakdown.find((d) => d.department === 'Produk');
  assert.ok(produk);
  assert.equal(produk.minutes, 90);
  assert.equal(produk.tasksDone, 1);
  assert.equal(produk.docsCount, 1);
});

test('computeDeadlineAlerts flags overdue and upcoming tasks in order', () => {
  const alerts = computeDeadlineAlerts(tasks, now, 3);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].taskId, 't2');
  assert.equal(alerts[0].severity, 'overdue');
  assert.equal(alerts[1].taskId, 't3');
  assert.equal(alerts[1].severity, 'soon');
});

test('duration formatters produce readable tabular strings', () => {
  assert.equal(formatDurationFromSeconds(3665), '01:01:05');
  assert.equal(formatMinutesCompact(45), '45 mnt');
  assert.equal(formatMinutesCompact(125), '2 jam 5 mnt');
});
