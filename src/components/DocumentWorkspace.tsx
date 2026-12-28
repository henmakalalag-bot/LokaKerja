import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Compass,
  FileText,
  History,
  MessageSquare,
  Presentation,
  Save,
  Send,
  Table2,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  DEPARTMENTS,
  type CadData,
  type CollaboratorPresence,
  type Department,
  type DocumentComment,
  type DocumentEvidence,
  type DocumentVersion,
  type SlidesData,
  type WorkbookData,
  type WorkspaceDoc,
} from '../types/workspace';
import {
  addDocComment,
  deleteDocComment,
  fetchDocVersions,
  saveDocVersionSnapshot,
  subscribeDocComments,
  subscribeDocEvidence,
  toMillis,
  toggleCommentResolved,
} from '../services/firestoreRepo';
import { parsePresenceList, realtimeClient } from '../services/realtimeClient';
import {
  buildEvidenceReportHtml,
  buildEvidenceSummarySlide,
  mergeEvidenceSheetIntoWorkbook,
} from '../utils/evidenceReport';
import { getDocMimeType, getDocTypeLabel } from '../utils/templates';
import { getInitials, pickColorFromUid } from '../utils/validation';
import { WordEditor } from './WordEditor';
import { ExcelEditor } from './ExcelEditor';
import { PowerPointEditor } from './PowerPointEditor';
import { CadEditor } from './CadEditor';
import { EvidencePanel } from './EvidencePanel';

interface DocumentWorkspaceProps {
  doc: WorkspaceDoc;
  uid: string;
  userName: string;
  userDepartment: Department;
  isOnline: boolean;
  canDeleteFiles?: boolean;
  onBack: () => void;
  onSaveDoc: (
    docId: string,
    updates: Partial<Pick<WorkspaceDoc, 'title' | 'department' | 'visibility' | 'wordHtml' | 'workbookData' | 'slidesData' | 'cadData' | 'version'>>
  ) => Promise<void>;
  onSyncBlobToDrive: (doc: WorkspaceDoc, blob: Blob, mimeType: string) => void;
  onRequestEvidenceDriveUpload?: (doc: WorkspaceDoc, item: DocumentEvidence, blob: Blob) => void;
  onNotify?: (msg: string) => void;
}

