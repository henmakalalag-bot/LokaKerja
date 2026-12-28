export interface OfflineMutation {
  id: string;
  collection: 'documents' | 'tasks' | 'timeEntries' | 'notifications' | 'messages';
  action: 'create' | 'update' | 'delete';
  docId: string;
  payload: Record<string, unknown>;
  createdAt: number;
}

const STORAGE_KEY = 'lokakerja_offline_queue_v1';

/**
 * Deduplicates and merges queued mutations idempotently.
 * - Multiple updates to the same document merge into one.
 * - A delete removes prior pending updates for that same document.
 * - Create followed by update merges into the create payload.
 */
export function enqueueMutation(
  queue: OfflineMutation[],
  incoming: OfflineMutation
): OfflineMutation[] {
  const next = [...queue];
  const existingIdx = next.findIndex(
    (item) => item.collection === incoming.collection && item.docId === incoming.docId
  );

  if (existingIdx === -1) {
    next.push(incoming);
    return next;
  }

  const prev = next[existingIdx];
  if (incoming.action === 'delete') {
    if (prev.action === 'create') {
      next.splice(existingIdx, 1);
    } else {
      next[existingIdx] = incoming;
    }
    return next;
  }

  if (incoming.action === 'update') {
    next[existingIdx] = {
      ...prev,
      payload: { ...prev.payload, ...incoming.payload },
      createdAt: incoming.createdAt,
    };
    return next;
  }

  next[existingIdx] = incoming;
  return next;
}

export function loadOfflineQueue(): OfflineMutation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue: OfflineMutation[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearOfflineQueue(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
