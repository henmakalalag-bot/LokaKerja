export const DEPARTMENTS = [
  'Produk',
  'Rekayasa',
  'Pemasaran',
  'Keuangan',
  'Operasional',
  'SDM',
] as const;

export type Department = (typeof DEPARTMENTS)[number];

export const CHAT_DEPARTMENTS = ['Umum', ...DEPARTMENTS] as const;
export type ChatDepartment = (typeof CHAT_DEPARTMENTS)[number];

export type DocType = 'word' | 'excel' | 'powerpoint' | 'cad';
export type Visibility = 'team' | 'private';
export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type NotificationType = 'task' | 'comment' | 'doc' | 'drive' | 'deadline' | 'sync';
export type LinkType = 'doc' | 'task' | 'drive' | 'analytics' | 'chat' | 'attendance';
export type AppView = 'home' | 'documents' | 'media' | 'drive' | 'tasks' | 'attendance' | 'analytics' | 'chat' | 'settings';

export type EvidenceKind = 'photo' | 'video' | 'note' | 'video_link';
export type EvidenceWorkflowStage = 'draft' | 'verified' | 'included';

export type CellFormat = 'general' | 'number' | 'currency' | 'percent';

export interface SheetCell {
  raw: string;
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  format?: CellFormat;
  bg?: string;
}

export interface SheetModel {
  name: string;
  rows: number;
  cols: number;
  cells: Record<string, SheetCell>;
}

export interface WorkbookData {
  activeSheetIndex: number;
  sheetOrder: string[];
  sheets: Record<string, SheetModel>;
}

export type SlideLayout = 'title' | 'bullets' | 'two-column' | 'metric';
export type SlideTheme = 'slate' | 'cobalt' | 'light' | 'emerald';

export interface SlideElement {
  id: string;
  kind: 'text' | 'metric' | 'shape';
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  subText?: string;
  fontSize?: number;
  bold?: boolean;
  color?: string;
  fill?: string;
}

export interface SlideModel {
  id: string;
  title: string;
  subtitle: string;
  layout: SlideLayout;
  notes: string;
  elements: SlideElement[];
}

export interface SlidesData {
  theme: SlideTheme;
  slides: SlideModel[];
}

export type CadTool = 'select' | 'line' | 'rect' | 'circle' | 'polyline' | 'dimension' | 'text' | 'erase';

export type CadEntityKind = 'line' | 'rect' | 'circle' | 'polyline' | 'dimension' | 'text';

export interface CadPoint {
  x: number;
  y: number;
}

export interface CadLayer {
  id: string;
  name: string;
  color: string;
  visible: boolean;
}

export interface CadEntity {
  id: string;
  kind: CadEntityKind;
  layerId: string;
  color?: string;
  lineWidth?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  cx?: number;
  cy?: number;
  r?: number;
  points?: CadPoint[];
  text?: string;
  fontSize?: number;
}

export interface CadData {
  units: 'mm' | 'cm' | 'm';
  gridSize: number;
  activeLayerId: string;
  layers: CadLayer[];
  entities: CadEntity[];
}

export interface UserProfilePrivate {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  department: Department;
  role: 'member';
  theme: 'light' | 'dark';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamMember {
  uid: string;
  displayName: string;
  photoURL?: string;
  department: Department;
  initials: string;
  color: string;
  updatedAt?: unknown;
}

export interface WorkspaceDoc {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  type: DocType;
  department: Department;
  visibility: Visibility;
  driveFileId?: string;
  driveName?: string;
  wordHtml?: string;
  workbookData?: WorkbookData;
  slidesData?: SlidesData;
  cadData?: CadData;
  lastEditedBy: string;
  lastEditedByName: string;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentComment {
  id: string;
  docId: string;
  authorId: string;
  authorName: string;
  authorInitials: string;
  body: string;
  sectionRef?: string;
  resolved: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentVersion {
  id: string;
  docId: string;
  authorId: string;
  authorName: string;
  label: string;
  summary?: string;
  versionNumber: number;
  wordHtml?: string;
  workbookData?: WorkbookData;
  slidesData?: SlidesData;
  cadData?: CadData;
  createdAt?: unknown;
}

export interface DocumentEvidence {
  id: string;
  docId: string;
  authorId: string;
  authorName: string;
  authorInitials: string;
  kind: EvidenceKind;
  title: string;
  notes?: string;
  sectionRef?: string;
  workflowStage: EvidenceWorkflowStage;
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
  includedAt?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspaceTask {
  id: string;
  ownerId: string;
  assigneeId?: string;
  assigneeName?: string;
  title: string;
  description?: string;
  department: Department;
  status: TaskStatus;
  priority: TaskPriority;
  visibility: Visibility;
  dueDate?: string;
  linkedDocId?: string;
  linkedDocTitle?: string;
  estimatedMinutes: number;
  loggedMinutes: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TimeEntry {
  id: string;
  ownerId: string;
  userName: string;
  taskId: string;
  taskTitle: string;
  department: Department;
  visibility: Visibility;
  minutes: number;
  note?: string;
  createdAt?: unknown;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  actorName?: string;
  type: NotificationType;
  title: string;
  body: string;
  linkType?: LinkType;
  linkId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderInitials: string;
  senderColor: string;
  department: ChatDepartment;
  body: string;
  createdAt?: unknown;
}

export interface CollaboratorPresence {
  clientId: string;
  uid: string;
  name: string;
  initials: string;
  color: string;
  department: string;
  activeCell?: string;
  activeSlide?: number;
  cursorInfo?: string;
  lastSeen: number;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  iconLink?: string;
  owners?: { displayName?: string; emailAddress?: string }[];
}

export interface ActiveTimerState {
  taskId: string;
  taskTitle: string;
  department: Department;
  startedAt: number;
  accumulatedSeconds: number;
  running: boolean;
}

export type AttendanceStatus = 'present' | 'late' | 'permission' | 'sick';
export type WorkGroup = 'office' | 'field';
export type AccessRole = 'member' | 'admin';
export type AttendancePeriod = 'daily' | 'weekly' | 'monthly';

export interface TeamRoleRecord {
  uid: string;
  displayName: string;
  workGroup: WorkGroup;
  role: AccessRole;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface EmployeeRecord {
  id: string;
  name: string;
  department: Department;
  workGroup: WorkGroup;
  position?: string;
  initials: string;
  color: string;
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SyncedEmployee {
  id: string;
  name: string;
  department: Department;
  workGroup: WorkGroup;
  role: AccessRole;
  position?: string;
  initials: string;
  color: string;
  photoURL?: string;
  source: 'account' | 'manual';
  linkedUid?: string;
  manualRecordId?: string;
  createdBy?: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  department: Department;
  workGroup: WorkGroup;
  date: string;
  status: AttendanceStatus;
  checkInAt?: number;
  checkOutAt?: number;
  note?: string;
  recordedByUid: string;
  recordedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AllowedEmailRecord {
  email: string;
  displayName?: string;
  workGroup: WorkGroup;
  note?: string;
  active: boolean;
  addedByUid: string;
  addedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

