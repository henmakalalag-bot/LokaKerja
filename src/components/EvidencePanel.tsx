import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Play,
  RotateCcw,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { DocumentEvidence, EvidenceKind, EvidenceWorkflowStage, WorkspaceDoc } from '../types/workspace';
import {
  deleteDocEvidence,
  toMillis,
  updateDocEvidence,
} from '../services/firestoreRepo';
import { deleteEvidenceBlobLocal, getEvidenceBlobLocal } from '../services/mediaStore';
import {
  buildEvidenceReportHtml,
  computeEvidenceSummary,
  EVIDENCE_KIND_LABELS,
  formatBytesCompact,
  formatVideoDuration,
  getNextWorkflowStage,
  getPreviousWorkflowStage,
  normalizeHttpUrl,
  WORKFLOW_STAGE_LABELS,
} from '../utils/evidenceReport';
import { exportWordToDocxBlob, triggerBlobDownload } from '../utils/officeIO';
import { MediaCaptureModal, type CaptureTab } from './MediaCaptureModal';

interface EvidencePanelProps {
  doc: WorkspaceDoc;
  evidence: DocumentEvidence[];
  uid: string;
  userName: string;
  canDeleteFiles?: boolean;
  compact?: boolean;
  defaultSectionRef?: string;
  onInjectIntoReport: (items: DocumentEvidence[]) => Promise<void>;
  onRequestDriveUpload?: (item: DocumentEvidence, blob: Blob) => void;
  onNotify?: (message: string) => void;
}

