import React, { useMemo, useState } from 'react';
import {
  Clock,
  LayoutGrid,
  List,
  Pause,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEPARTMENTS,
  type ActiveTimerState,
  type Department,
  type TaskPriority,
  type TaskStatus,
  type TeamMember,
  type WorkspaceDoc,
  type WorkspaceTask,
} from '../types/workspace';
import { formatDurationFromSeconds, formatMinutesCompact } from '../utils/analytics';
import { ConfirmDialog } from './ConfirmDialog';

interface TasksViewProps {
  tasks: WorkspaceTask[];
  docs: WorkspaceDoc[];
  teamMembers: TeamMember[];
  uid: string;
  userDepartment: Department;
  activeTimer: ActiveTimerState | null;
  elapsedSeconds: number;
  onCreateTask: (data: {
    title: string;
    description: string;
    department: Department;
    priority: TaskPriority;
    dueDate: string;
    assigneeId?: string;
    assigneeName?: string;
    linkedDocId?: string;
    linkedDocTitle?: string;
    estimatedMinutes: number;
  }) => Promise<void>;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onStartTimer: (task: WorkspaceTask) => void;
  onToggleTimer: () => void;
  onStopAndSaveTimer: () => Promise<void>;
  onManualLogTime: (task: WorkspaceTask, minutes: number, note: string) => Promise<void>;
  onOpenDoc: (docId: string) => void;
}

const STATUS_COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: 'Belum Mulai' },
  { id: 'in_progress', label: 'Dikerjakan' },
  { id: 'review', label: 'Tinjauan' },
  { id: 'done', label: 'Selesai' },
];

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: 'Rendah',
  medium: 'Sedang',
  high: 'Tinggi',
  urgent: 'Mendesak',
};

const PRIORITY_TEXT_CLASS: Record<TaskPriority, string> = {
  low: 'text-slate-500 dark:text-slate-400',
  medium: 'text-blue-600 dark:text-blue-400',
  high: 'text-amber-600 dark:text-amber-400',
  urgent: 'text-red-600 dark:text-red-400',
};

