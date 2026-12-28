// Real client-side IndexedDB media store + image compression + video poster extractor
// Keeps large videos and full-resolution photos stored instantaneously per document offline

const DB_NAME = 'lokakerja_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'evidence_blobs';

interface StoredBlobRecord {
  id: string;
  docId: string;
  blob: Blob;
  mimeType: string;
  createdAt: number;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di perangkat ini.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('docId', 'docId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka penyimpanan media lokal.'));
  });
}

export async function saveEvidenceBlobLocal(id: string, docId: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const rec: StoredBlobRecord = {
      id,
      docId,
      blob,
      mimeType: blob.type || 'application/octet-stream',
      createdAt: Date.now(),
    };
    store.put(rec);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Gagal menyimpan file media lokal.'));
    };
  });
}

export async function getEvidenceBlobLocal(id: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        db.close();
        const rec = req.result as StoredBlobRecord | undefined;
        resolve(rec ? rec.blob : null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function deleteEvidenceBlobLocal(id: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function deleteAllDocBlobsLocal(docId: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const idx = tx.objectStore(STORE_NAME).index('docId');
      const req = idx.openCursor(IDBKeyRange.only(docId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore cleanup errors
  }
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal membaca gambar.'));
    };
    img.src = url;
  });
}

export async function compressImageToDataUrl(
  blob: Blob,
  options: { maxWidth?: number; quality?: number; maxChars?: number } = {}
): Promise<string> {
  const maxWidth = options.maxWidth ?? 960;
  let quality = options.quality ?? 0.78;
  const maxChars = options.maxChars ?? 240000;

  const img = await loadImageFromBlob(blob);
  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas gambar tidak tersedia.');
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let attempts = 0;
  while (dataUrl.length > maxChars && attempts < 4) {
    attempts += 1;
    quality = Math.max(0.4, quality - 0.12);
    const shrink = 0.8;
    canvas.width = Math.max(160, Math.round(canvas.width * shrink));
    canvas.height = Math.max(120, Math.round(canvas.height * shrink));
    const retryCtx = canvas.getContext('2d');
    if (retryCtx) {
      retryCtx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

export async function extractVideoPosterAndDuration(
  blob: Blob
): Promise<{ posterDataUrl: string; durationSec: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let finished = false;
    const finish = (posterDataUrl: string, durationSec: number) => {
      if (finished) return;
      finished = true;
      URL.revokeObjectURL(url);
      resolve({
        posterDataUrl,
        durationSec: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : 0,
      });
    };

    const timeout = window.setTimeout(() => finish('', 0), 5000);

    video.onloadedmetadata = () => {
      const targetTime = video.duration && Number.isFinite(video.duration)
        ? Math.min(0.5, video.duration * 0.25)
        : 0;
      try {
        video.currentTime = targetTime;
      } catch {
        window.clearTimeout(timeout);
        finish('', video.duration || 0);
      }
    };

    video.onseeked = () => {
      try {
        const maxW = 480;
        const vw = video.videoWidth || 480;
        const vh = video.videoHeight || 270;
        const scale = vw > maxW ? maxW / vw : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vw * scale));
        canvas.height = Math.max(1, Math.round(vh * scale));
        const ctx = canvas.getContext('2d');
        let poster = '';
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const candidate = canvas.toDataURL('image/jpeg', 0.68);
          if (candidate.length <= 75000) poster = candidate;
        }
        window.clearTimeout(timeout);
        finish(poster, video.duration || 0);
      } catch {
        window.clearTimeout(timeout);
        finish('', video.duration || 0);
      }
    };

    video.onerror = () => {
      window.clearTimeout(timeout);
      finish('', 0);
    };

    video.src = url;
  });
}