export const EvidencePanel: React.FC<EvidencePanelProps> = ({
  doc,
  evidence,
  uid,
  userName,
  canDeleteFiles = false,
  compact = false,
  defaultSectionRef = '',
  onInjectIntoReport,
  onRequestDriveUpload,
  onNotify,
}) => {
  const [filterKind, setFilterKind] = useState<'all' | 'photo' | 'video' | 'note'>('all');
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureTab, setCaptureTab] = useState<CaptureTab>('record_video');
  const [previewItem, setPreviewItem] = useState<DocumentEvidence | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [loadingBlob, setLoadingBlob] = useState(false);
  const [injecting, setInjecting] = useState(false);

  const summary = useMemo(() => computeEvidenceSummary(evidence), [evidence]);

  const filtered = useMemo(() => {
    if (filterKind === 'all') return evidence;
    if (filterKind === 'video') return evidence.filter((i) => i.kind === 'video' || i.kind === 'video_link');
    return evidence.filter((i) => i.kind === filterKind);
  }, [evidence, filterKind]);

  useEffect(() => {
    let activeUrl: string | null = null;
    if (!previewItem) {
      setPreviewBlobUrl(null);
      return;
    }
    if (previewItem.hasLocalBlob && (previewItem.kind === 'video' || previewItem.kind === 'photo')) {
      setLoadingBlob(true);
      getEvidenceBlobLocal(previewItem.id)
        .then((blob) => {
          if (blob) {
            activeUrl = URL.createObjectURL(blob);
            setPreviewBlobUrl(activeUrl);
          } else {
            setPreviewBlobUrl(null);
          }
        })
        .finally(() => setLoadingBlob(false));
    } else {
      setPreviewBlobUrl(null);
    }

    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [previewItem]);

  const openCapture = (tab: CaptureTab) => {
    setCaptureTab(tab);
    setCaptureOpen(true);
  };

  const handleAdvanceStage = async (item: DocumentEvidence) => {
    const next = getNextWorkflowStage(item.workflowStage);
    await updateDocEvidence(doc.id, item.id, {
      workflowStage: next,
      ...(next === 'included' ? { includedAt: Date.now() } : {}),
    });
    onNotify?.(`"${item.title}" dipindahkan ke tahap ${WORKFLOW_STAGE_LABELS[next]}.`);
  };

  const handleRevertStage = async (item: DocumentEvidence) => {
    const prev = getPreviousWorkflowStage(item.workflowStage);
    await updateDocEvidence(doc.id, item.id, { workflowStage: prev });
    onNotify?.(`"${item.title}" dikembalikan ke tahap ${WORKFLOW_STAGE_LABELS[prev]}.`);
  };

  const handleDelete = async (item: DocumentEvidence) => {
    if (!canDeleteFiles) return;
    await deleteDocEvidence(doc.id, item.id);
    await deleteEvidenceBlobLocal(item.id);
    if (previewItem?.id === item.id) setPreviewItem(null);
    onNotify?.(`"${item.title}" dihapus dari dokumentasi file.`);
  };

  const handleDriveUploadClick = async (item: DocumentEvidence) => {
    if (!onRequestDriveUpload) return;
    const blob = await getEvidenceBlobLocal(item.id);
    if (!blob) {
      onNotify?.('File media penuh hanya ada di perangkat perekam awal.');
      return;
    }
    onRequestDriveUpload(item, blob);
  };

  const handleBuildReportIntoDoc = async () => {
    const candidates = evidence.filter((i) => i.workflowStage !== 'draft');
    const selected = candidates.length > 0 ? candidates : evidence;
    if (selected.length === 0) {
      onNotify?.('Tambahkan minimal satu foto, video, atau catatan terlebih dahulu.');
      return;
    }
    setInjecting(true);
    try {
      await onInjectIntoReport(selected);
      await Promise.all(
        selected
          .filter((i) => i.workflowStage !== 'included')
          .map((i) =>
            updateDocEvidence(doc.id, i.id, {
              workflowStage: 'included',
              includedAt: Date.now(),
            })
          )
      );
      onNotify?.(`${selected.length} dokumentasi berhasil dimasukkan ke laporan "${doc.title}".`);
    } finally {
      setInjecting(false);
    }
  };

  const handleExportStandaloneReport = async () => {
    if (evidence.length === 0) return;
    const html = buildEvidenceReportHtml(doc.title, evidence, {
      maxEmbeddedImages: 12,
      maxHtmlLength: 500000,
    });
    const blob = await exportWordToDocxBlob(`Laporan Dokumentasi - ${doc.title}`, html);
    triggerBlobDownload(blob, `Laporan_Dokumentasi_${doc.title.replace(/[^\w\- ]+/g, '_') || 'file'}.docx`);
    onNotify?.('Laporan dokumentasi (.docx) berhasil diunduh.');
  };

  const stageStyle = (stage: EvidenceWorkflowStage) => {
    if (stage === 'included') {
      return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60';
    }
    if (stage === 'verified') {
      return 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60';
    }
    return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  };

  const kindIcon = (kind: EvidenceKind) => {
    if (kind === 'photo') return <ImageIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />;
    if (kind === 'video') return <Film className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />;
    if (kind === 'video_link') return <Link2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />;
    return <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />;
  };

  return (
    <div className={`flex flex-col ${compact ? 'h-full overflow-hidden' : 'space-y-5'}`}>
      {/* Quick Capture Actions */}
      <div className={compact ? 'p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5' : 'space-y-3'}>
        <div className={`grid ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'} gap-2`}>
          <button
            type="button"
            onClick={() => openCapture('record_video')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition-colors"
          >
            <Video className="w-3.5 h-3.5" />
            Rekam Video
          </button>
          <button
            type="button"
            onClick={() => openCapture('camera_photo')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
            Ambil Foto
          </button>
          {!compact && (
            <>
              <button
                type="button"
                onClick={() => openCapture('upload')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200"
              >
                <Film className="w-3.5 h-3.5" />
                Unggah Media
              </button>
              <button
                type="button"
                onClick={() => openCapture('note_link')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200"
              >
                <FileText className="w-3.5 h-3.5" />
                Catatan / Link
              </button>
            </>
          )}
        </div>

        {compact && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => openCapture('upload')}
              className="flex-1 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Unggah File
            </button>
            <button
              type="button"
              onClick={() => openCapture('note_link')}
              className="flex-1 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Catatan / Link
            </button>
          </div>
        )}

        {/* Workflow Progress Bar */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              Alur Laporan ({summary.readinessPercent}%)
            </span>
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              {summary.draftCount} Kumpul · {summary.verifiedCount} Verif · {summary.includedCount} Laporan
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div
              className="h-full bg-blue-600 dark:bg-blue-500 transition-all"
              style={{ width: `${summary.readinessPercent}%` }}
            />
          </div>
        </div>

        {/* Filter Chips */}
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800/70 rounded-lg">
          {([
            ['all', 'Semua'],
            ['photo', 'Foto'],
            ['video', 'Video'],
            ['note', 'Catatan'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterKind(key)}
              className={`flex-1 py-1 text-[11px] font-medium rounded-md transition-colors ${
                filterKind === key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Evidence List */}
      <div className={compact ? 'flex-1 overflow-y-auto p-3 space-y-3' : 'grid md:grid-cols-2 xl:grid-cols-3 gap-4'}>
        {filtered.length === 0 ? (
          <div className={`text-center py-8 px-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 ${compact ? '' : 'md:col-span-2 xl:col-span-3 py-14'}`}>
            <Video className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              Belum ada dokumentasi atau video untuk file ini.
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Rekam video, ambil foto, atau tambah catatan untuk langsung membentuk alur laporan.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const thumb = item.posterDataUrl || item.mediaDataUrl;
            const link = item.driveUrl || item.externalUrl;
            const safeLink = link ? normalizeHttpUrl(link) : null;
            const canDelete = canDeleteFiles;
            return (
              <article
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
              >
                {/* Visual preview */}
                {(item.kind === 'photo' || item.kind === 'video') && (
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="relative w-full h-32 bg-slate-900 overflow-hidden group text-left"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-500">
                        {item.kind === 'video' ? <Film className="w-7 h-7" /> : <ImageIcon className="w-7 h-7" />}
                      </div>
                    )}
                    {item.kind === 'video' && (
                      <>
                        <div className="absolute inset-0 bg-slate-950/30 flex items-center justify-center">
                          <span className="w-9 h-9 rounded-full bg-white/90 text-slate-900 flex items-center justify-center">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>
                        </div>
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-slate-950/80 text-white text-[10px] font-mono tabular-nums">
                          {formatVideoDuration(item.durationSec)}
                        </span>
                      </>
                    )}
                  </button>
                )}

                <div className="p-3 flex-1 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {kindIcon(item.kind)}
                      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        {EVIDENCE_KIND_LABELS[item.kind]}
                      </span>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-medium whitespace-nowrap ${stageStyle(item.workflowStage)}`}>
                      {WORKFLOW_STAGE_LABELS[item.workflowStage]}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                      {item.title}
                    </h3>
                    {item.sectionRef && (
                      <p className="mt-0.5 text-[10px] text-blue-600 dark:text-blue-400">
                        Bagian: {item.sectionRef}
                      </p>
                    )}
                    {item.notes && (
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 line-clamp-3 leading-relaxed">
                        {item.notes}
                      </p>
                    )}
                  </div>

                  <div className="text-[10px] text-slate-400 flex items-center justify-between gap-2 mt-auto pt-1">
                    <span className="truncate">{item.authorName}</span>
                    <span className="whitespace-nowrap tabular-nums">
                      {toMillis(item.createdAt)
                        ? new Date(toMillis(item.createdAt)).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                          })
                        : 'Baru saja'}
                    </span>
                  </div>

                  {/* Action Row */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
                    {item.workflowStage !== 'included' ? (
                      <button
                        type="button"
                        onClick={() => handleAdvanceStage(item)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[10px] font-medium hover:bg-blue-100 dark:hover:bg-blue-900/40"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {item.workflowStage === 'draft' ? 'Verifikasi' : 'Siap Laporan'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRevertStage(item)}
                        title="Kembalikan tahap"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Revisi
                      </button>
                    )}

                    {safeLink && (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Buka
                      </a>
                    )}

                    {!item.driveFileId && item.hasLocalBlob && onRequestDriveUpload && (
                      <button
                        type="button"
                        onClick={() => handleDriveUploadClick(item)}
                        title="Unggah ke Google Drive agar tim dapat memutar lintas perangkat"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <CloudUpload className="w-3 h-3" />
                        Drive
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        aria-label={`Hapus ${item.title}`}
                        className="ml-auto p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Report Workflow Footer */}
      <div className={compact ? 'p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2' : 'flex flex-col sm:flex-row gap-2 pt-2'}>
        <button
          type="button"
          disabled={injecting || evidence.length === 0}
          onClick={handleBuildReportIntoDoc}
          className={`${compact ? 'w-full' : 'flex-1'} inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors`}
        >
          <FilePlus2 className="w-4 h-4" />
          {injecting ? 'Menyusun Laporan...' : 'Jadikan Laporan di File Ini'}
        </button>
        <button
          type="button"
          disabled={evidence.length === 0}
          onClick={handleExportStandaloneReport}
          className={`${compact ? 'w-full' : ''} inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium`}
        >
          <Download className="w-3.5 h-3.5" />
          Unduh Laporan (.docx)
        </button>
      </div>

      {/* Capture Modal */}
      <MediaCaptureModal
        open={captureOpen}
        initialTab={captureTab}
        docId={doc.id}
        docTitle={doc.title}
        uid={uid}
        userName={userName}
        defaultSectionRef={defaultSectionRef}
        onClose={() => setCaptureOpen(false)}
        onSaved={(_id, kind, title) => {
          onNotify?.(`${EVIDENCE_KIND_LABELS[kind]} "${title}" tersimpan instan di "${doc.title}".`);
        }}
      />

      {/* Full Media Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-700 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {previewItem.title}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {EVIDENCE_KIND_LABELS[previewItem.kind]} · {previewItem.authorName} · {formatBytesCompact(previewItem.fileSizeBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Tutup pratinjau media"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-950 flex items-center justify-center min-h-[240px] max-h-[65vh] overflow-hidden">
              {loadingBlob ? (
                <p className="text-xs text-slate-400">Memuat media lokal...</p>
              ) : previewItem.kind === 'video' && previewBlobUrl ? (
                <video src={previewBlobUrl} controls autoPlay className="w-full max-h-[65vh]" />
              ) : previewItem.kind === 'photo' && (previewBlobUrl || previewItem.mediaDataUrl || previewItem.posterDataUrl) ? (
                <img
                  src={previewBlobUrl || previewItem.mediaDataUrl || previewItem.posterDataUrl}
                  alt={previewItem.title}
                  className="max-h-[65vh] object-contain"
                />
              ) : previewItem.posterDataUrl ? (
                <div className="text-center p-6 space-y-3">
                  <img src={previewItem.posterDataUrl} alt={previewItem.title} className="max-h-56 mx-auto rounded-lg" />
                  <p className="text-xs text-slate-300">
                    Video penuh tersimpan lokal di perangkat perekam atau buka tautan Drive di bawah.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-400 p-6">Pratinjau tidak tersedia di perangkat ini.</p>
              )}
            </div>
            {(previewItem.notes || previewItem.driveUrl || previewItem.externalUrl) && (
              <div className="p-4 text-xs space-y-2 border-t border-slate-200 dark:border-slate-800">
                {previewItem.notes && (
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{previewItem.notes}</p>
                )}
                {(previewItem.driveUrl || previewItem.externalUrl) && (
                  <a
                    href={normalizeHttpUrl(previewItem.driveUrl || previewItem.externalUrl || '') || '#'}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-medium hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka di Google Drive / Tautan Asli
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
