import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  CheckSquare,
  Clock,
  Compass,
  FileText,
  FolderOpen,
  HardDrive,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Presentation,
  Search,
  Settings,
  Sun,
  Table2,
  Trash2,
  UserCheck,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DEPARTMENTS,
  type ActiveTimerState,
  type AllowedEmailRecord,
  type AppNotification,
  type AppView,
  type AttendanceRecord,
  type CadData,
  type Department,
  type DocType,
  type DocumentEvidence,
  type DriveFileItem,
  type EmployeeRecord,
  type SlidesData,
  type TaskPriority,
  type TaskStatus,
  type TeamMember,
  type TeamRoleRecord,
  type TimeEntry,
  type UserProfilePrivate,
  type WorkbookData,
  type WorkspaceDoc,
  type WorkspaceTask,
} from './types/workspace';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
  testFirestoreConnection,
} from './services/firebase';
import {
  checkEmailAllowed,
  checkOutAttendance,
  createNotification,
  createTask,
  createWorkspaceDocument,
  deleteNotification,
  deleteTask,
  deleteWorkspaceDocument,
  ensureUserProfiles,
  fetchTeamMembers,
  logTimeEntry,
  markAttendance,
  markNotificationRead,
  subscribeAttendanceByDate,
  subscribeDocuments,
  subscribeEmployees,
  subscribeMyEmailAccess,
  subscribeNotifications,
  subscribeTasks,
  subscribeTeamMembers,
  subscribeTeamRoles,
  subscribeTimeEntries,
  toMillis,
  updateDocEvidence,
  updateTaskFields,
  updateUserPreferences,
  updateWorkspaceDocument,
} from './services/firestoreRepo';
import {
  ATTENDANCE_STATUS_META,
  formatClockTime,
  getTodayDateKey,
  getUserWorkGroup,
  isPermanentAdmin,
  isUserAttendanceAdmin,
  mergeEmployeeRoster,
} from './utils/attendance';
import { deleteAllDocBlobsLocal } from './services/mediaStore';
import {
  buildEvidenceReportHtml,
  buildEvidenceSummarySlide,
  mergeEvidenceSheetIntoWorkbook,
} from './utils/evidenceReport';
import { importDxfToCadData } from './utils/cadDxf';
import {
  DriveAuthError,
  detectDocTypeFromMime,
  downloadDriveFileAsArrayBuffer,
  updateDriveFileContent,
  uploadNewDriveFile,
} from './services/googleDrive';
import {
  importDocxArrayBuffer,
  importPptxArrayBuffer,
  importXlsxArrayBuffer,
} from './utils/officeIO';
import {
  computeDeadlineAlerts,
  computeKPIs,
  formatDurationFromSeconds,
  formatMinutesCompact,
} from './utils/analytics';
import {
  clearOfflineQueue,
  enqueueMutation,
  loadOfflineQueue,
  saveOfflineQueue,
  type OfflineMutation,
} from './utils/offlineQueue';
import { getDocExtension, getDocTypeLabel } from './utils/templates';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignedOutLanding } from './components/SignedOutLanding';
import { DocumentWorkspace } from './components/DocumentWorkspace';
import { DriveView } from './components/DriveView';
import { TasksView } from './components/TasksView';
import { AnalyticsView } from './components/AnalyticsView';
import { ChatView } from './components/ChatView';
import { SettingsView } from './components/SettingsView';
import { MediaHubView } from './components/MediaHubView';
import { AttendanceView } from './components/AttendanceView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AccessDeniedScreen } from './components/AccessDeniedScreen';

interface PendingDriveSync {
  doc: WorkspaceDoc;
  blob: Blob;
  mimeType: string;
}

interface PendingEvidenceDriveUpload {
  doc: WorkspaceDoc;
  item: DocumentEvidence;
  blob: Blob;
}

