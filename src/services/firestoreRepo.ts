import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AccessRole,
  AllowedEmailRecord,
  AppNotification,
  AttendanceRecord,
  AttendanceStatus,
  CadData,
  ChatDepartment,
  ChatMessage,
  Department,
  DocType,
  DocumentComment,
  DocumentEvidence,
  DocumentVersion,
  EmployeeRecord,
  EvidenceKind,
  EvidenceWorkflowStage,
  LinkType,
  NotificationType,
  SlidesData,
  TaskPriority,
  TaskStatus,
  TeamMember,
  TeamRoleRecord,
  TimeEntry,
  UserProfilePrivate,
  Visibility,
  WorkGroup,
  WorkbookData,
  WorkspaceDoc,
  WorkspaceTask,
} from '../types/workspace';
import {
  generateId,
  getInitials,
  isValidEmailAddress,
  LIMITS,
  normalizeEmail,
  pickColorFromUid,
  sanitizeText,
} from '../utils/validation';
import { buildAttendanceDocId, isPermanentAdmin } from '../utils/attendance';
import {
  createDefaultCadData,
  createDefaultSlides,
  createDefaultWorkbook,
  DEFAULT_WORD_HTML,
} from '../utils/templates';

export async function ensureUserProfiles(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}): Promise<UserProfilePrivate> {
  const userRef = doc(db, 'users', params.uid);
  const pubRef = doc(db, 'users_public', params.uid);
  const safeName = sanitizeText(params.displayName || params.email.split('@')[0] || 'Pengguna', LIMITS.displayName);
  const photoURL = params.photoURL ? params.photoURL.slice(0, 1000) : '';

  try {
    const snap = await getDoc(userRef);
    let profile: UserProfilePrivate;
    if (snap.exists()) {
      profile = snap.data() as UserProfilePrivate;
      await setDoc(
        pubRef,
        {
          uid: params.uid,
          displayName: profile.displayName || safeName,
          photoURL: profile.photoURL || photoURL,
          department: profile.department,
          initials: getInitials(profile.displayName || safeName),
          color: pickColorFromUid(params.uid),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return profile;
    }

    profile = {
      uid: params.uid,
      email: params.email.slice(0, 254),
      displayName: safeName,
      photoURL,
      department: 'Produk',
      role: 'member',
      theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
    };

    await setDoc(userRef, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(pubRef, {
      uid: params.uid,
      displayName: safeName,
      photoURL,
      department: profile.department,
      initials: getInitials(safeName),
      color: pickColorFromUid(params.uid),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: { displayName?: string; department?: Department; theme?: 'light' | 'dark' }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const pubPayload: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (updates.displayName !== undefined) {
    const clean = sanitizeText(updates.displayName, LIMITS.displayName);
    if (clean) {
      payload.displayName = clean;
      pubPayload.displayName = clean;
      pubPayload.initials = getInitials(clean);
    }
  }
  if (updates.department !== undefined) {
    payload.department = updates.department;
    pubPayload.department = updates.department;
  }
  if (updates.theme !== undefined) {
    payload.theme = updates.theme;
  }

  try {
    await updateDoc(doc(db, 'users', uid), payload);
    if (pubPayload.displayName || pubPayload.department) {
      await updateDoc(doc(db, 'users_public', uid), pubPayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchTeamMembers(): Promise<TeamMember[]> {
  try {
    const q = query(collection(db, 'users_public'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TeamMember);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users_public');
  }
}

export function subscribeTeamMembers(onChange: (members: TeamMember[]) => void): Unsubscribe {
  const q = query(collection(db, 'users_public'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as TeamMember)
        .filter((m) => Boolean(m?.uid && m?.displayName));
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'users_public')
  );
}

export function subscribeDocuments(
  uid: string,
  onChange: (docs: WorkspaceDoc[]) => void
): Unsubscribe {
  const teamMap = new Map<string, WorkspaceDoc>();
  const ownMap = new Map<string, WorkspaceDoc>();

  const emit = () => {
    const merged = new Map<string, WorkspaceDoc>();
    teamMap.forEach((v, k) => merged.set(k, v));
    ownMap.forEach((v, k) => merged.set(k, v));
    const list = Array.from(merged.values()).sort((a, b) => {
      const ta = toMillis(a.updatedAt);
      const tb = toMillis(b.updatedAt);
      return tb - ta;
    });
    onChange(list);
  };

  const qTeam = query(
    collection(db, 'documents'),
    where('visibility', '==', 'team'),
    limit(60)
  );
  const qOwn = query(
    collection(db, 'documents'),
    where('ownerId', '==', uid),
    limit(60)
  );

  const unsub1 = onSnapshot(
    qTeam,
    (snap) => {
      teamMap.clear();
      snap.docs.forEach((d) => teamMap.set(d.id, { id: d.id, ...(d.data() as Omit<WorkspaceDoc, 'id'>) }));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'documents')
  );

  const unsub2 = onSnapshot(
    qOwn,
    (snap) => {
      ownMap.clear();
      snap.docs.forEach((d) => ownMap.set(d.id, { id: d.id, ...(d.data() as Omit<WorkspaceDoc, 'id'>) }));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'documents')
  );

  return () => {
    unsub1();
    unsub2();
  };
}

export async function createWorkspaceDocument(params: {
  uid: string;
  userName: string;
  title: string;
  type: DocType;
  department: Department;
  visibility?: Visibility;
  driveFileId?: string;
  driveName?: string;
  wordHtml?: string;
  workbookData?: WorkbookData;
  slidesData?: SlidesData;
  cadData?: CadData;
}): Promise<WorkspaceDoc> {
  const id = generateId('doc');
  const title = sanitizeText(params.title || 'Dokumen Tanpa Judul', LIMITS.title);
  const userName = sanitizeText(params.userName || 'Pengguna', LIMITS.displayName);

  const data: Record<string, unknown> = {
    ownerId: params.uid,
    ownerName: userName,
    title,
    type: params.type,
    department: params.department,
    visibility: params.visibility || 'team',
    lastEditedBy: params.uid,
    lastEditedByName: userName,
    version: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.driveFileId) data.driveFileId = params.driveFileId.slice(0, 256);
  if (params.driveName) data.driveName = params.driveName.slice(0, LIMITS.title);

  if (params.type === 'word') {
    data.wordHtml = (params.wordHtml ?? DEFAULT_WORD_HTML).slice(0, LIMITS.wordHtml);
  } else if (params.type === 'excel') {
    data.workbookData = params.workbookData ?? createDefaultWorkbook();
  } else if (params.type === 'cad') {
    data.cadData = params.cadData ?? createDefaultCadData();
  } else {
    data.slidesData = params.slidesData ?? createDefaultSlides();
  }

  try {
    await setDoc(doc(db, 'documents', id), data);
    return {
      id,
      ...(data as unknown as Omit<WorkspaceDoc, 'id'>),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `documents/${id}`);
  }
}

export async function updateWorkspaceDocument(
  docId: string,
  uid: string,
  userName: string,
  updates: {
    title?: string;
    department?: Department;
    visibility?: Visibility;
    driveFileId?: string;
    driveName?: string;
    wordHtml?: string;
    workbookData?: WorkbookData;
    slidesData?: SlidesData;
    cadData?: CadData;
    version: number;
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    lastEditedBy: uid,
    lastEditedByName: sanitizeText(userName || 'Pengguna', LIMITS.displayName),
    version: Math.min(Math.max(1, updates.version), 100000),
    updatedAt: serverTimestamp(),
  };

  if (updates.title !== undefined) payload.title = sanitizeText(updates.title || 'Dokumen', LIMITS.title);
  if (updates.department !== undefined) payload.department = updates.department;
  if (updates.visibility !== undefined) payload.visibility = updates.visibility;
  if (updates.driveFileId !== undefined) payload.driveFileId = updates.driveFileId.slice(0, 256);
  if (updates.driveName !== undefined) payload.driveName = updates.driveName.slice(0, LIMITS.title);
  if (updates.wordHtml !== undefined) payload.wordHtml = updates.wordHtml.slice(0, LIMITS.wordHtml);
  if (updates.workbookData !== undefined) payload.workbookData = updates.workbookData;
  if (updates.slidesData !== undefined) payload.slidesData = updates.slidesData;
  if (updates.cadData !== undefined) payload.cadData = updates.cadData;

  try {
    await updateDoc(doc(db, 'documents', docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `documents/${docId}`);
  }
}

export async function deleteWorkspaceDocument(docId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'documents', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `documents/${docId}`);
  }
}

export function subscribeDocComments(
  docId: string,
  onChange: (comments: DocumentComment[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'documents', docId, 'comments'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      onChange(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DocumentComment, 'id'>),
        }))
      );
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `documents/${docId}/comments`)
  );
}

export async function addDocComment(params: {
  docId: string;
  authorId: string;
  authorName: string;
  body: string;
  sectionRef?: string;
}): Promise<void> {
  const id = generateId('cmt');
  const authorName = sanitizeText(params.authorName, LIMITS.displayName);
  const payload: Record<string, unknown> = {
    docId: params.docId,
    authorId: params.authorId,
    authorName,
    authorInitials: getInitials(authorName),
    body: sanitizeText(params.body, LIMITS.commentBody),
    resolved: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.sectionRef) payload.sectionRef = sanitizeText(params.sectionRef, 120);

  try {
    await setDoc(doc(db, 'documents', params.docId, 'comments', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `documents/${params.docId}/comments/${id}`);
  }
}

export async function toggleCommentResolved(
  docId: string,
  commentId: string,
  resolved: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'documents', docId, 'comments', commentId), {
      resolved,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `documents/${docId}/comments/${commentId}`);
  }
}

export async function deleteDocComment(docId: string, commentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'documents', docId, 'comments', commentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `documents/${docId}/comments/${commentId}`);
  }
}

export async function fetchDocVersions(docId: string): Promise<DocumentVersion[]> {
  try {
    const q = query(
      collection(db, 'documents', docId, 'versions'),
      orderBy('createdAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<DocumentVersion, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `documents/${docId}/versions`);
  }
}

export async function saveDocVersionSnapshot(docModel: WorkspaceDoc, uid: string, userName: string, label: string): Promise<void> {
  const id = generateId('ver');
  const payload: Record<string, unknown> = {
    docId: docModel.id,
    authorId: uid,
    authorName: sanitizeText(userName, LIMITS.displayName),
    label: sanitizeText(label || `Versi ${docModel.version}`, 120),
    versionNumber: docModel.version,
    createdAt: serverTimestamp(),
  };
  if (docModel.type === 'word' && docModel.wordHtml !== undefined) {
    payload.wordHtml = docModel.wordHtml.slice(0, LIMITS.wordHtml);
  }
  if (docModel.type === 'excel' && docModel.workbookData) {
    payload.workbookData = docModel.workbookData;
  }
  if (docModel.type === 'powerpoint' && docModel.slidesData) {
    payload.slidesData = docModel.slidesData;
  }
  if (docModel.type === 'cad' && docModel.cadData) {
    payload.cadData = docModel.cadData;
  }
  try {
    await setDoc(doc(db, 'documents', docModel.id, 'versions', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `documents/${docModel.id}/versions/${id}`);
  }
}

export function subscribeDocEvidence(
  docId: string,
  onChange: (items: DocumentEvidence[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'documents', docId, 'evidence'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      onChange(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DocumentEvidence, 'id'>),
        }))
      );
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `documents/${docId}/evidence`)
  );
}

export async function createDocEvidence(params: {
  id?: string;
  docId: string;
  authorId: string;
  authorName: string;
  kind: EvidenceKind;
  title: string;
  notes?: string;
  sectionRef?: string;
  workflowStage?: EvidenceWorkflowStage;
  mimeType?: string;
  fileName?: string;
  durationSec?: number;
  fileSizeBytes?: number;
  posterDataUrl?: string;
  mediaDataUrl?: string;
  driveFileId?: string;
  driveUrl?: string;
  externalUrl?: string;
  hasLocalBlob: boolean;
}): Promise<string> {
  const id = params.id || generateId('ev');
  const authorName = sanitizeText(params.authorName || 'Pengguna', LIMITS.displayName);
  const payload: Record<string, unknown> = {
    docId: params.docId,
    authorId: params.authorId,
    authorName,
    authorInitials: getInitials(authorName),
    kind: params.kind,
    title: sanitizeText(params.title || 'Dokumentasi Baru', LIMITS.title),
    workflowStage: params.workflowStage || 'draft',
    hasLocalBlob: Boolean(params.hasLocalBlob),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.notes) payload.notes = sanitizeText(params.notes, LIMITS.evidenceNotes);
  if (params.sectionRef) payload.sectionRef = sanitizeText(params.sectionRef, 120);
  if (params.mimeType) payload.mimeType = sanitizeText(params.mimeType, 120);
  if (params.fileName) payload.fileName = sanitizeText(params.fileName, 200);
  if (params.durationSec !== undefined && Number.isFinite(params.durationSec)) {
    payload.durationSec = Math.max(0, Math.min(86400, Math.round(params.durationSec)));
  }
  if (params.fileSizeBytes !== undefined && Number.isFinite(params.fileSizeBytes)) {
    payload.fileSizeBytes = Math.max(0, Math.min(500000000, Math.round(params.fileSizeBytes)));
  }
  if (params.posterDataUrl && params.posterDataUrl.length <= LIMITS.posterDataUrl) {
    payload.posterDataUrl = params.posterDataUrl;
  }
  if (params.mediaDataUrl && params.mediaDataUrl.length <= LIMITS.mediaDataUrl) {
    payload.mediaDataUrl = params.mediaDataUrl;
  }
  if (params.driveFileId) payload.driveFileId = params.driveFileId.slice(0, 256);
  if (params.driveUrl) payload.driveUrl = params.driveUrl.slice(0, LIMITS.url);
  if (params.externalUrl) payload.externalUrl = params.externalUrl.slice(0, LIMITS.url);

  try {
    await setDoc(doc(db, 'documents', params.docId, 'evidence', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `documents/${params.docId}/evidence/${id}`);
  }
}

export async function updateDocEvidence(
  docId: string,
  evidenceId: string,
  updates: Partial<{
    title: string;
    notes: string;
    sectionRef: string;
    workflowStage: EvidenceWorkflowStage;
    driveFileId: string;
    driveUrl: string;
    externalUrl: string;
    hasLocalBlob: boolean;
    includedAt: number;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) payload.title = sanitizeText(updates.title, LIMITS.title);
  if (updates.notes !== undefined) payload.notes = sanitizeText(updates.notes, LIMITS.evidenceNotes);
  if (updates.sectionRef !== undefined) payload.sectionRef = sanitizeText(updates.sectionRef, 120);
  if (updates.workflowStage !== undefined) payload.workflowStage = updates.workflowStage;
  if (updates.driveFileId !== undefined) payload.driveFileId = updates.driveFileId.slice(0, 256);
  if (updates.driveUrl !== undefined) payload.driveUrl = updates.driveUrl.slice(0, LIMITS.url);
  if (updates.externalUrl !== undefined) payload.externalUrl = updates.externalUrl.slice(0, LIMITS.url);
  if (updates.hasLocalBlob !== undefined) payload.hasLocalBlob = updates.hasLocalBlob;
  if (updates.includedAt !== undefined) payload.includedAt = updates.includedAt;

  try {
    await updateDoc(doc(db, 'documents', docId, 'evidence', evidenceId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `documents/${docId}/evidence/${evidenceId}`);
  }
}

export async function deleteDocEvidence(docId: string, evidenceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'documents', docId, 'evidence', evidenceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `documents/${docId}/evidence/${evidenceId}`);
  }
}

export function subscribeTasks(uid: string, onChange: (tasks: WorkspaceTask[]) => void): Unsubscribe {
  const teamMap = new Map<string, WorkspaceTask>();
  const ownMap = new Map<string, WorkspaceTask>();

  const emit = () => {
    const merged = new Map<string, WorkspaceTask>();
    teamMap.forEach((v, k) => merged.set(k, v));
    ownMap.forEach((v, k) => merged.set(k, v));
    const list = Array.from(merged.values()).sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
    onChange(list);
  };

  const unsub1 = onSnapshot(
    query(collection(db, 'tasks'), where('visibility', '==', 'team'), limit(100)),
    (snap) => {
      teamMap.clear();
      snap.docs.forEach((d) => teamMap.set(d.id, { id: d.id, ...(d.data() as Omit<WorkspaceTask, 'id'>) }));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
  );

  const unsub2 = onSnapshot(
    query(collection(db, 'tasks'), where('ownerId', '==', uid), limit(100)),
    (snap) => {
      ownMap.clear();
      snap.docs.forEach((d) => ownMap.set(d.id, { id: d.id, ...(d.data() as Omit<WorkspaceTask, 'id'>) }));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
  );

  return () => {
    unsub1();
    unsub2();
  };
}

export async function createTask(params: {
  ownerId: string;
  assigneeId?: string;
  assigneeName?: string;
  title: string;
  description?: string;
  department: Department;
  status?: TaskStatus;
  priority?: TaskPriority;
  visibility?: Visibility;
  dueDate?: string;
  linkedDocId?: string;
  linkedDocTitle?: string;
  estimatedMinutes?: number;
}): Promise<string> {
  const id = generateId('tsk');
  const payload: Record<string, unknown> = {
    ownerId: params.ownerId,
    title: sanitizeText(params.title, LIMITS.title),
    department: params.department,
    status: params.status || 'todo',
    priority: params.priority || 'medium',
    visibility: params.visibility || 'team',
    estimatedMinutes: Math.max(0, Math.min(100000, Number(params.estimatedMinutes ?? 60))),
    loggedMinutes: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.assigneeId) payload.assigneeId = params.assigneeId.slice(0, 128);
  if (params.assigneeName) payload.assigneeName = sanitizeText(params.assigneeName, LIMITS.displayName);
  if (params.description) payload.description = sanitizeText(params.description, LIMITS.description);
  if (params.dueDate) payload.dueDate = params.dueDate.slice(0, 40);
  if (params.linkedDocId) payload.linkedDocId = params.linkedDocId.slice(0, 128);
  if (params.linkedDocTitle) payload.linkedDocTitle = sanitizeText(params.linkedDocTitle, LIMITS.title);

  try {
    await setDoc(doc(db, 'tasks', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tasks/${id}`);
  }
}

export async function updateTaskFields(
  taskId: string,
  updates: Partial<{
    assigneeId: string;
    assigneeName: string;
    title: string;
    description: string;
    department: Department;
    status: TaskStatus;
    priority: TaskPriority;
    visibility: Visibility;
    dueDate: string;
    linkedDocId: string;
    linkedDocTitle: string;
    estimatedMinutes: number;
    loggedMinutes: number;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  Object.entries(updates).forEach(([k, v]) => {
    if (v !== undefined) payload[k] = v;
  });
  try {
    await updateDoc(doc(db, 'tasks', taskId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tasks/${taskId}`);
  }
}

export async function deleteTask(taskId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tasks/${taskId}`);
  }
}

export function subscribeTimeEntries(
  uid: string,
  onChange: (entries: TimeEntry[]) => void
): Unsubscribe {
  const teamMap = new Map<string, TimeEntry>();
  const ownMap = new Map<string, TimeEntry>();

  const emit = () => {
    const merged = new Map<string, TimeEntry>();
    teamMap.forEach((v, k) => merged.set(k, v));
    ownMap.forEach((v, k) => merged.set(k, v));
    const list = Array.from(merged.values()).sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    onChange(list);
  };

  const unsub1 = onSnapshot(
    query(collection(db, 'timeEntries'), where('visibility', '==', 'team'), limit(150)),
    (snap) => {
      teamMap.clear();
      snap.docs.forEach((d) => teamMap.set(d.id, { id: d.id, ...(d.data() as Omit<TimeEntry, 'id'>) }));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'timeEntries')
  );

  const unsub2 = onSnapshot(
    query(collection(db, 'timeEntries'), where('ownerId', '==', uid), limit(150)),
    (snap) => {
      ownMap.clear();
      snap.docs.forEach((d) => ownMap.set(d.id, { id: d.id, ...(d.data() as Omit<TimeEntry, 'id'>) }));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'timeEntries')
  );

  return () => {
    unsub1();
    unsub2();
  };
}

export async function logTimeEntry(params: {
  ownerId: string;
  userName: string;
  taskId: string;
  taskTitle: string;
  department: Department;
  minutes: number;
  currentLoggedMinutes: number;
  note?: string;
}): Promise<void> {
  const id = generateId('tm');
  const clampedMinutes = Math.max(1, Math.min(1440, Math.round(params.minutes)));
  const payload: Record<string, unknown> = {
    ownerId: params.ownerId,
    userName: sanitizeText(params.userName, LIMITS.displayName),
    taskId: params.taskId,
    taskTitle: sanitizeText(params.taskTitle, LIMITS.title),
    department: params.department,
    visibility: 'team',
    minutes: clampedMinutes,
    createdAt: serverTimestamp(),
  };
  if (params.note) payload.note = sanitizeText(params.note, LIMITS.note);

  try {
    await setDoc(doc(db, 'timeEntries', id), payload);
    await updateDoc(doc(db, 'tasks', params.taskId), {
      loggedMinutes: Math.max(0, Math.round(params.currentLoggedMinutes + clampedMinutes)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `timeEntries/${id}`);
  }
}

export function subscribeNotifications(
  uid: string,
  onChange: (items: AppNotification[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'notifications'),
    where('recipientId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
  );
}

export async function createNotification(params: {
  recipientId: string;
  actorName?: string;
  type: NotificationType;
  title: string;
  body: string;
  linkType?: LinkType;
  linkId?: string;
}): Promise<void> {
  const id = generateId('ntf');
  const payload: Record<string, unknown> = {
    recipientId: params.recipientId,
    type: params.type,
    title: sanitizeText(params.title, LIMITS.notifTitle),
    body: sanitizeText(params.body, LIMITS.notifBody),
    read: false,
    createdAt: serverTimestamp(),
  };
  if (params.actorName) payload.actorName = sanitizeText(params.actorName, LIMITS.displayName);
  if (params.linkType) payload.linkType = params.linkType;
  if (params.linkId) payload.linkId = params.linkId.slice(0, 128);

  try {
    await setDoc(doc(db, 'notifications', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function markNotificationRead(notifId: string, read = true): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function deleteNotification(notifId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notifications', notifId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notifications/${notifId}`);
  }
}

export function subscribeChatMessages(
  department: ChatDepartment,
  onChange: (msgs: ChatMessage[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'messages'),
    where('department', '==', department),
    limit(80)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
        .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
  );
}

export async function sendChatMessage(params: {
  senderId: string;
  senderName: string;
  department: ChatDepartment;
  body: string;
}): Promise<ChatMessage> {
  const id = generateId('msg');
  const senderName = sanitizeText(params.senderName, LIMITS.displayName);
  const payload: Record<string, unknown> = {
    senderId: params.senderId,
    senderName,
    senderInitials: getInitials(senderName),
    senderColor: pickColorFromUid(params.senderId),
    department: params.department,
    body: sanitizeText(params.body, LIMITS.chatBody),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'messages', id), payload);
    return {
      id,
      senderId: params.senderId,
      senderName,
      senderInitials: payload.senderInitials as string,
      senderColor: payload.senderColor as string,
      department: params.department,
      body: payload.body as string,
      createdAt: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `messages/${id}`);
  }
}

