import { DEPARTMENTS, type TimeEntry, type WorkspaceDoc, type WorkspaceTask } from '../types/workspace';

export interface ProductivityKPIs {
  totalTasks: number;
  completedTasks: number;
  completionRate: number;
  totalMinutes: number;
  totalHours: number;
  activeDocs: number;
  overdueTasks: number;
  onTimeRate: number;
}

export interface DepartmentBreakdown {
  department: string;
  hours: number;
  minutes: number;
  tasksTotal: number;
  tasksDone: number;
  docsCount: number;
}

export interface StatusBreakdown {
  status: string;
  label: string;
  count: number;
  color: string;
}

export interface DocFormatBreakdown {
  format: string;
  count: number;
  color: string;
}

export interface DeadlineAlert {
  taskId: string;
  title: string;
  department: string;
  dueDate: string;
  daysLeft: number;
  severity: 'overdue' | 'today' | 'soon';
}

export function computeKPIs(
  tasks: WorkspaceTask[],
  timeEntries: TimeEntry[],
  docs: WorkspaceDoc[],
  nowMs: number = Date.now()
): ProductivityKPIs {
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'done').length;
  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const totalMinutes = timeEntries.reduce((sum, e) => sum + (Number.isFinite(e.minutes) ? e.minutes : 0), 0);
  const totalHours = Math.round((totalMinutes / 60) * 10) / 10;

  const todayStart = new Date(nowMs);
  todayStart.setHours(0, 0, 0, 0);

  let overdueTasks = 0;
  let trackedDue = 0;
  let onTimeDone = 0;

  for (const task of tasks) {
    if (!task.dueDate) continue;
    const due = new Date(`${task.dueDate}T23:59:59`);
    if (Number.isNaN(due.getTime())) continue;
    trackedDue++;
    if (task.status !== 'done' && due.getTime() < todayStart.getTime()) {
      overdueTasks++;
    } else if (task.status === 'done' || due.getTime() >= todayStart.getTime()) {
      onTimeDone++;
    }
  }

  const onTimeRate = trackedDue > 0 ? Math.round((onTimeDone / trackedDue) * 100) : 100;

  return {
    totalTasks,
    completedTasks,
    completionRate,
    totalMinutes,
    totalHours,
    activeDocs: docs.length,
    overdueTasks,
    onTimeRate,
  };
}

export function computeDepartmentBreakdown(
  tasks: WorkspaceTask[],
  timeEntries: TimeEntry[],
  docs: WorkspaceDoc[]
): DepartmentBreakdown[] {
  return DEPARTMENTS.map((department) => {
    const deptMinutes = timeEntries
      .filter((e) => e.department === department)
      .reduce((sum, e) => sum + e.minutes, 0);
    const deptTasks = tasks.filter((t) => t.department === department);
    const deptDone = deptTasks.filter((t) => t.status === 'done').length;
    const deptDocs = docs.filter((d) => d.department === department).length;
    return {
      department,
      minutes: deptMinutes,
      hours: Math.round((deptMinutes / 60) * 10) / 10,
      tasksTotal: deptTasks.length,
      tasksDone: deptDone,
      docsCount: deptDocs,
    };
  });
}

export function computeStatusBreakdown(tasks: WorkspaceTask[]): StatusBreakdown[] {
  const map = {
    todo: { label: 'Belum Mulai', color: '#64748B', count: 0 },
    in_progress: { label: 'Dikerjakan', color: '#2563EB', count: 0 },
    review: { label: 'Tinjauan', color: '#D97706', count: 0 },
    done: { label: 'Selesai', color: '#16A34A', count: 0 },
  };
  for (const t of tasks) {
    if (map[t.status]) map[t.status].count++;
  }
  return Object.entries(map).map(([status, info]) => ({
    status,
    label: info.label,
    count: info.count,
    color: info.color,
  }));
}

export function computeDocFormatBreakdown(docs: WorkspaceDoc[]): DocFormatBreakdown[] {
  let word = 0;
  let excel = 0;
  let ppt = 0;
  let cad = 0;
  for (const d of docs) {
    if (d.type === 'word') word++;
    else if (d.type === 'excel') excel++;
    else if (d.type === 'powerpoint') ppt++;
    else if (d.type === 'cad') cad++;
  }
  return [
    { format: 'Word (.docx)', count: word, color: '#2563EB' },
    { format: 'Excel (.xlsx)', count: excel, color: '#16A34A' },
    { format: 'PowerPoint (.pptx)', count: ppt, color: '#D97706' },
    { format: 'AutoCAD (.dxf/.dwg)', count: cad, color: '#0891B2' },
  ];
}

export function computeDeadlineAlerts(
  tasks: WorkspaceTask[],
  nowMs: number = Date.now(),
  soonDays: number = 3
): DeadlineAlert[] {
  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);
  const alerts: DeadlineAlert[] = [];

  for (const task of tasks) {
    if (task.status === 'done' || !task.dueDate) continue;
    const due = new Date(`${task.dueDate}T00:00:00`);
    if (Number.isNaN(due.getTime())) continue;
    const diffMs = due.getTime() - today.getTime();
    const daysLeft = Math.round(diffMs / 86400000);
    if (daysLeft < 0) {
      alerts.push({
        taskId: task.id,
        title: task.title,
        department: task.department,
        dueDate: task.dueDate,
        daysLeft,
        severity: 'overdue',
      });
    } else if (daysLeft === 0) {
      alerts.push({
        taskId: task.id,
        title: task.title,
        department: task.department,
        dueDate: task.dueDate,
        daysLeft: 0,
        severity: 'today',
      });
    } else if (daysLeft <= soonDays) {
      alerts.push({
        taskId: task.id,
        title: task.title,
        department: task.department,
        dueDate: task.dueDate,
        daysLeft,
        severity: 'soon',
      });
    }
  }

  return alerts.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function formatDurationFromSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export function formatMinutesCompact(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} mnt`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h} jam ${rem} mnt` : `${h} jam`;
}