function WorkspaceApp() {
  const isOnline = useOnlineStatus();
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  // Auth & allowlist states
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfilePrivate | null>(null);
  const [accessStatus, setAccessStatus] = useState<'checking' | 'allowed' | 'denied'>('checking');
  const [accessReason, setAccessReason] = useState<'unregistered' | 'inactive' | 'unverified'>('unregistered');
  const [allowlistRecord, setAllowlistRecord] = useState<AllowedEmailRecord | null>(null);
  const [recheckingAccess, setRecheckingAccess] = useState(false);

  // Navigation & data states
  const [activeView, setActiveView] = useState<AppView>('home');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const [docs, setDocs] = useState<WorkspaceDoc[]>([]);
  const [tasks, setTasks] = useState<WorkspaceTask[]>([]);
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [manualEmployees, setManualEmployees] = useState<EmployeeRecord[]>([]);
  const [teamRoles, setTeamRoles] = useState<TeamRoleRecord[]>([]);
  const [todayAttendance, setTodayAttendance] = useState<AttendanceRecord[]>([]);
  const [quickAttendanceBusy, setQuickAttendanceBusy] = useState(false);
  const todayKey = useMemo(() => getTodayDateKey(), []);

  // Filters & modals
  const [docSearch, setDocSearch] = useState('');
  const [docTypeFilter, setDocTypeFilter] = useState<'all' | DocType>('all');
  const [docDeptFilter, setDocDeptFilter] = useState<'Semua' | Department>('Semua');
  const [showNewDocModal, setShowNewDocModal] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocType, setNewDocType] = useState<DocType>('word');
  const [newDocDept, setNewDocDept] = useState<Department>('Produk');
  const [deleteDocTarget, setDeleteDocTarget] = useState<WorkspaceDoc | null>(null);
  const [pendingDriveSync, setPendingDriveSync] = useState<PendingDriveSync | null>(null);
  const [pendingEvidenceUpload, setPendingEvidenceUpload] = useState<PendingEvidenceDriveUpload | null>(null);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Offline queue state
  const [offlineQueue, setOfflineQueue] = useState<OfflineMutation[]>(() => loadOfflineQueue());

  // Active Time Tracker state
  const [activeTimer, setActiveTimer] = useState<ActiveTimerState | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const deadlineNotifiedRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  // Theme toggle synchronized with <html> & localStorage
  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('lokakerja_theme', next ? 'dark' : 'light');
      } catch {
        // Ignore
      }
      if (user?.uid) {
        updateUserPreferences(user.uid, { theme: next ? 'dark' : 'light' }).catch(() => {});
      }
      return next;
    });
  }, [user?.uid]);

  const verifyAndLoadUser = useCallback(async (signedInUser: User) => {
    const email = signedInUser.email || '';
    if (!isPermanentAdmin(email) && !signedInUser.emailVerified) {
      setProfile(null);
      setAllowlistRecord(null);
      setAccessReason('unverified');
      setAccessStatus('denied');
      setIsCheckingAuth(false);
      return;
    }

    try {
      const check = await checkEmailAllowed(email);
      if (!check.allowed) {
        setProfile(null);
        setAllowlistRecord(check.record || null);
        setAccessReason(check.record ? 'inactive' : 'unregistered');
        setAccessStatus('denied');
        setIsCheckingAuth(false);
        return;
      }

      setAllowlistRecord(check.record || null);
      setAccessStatus('allowed');
      const prof = await ensureUserProfiles({
        uid: signedInUser.uid,
        email,
        displayName: signedInUser.displayName || email.split('@')[0] || 'Pengguna',
        photoURL: signedInUser.photoURL || '',
      });
      setProfile(prof);
      setNewDocDept(prof.department);
    } catch (err) {
      console.error('Failed to verify email allowlist or ensure profile:', err);
      setProfile(null);
      setAccessReason('unregistered');
      setAccessStatus('denied');
    } finally {
      setIsCheckingAuth(false);
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = initAuth(
      async (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token || getAccessToken());
        setNeedsAuth(false);
        setIsCheckingAuth(true);
        await verifyAndLoadUser(signedInUser);
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setProfile(null);
        setAllowlistRecord(null);
        setAccessStatus('checking');
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsub;
  }, [verifyAndLoadUser]);

  // Live allowlist watcher: revokes access immediately if admin disables or deletes email
  useEffect(() => {
    if (!user?.email || isPermanentAdmin(user.email) || !user.emailVerified) return;
    const unsub = subscribeMyEmailAccess(user.email, (status) => {
      if (!status.allowed) {
        setAllowlistRecord(status.record || null);
        setAccessReason(status.record ? 'inactive' : 'unregistered');
        setAccessStatus('denied');
        setProfile(null);
        setActiveDocId(null);
        setDocs([]);
        setTasks([]);
        setTimeEntries([]);
        setNotifications([]);
        setTeamMembers([]);
        setTeamRoles([]);
        setManualEmployees([]);
        setTodayAttendance([]);
      } else {
        setAllowlistRecord(status.record || null);
      }
    });
    return () => unsub();
  }, [user?.email, user?.emailVerified]);

  // Subscribe to Firestore collections ONLY when authenticated AND allowed
  const uid = user?.uid;
  useEffect(() => {
    if (!uid || accessStatus !== 'allowed') return;
    void testFirestoreConnection();
    const unsubDocs = subscribeDocuments(uid, setDocs);
    const unsubTasks = subscribeTasks(uid, setTasks);
    const unsubTime = subscribeTimeEntries(uid, setTimeEntries);
    const unsubNotifs = subscribeNotifications(uid, setNotifications);
    const unsubTeam = subscribeTeamMembers(setTeamMembers);
    const unsubRoles = subscribeTeamRoles(setTeamRoles);
    const unsubEmployees = subscribeEmployees(setManualEmployees);
    const unsubAttendance = subscribeAttendanceByDate(todayKey, setTodayAttendance);

    return () => {
      unsubDocs();
      unsubTasks();
      unsubTime();
      unsubNotifs();
      unsubTeam();
      unsubRoles();
      unsubEmployees();
      unsubAttendance();
    };
  }, [uid, todayKey, accessStatus]);

  // Automated deadline notifications check
  useEffect(() => {
    if (!uid || accessStatus !== 'allowed' || tasks.length === 0) return;
    const alerts = computeDeadlineAlerts(tasks, Date.now(), 2);
    for (const alert of alerts.slice(0, 3)) {
      const key = `${alert.taskId}:${alert.severity}`;
      if (deadlineNotifiedRef.current.has(key)) continue;
      deadlineNotifiedRef.current.add(key);
      const alreadyExists = notifications.some(
        (n) => n.type === 'deadline' && n.linkId === alert.taskId
      );
      if (!alreadyExists) {
        createNotification({
          recipientId: uid,
          type: 'deadline',
          title:
            alert.severity === 'overdue'
              ? 'Tugas melewati tenggat'
              : alert.severity === 'today'
                ? 'Tenggat tugas hari ini'
                : 'Tenggat tugas mendekat',
          body: `"${alert.title}" (${alert.department}) jatuh tempo ${alert.dueDate}.`,
          linkType: 'task',
          linkId: alert.taskId,
        }).catch(() => {});
      }
    }
  }, [uid, accessStatus, tasks, notifications]);

  // Active timer ticker
  useEffect(() => {
    if (!activeTimer) {
      setElapsedSeconds(0);
      return;
    }
    const updateElapsed = () => {
      const runDelta = activeTimer.running ? Math.floor((Date.now() - activeTimer.startedAt) / 1000) : 0;
      setElapsedSeconds(activeTimer.accumulatedSeconds + runDelta);
    };
    updateElapsed();
    if (!activeTimer.running) return;
    const interval = window.setInterval(updateElapsed, 1000);
    return () => clearInterval(interval);
  }, [activeTimer]);

  // Offline mutation flush helper
  const flushOfflineQueue = useCallback(async () => {
    if (!uid || !isOnline) return;
    const pending = loadOfflineQueue();
    if (pending.length === 0) return;

    const failed: OfflineMutation[] = [];
    let syncedCount = 0;

    for (const item of pending) {
      try {
        if (item.collection === 'documents' && item.action === 'update') {
          await updateWorkspaceDocument(
            item.docId,
            uid,
            profile?.displayName || user?.displayName || 'Pengguna',
            {
              ...(item.payload as Partial<WorkspaceDoc>),
              version: Number(item.payload.version || 1),
            }
          );
          syncedCount++;
        } else if (item.collection === 'tasks' && item.action === 'update') {
          await updateTaskFields(item.docId, item.payload);
          syncedCount++;
        }
      } catch {
        failed.push(item);
      }
    }

    if (failed.length === 0) {
      clearOfflineQueue();
      setOfflineQueue([]);
    } else {
      saveOfflineQueue(failed);
      setOfflineQueue(failed);
    }

    if (syncedCount > 0) {
      showToast(`${syncedCount} perubahan offline berhasil disinkronkan.`);
      createNotification({
        recipientId: uid,
        type: 'sync',
        title: 'Sinkronisasi offline selesai',
        body: `${syncedCount} perubahan lokal berhasil disimpan kembali ke cloud.`,
      }).catch(() => {});
    }
  }, [uid, isOnline, profile?.displayName, user?.displayName, showToast]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0 && uid && accessStatus === 'allowed') {
      void flushOfflineQueue();
    }
  }, [isOnline, uid, accessStatus, offlineQueue.length, flushOfflineQueue]);

  // Auth handlers
  const handleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const res = await googleSignIn();
      setIsCheckingAuth(true);
      setAccessStatus('checking');
      setUser(res.user);
      setAccessToken(res.accessToken);
      setNeedsAuth(false);
    } catch {
      setAuthNotice('Proses masuk dibatalkan atau pop-up diblokir. Izinkan pop-up lalu coba kembali.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleReconnectDrive = async () => {
    try {
      const res = await googleSignIn();
      setAccessToken(res.accessToken);
      showToast('Google Drive berhasil terhubung kembali.');
    } catch {
      showToast('Gagal menghubungkan Google Drive. Silakan coba lagi.');
    }
  };

  const handleSignOut = async () => {
    await logout();
    clearAccessToken();
    setActiveDocId(null);
    setActiveView('home');
    setAllowlistRecord(null);
    setAccessStatus('checking');
    setDocs([]);
    setTasks([]);
    setTimeEntries([]);
    setNotifications([]);
    setTeamMembers([]);
    setTeamRoles([]);
    setManualEmployees([]);
    setTodayAttendance([]);
  };

  const handleRecheckAccess = async () => {
    if (!user) return;
    setRecheckingAccess(true);
    try {
      await verifyAndLoadUser(user);
    } finally {
      setRecheckingAccess(false);
    }
  };

  // Document actions
  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !newDocTitle.trim()) return;
    const created = await createWorkspaceDocument({
      uid,
      userName: profile?.displayName || user?.displayName || 'Pengguna',
      title: newDocTitle.trim(),
      type: newDocType,
      department: newDocDept,
    });
    setNewDocTitle('');
    setShowNewDocModal(false);
    setActiveDocId(created.id);
    showToast(`Dokumen "${created.title}" berhasil dibuat.`);
  };

  const handleSaveDoc = async (
    docId: string,
    updates: Partial<Pick<WorkspaceDoc, 'title' | 'department' | 'visibility' | 'wordHtml' | 'workbookData' | 'slidesData' | 'cadData' | 'version'>>
  ) => {
    if (!uid) return;
    if (!isOnline) {
      const nextQ = enqueueMutation(loadOfflineQueue(), {
        id: `q_${Date.now()}`,
        collection: 'documents',
        action: 'update',
        docId,
        payload: updates as Record<string, unknown>,
        createdAt: Date.now(),
      });
      saveOfflineQueue(nextQ);
      setOfflineQueue(nextQ);
      return;
    }

    await updateWorkspaceDocument(
      docId,
      uid,
      profile?.displayName || user?.displayName || 'Pengguna',
      {
        ...updates,
        version: updates.version || 1,
      }
    );
  };

  const handleImportDriveFile = async (file: DriveFileItem) => {
    if (!uid) return;
    const token = accessToken || getAccessToken();
    if (!token) {
      await handleReconnectDrive();
      return;
    }
    try {
      const buf = await downloadDriveFileAsArrayBuffer(token, file);
      const kind = detectDocTypeFromMime(file.mimeType, file.name);
      const titleClean = file.name.replace(/\.(docx?|xlsx?|pptx?|csv|dxf|dwg)$/i, '');

      let created: WorkspaceDoc;
      if (kind === 'word') {
        const html = await importDocxArrayBuffer(buf);
        created = await createWorkspaceDocument({
          uid,
          userName: profile?.displayName || user?.displayName || 'Pengguna',
          title: titleClean,
          type: 'word',
          department: profile?.department || 'Produk',
          driveFileId: file.id,
          driveName: file.name,
          wordHtml: html,
        });
      } else if (kind === 'excel') {
        const wb = importXlsxArrayBuffer(buf);
        created = await createWorkspaceDocument({
          uid,
          userName: profile?.displayName || user?.displayName || 'Pengguna',
          title: titleClean,
          type: 'excel',
          department: profile?.department || 'Produk',
          driveFileId: file.id,
          driveName: file.name,
          workbookData: wb,
        });
      } else if (kind === 'cad') {
        let cadData: CadData | undefined;
        if (file.name.toLowerCase().endsWith('.dxf')) {
          const text = new TextDecoder().decode(buf);
          cadData = importDxfToCadData(text);
        }
        created = await createWorkspaceDocument({
          uid,
          userName: profile?.displayName || user?.displayName || 'Pengguna',
          title: titleClean,
          type: 'cad',
          department: profile?.department || 'Produk',
          driveFileId: file.id,
          driveName: file.name,
          cadData,
        });
      } else {
        const slides = await importPptxArrayBuffer(buf);
        created = await createWorkspaceDocument({
          uid,
          userName: profile?.displayName || user?.displayName || 'Pengguna',
          title: titleClean,
          type: 'powerpoint',
          department: profile?.department || 'Produk',
          driveFileId: file.id,
          driveName: file.name,
          slidesData: slides,
        });
      }

      setActiveDocId(created.id);
      createNotification({
        recipientId: uid,
        type: 'drive',
        title: 'File Google Drive dibuka',
        body: `"${file.name}" berhasil diimpor ke editor ${getDocTypeLabel(kind)}.`,
        linkType: 'doc',
        linkId: created.id,
      }).catch(() => {});
    } catch (err) {
      if (err instanceof DriveAuthError) {
        showToast(err.message);
        await handleReconnectDrive();
      } else {
        showToast(err instanceof Error ? err.message : 'Gagal membuka file dari Drive.');
      }
    }
  };

  const executeConfirmedDriveSync = async () => {
    if (!pendingDriveSync || !uid) return;
    const token = accessToken || getAccessToken();
    if (!token) {
      setPendingDriveSync(null);
      await handleReconnectDrive();
      return;
    }

    setSyncingDrive(true);
    try {
      const { doc, blob, mimeType } = pendingDriveSync;
      const filename = `${doc.title.replace(/[^\w\- ]+/g, '_') || 'dokumen'}${getDocExtension(doc.type)}`;
      let driveResult: DriveFileItem;

      if (doc.driveFileId) {
        driveResult = await updateDriveFileContent(token, doc.driveFileId, mimeType, blob);
      } else {
        driveResult = await uploadNewDriveFile(token, filename, mimeType, blob);
        await updateWorkspaceDocument(
          doc.id,
          uid,
          profile?.displayName || user?.displayName || 'Pengguna',
          {
            driveFileId: driveResult.id,
            driveName: driveResult.name,
            version: doc.version + 1,
          }
        );
      }

      showToast(`"${driveResult.name}" berhasil disimpan ke Google Drive.`);
      createNotification({
        recipientId: uid,
        type: 'drive',
        title: 'Sinkronisasi Google Drive berhasil',
        body: `File "${driveResult.name}" telah diperbarui di Google Drive Anda.`,
        linkType: 'doc',
        linkId: doc.id,
      }).catch(() => {});
    } catch (err) {
      if (err instanceof DriveAuthError) {
        showToast(err.message);
      } else {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan file ke Google Drive.');
      }
    } finally {
      setSyncingDrive(false);
      setPendingDriveSync(null);
    }
  };

  const executeConfirmedEvidenceDriveUpload = async () => {
    if (!pendingEvidenceUpload || !uid) return;
    const token = accessToken || getAccessToken();
    if (!token) {
      setPendingEvidenceUpload(null);
      await handleReconnectDrive();
      return;
    }

    setSyncingDrive(true);
    try {
      const { doc, item, blob } = pendingEvidenceUpload;
      const ext = item.kind === 'video' ? '.webm' : '.jpg';
      const safeName = item.fileName || `${item.title.replace(/[^\w\- ]+/g, '_') || 'dokumentasi'}${ext}`;
      const mimeType = item.mimeType || blob.type || (item.kind === 'video' ? 'video/webm' : 'image/jpeg');
      const driveResult = await uploadNewDriveFile(token, safeName, mimeType, blob);

      await updateDocEvidence(doc.id, item.id, {
        driveFileId: driveResult.id,
        driveUrl: driveResult.webViewLink || `https://drive.google.com/file/d/${driveResult.id}/view`,
      });
      showToast(`"${item.title}" berhasil diunggah ke Google Drive.`);
      createNotification({
        recipientId: uid,
        type: 'drive',
        title: 'Dokumentasi tersinkron ke Drive',
        body: `"${driveResult.name}" kini terhubung ke file "${doc.title}".`,
        linkType: 'doc',
        linkId: doc.id,
      }).catch(() => {});
    } catch (err) {
      if (err instanceof DriveAuthError) {
        showToast(err.message);
      } else {
        showToast(err instanceof Error ? err.message : 'Gagal mengunggah media ke Google Drive.');
      }
    } finally {
      setSyncingDrive(false);
      setPendingEvidenceUpload(null);
    }
  };

  const handleInjectEvidenceFromHub = async (docItem: WorkspaceDoc, items: DocumentEvidence[]) => {
    if (!uid) return;
    const nextVersion = docItem.version + 1;
    if (docItem.type === 'word') {
      const reportHtml = buildEvidenceReportHtml(docItem.title, items);
      const nextHtml = `${docItem.wordHtml || ''}\n<p><br/></p>\n${reportHtml}`.slice(0, 118000);
      await handleSaveDoc(docItem.id, { wordHtml: nextHtml, version: nextVersion });
    } else if (docItem.type === 'excel' && docItem.workbookData) {
      const nextWb: WorkbookData = mergeEvidenceSheetIntoWorkbook(docItem.workbookData, items);
      await handleSaveDoc(docItem.id, { workbookData: nextWb, version: nextVersion });
    } else if (docItem.type === 'powerpoint' && docItem.slidesData) {
      const newSlide = buildEvidenceSummarySlide(docItem.title, items);
      const nextSlides: SlidesData = {
        ...docItem.slidesData,
        slides: [...docItem.slidesData.slides, newSlide],
      };
      await handleSaveDoc(docItem.id, { slidesData: nextSlides, version: nextVersion });
    } else if (docItem.type === 'cad' && docItem.cadData) {
      const textLayerId = docItem.cadData.layers.find((l) => l.id === 'layer_text')?.id || docItem.cadData.activeLayerId;
      const noteText = `LAPORAN DOKUMENTASI: ${items.length} bukti (${items.slice(0, 3).map((i) => i.title).join(', ')})`;
      const nextCad: CadData = {
        ...docItem.cadData,
        entities: [
          ...docItem.cadData.entities,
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
      await handleSaveDoc(docItem.id, { cadData: nextCad, version: nextVersion });
    }
    setActiveDocId(docItem.id);
    showToast(`Laporan dokumentasi disusun ke "${docItem.title}".`);
  };

  // Timer actions
  const handleStartTimer = (task: WorkspaceTask) => {
    setActiveTimer({
      taskId: task.id,
      taskTitle: task.title,
      department: task.department,
      startedAt: Date.now(),
      accumulatedSeconds: 0,
      running: true,
    });
  };

  const handleToggleTimer = () => {
    setActiveTimer((prev) => {
      if (!prev) return null;
      if (prev.running) {
        return {
          ...prev,
          running: false,
          accumulatedSeconds: prev.accumulatedSeconds + Math.floor((Date.now() - prev.startedAt) / 1000),
        };
      }
      return {
        ...prev,
        running: true,
        startedAt: Date.now(),
      };
    });
  };

  const handleStopAndSaveTimer = async () => {
    if (!activeTimer || !uid) return;
    const totalSec =
      activeTimer.accumulatedSeconds +
      (activeTimer.running ? Math.floor((Date.now() - activeTimer.startedAt) / 1000) : 0);
    const mins = Math.max(1, Math.round(totalSec / 60));
    const task = tasks.find((t) => t.id === activeTimer.taskId);
    setActiveTimer(null);
    await logTimeEntry({
      ownerId: uid,
      userName: profile?.displayName || user?.displayName || 'Pengguna',
      taskId: activeTimer.taskId,
      taskTitle: activeTimer.taskTitle,
      department: activeTimer.department,
      minutes: mins,
      currentLoggedMinutes: task?.loggedMinutes || 0,
      note: 'Dicatat melalui pelacak waktu langsung',
    });
    showToast(`${mins} menit dicatat ke "${activeTimer.taskTitle}".`);
  };

  // Derived data
  const activeDoc = useMemo(() => docs.find((d) => d.id === activeDocId) || null, [docs, activeDocId]);
  const kpis = useMemo(() => computeKPIs(tasks, timeEntries, docs), [tasks, timeEntries, docs]);
  const unreadNotifs = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);
  const isOwnerPermanentAdmin = useMemo(
    () => isPermanentAdmin(user?.email),
    [user?.email]
  );
  const isAttendanceAdmin = useMemo(
    () => isUserAttendanceAdmin(user?.email, teamRoles, user?.uid || ''),
    [user?.email, teamRoles, user?.uid]
  );
  const myWorkGroup = useMemo(() => {
    const uidVal = user?.uid || '';
    const hasExplicitRole = teamRoles.some((r) => r.uid === uidVal);
    if (hasExplicitRole) return getUserWorkGroup(teamRoles, uidVal);
    return allowlistRecord?.workGroup || 'office';
  }, [teamRoles, user?.uid, allowlistRecord?.workGroup]);
  const isFieldOnlyMode = Boolean(user && !isAttendanceAdmin && myWorkGroup === 'field');

  useEffect(() => {
    if (isFieldOnlyMode) {
      setActiveDocId(null);
      setActiveView('attendance');
    }
  }, [isFieldOnlyMode]);

  const syncedRoster = useMemo(
    () => mergeEmployeeRoster(teamMembers, manualEmployees, teamRoles),
    [teamMembers, manualEmployees, teamRoles]
  );
  const myTodayAttendance = useMemo(
    () => (user ? todayAttendance.find((r) => r.employeeId === user.uid) : undefined),
    [todayAttendance, user]
  );

  const handleRefreshRoster = useCallback(async () => {
    const latestMembers = await fetchTeamMembers();
    setTeamMembers(latestMembers);
    return mergeEmployeeRoster(latestMembers, manualEmployees, teamRoles);
  }, [manualEmployees, teamRoles]);

  const handleQuickSelfAttendance = async () => {
    if (!user || !profile) return;
    setQuickAttendanceBusy(true);
    try {
      const displayName = profile.displayName || user.displayName || 'Pengguna';
      if (
        myTodayAttendance &&
        (myTodayAttendance.status === 'present' || myTodayAttendance.status === 'late') &&
        !myTodayAttendance.checkOutAt
      ) {
        await checkOutAttendance({
          employeeId: user.uid,
          employeeName: displayName,
          department: profile.department,
          workGroup: myWorkGroup,
          dateKey: todayKey,
          recordedByUid: user.uid,
          recordedByName: displayName,
          existingRecord: myTodayAttendance,
          isAdminAction: isAttendanceAdmin,
        });
        showToast(`Jam pulang ${displayName} berhasil dicatat.`);
      } else if (!myTodayAttendance || isAttendanceAdmin) {
        await markAttendance({
          employeeId: user.uid,
          employeeName: displayName,
          department: profile.department,
          workGroup: myWorkGroup,
          dateKey: todayKey,
          status: 'present',
          recordedByUid: user.uid,
          recordedByName: displayName,
          existingRecord: myTodayAttendance,
          preserveCheckIn: true,
        });
        showToast(`Absensi hadir ${displayName} berhasil dicatat.`);
      }
    } catch {
      showToast('Gagal menyimpan absensi. Periksa koneksi lalu coba lagi.');
    } finally {
      setQuickAttendanceBusy(false);
    }
  };

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return docs.filter((d) => {
      if (docTypeFilter !== 'all' && d.type !== docTypeFilter) return false;
      if (docDeptFilter !== 'Semua' && d.department !== docDeptFilter) return false;
      if (q && !d.title.toLowerCase().includes(q) && !d.ownerName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [docs, docSearch, docTypeFilter, docDeptFilter]);

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120]">
        <p className="text-sm text-slate-500 dark:text-slate-400">Menyiapkan ruang kerja LokaKerja...</p>
      </div>
    );
  }

  if (needsAuth || !user) {
    return (
      <SignedOutLanding
        onSignIn={handleSignIn}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
      />
    );
  }

  if (accessStatus === 'denied') {
    return (
      <AccessDeniedScreen
        email={user.email || ''}
        reason={accessReason}
        checking={recheckingAccess}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        onRetry={handleRecheckAccess}
        onSignOut={handleSignOut}
      />
    );
  }

  if (accessStatus !== 'allowed') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120]">
        <p className="text-sm text-slate-500 dark:text-slate-400">Memverifikasi izin akses email...</p>
      </div>
    );
  }

  // Dedicated locked shell for Field Workers (Pekerja Lapangan):
  // Can ONLY access personal attendance button + daily/weekly/monthly read-only lists.
  if (isFieldOnlyMode && profile) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
              LokaKerja
            </span>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md border border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-300 whitespace-nowrap">
              Mode Pekerja Lapangan
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </header>
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6">
          <AttendanceView
            profile={profile}
            userEmail={user.email}
            isAdmin={false}
            myWorkGroup="field"
            roster={syncedRoster}
            todayRecords={todayAttendance}
            onRefreshRoster={handleRefreshRoster}
            onNotify={(msg) => showToast(msg)}
          />
        </main>
        {toast && (
          <div
            role="status"
            className="fixed bottom-5 right-5 z-50 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            {toast}
          </div>
        )}
      </div>
    );
  }

  const navItems: { id: AppView; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Beranda', icon: <Home className="w-4 h-4" /> },
    { id: 'documents', label: 'Dokumen', icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'media', label: 'Dokumentasi', icon: <Video className="w-4 h-4" /> },
    { id: 'drive', label: 'Google Drive', icon: <HardDrive className="w-4 h-4" /> },
    { id: 'tasks', label: 'Tugas', icon: <CheckSquare className="w-4 h-4" /> },
    { id: 'attendance', label: 'Absensi', icon: <UserCheck className="w-4 h-4" /> },
    { id: 'analytics', label: 'Analitik', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'chat', label: 'Obrolan', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'settings', label: 'Pengaturan', icon: <Settings className="w-4 h-4" /> },
  ];

  // If inside a document editor, take over the main viewport cleanly
  if (activeDoc) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
        <DocumentWorkspace
          doc={activeDoc}
          uid={user.uid}
          userName={profile?.displayName || user.displayName || 'Pengguna'}
          userDepartment={profile?.department || 'Produk'}
          isOnline={isOnline}
          canDeleteFiles={isOwnerPermanentAdmin}
          onBack={() => setActiveDocId(null)}
          onSaveDoc={handleSaveDoc}
          onSyncBlobToDrive={(docItem, blob, mimeType) =>
            setPendingDriveSync({ doc: docItem, blob, mimeType })
          }
          onRequestEvidenceDriveUpload={(docItem, item, blob) =>
            setPendingEvidenceUpload({ doc: docItem, item, blob })
          }
          onNotify={showToast}
        />

        <ConfirmDialog
          open={Boolean(pendingDriveSync)}
          title={
            pendingDriveSync?.doc.driveFileId
              ? 'Perbarui file di Google Drive?'
              : 'Simpan dokumen baru ke Google Drive?'
          }
          description={
            pendingDriveSync
              ? `Aplikasi akan ${
                  pendingDriveSync.doc.driveFileId ? 'memperbarui isi' : 'mengunggah'
                } "${pendingDriveSync.doc.title}${getDocExtension(pendingDriveSync.doc.type)}" ke Google Drive Anda.`
              : ''
          }
          confirmLabel="Simpan ke Drive"
          busy={syncingDrive}
          onConfirm={executeConfirmedDriveSync}
          onCancel={() => setPendingDriveSync(null)}
        />

        <ConfirmDialog
          open={Boolean(pendingEvidenceUpload)}
          title="Unggah media dokumentasi ke Google Drive?"
          description={
            pendingEvidenceUpload
              ? `File "${pendingEvidenceUpload.item.title}" akan diunggah ke Google Drive Anda agar seluruh tim dapat membukanya lintas perangkat.`
              : ''
          }
          confirmLabel="Unggah ke Drive"
          busy={syncingDrive}
          onConfirm={executeConfirmedEvidenceDriveUpload}
          onCancel={() => setPendingEvidenceUpload(null)}
        />

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-slate-100">
            {toast}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-60 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            LokaKerja
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navigasi ruang kerja">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeView === item.id
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <PWAInstallButton compact />
          <div className="px-2 py-1.5 flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {(profile?.displayName || user.displayName || 'LK').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {profile?.displayName || user.displayName || 'Pengguna'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {profile?.department || 'Produk'}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-base font-bold">LokaKerja</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Tutup menu">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    activeView === item.id
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
              {navItems.find((n) => n.id === activeView)?.label}
            </span>
            {!isOnline && (
              <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 whitespace-nowrap">
                <WifiOff className="w-3.5 h-3.5" />
                Offline
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTimer && (
              <button
                type="button"
                onClick={() => setActiveView('tasks')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900/60 tabular-nums"
              >
                <Clock className="w-3.5 h-3.5" />
                {formatDurationFromSeconds(elapsedSeconds)}
              </button>
            )}

            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifikasi"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors relative"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadNotifs > 9 ? '9+' : unreadNotifs}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed sm:absolute right-4 sm:right-0 top-14 sm:top-11 w-[calc(100vw-2rem)] sm:w-80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                      Notifikasi Otomatis
                    </h2>
                    {unreadNotifs > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await Promise.all(
                            notifications.filter((n) => !n.read).map((n) => markNotificationRead(n.id, true))
                          );
                        }}
                        className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Tandai semua dibaca
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        Belum ada notifikasi baru.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3.5 text-xs ${n.read ? 'opacity-65' : 'bg-blue-50/40 dark:bg-blue-950/15'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">{n.title}</p>
                            <button
                              type="button"
                              onClick={() => deleteNotification(n.id)}
                              aria-label="Hapus notifikasi"
                              className="text-slate-400 hover:text-red-500"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">{n.body}</p>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                            <span>
                              {toMillis(n.createdAt)
                                ? new Date(toMillis(n.createdAt)).toLocaleDateString('id-ID')
                                : 'Baru saja'}
                            </span>
                            {!n.read && (
                              <button
                                type="button"
                                onClick={() => markNotificationRead(n.id, true)}
                                className="text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                Tandai dibaca
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowNewDocModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Dokumen Baru</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 pb-20 lg:pb-8">
          {activeView === 'home' && (
            <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-8">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                  Halo, {(profile?.displayName || user.displayName || 'Rekan').split(' ')[0]}
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Ringkasan dokumen Office kolaboratif, tugas lintas departemen, dan waktu kerja hari ini.
                </p>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                <div className="p-5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Dokumen Aktif</p>
                  <p className="mt-1.5 font-display text-2xl font-bold tabular-nums">{kpis.activeDocs}</p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Tugas Selesai</p>
                  <p className="mt-1.5 font-display text-2xl font-bold tabular-nums">
                    {kpis.completedTasks}/{kpis.totalTasks}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Jam Tercatat</p>
                  <p className="mt-1.5 font-display text-2xl font-bold tabular-nums">{kpis.totalHours} jam</p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Menunggu Sinkron</p>
                  <p className="mt-1.5 font-display text-2xl font-bold tabular-nums">{offlineQueue.length}</p>
                </div>
              </div>

              {/* Quick Attendance Banner synced with Employee Roster */}
              {profile && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        Absensi Hari Ini · {profile.displayName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {myTodayAttendance ? (
                          <>
                            Status:{' '}
                            <strong className="font-medium text-slate-800 dark:text-slate-200">
                              {ATTENDANCE_STATUS_META[myTodayAttendance.status].label}
                            </strong>
                            {' · '}Masuk: {formatClockTime(myTodayAttendance.checkInAt)}
                            {myTodayAttendance.checkOutAt
                              ? ` · Pulang: ${formatClockTime(myTodayAttendance.checkOutAt)}`
                              : ''}
                          </>
                        ) : (
                          `Belum tercatat hadir · ${syncedRoster.length} nama karyawan tersinkron`
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(!myTodayAttendance ||
                      isAttendanceAdmin ||
                      ((myTodayAttendance.status === 'present' || myTodayAttendance.status === 'late') &&
                        !myTodayAttendance.checkOutAt)) && (
                      <button
                        type="button"
                        disabled={quickAttendanceBusy}
                        onClick={handleQuickSelfAttendance}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-60 ${
                          myTodayAttendance &&
                          (myTodayAttendance.status === 'present' || myTodayAttendance.status === 'late') &&
                          !myTodayAttendance.checkOutAt
                            ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {myTodayAttendance &&
                        (myTodayAttendance.status === 'present' || myTodayAttendance.status === 'late') &&
                        !myTodayAttendance.checkOutAt ? (
                          <>
                            <LogOut className="w-3.5 h-3.5" />
                            Absen Pulang
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {myTodayAttendance ? 'Perbarui Hadir' : 'Absen Hadir'}
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveView('attendance')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      Daftar Absensi
                    </button>
                  </div>
                </div>
              )}

              {/* Quick Create Office & AutoCAD Templates */}
              <section>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Buat Dokumen Baru
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setNewDocType('word');
                      setNewDocTitle('Dokumen Word Baru');
                      setShowNewDocModal(true);
                    }}
                    className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
                  >
                    <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    <p className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
                      Dokumen Word (.docx)
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Laporan, SOP, notulen rapat & kolaborasi real-time
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDocType('excel');
                      setNewDocTitle('Spreadsheet Excel Baru');
                      setShowNewDocModal(true);
                    }}
                    className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors"
                  >
                    <Table2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <p className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
                      Lembar Excel (.xlsx)
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Anggaran, formula otomatis, multi-sheet & format IDR
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDocType('powerpoint');
                      setNewDocTitle('Presentasi PowerPoint Baru');
                      setShowNewDocModal(true);
                    }}
                    className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-amber-400 dark:hover:border-amber-600 transition-colors"
                  >
                    <Presentation className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                    <p className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
                      Presentasi PowerPoint (.pptx)
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Slide 16:9, kartu metrik, catatan pembicara & tayangan
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewDocType('cad');
                      setNewDocTitle('Gambar AutoCAD Baru');
                      setShowNewDocModal(true);
                    }}
                    className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-sky-400 dark:hover:border-sky-600 transition-colors"
                  >
                    <Compass className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                    <p className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
                      AutoCAD (.dxf / .dwg)
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Gambar 2D, layer, dimensi, snap grid & ekspor DXF
                    </p>
                  </button>
                </div>
              </section>

              {/* Recent Documents + Upcoming Tasks */}
              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold">Dokumen Terbaru</h2>
                    <button
                      type="button"
                      onClick={() => setActiveView('documents')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Lihat semua
                    </button>
                  </div>
                  {docs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada dokumen. Buat dokumen pertama atau buka file dari Google Drive.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {docs.slice(0, 5).map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setActiveDocId(d.id)}
                          className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-left transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {d.type === 'word' ? (
                              <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            ) : d.type === 'excel' ? (
                              <Table2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : d.type === 'cad' ? (
                              <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                            ) : (
                              <Presentation className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{d.title}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {d.department} · {d.lastEditedByName}
                              </p>
                            </div>
                          </div>
                          <span className="text-[11px] text-slate-400 whitespace-nowrap tabular-nums">
                            {getDocTypeLabel(d.type)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold">Tugas Prioritas</h2>
                    <button
                      type="button"
                      onClick={() => setActiveView('tasks')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Buka papan
                    </button>
                  </div>
                  {tasks.filter((t) => t.status !== 'done').length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Seluruh tugas selesai atau belum ada tugas aktif.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {tasks
                        .filter((t) => t.status !== 'done')
                        .slice(0, 5)
                        .map((t) => (
                          <div key={t.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{t.title}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {t.department} · {formatMinutesCompact(t.loggedMinutes)}
                              </p>
                            </div>
                            <span className="text-[11px] text-slate-400 whitespace-nowrap tabular-nums">
                              {t.dueDate || 'Fleksibel'}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeView === 'documents' && (
            <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    Dokumen Tim
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Seluruh file Microsoft Word, Excel, dan PowerPoint yang disunting bersama di cloud.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewDocModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Dokumen Baru
                </button>
              </div>

              <div className="flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={docSearch}
                    onChange={(e) => setDocSearch(e.target.value)}
                    placeholder="Cari dokumen berdasarkan judul atau penulis..."
                    className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <select
                  aria-label="Filter departemen dokumen"
                  value={docDeptFilter}
                  onChange={(e) => setDocDeptFilter(e.target.value as 'Semua' | Department)}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                >
                  <option value="Semua">Semua Departemen</option>
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 self-start overflow-x-auto max-w-full">
                  {(['all', 'word', 'excel', 'powerpoint', 'cad'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDocTypeFilter(t)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                        docTypeFilter === t
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {t === 'all' ? 'Semua' : getDocTypeLabel(t)}
                    </button>
                  ))}
                </div>
              </div>

              {filteredDocs.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 text-center">
                  <p className="font-display text-sm font-semibold">Tidak ada dokumen ditemukan</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Buat dokumen baru atau impor dari Google Drive untuk mulai berkolaborasi.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3 font-medium">Judul</th>
                        <th className="px-4 py-3 font-medium">Format</th>
                        <th className="px-4 py-3 font-medium">Departemen</th>
                        <th className="px-4 py-3 font-medium hidden md:table-cell">Diubah Oleh</th>
                        <th className="px-5 py-3 font-medium text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredDocs.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-5 py-3">
                            <button
                              type="button"
                              onClick={() => setActiveDocId(d.id)}
                              className="flex items-center gap-2.5 text-left font-medium text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400"
                            >
                              {d.type === 'word' ? (
                                <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                              ) : d.type === 'excel' ? (
                                <Table2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              ) : d.type === 'cad' ? (
                                <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                              ) : (
                                <Presentation className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                              )}
                              <span className="truncate max-w-xs">{d.title}</span>
                            </button>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                            {getDocTypeLabel(d.type)}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                            {d.department}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 hidden md:table-cell">
                            {d.lastEditedByName}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setActiveDocId(d.id)}
                                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                Buka
                              </button>
                              {isOwnerPermanentAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteDocTarget(d)}
                                  aria-label={`Hapus ${d.title}`}
                                  className="p-1.5 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                                >
                                  <Trash2 className="w-4 h-4" />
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
            </div>
          )}

          {activeView === 'media' && (
            <MediaHubView
              docs={docs}
              uid={user.uid}
              userName={profile?.displayName || user.displayName || 'Pengguna'}
              canDeleteFiles={isOwnerPermanentAdmin}
              onOpenDoc={(id) => setActiveDocId(id)}
              onCreateDocQuick={(type) => {
                setNewDocType(type);
                setNewDocTitle(
                  type === 'word'
                    ? 'Laporan Dokumentasi Baru'
                    : type === 'excel'
                      ? 'Rekap Dokumentasi Baru'
                      : 'Presentasi Dokumentasi Baru'
                );
                setShowNewDocModal(true);
              }}
              onInjectIntoDocReport={handleInjectEvidenceFromHub}
              onRequestDriveUpload={(docItem, item, blob) =>
                setPendingEvidenceUpload({ doc: docItem, item, blob })
              }
              onNotify={showToast}
            />
          )}

          {activeView === 'drive' && (
            <DriveView
              accessToken={accessToken || getAccessToken()}
              canDeleteFiles={isOwnerPermanentAdmin}
              onReconnectDrive={handleReconnectDrive}
              onImportDriveFile={handleImportDriveFile}
              onNotify={(title, body, type) => {
                createNotification({ recipientId: user.uid, type, title, body }).catch(() => {});
              }}
            />
          )}

          {activeView === 'tasks' && (
            <TasksView
              tasks={tasks}
              docs={docs}
              teamMembers={teamMembers}
              uid={user.uid}
              userDepartment={profile?.department || 'Produk'}
              activeTimer={activeTimer}
              elapsedSeconds={elapsedSeconds}
              onCreateTask={async (data) => {
                const taskId = await createTask({
                  ownerId: user.uid,
                  ...data,
                });
                createNotification({
                  recipientId: user.uid,
                  type: 'task',
                  title: 'Tugas baru ditambahkan',
                  body: `"${data.title}" (${data.department}) telah dibuat.`,
                  linkType: 'task',
                  linkId: taskId,
                }).catch(() => {});
                showToast('Tugas berhasil dibuat.');
              }}
              onUpdateTaskStatus={async (taskId, status: TaskStatus) => {
                if (!isOnline) {
                  const nextQ = enqueueMutation(loadOfflineQueue(), {
                    id: `q_${Date.now()}`,
                    collection: 'tasks',
                    action: 'update',
                    docId: taskId,
                    payload: { status },
                    createdAt: Date.now(),
                  });
                  saveOfflineQueue(nextQ);
                  setOfflineQueue(nextQ);
                  showToast('Status disimpan offline.');
                  return;
                }
                await updateTaskFields(taskId, { status });
              }}
              onDeleteTask={async (taskId) => {
                await deleteTask(taskId);
                showToast('Tugas dihapus.');
              }}
              onStartTimer={handleStartTimer}
              onToggleTimer={handleToggleTimer}
              onStopAndSaveTimer={handleStopAndSaveTimer}
              onManualLogTime={async (task, minutes, note) => {
                await logTimeEntry({
                  ownerId: user.uid,
                  userName: profile?.displayName || user.displayName || 'Pengguna',
                  taskId: task.id,
                  taskTitle: task.title,
                  department: task.department,
                  minutes,
                  currentLoggedMinutes: task.loggedMinutes,
                  note,
                });
                showToast(`${minutes} menit berhasil dicatat.`);
              }}
              onOpenDoc={(id) => setActiveDocId(id)}
            />
          )}

          {activeView === 'attendance' && profile && (
            <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6">
              <AttendanceView
                profile={profile}
                userEmail={user.email}
                isAdmin={isAttendanceAdmin}
                canDeleteFiles={isOwnerPermanentAdmin}
                myWorkGroup={myWorkGroup}
                roster={syncedRoster}
                todayRecords={todayAttendance}
                onRefreshRoster={handleRefreshRoster}
                onNotify={(msg) => showToast(msg)}
              />
            </div>
          )}

          {activeView === 'analytics' && (
            <AnalyticsView tasks={tasks} timeEntries={timeEntries} docs={docs} />
          )}

          {activeView === 'chat' && (
            <ChatView
              uid={user.uid}
              userName={profile?.displayName || user.displayName || 'Pengguna'}
              initialDepartment={profile?.department || 'Umum'}
            />
          )}

          {activeView === 'settings' && profile && (
            <SettingsView
              profile={profile}
              darkMode={darkMode}
              isOnline={isOnline}
              pendingQueueCount={offlineQueue.length}
              onSaveProfile={async (updates) => {
                await updateUserPreferences(user.uid, updates);
                setProfile((p) => (p ? { ...p, ...updates } : p));
              }}
              onToggleDarkMode={toggleDarkMode}
              onFlushOfflineQueue={flushOfflineQueue}
              onSignOut={handleSignOut}
            />
          )}
        </main>

        {/* Mobile Bottom Thumb Nav (<= 15% viewport height) */}
        <nav
          aria-label="Navigasi seluler"
          className="lg:hidden fixed bottom-0 inset-x-0 z-20 h-14 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm grid grid-cols-5"
        >
          {(['home', 'documents', 'media', 'tasks', 'attendance'] as AppView[]).map((viewId) => {
            const item = navItems.find((n) => n.id === viewId)!;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  activeView === item.id
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.icon}
                <span className="truncate max-w-[60px]">
                  {item.id === 'media' ? 'Media' : item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Create Document Modal */}
      {showNewDocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateDoc}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">Buat Dokumen Kolaboratif</h2>
              <button type="button" onClick={() => setShowNewDocModal(false)} aria-label="Tutup modal dokumen">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Judul Dokumen
              </label>
              <input
                required
                autoFocus
                type="text"
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                placeholder="Mis. Rencana Produk Kuartal 2"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Format Office
                </label>
                <select
                  value={newDocType}
                  onChange={(e) => setNewDocType(e.target.value as DocType)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="word">Word (.docx)</option>
                  <option value="excel">Excel (.xlsx)</option>
                  <option value="powerpoint">PowerPoint (.pptx)</option>
                  <option value="cad">AutoCAD / CAD (.dxf / .dwg)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Departemen
                </label>
                <select
                  value={newDocDept}
                  onChange={(e) => setNewDocDept(e.target.value as Department)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewDocModal(false)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                Buat & Buka
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingEvidenceUpload)}
        title="Unggah media dokumentasi ke Google Drive?"
        description={
          pendingEvidenceUpload
            ? `File "${pendingEvidenceUpload.item.title}" akan diunggah ke Google Drive Anda agar seluruh tim dapat membukanya lintas perangkat.`
            : ''
        }
        confirmLabel="Unggah ke Drive"
        busy={syncingDrive}
        onConfirm={executeConfirmedEvidenceDriveUpload}
        onCancel={() => setPendingEvidenceUpload(null)}
      />

      <ConfirmDialog
        open={isOwnerPermanentAdmin && Boolean(deleteDocTarget)}
        title="Hapus dokumen?"
        description={
          deleteDocTarget
            ? `Dokumen "${deleteDocTarget.title}" akan dihapus dari ruang kerja cloud LokaKerja.`
            : ''
        }
        confirmLabel="Hapus Dokumen"
        danger
        onConfirm={async () => {
          if (deleteDocTarget && isOwnerPermanentAdmin) {
            await deleteWorkspaceDocument(deleteDocTarget.id);
            await deleteAllDocBlobsLocal(deleteDocTarget.id);
            showToast(`"${deleteDocTarget.title}" dihapus.`);
          }
          setDeleteDocTarget(null);
        }}
        onCancel={() => setDeleteDocTarget(null)}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-16 lg:bottom-5 right-5 z-50 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