export const TasksView: React.FC<TasksViewProps> = ({
  tasks,
  docs,
  teamMembers,
  uid,
  userDepartment,
  activeTimer,
  elapsedSeconds,
  onCreateTask,
  onUpdateTaskStatus,
  onDeleteTask,
  onStartTimer,
  onToggleTimer,
  onStopAndSaveTimer,
  onManualLogTime,
  onOpenDoc,
}) => {
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'Semua' | Department>('Semua');
  const [showCreate, setShowCreate] = useState(false);
  const [logModalTask, setLogModalTask] = useState<WorkspaceTask | null>(null);
  const [manualMinutes, setManualMinutes] = useState('30');
  const [manualNote, setManualNote] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceTask | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formDept, setFormDept] = useState<Department>(userDepartment);
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [formDueDate, setFormDueDate] = useState('');
  const [formAssignee, setFormAssignee] = useState('');
  const [formLinkedDoc, setFormLinkedDoc] = useState('');
  const [formEstimate, setFormEstimate] = useState('60');
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (deptFilter !== 'Semua' && t.department !== deptFilter) return false;
      if (q && !t.title.toLowerCase().includes(q) && !(t.description || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tasks, search, deptFilter]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setSubmitting(true);
    try {
      const assigneeObj = teamMembers.find((m) => m.uid === formAssignee);
      const docObj = docs.find((d) => d.id === formLinkedDoc);
      await onCreateTask({
        title: formTitle.trim(),
        description: formDesc.trim(),
        department: formDept,
        priority: formPriority,
        dueDate: formDueDate,
        assigneeId: assigneeObj?.uid,
        assigneeName: assigneeObj?.displayName,
        linkedDocId: docObj?.id,
        linkedDocTitle: docObj?.title,
        estimatedMinutes: Math.max(0, parseInt(formEstimate, 10) || 60),
      });
      setFormTitle('');
      setFormDesc('');
      setFormDueDate('');
      setFormLinkedDoc('');
      setShowCreate(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Manajemen Tugas & Waktu
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Atur prioritas lintas departemen, tautkan dokumen Office, dan lacak jam kerja secara langsung.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Tugas Baru
        </button>
      </div>

      {/* Active Timer Strip */}
      {activeTimer && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-blue-700 dark:text-blue-300 font-medium truncate">
                Melacak waktu · {activeTimer.taskTitle}
              </p>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {formatDurationFromSeconds(elapsedSeconds)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTimer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {activeTimer.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {activeTimer.running ? 'Jeda' : 'Lanjutkan'}
            </button>
            <button
              type="button"
              onClick={onStopAndSaveTimer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
            >
              <Square className="w-3.5 h-3.5" />
              Hentikan & Simpan
            </button>
          </div>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul atau deskripsi tugas..."
              aria-label="Cari tugas"
              className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <select
            aria-label="Filter departemen tugas"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as 'Semua' | Department)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
          >
            <option value="Semua">Semua Departemen</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 self-start">
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'kanban'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Papan
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'table'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Tabel
          </button>
        </div>
      </div>

      {/* Empty state */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 px-6 text-center">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Belum ada tugas pada tampilan ini
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Buat tugas pertama untuk mulai melacak progres dan jam kerja tim.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
          >
            Tambah Tugas Pertama
          </button>
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {STATUS_COLUMNS.map((col) => {
            const colTasks = filtered.filter((t) => t.status === col.id);
            return (
              <div
                key={col.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/50 p-3 space-y-3"
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {col.label}
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {colTasks.length}
                  </span>
                </div>

                {colTasks.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">Kosong</p>
                ) : (
                  <div className="space-y-2.5">
                    {colTasks.map((task) => {
                      const isTrackingThis = activeTimer?.taskId === task.id;
                      return (
                        <div
                          key={task.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{task.department}</span>
                            <span className={`font-medium ${PRIORITY_TEXT_CLASS[task.priority]}`}>
                              {PRIORITY_LABEL[task.priority]}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                            {task.title}
                          </p>
                          {task.linkedDocId && task.linkedDocTitle && (
                            <button
                              type="button"
                              onClick={() => onOpenDoc(task.linkedDocId!)}
                              className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline truncate block max-w-full"
                            >
                              Dokumen: {task.linkedDocTitle}
                            </button>
                          )}
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{formatMinutesCompact(task.loggedMinutes)} / {formatMinutesCompact(task.estimatedMinutes)}</span>
                            <span>{task.dueDate || 'Tanpa tenggat'}</span>
                          </div>

                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                            <select
                              aria-label={`Ubah status ${task.title}`}
                              value={task.status}
                              onChange={(e) => onUpdateTaskStatus(task.id, e.target.value as TaskStatus)}
                              className="text-[11px] bg-transparent text-slate-600 dark:text-slate-300 focus:outline-none cursor-pointer"
                            >
                              {STATUS_COLUMNS.map((s) => (
                                <option key={s.id} value={s.id} className="bg-white dark:bg-slate-900">
                                  {s.label}
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => (isTrackingThis ? onToggleTimer() : onStartTimer(task))}
                                title="Mulai pelacak waktu"
                                aria-label={`Lacak waktu ${task.title}`}
                                className="p-1.5 rounded text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {isTrackingThis && activeTimer?.running ? (
                                  <Pause className="w-3.5 h-3.5" />
                                ) : (
                                  <Play className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setLogModalTask(task)}
                                title="Catat waktu manual"
                                aria-label={`Catat waktu manual ${task.title}`}
                                className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Clock className="w-3.5 h-3.5" />
                              </button>
                              {task.ownerId === uid && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(task)}
                                  aria-label={`Hapus tugas ${task.title}`}
                                  className="p-1.5 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Tugas</th>
                <th className="px-4 py-3 font-medium">Departemen</th>
                <th className="px-4 py-3 font-medium">Prioritas</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Waktu</th>
                <th className="px-4 py-3 font-medium">Tenggat</th>
                <th className="px-5 py-3 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((task) => (
                <tr key={task.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {task.title}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{task.department}</td>
                  <td className={`px-4 py-3 text-xs font-medium ${PRIORITY_TEXT_CLASS[task.priority]}`}>
                    {PRIORITY_LABEL[task.priority]}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Status ${task.title}`}
                      value={task.status}
                      onChange={(e) => onUpdateTaskStatus(task.id, e.target.value as TaskStatus)}
                      className="text-xs rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-slate-700 dark:text-slate-200"
                    >
                      {STATUS_COLUMNS.map((s) => (
                        <option key={s.id} value={s.id} className="bg-white dark:bg-slate-900">{s.label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {formatMinutesCompact(task.loggedMinutes)}
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {task.dueDate || '—'}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onStartTimer(task)}
                        aria-label={`Mulai timer ${task.title}`}
                        className="p-1.5 rounded text-slate-500 hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLogModalTask(task)}
                        aria-label={`Catat waktu ${task.title}`}
                        className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        <Clock className="w-3.5 h-3.5" />
                      </button>
                      {task.ownerId === uid && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(task)}
                          aria-label={`Hapus ${task.title}`}
                          className="p-1.5 rounded text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Task Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Buat Tugas Baru
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Tutup form tugas"
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Judul Tugas
              </label>
              <input
                required
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Mis. Finalisasi laporan keuangan Q1"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Deskripsi
              </label>
              <textarea
                rows={2}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                placeholder="Rincian singkat hasil yang diharapkan..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Departemen
                </label>
                <select
                  value={formDept}
                  onChange={(e) => setFormDept(e.target.value as Department)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Prioritas
                </label>
                <select
                  value={formPriority}
                  onChange={(e) => setFormPriority(e.target.value as TaskPriority)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="low">Rendah</option>
                  <option value="medium">Sedang</option>
                  <option value="high">Tinggi</option>
                  <option value="urgent">Mendesak</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tenggat Waktu
                </label>
                <input
                  type="date"
                  value={formDueDate}
                  onChange={(e) => setFormDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Estimasi (menit)
                </label>
                <input
                  type="number"
                  min={5}
                  max={10000}
                  value={formEstimate}
                  onChange={(e) => setFormEstimate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Penanggung Jawab
                </label>
                <select
                  value={formAssignee}
                  onChange={(e) => setFormAssignee(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="">Diri sendiri</option>
                  {teamMembers.map((m) => (
                    <option key={m.uid} value={m.uid}>{m.displayName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tautkan Dokumen
                </label>
                <select
                  value={formLinkedDoc}
                  onChange={(e) => setFormLinkedDoc(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="">Tidak ada</option>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>{d.title}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Tugas'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manual Time Log Modal */}
      {logModalTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const mins = Math.max(1, parseInt(manualMinutes, 10) || 0);
              await onManualLogTime(logModalTask, mins, manualNote.trim());
              setManualNote('');
              setLogModalTask(null);
            }}
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Catat Waktu Manual
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{logModalTask.title}</p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Durasi (menit)
              </label>
              <input
                type="number"
                required
                min={1}
                max={1440}
                value={manualMinutes}
                onChange={(e) => setManualMinutes(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Catatan singkat
              </label>
              <input
                type="text"
                value={manualNote}
                onChange={(e) => setManualNote(e.target.value)}
                placeholder="Mis. Revisi tabel anggaran"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogModalTask(null)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                Simpan Log
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus tugas?"
        description={deleteTarget ? `Tugas "${deleteTarget.title}" akan dihapus secara permanen.` : ''}
        confirmLabel="Hapus Tugas"
        danger
        onConfirm={async () => {
          if (deleteTarget) await onDeleteTask(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