export function subscribeTeamRoles(onChange: (roles: TeamRoleRecord[]) => void): Unsubscribe {
  const q = query(collection(db, 'team_roles'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as TeamRoleRecord));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'team_roles')
  );
}

export async function setTeamRole(params: {
  uid: string;
  displayName: string;
  workGroup: WorkGroup;
  role: AccessRole;
  updatedByUid: string;
}): Promise<void> {
  const payload = {
    uid: params.uid,
    displayName: sanitizeText(params.displayName || 'Pengguna', LIMITS.displayName),
    workGroup: params.workGroup,
    role: params.role,
    updatedByUid: params.updatedByUid,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'team_roles', params.uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `team_roles/${params.uid}`);
  }
}

export function subscribeEmployees(onChange: (items: EmployeeRecord[]) => void): Unsubscribe {
  const q = query(collection(db, 'employees'), where('active', '==', true), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<EmployeeRecord, 'id'>) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'id'));
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
  );
}

export async function addManualEmployee(params: {
  name: string;
  department: Department;
  workGroup: WorkGroup;
  position?: string;
  createdBy: string;
}): Promise<string> {
  const id = generateId('emp');
  const cleanName = sanitizeText(params.name, LIMITS.displayName);
  const payload: Record<string, unknown> = {
    name: cleanName,
    department: params.department,
    workGroup: params.workGroup,
    initials: getInitials(cleanName),
    color: pickColorFromUid(id),
    active: true,
    createdBy: params.createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.position?.trim()) {
    payload.position = sanitizeText(params.position, LIMITS.position);
  }
  try {
    await setDoc(doc(db, 'employees', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `employees/${id}`);
  }
}

export async function updateManualEmployee(
  employeeId: string,
  updates: Partial<{
    name: string;
    department: Department;
    workGroup: WorkGroup;
    position: string;
    active: boolean;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) {
    const clean = sanitizeText(updates.name, LIMITS.displayName);
    if (clean) {
      payload.name = clean;
      payload.initials = getInitials(clean);
    }
  }
  if (updates.department !== undefined) payload.department = updates.department;
  if (updates.workGroup !== undefined) payload.workGroup = updates.workGroup;
  if (updates.position !== undefined) payload.position = sanitizeText(updates.position, LIMITS.position);
  if (updates.active !== undefined) payload.active = updates.active;
  try {
    await updateDoc(doc(db, 'employees', employeeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employees/${employeeId}`);
  }
}

export async function deleteManualEmployee(employeeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'employees', employeeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `employees/${employeeId}`);
  }
}

export function subscribeAttendanceByDate(
  dateKey: string,
  onChange: (records: AttendanceRecord[]) => void
): Unsubscribe {
  const q = query(collection(db, 'attendance'), where('date', '==', dateKey), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      onChange(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AttendanceRecord, 'id'>),
        }))
      );
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
  );
}

export function subscribeAttendanceByRange(
  startDate: string,
  endDate: string,
  onChange: (records: AttendanceRecord[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'attendance'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'asc'),
    limit(1000)
  );
  return onSnapshot(
    q,
    (snap) => {
      onChange(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AttendanceRecord, 'id'>),
        }))
      );
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
  );
}

export async function markAttendance(params: {
  employeeId: string;
  employeeName: string;
  department: Department;
  workGroup: WorkGroup;
  dateKey: string;
  status: AttendanceStatus;
  note?: string;
  recordedByUid: string;
  recordedByName: string;
  existingRecord?: AttendanceRecord;
  preserveCheckIn?: boolean;
}): Promise<void> {
  const recordId = buildAttendanceDocId(params.employeeId, params.dateKey);
  const ref = doc(db, 'attendance', recordId);
  const now = Date.now();
  const safeEmpName = sanitizeText(params.employeeName, LIMITS.displayName);
  const safeRecorderName = sanitizeText(params.recordedByName || 'Pengguna', LIMITS.displayName);
  const cleanNote = params.note !== undefined ? sanitizeText(params.note, LIMITS.attendanceNote) : undefined;

  const shouldHaveCheckIn = params.status === 'present' || params.status === 'late';

  try {
    const existing = params.existingRecord ?? (await getDoc(ref)).data() as AttendanceRecord | undefined;
    if (!existing) {
      const payload: Record<string, unknown> = {
        employeeId: params.employeeId,
        employeeName: safeEmpName,
        department: params.department,
        workGroup: params.workGroup,
        date: params.dateKey,
        status: params.status,
        recordedByUid: params.recordedByUid,
        recordedByName: safeRecorderName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (shouldHaveCheckIn) {
        payload.checkInAt = now;
      }
      if (cleanNote) {
        payload.note = cleanNote;
      }
      await setDoc(ref, payload);
      return;
    }

    const updates: Record<string, unknown> = {
      employeeName: safeEmpName,
      department: params.department,
      workGroup: params.workGroup,
      status: params.status,
      recordedByUid: params.recordedByUid,
      recordedByName: safeRecorderName,
      updatedAt: serverTimestamp(),
    };
    if (shouldHaveCheckIn) {
      if (!params.preserveCheckIn || !existing.checkInAt) {
        updates.checkInAt = existing.checkInAt || now;
      }
    }
    if (cleanNote !== undefined) {
      updates.note = cleanNote;
    }
    await updateDoc(ref, updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `attendance/${recordId}`);
  }
}

export async function checkOutAttendance(params: {
  employeeId: string;
  employeeName: string;
  department: Department;
  workGroup: WorkGroup;
  dateKey: string;
  recordedByUid: string;
  recordedByName: string;
  existingRecord: AttendanceRecord;
  isAdminAction?: boolean;
}): Promise<void> {
  const recordId = buildAttendanceDocId(params.employeeId, params.dateKey);
  const now = Date.now();
  const payload: Record<string, unknown> = params.isAdminAction
    ? {
        employeeName: sanitizeText(params.employeeName, LIMITS.displayName),
        department: params.department,
        workGroup: params.workGroup,
        checkInAt: params.existingRecord.checkInAt || now,
        checkOutAt: now,
        recordedByUid: params.recordedByUid,
        recordedByName: sanitizeText(params.recordedByName || 'Pengguna', LIMITS.displayName),
        updatedAt: serverTimestamp(),
      }
    : {
        // Minimal payload matching non-admin self check-out Firestore rule
        checkOutAt: now,
        recordedByUid: params.recordedByUid,
        recordedByName: sanitizeText(params.recordedByName || 'Pengguna', LIMITS.displayName),
        updatedAt: serverTimestamp(),
      };
  try {
    await updateDoc(doc(db, 'attendance', recordId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `attendance/${recordId}`);
  }
}

export async function deleteAttendanceRecord(recordId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'attendance', recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `attendance/${recordId}`);
  }
}

export async function checkEmailAllowed(email: string | null | undefined): Promise<{
  allowed: boolean;
  record?: AllowedEmailRecord;
}> {
  if (!email) return { allowed: false };
  const norm = normalizeEmail(email);
  if (isPermanentAdmin(norm)) return { allowed: true };
  if (!isValidEmailAddress(norm)) return { allowed: false };
  try {
    const snap = await getDoc(doc(db, 'allowed_emails', norm));
    if (!snap.exists()) return { allowed: false };
    const record = snap.data() as AllowedEmailRecord;
    return { allowed: record.active === true, record };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `allowed_emails/${norm}`);
  }
}

export function subscribeMyEmailAccess(
  email: string,
  onChange: (status: { allowed: boolean; record?: AllowedEmailRecord }) => void
): Unsubscribe {
  const norm = normalizeEmail(email);
  if (isPermanentAdmin(norm)) {
    onChange({ allowed: true });
    return () => {};
  }
  if (!isValidEmailAddress(norm)) {
    onChange({ allowed: false });
    return () => {};
  }
  return onSnapshot(
    doc(db, 'allowed_emails', norm),
    (snap) => {
      if (!snap.exists()) {
        onChange({ allowed: false });
        return;
      }
      const record = snap.data() as AllowedEmailRecord;
      onChange({ allowed: record.active === true, record });
    },
    (err) => {
      console.warn('Allowed email check listener error:', err);
      onChange({ allowed: false });
    }
  );
}

export function subscribeAllowedEmails(
  onChange: (items: AllowedEmailRecord[]) => void
): Unsubscribe {
  const q = query(collection(db, 'allowed_emails'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as AllowedEmailRecord)
        .sort((a, b) => a.email.localeCompare(b.email, 'id'));
      onChange(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'allowed_emails')
  );
}

export async function registerAllowedEmail(params: {
  email: string;
  displayName?: string;
  workGroup: WorkGroup;
  note?: string;
  addedByUid: string;
  addedByName: string;
}): Promise<void> {
  const norm = normalizeEmail(params.email);
  if (!isValidEmailAddress(norm)) {
    throw new Error('Format alamat email tidak valid.');
  }
  const ref = doc(db, 'allowed_emails', norm);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const updates: Record<string, unknown> = {
        workGroup: params.workGroup,
        active: true,
        updatedAt: serverTimestamp(),
      };
      if (params.displayName !== undefined) {
        updates.displayName = sanitizeText(params.displayName, LIMITS.displayName);
      }
      if (params.note !== undefined) {
        updates.note = sanitizeText(params.note, LIMITS.allowlistNote);
      }
      await updateDoc(ref, updates);
      return;
    }

    const payload: Record<string, unknown> = {
      email: norm,
      workGroup: params.workGroup,
      active: true,
      addedByUid: params.addedByUid,
      addedByName: sanitizeText(params.addedByName || 'Admin', LIMITS.displayName),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.displayName?.trim()) {
      payload.displayName = sanitizeText(params.displayName, LIMITS.displayName);
    }
    if (params.note?.trim()) {
      payload.note = sanitizeText(params.note, LIMITS.allowlistNote);
    }
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `allowed_emails/${norm}`);
  }
}

export async function updateAllowedEmail(
  email: string,
  updates: Partial<{
    displayName: string;
    workGroup: WorkGroup;
    note: string;
    active: boolean;
  }>
): Promise<void> {
  const norm = normalizeEmail(email);
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName !== undefined) {
    payload.displayName = sanitizeText(updates.displayName, LIMITS.displayName);
  }
  if (updates.workGroup !== undefined) payload.workGroup = updates.workGroup;
  if (updates.note !== undefined) {
    payload.note = sanitizeText(updates.note, LIMITS.allowlistNote);
  }
  if (updates.active !== undefined) payload.active = updates.active;
  try {
    await updateDoc(doc(db, 'allowed_emails', norm), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `allowed_emails/${norm}`);
  }
}

export async function deleteAllowedEmail(email: string): Promise<void> {
  const norm = normalizeEmail(email);
  try {
    await deleteDoc(doc(db, 'allowed_emails', norm));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `allowed_emails/${norm}`);
  }
}

export function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && 'toMillis' in (ts as Record<string, unknown>)) {
    const fn = (ts as { toMillis: () => number }).toMillis;
    if (typeof fn === 'function') return fn.call(ts);
  }
  return 0;
}
