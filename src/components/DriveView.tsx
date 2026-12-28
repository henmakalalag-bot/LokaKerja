import React, { useCallback, useEffect, useState } from 'react';
import {
  Compass,
  ExternalLink,
  FileText,
  FolderOpen,
  Presentation,
  RefreshCw,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import type { DriveFileItem } from '../types/workspace';
import {
  DriveAuthError,
  deleteDriveFile,
  detectDocTypeFromMime,
  listDriveFiles,
} from '../services/googleDrive';
import { ConfirmDialog } from './ConfirmDialog';

interface DriveViewProps {
  accessToken: string | null;
  canDeleteFiles?: boolean;
  onReconnectDrive: () => Promise<void>;
  onImportDriveFile: (file: DriveFileItem) => Promise<void>;
  onNotify: (title: string, body: string, type: 'drive' | 'sync') => void;
}

export const DriveView: React.FC<DriveViewProps> = ({
  accessToken,
  canDeleteFiles = false,
  onReconnectDrive,
  onImportDriveFile,
  onNotify,
}) => {
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [filter, setFilter] = useState<'all' | 'word' | 'excel' | 'powerpoint'>('all');
  const [importingId, setImportingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DriveFileItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadFiles = useCallback(async () => {
    if (!accessToken) {
      setNeedsReauth(true);
      setFiles([]);
      return;
    }
    setLoading(true);
    setError(null);
    setNeedsReauth(false);
    try {
      const list = await listDriveFiles(accessToken, { query: queryText, mimeFilter: filter });
      setFiles(list);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setNeedsReauth(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Gagal memuat daftar Google Drive.');
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, queryText, filter]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadFiles();
    }, 250);
    return () => clearTimeout(t);
  }, [loadFiles]);

  const handleConfirmDelete = async () => {
    if (!canDeleteFiles || !pendingDelete || !accessToken) return;
    setDeleting(true);
    try {
      await deleteDriveFile(accessToken, pendingDelete.id);
      setFiles((prev) => prev.filter((f) => f.id !== pendingDelete.id));
      onNotify('File Google Drive dihapus', `"${pendingDelete.name}" berhasil dihapus dari Google Drive.`, 'drive');
      setPendingDelete(null);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setNeedsReauth(true);
      }
      setError(err instanceof Error ? err.message : 'Gagal menghapus file.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Google Drive
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Buka, sunting secara real-time, dan kelola dokumen Office langsung dari akun Google Drive Anda.
          </p>
        </div>

        <button
          type="button"
          onClick={() => (needsReauth ? onReconnectDrive() : loadFiles())}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {needsReauth ? 'Sambungkan Ulang Drive' : 'Segarkan'}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Cari dokumen Word, Excel, atau PowerPoint di Drive..."
            aria-label="Cari file Google Drive"
            className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
          {(['all', 'word', 'excel', 'powerpoint'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === tab
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab === 'all' ? 'Semua' : tab === 'word' ? 'Word' : tab === 'excel' ? 'Excel' : 'PowerPoint'}
            </button>
          ))}
        </div>
      </div>

      {/* Error / Reauth Banner */}
      {needsReauth && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-amber-900 dark:text-amber-300">
              Izin Google Drive diperlukan untuk sesi ini
            </h2>
            <p className="mt-1 text-xs text-amber-800 dark:text-amber-200/80">
              {error || 'Token akses hanya disimpan di memori sementara. Klik tombol untuk menyambungkan ulang Google Drive dengan aman.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onReconnectDrive}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
          >
            Hubungkan Google Drive
          </button>
        </div>
      )}

      {!needsReauth && error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/20 p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* File Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        {loading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="px-5 py-4 flex items-center gap-4 animate-pulse">
                <div className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-56 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-28 rounded bg-slate-100 dark:bg-slate-800/60 ml-auto" />
              </div>
            ))}
          </div>
        ) : files.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <FolderOpen className="w-8 h-8 mx-auto text-slate-400" />
            <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
              Tidak ada dokumen Office yang cocok
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Pastikan Anda memiliki file Word (.docx), Excel (.xlsx), PowerPoint (.pptx), atau Google Docs/Sheets/Slides di Drive Anda.
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Nama File</th>
                <th className="px-4 py-3 font-medium">Format</th>
                <th className="px-4 py-3 font-medium hidden md:table-cell">Diubah</th>
                <th className="px-5 py-3 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {files.map((file) => {
                const kind = detectDocTypeFromMime(file.mimeType, file.name);
                return (
                  <tr key={file.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {kind === 'word' ? (
                          <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        ) : kind === 'excel' ? (
                          <Table2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : kind === 'cad' ? (
                          <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                        ) : (
                          <Presentation className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-xs">
                          {file.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {kind === 'word' ? 'Word' : kind === 'excel' ? 'Excel' : kind === 'cad' ? 'AutoCAD' : 'PowerPoint'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums hidden md:table-cell">
                      {file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString('id-ID') : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={importingId === file.id}
                          onClick={async () => {
                            setImportingId(file.id);
                            try {
                              await onImportDriveFile(file);
                            } finally {
                              setImportingId(null);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          {importingId === file.id ? 'Membuka...' : 'Buka & Edit'}
                        </button>
                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Lihat ${file.name} di Drive`}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                        {canDeleteFiles && (
                          <button
                            type="button"
                            onClick={() => setPendingDelete(file)}
                            aria-label={`Hapus ${file.name} dari Drive`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <ConfirmDialog
        open={canDeleteFiles && Boolean(pendingDelete)}
        title="Hapus file dari Google Drive?"
        description={
          pendingDelete
            ? `Anda akan menghapus "${pendingDelete.name}" secara permanen dari Google Drive Anda. Tindakan ini tidak dapat dibatalkan.`
            : ''
        }
        confirmLabel="Hapus File"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