export const DocumentWorkspace: React.FC<DocumentWorkspaceProps> = ({
  doc,
  uid,
  userName,
  userDepartment,
  isOnline,
  canDeleteFiles = false,
  onBack,
  onSaveDoc,
  onSyncBlobToDrive,
  onRequestEvidenceDriveUpload,
  onNotify,
}) => {
  const [title, setTitle] = useState(doc.title);
  const [department, setDepartment] = useState<Department>(doc.department);
  const [visibility, setVisibility] = useState(doc.visibility);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [sidePanel, setSidePanel] = useState<'none' | 'evidence' | 'comments' | 'history'>('none');
  const [collaborators, setCollaborators] = useState<CollaboratorPresence[]>([]);
  const [comments, setComments] = useState<DocumentComment[]>([]);
  const [evidence, setEvidence] = useState<DocumentEvidence[]>([]);
  const [newComment, setNewComment] = useState('');
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [versionLabel, setVersionLabel] = useState('');

  const [remoteWord, setRemoteWord] = useState<{ html: string; version: number; senderName: string } | null>(null);
  const [remoteWorkbook, setRemoteWorkbook] = useState<{ workbook: WorkbookData; version: number; senderName: string } | null>(null);
  const [remoteSlides, setRemoteSlides] = useState<{ slides: SlidesData; version: number; senderName: string } | null>(null);
  const [remoteCad, setRemoteCad] = useState<{ cad: CadData; version: number; senderName: string } | null>(null);

  const versionRef = useRef(doc.version);
  const debounceTimerRef = useRef<number | null>(null);
  const latestPayloadRef = useRef<Partial<WorkspaceDoc>>({});

  useEffect(() => {
    setTitle(doc.title);
    setDepartment(doc.department);
    setVisibility(doc.visibility);
    versionRef.current = doc.version;
  }, [doc.id, doc.title, doc.department, doc.visibility, doc.version]);

  // WebSocket room join & live delta subscription
  useEffect(() => {
    const roomId = `doc:${doc.id}`;
    realtimeClient.joinRoom(roomId, {
      uid,
      name: userName,
      initials: getInitials(userName),
      color: pickColorFromUid(uid),
      department: userDepartment,
    });

    const unsub = realtimeClient.subscribe((msg) => {
      if (msg.roomId !== roomId) return;
      if (msg.type === 'room:state' || msg.type === 'presence:update') {
        const list = parsePresenceList(msg.users).filter((u) => u.uid !== uid || u.clientId !== realtimeClient.getClientId());
        setCollaborators(list);
      } else if (msg.type === 'doc:delta' && msg.delta && typeof msg.delta === 'object') {
        const delta = msg.delta as Record<string, unknown>;
        const senderName = String(msg.senderName || 'Rekan Tim');
        const ver = Number(delta.version || Date.now());
        if (typeof delta.title === 'string') setTitle(delta.title);
        if (typeof delta.wordHtml === 'string') {
          setRemoteWord({ html: delta.wordHtml, version: ver, senderName });
        }
        if (delta.workbookData) {
          setRemoteWorkbook({ workbook: delta.workbookData as WorkbookData, version: ver, senderName });
        }
        if (delta.slidesData) {
          setRemoteSlides({ slides: delta.slidesData as SlidesData, version: ver, senderName });
        }
        if (delta.cadData) {
          setRemoteCad({ cad: delta.cadData as CadData, version: ver, senderName });
        }
      }
    });

    return () => {
      unsub();
      realtimeClient.leaveRoom();
    };
  }, [doc.id, uid, userName, userDepartment]);

  // Comments live subscription
  useEffect(() => {
    return subscribeDocComments(doc.id, setComments);
  }, [doc.id]);

  // Evidence (documentation & video) live subscription
  useEffect(() => {
    return subscribeDocEvidence(doc.id, setEvidence);
  }, [doc.id]);

  // Load version history when opened
  useEffect(() => {
    if (sidePanel === 'history') {
      fetchDocVersions(doc.id).then(setVersions).catch(() => setVersions([]));
    }
  }, [sidePanel, doc.id]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const scheduleSave = (patch: Partial<WorkspaceDoc>, broadcastDelta = true) => {
    const nextVersion = versionRef.current + 1;
    versionRef.current = nextVersion;
    latestPayloadRef.current = { ...latestPayloadRef.current, ...patch, version: nextVersion };

    if (broadcastDelta) {
      realtimeClient.sendDelta({ ...patch, version: nextVersion });
    }

    setSaveState(isOnline ? 'saving' : 'offline');
    if (debounceTimerRef.current !== null) clearTimeout(debounceTimerRef.current);

    debounceTimerRef.current = window.setTimeout(async () => {
      const toFlush = { ...latestPayloadRef.current };
      latestPayloadRef.current = {};
      try {
        await onSaveDoc(doc.id, toFlush);
        setSaveState(isOnline ? 'saved' : 'offline');
      } catch {
        setSaveState('offline');
      }
    }, 1200);
  };

  const handleManualSaveSnapshot = async () => {
    await saveDocVersionSnapshot(
      { ...doc, title, version: versionRef.current },
      uid,
      userName,
      versionLabel.trim() || `Cuplikan v${versionRef.current}`
    );
    setVersionLabel('');
    const list = await fetchDocVersions(doc.id);
    setVersions(list);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = newComment.trim();
    if (!text) return;
    await addDocComment({
      docId: doc.id,
      authorId: uid,
      authorName: userName,
      body: text,
      sectionRef: `${getDocTypeLabel(doc.type)}`,
    });
    setNewComment('');
  };

  const handleInjectEvidenceIntoDoc = async (items: DocumentEvidence[]) => {
    if (doc.type === 'word') {
      const currentHtml = (latestPayloadRef.current.wordHtml as string | undefined) ?? doc.wordHtml ?? '';
      const reportHtml = buildEvidenceReportHtml(title, items);
      const nextHtml = `${currentHtml}\n<p><br/></p>\n${reportHtml}`.slice(0, 118000);
      setRemoteWord({ html: nextHtml, version: Date.now(), senderName: 'Alur Dokumentasi' });
      scheduleSave({ wordHtml: nextHtml });
    } else if (doc.type === 'excel' && doc.workbookData) {
      const currentWb = (latestPayloadRef.current.workbookData as WorkbookData | undefined) ?? doc.workbookData;
      const nextWb = mergeEvidenceSheetIntoWorkbook(currentWb, items);
      setRemoteWorkbook({ workbook: nextWb, version: Date.now(), senderName: 'Alur Dokumentasi' });
      scheduleSave({ workbookData: nextWb });
    } else if (doc.type === 'powerpoint' && doc.slidesData) {
      const currentSlides = (latestPayloadRef.current.slidesData as SlidesData | undefined) ?? doc.slidesData;
      const newSlide = buildEvidenceSummarySlide(title, items);
      const nextSlides: SlidesData = {
        ...currentSlides,
        slides: [...currentSlides.slides, newSlide],
      };
      setRemoteSlides({ slides: nextSlides, version: Date.now(), senderName: 'Alur Dokumentasi' });
      scheduleSave({ slidesData: nextSlides });
    } else if (doc.type === 'cad' && doc.cadData) {
      const currentCad = (latestPayloadRef.current.cadData as CadData | undefined) ?? doc.cadData;
      const textLayerId = currentCad.layers.find((l) => l.id === 'layer_text')?.id || currentCad.activeLayerId;
      const noteText = `LAPORAN DOKUMENTASI: ${items.length} bukti (${items.slice(0, 3).map((i) => i.title).join(', ')})`;
      const nextCad: CadData = {
        ...currentCad,
        entities: [
          ...currentCad.entities,
          {
            id: `evnote_${Date.now().toString(36)}`,
            kind: 'text',
            layerId: textLayerId,
            x1: 120,
            y1: 455,
            text: noteText.slice(0, 120),
            fontSize: 12,
          },
        ],
      };
      setRemoteCad({ cad: nextCad, version: Date.now(), senderName: 'Alur Dokumentasi' });
      scheduleSave({ cadData: nextCad });
    }
  };

  const docIcon =
    doc.type === 'word' ? (
      <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
    ) : doc.type === 'excel' ? (
      <Table2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
    ) : doc.type === 'cad' ? (
      <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
    ) : (
      <Presentation className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
    );

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] lg:h-screen bg-slate-50 dark:bg-[#0B1120]">
      {/* Editor Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali ke daftar dokumen"
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          {docIcon}
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                scheduleSave({ title: e.target.value });
              }}
              aria-label="Judul dokumen"
              className="w-full max-w-md bg-transparent font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-600 rounded px-1 -mx-1 truncate"
            />
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>{getDocTypeLabel(doc.type)}</span>
              <span aria-hidden="true">·</span>
              <select
                aria-label="Departemen dokumen"
                value={department}
                onChange={(e) => {
                  const dept = e.target.value as Department;
                  setDepartment(dept);
                  scheduleSave({ department: dept }, false);
                }}
                className="bg-transparent text-[11px] text-slate-600 dark:text-slate-300 focus:outline-none cursor-pointer"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d} className="bg-white dark:bg-slate-900">
                    {d}
                  </option>
                ))}
              </select>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  const next = visibility === 'team' ? 'private' : 'team';
                  setVisibility(next);
                  scheduleSave({ visibility: next }, false);
                }}
                className="hover:text-slate-900 dark:hover:text-white"
              >
                {visibility === 'team' ? 'Akses Tim' : 'Pribadi'}
              </button>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                {saveState === 'offline' ? (
                  <>
                    <CloudOff className="w-3 h-3 text-amber-500" />
                    Tersimpan lokal
                  </>
                ) : saveState === 'saving' ? (
                  <>
                    <Clock className="w-3 h-3 text-blue-500" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <Cloud className="w-3 h-3 text-emerald-500" />
                    Tersimpan di cloud
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {collaborators.length > 0 && (
            <div className="flex items-center -space-x-1.5 mr-1" aria-label="Kolaborator aktif">
              {collaborators.slice(0, 4).map((c) => (
                <div
                  key={c.clientId}
                  title={`${c.name} (${c.department})`}
                  className="w-7 h-7 rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center text-[10px] font-semibold text-white"
                  style={{ backgroundColor: c.color }}
                >
                  {c.initials}
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setSidePanel((p) => (p === 'evidence' ? 'none' : 'evidence'))}
            aria-label="Panel dokumentasi dan video"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              sidePanel === 'evidence'
                ? 'border-rose-600 text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Dokumentasi</span>
            <span className="tabular-nums">({evidence.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSidePanel((p) => (p === 'comments' ? 'none' : 'comments'))}
            aria-label="Panel komentar"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              sidePanel === 'comments'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Komentar</span>
            <span className="tabular-nums">({comments.filter((c) => !c.resolved).length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSidePanel((p) => (p === 'history' ? 'none' : 'history'))}
            aria-label="Panel riwayat versi"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              sidePanel === 'history'
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Riwayat</span>
          </button>
        </div>
      </header>

      {/* Main Editor + Side Drawer */}
      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 min-w-0 overflow-hidden">
          {doc.type === 'word' && (
            <WordEditor
              title={title}
              initialHtml={doc.wordHtml || '<p></p>'}
              remoteHtmlUpdate={remoteWord}
              collaborators={collaborators}
              onChangeHtml={(html) => scheduleSave({ wordHtml: html })}
              onSaveToDrive={(blob) => onSyncBlobToDrive({ ...doc, title }, blob, getDocMimeType('word'))}
              onCursorInfo={(info) => realtimeClient.updateCursor({ cursorInfo: info })}
              hasDriveLink={Boolean(doc.driveFileId)}
            />
          )}
          {doc.type === 'excel' && doc.workbookData && (
            <ExcelEditor
              title={title}
              initialWorkbook={doc.workbookData}
              remoteWorkbookUpdate={remoteWorkbook}
              collaborators={collaborators}
              onChangeWorkbook={(wb) => scheduleSave({ workbookData: wb })}
              onSaveToDrive={(blob) => onSyncBlobToDrive({ ...doc, title }, blob, getDocMimeType('excel'))}
              onActiveCellChange={(cellKey) => realtimeClient.updateCursor({ activeCell: cellKey })}
              hasDriveLink={Boolean(doc.driveFileId)}
            />
          )}
          {doc.type === 'powerpoint' && doc.slidesData && (
            <PowerPointEditor
              title={title}
              initialSlides={doc.slidesData}
              remoteSlidesUpdate={remoteSlides}
              onChangeSlides={(slides) => scheduleSave({ slidesData: slides })}
              onSaveToDrive={(blob) => onSyncBlobToDrive({ ...doc, title }, blob, getDocMimeType('powerpoint'))}
              onActiveSlideChange={(idx) => realtimeClient.updateCursor({ activeSlide: idx })}
              hasDriveLink={Boolean(doc.driveFileId)}
            />
          )}
          {doc.type === 'cad' && doc.cadData && (
            <CadEditor
              title={title}
              initialCad={doc.cadData}
              remoteCadUpdate={remoteCad}
              collaborators={collaborators}
              onChangeCad={(cad) => scheduleSave({ cadData: cad })}
              onSaveToDrive={(blob) => onSyncBlobToDrive({ ...doc, title }, blob, getDocMimeType('cad'))}
              onCursorInfo={(info) => realtimeClient.updateCursor({ cursorInfo: info })}
              hasDriveLink={Boolean(doc.driveFileId)}
            />
          )}
        </div>

        {sidePanel !== 'none' && (
          <aside className="w-80 sm:w-96 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col shrink-0">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                {sidePanel === 'evidence'
                  ? 'Dokumentasi & Video'
                  : sidePanel === 'comments'
                    ? 'Komentar Tim'
                    : 'Riwayat Versi'}
              </h2>
              <button
                type="button"
                onClick={() => setSidePanel('none')}
                aria-label="Tutup panel samping"
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sidePanel === 'evidence' ? (
              <EvidencePanel
                doc={{ ...doc, title }}
                evidence={evidence}
                uid={uid}
                userName={userName}
                canDeleteFiles={canDeleteFiles}
                compact
                defaultSectionRef={getDocTypeLabel(doc.type)}
                onInjectIntoReport={handleInjectEvidenceIntoDoc}
                onRequestDriveUpload={
                  onRequestEvidenceDriveUpload
                    ? (item, blob) => onRequestEvidenceDriveUpload({ ...doc, title }, item, blob)
                    : undefined
                }
                onNotify={onNotify}
              />
            ) : sidePanel === 'comments' ? (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {comments.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                      Belum ada komentar. Mulai diskusi mengenai isi dokumen ini.
                    </p>
                  ) : (
                    comments.map((c) => (
                      <div
                        key={c.id}
                        className={`pb-4 border-b border-slate-100 dark:border-slate-800 ${c.resolved ? 'opacity-60' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {c.authorName}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleCommentResolved(doc.id, c.id, !c.resolved)}
                              title={c.resolved ? 'Buka kembali' : 'Tandai selesai'}
                              aria-label={c.resolved ? 'Buka kembali komentar' : 'Tandai komentar selesai'}
                              className="p-1 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            {c.authorId === uid && (
                              <button
                                type="button"
                                onClick={() => deleteDocComment(doc.id, c.id)}
                                aria-label="Hapus komentar"
                                className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {c.body}
                        </p>
                        {c.resolved && (
                          <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                            Diselesaikan
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={handleAddComment} className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
                  <input
                    type="text"
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Tulis komentar..."
                    aria-label="Tulis komentar baru"
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    aria-label="Kirim komentar"
                    className="p-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
                  <input
                    type="text"
                    value={versionLabel}
                    onChange={(e) => setVersionLabel(e.target.value)}
                    placeholder="Label cuplikan (mis. Revisi Final)"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={handleManualSaveSnapshot}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white py-2 text-xs font-medium transition-colors"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Simpan Cuplikan Versi
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {versions.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                      Belum ada cuplikan versi tersimpan.
                    </p>
                  ) : (
                    versions.map((v) => (
                      <div key={v.id} className="pb-3 border-b border-slate-100 dark:border-slate-800">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">{v.label}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {v.authorName} · {toMillis(v.createdAt) ? new Date(toMillis(v.createdAt)).toLocaleString('id-ID') : 'Baru saja'}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            if (v.wordHtml !== undefined) {
                              setRemoteWord({ html: v.wordHtml, version: Date.now(), senderName: 'Riwayat' });
                              scheduleSave({ wordHtml: v.wordHtml });
                            } else if (v.workbookData) {
                              setRemoteWorkbook({ workbook: v.workbookData, version: Date.now(), senderName: 'Riwayat' });
                              scheduleSave({ workbookData: v.workbookData });
                            } else if (v.slidesData) {
                              setRemoteSlides({ slides: v.slidesData, version: Date.now(), senderName: 'Riwayat' });
                              scheduleSave({ slidesData: v.slidesData });
                            } else if (v.cadData) {
                              setRemoteCad({ cad: v.cadData, version: Date.now(), senderName: 'Riwayat' });
                              scheduleSave({ cadData: v.cadData });
                            }
                          }}
                          className="mt-2 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          Pulihkan versi ini
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
