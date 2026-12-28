export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
export const EMAIL_PATTERN = /^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/;

export const LIMITS = {
  id: 128,
  email: 254,
  displayName: 120,
  title: 180,
  description: 3000,
  commentBody: 2000,
  chatBody: 2000,
  wordHtml: 120000,
  note: 500,
  notifTitle: 160,
  notifBody: 600,
  evidenceNotes: 3000,
  posterDataUrl: 80000,
  mediaDataUrl: 350000,
  url: 1000,
  position: 80,
  attendanceNote: 300,
  allowlistNote: 300,
} as const;

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase().slice(0, LIMITS.email);
}

export function isValidEmailAddress(email: string): boolean {
  const norm = normalizeEmail(email);
  return norm.length >= 3 && norm.length <= LIMITS.email && EMAIL_PATTERN.test(norm);
}

export function isValidEntityId(id: string): boolean {
  return id.length >= 1 && id.length <= LIMITS.id && ID_PATTERN.test(id);
}

export function generateId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`.slice(0, LIMITS.id);
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'LK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const AVATAR_COLORS = ['#2563EB', '#16A34A', '#D97706', '#0891B2', '#4F46E5', '#BE123C'];

export function pickColorFromUid(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}
