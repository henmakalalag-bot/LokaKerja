import React, { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  FileText,
  FolderOpen,
  Plus,
  Presentation,
  Table2,
  Video,
} from 'lucide-react';
import type { DocumentEvidence, DocType, WorkspaceDoc } from '../types/workspace';
import { subscribeDocEvidence } from '../services/firestoreRepo';
import {
  computeEvidenceSummary,
  formatVideoDuration,
} from '../utils/evidenceReport';
import { getDocTypeLabel } from '../utils/templates';
import { EvidencePanel } from './EvidencePanel';

interface MediaHubViewProps {
  docs: WorkspaceDoc[];
  uid: string;
  userName: string;
  canDeleteFiles?: boolean;
  onOpenDoc: (docId: string) => void;
  onCreateDocQuick: (type: DocType) => void;
  onInjectIntoDocReport: (doc: WorkspaceDoc, items: DocumentEvidence[]) => Promise<void>;
  onRequestDriveUpload: (doc: WorkspaceDoc, item: DocumentEvidence, blob: Blob) => void;
  onNotify: (msg: string) => void;
}

export const MediaHubView: React.FC<MediaHubViewProps> = ({
  docs,
  uid,
  userName,
  canDeleteFiles = false,
  onOpenDoc,
  onCreateDocQuick,
  onInjectIntoDocReport,
  onRequestDriveUpload,
  onNotify,
}) => {
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [evidence, setEvidence] = useState<DocumentEvidence[]>([]);

  // Default to first available document when list loads
  useEffect(() => {
    if (!selectedDocId && docs.length > 0) {
      setSelectedDocId(docs[0].id);
    } else if (selectedDocId && docs.length > 0 && !docs.some((d) => d.id === selectedDocId)) {
      setSelectedDocId(docs[0].id);
    }
  }, [docs, selectedDocId]);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === selectedDocId) || null,
    [docs, selectedDocId]
  );

  useEffect(() => {
    if (!activeDoc) {
      setEvidence([]);
      return;
    }
    return subscribeDocEvidence(activeDoc.id, setEvidence);
  }, [activeDoc]);

  const summary = useMemo(() => computeEvidenceSummary(evidence), [evidence]);

  const docIcon = (type: DocType) => {
    if (type === 'word') return <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />;
    if (type === 'excel') return <Table2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    if (type === 'cad') return <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    return <Presentation className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
  };

  if (docs.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-8 py-12">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-12 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            <Video className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Alur Dokumentasi &amp; Video Laporan
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
              Setiap foto, rekaman video, dan catatan akan langsung tersimpan sesuai file targetnya. Buat file laporan pertama untuk mulai merekam dan menyusun laporan otomatis.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onCreateDocQuick('word')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Buat Laporan Word (.docx)
            </button>
            <button
              type="button"
              onClick={() => onCreateDocQuick('excel')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Table2 className="w-4 h-4 text-emerald-600" />
              Buat Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => onCreateDocQuick('powerpoint')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Presentation className="w-4 h-4 text-amber-600" />
              Buat Slide (.pptx)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Dokumentasi &amp; Video Laporan
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Pilih file tujuan agar setiap rekaman video, foto, dan catatan tersimpan instan dan siap dijadikan laporan nyata.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5">
            {activeDoc ? docIcon(activeDoc.type) : <FolderOpen className="w-4 h-4 text-slate-400" />}
            <select
              aria-label="Pilih file tujuan dokumentasi"
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-900 dark:text-white focus:outline-none max-w-[220px]"
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id} className="bg-white dark:bg-slate-900">
                  {d.title} ({getDocTypeLabel(d.type)})
                </option>
              ))}
            </select>
          </div>

          {activeDoc && (
            <button
              type="button"
              onClick={() => onOpenDoc(activeDoc.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              Buka File Editor
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip for selected file */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Dokumentasi</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{summary.total}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Foto / Bukti Gambar</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">{summary.photos}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Video &amp; Durasi</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums">
            {summary.videos + summary.videoLinks}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              ({formatVideoDuration(summary.totalDurationSec)})
            </span>
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Kesiapan Laporan</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {summary.readinessPercent}%
          </p>
        </div>
      </div>

      {/* Main Reusable Evidence Panel */}
      {activeDoc && (
        <EvidencePanel
          doc={activeDoc}
          evidence={evidence}
          uid={uid}
          userName={userName}
          canDeleteFiles={canDeleteFiles}
          onInjectIntoReport={async (items) => {
            await onInjectIntoDocReport(activeDoc, items);
          }}
          onRequestDriveUpload={(item, blob) => onRequestDriveUpload(activeDoc, item, blob)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
