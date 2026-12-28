import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Download, FileSpreadsheet } from 'lucide-react';
import type { TimeEntry, WorkspaceDoc, WorkspaceTask } from '../types/workspace';
import {
  computeDeadlineAlerts,
  computeDepartmentBreakdown,
  computeDocFormatBreakdown,
  computeKPIs,
  computeStatusBreakdown,
  formatMinutesCompact,
} from '../utils/analytics';
import { exportRowsToCsvBlob, exportRowsToXlsxBlob, triggerBlobDownload } from '../utils/officeIO';

interface AnalyticsViewProps {
  tasks: WorkspaceTask[];
  timeEntries: TimeEntry[];
  docs: WorkspaceDoc[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  tasks,
  timeEntries,
  docs,
}) => {
  const kpis = useMemo(() => computeKPIs(tasks, timeEntries, docs), [tasks, timeEntries, docs]);
  const deptData = useMemo(
    () => computeDepartmentBreakdown(tasks, timeEntries, docs),
    [tasks, timeEntries, docs]
  );
  const statusData = useMemo(() => computeStatusBreakdown(tasks), [tasks]);
  const formatData = useMemo(() => computeDocFormatBreakdown(docs), [docs]);
  const alerts = useMemo(() => computeDeadlineAlerts(tasks), [tasks]);

  const buildReportRows = () =>
    deptData.map((d) => ({
      Departemen: d.department,
      'Total Jam Kerja': d.hours,
      'Total Menit': d.minutes,
      'Total Tugas': d.tasksTotal,
      'Tugas Selesai': d.tasksDone,
      'Dokumen Aktif': d.docsCount,
    }));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Laporan Produktivitas & Analitik
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Ringkasan kinerja lintas departemen dihitung langsung dari tugas, dokumen, dan catatan waktu tim.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => triggerBlobDownload(exportRowsToCsvBlob(buildReportRows()), 'laporan_produktivitas_lokakerja.csv')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={() =>
              triggerBlobDownload(
                exportRowsToXlsxBlob('Produktivitas', buildReportRows()),
                'laporan_produktivitas_lokakerja.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Ekspor Excel
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Tugas Selesai</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {kpis.completedTasks} <span className="text-sm font-normal text-slate-400">/ {kpis.totalTasks}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {kpis.completionRate}% tingkat penyelesaian
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Jam Tercatat</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {kpis.totalHours} jam
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {formatMinutesCompact(kpis.totalMinutes)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Dokumen Aktif</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {kpis.activeDocs}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Word, Excel & PowerPoint</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Ketepatan Waktu</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {kpis.onTimeRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {kpis.overdueTasks} tugas melewati tenggat
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Jam Kerja per Departemen
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Akumulasi waktu yang dilacak pada setiap departemen.
          </p>
          <div className="mt-5 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: '1px solid #334155',
                    borderRadius: 8,
                    color: '#F8FAFC',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="hours" name="Jam Kerja" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Distribusi Status Tugas
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Proporsi beban kerja aktif saat ini.
          </p>
          <div className="mt-4 h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusData.some((s) => s.count > 0) ? statusData : [{ label: 'Kosong', count: 1, color: '#334155' }]}
                  dataKey="count"
                  nameKey="label"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={2}
                >
                  {(statusData.some((s) => s.count > 0) ? statusData : [{ label: 'Kosong', count: 1, color: '#334155' }]).map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: '1px solid #334155',
                    borderRadius: 8,
                    color: '#F8FAFC',
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {statusData.map((s) => (
              <div key={s.status} className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                <span>{s.label}</span>
                <span className="font-mono tabular-nums font-semibold">{s.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Format Distribution + Deadline Alerts */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Dokumen per Format Office
          </h2>
          <div className="mt-4 space-y-4">
            {formatData.map((item) => {
              const pct = kpis.activeDocs > 0 ? Math.round((item.count / kpis.activeDocs) * 100) : 0;
              return (
                <div key={item.format}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-700 dark:text-slate-200 font-medium">{item.format}</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Peringatan Tenggat Mendekat & Terlambat
            </h2>
          </div>
          {alerts.length === 0 ? (
            <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
              Seluruh tugas terjadwal dalam kondisi aman tanpa tenggat mendesak.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {alerts.slice(0, 6).map((alert) => (
                <div key={alert.taskId} className="py-3 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{alert.title}</p>
                    <p className="text-slate-500 dark:text-slate-400">{alert.department} · {alert.dueDate}</p>
                  </div>
                  <span
                    className={`font-medium whitespace-nowrap tabular-nums ${
                      alert.severity === 'overdue'
                        ? 'text-red-600 dark:text-red-400'
                        : alert.severity === 'today'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    {alert.severity === 'overdue'
                      ? `Terlambat ${Math.abs(alert.daysLeft)} hari`
                      : alert.severity === 'today'
                        ? 'Hari ini'
                        : `${alert.daysLeft} hari lagi`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Department summary table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-5 py-3 font-medium">Departemen</th>
              <th className="px-4 py-3 font-medium text-right">Jam Kerja</th>
              <th className="px-4 py-3 font-medium text-right">Tugas Selesai</th>
              <th className="px-4 py-3 font-medium text-right">Total Tugas</th>
              <th className="px-5 py-3 font-medium text-right">Dokumen</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {deptData.map((row) => (
              <tr key={row.department} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">{row.department}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">{row.hours}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{row.tasksDone}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">{row.tasksTotal}</td>
                <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">{row.docsCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
