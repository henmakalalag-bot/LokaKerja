import type { DriveFileItem } from '../types/workspace';

export class DriveAuthError extends Error {
  constructor(message = 'Sesi Google Drive telah berakhir. Silakan masuk kembali untuk menyambungkan ulang.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export const OFFICE_AND_DOCS_MIMES = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  gdoc: 'application/vnd.google-apps.document',
  gsheet: 'application/vnd.google-apps.spreadsheet',
  gslide: 'application/vnd.google-apps.presentation',
};

function authHeaders(token: string, extra?: Record<string, string>): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

export async function listDriveFiles(
  token: string,
  options: { query?: string; mimeFilter?: 'all' | 'word' | 'excel' | 'powerpoint'; pageSize?: number } = {}
): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];

  if (options.mimeFilter === 'word') {
    clauses.push(
      `(mimeType = '${OFFICE_AND_DOCS_MIMES.docx}' or mimeType = '${OFFICE_AND_DOCS_MIMES.gdoc}')`
    );
  } else if (options.mimeFilter === 'excel') {
    clauses.push(
      `(mimeType = '${OFFICE_AND_DOCS_MIMES.xlsx}' or mimeType = '${OFFICE_AND_DOCS_MIMES.gsheet}')`
    );
  } else if (options.mimeFilter === 'powerpoint') {
    clauses.push(
      `(mimeType = '${OFFICE_AND_DOCS_MIMES.pptx}' or mimeType = '${OFFICE_AND_DOCS_MIMES.gslide}')`
    );
  } else {
    clauses.push(
      `(mimeType = '${OFFICE_AND_DOCS_MIMES.docx}' or mimeType = '${OFFICE_AND_DOCS_MIMES.xlsx}' or mimeType = '${OFFICE_AND_DOCS_MIMES.pptx}' or mimeType = '${OFFICE_AND_DOCS_MIMES.gdoc}' or mimeType = '${OFFICE_AND_DOCS_MIMES.gsheet}' or mimeType = '${OFFICE_AND_DOCS_MIMES.gslide}' or name contains '.dxf' or name contains '.dwg')`
    );
  }

  if (options.query && options.query.trim()) {
    const safeQ = options.query.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${safeQ}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(options.pageSize ?? 30),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink,owners(displayName,emailAddress))',
  });

  const res = await fetch(`${DRIVE_API}/files?${params.toString()}`, {
    headers: authHeaders(token),
  });

  if (res.status === 401) throw new DriveAuthError();
  if (!res.ok) {
    throw new Error(`Gagal memuat file Google Drive (${res.status}).`);
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files || [];
}

export async function downloadDriveFileAsArrayBuffer(
  token: string,
  file: DriveFileItem
): Promise<ArrayBuffer> {
  let url = `${DRIVE_API}/files/${encodeURIComponent(file.id)}?alt=media`;

  if (file.mimeType === OFFICE_AND_DOCS_MIMES.gdoc) {
    url = `${DRIVE_API}/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent(OFFICE_AND_DOCS_MIMES.docx)}`;
  } else if (file.mimeType === OFFICE_AND_DOCS_MIMES.gsheet) {
    url = `${DRIVE_API}/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent(OFFICE_AND_DOCS_MIMES.xlsx)}`;
  } else if (file.mimeType === OFFICE_AND_DOCS_MIMES.gslide) {
    url = `${DRIVE_API}/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent(OFFICE_AND_DOCS_MIMES.pptx)}`;
  }

  const res = await fetch(url, { headers: authHeaders(token) });
  if (res.status === 401) throw new DriveAuthError();
  if (!res.ok) {
    throw new Error(`Gagal mengunduh "${file.name}" dari Google Drive (${res.status}).`);
  }
  return res.arrayBuffer();
}

export async function uploadNewDriveFile(
  token: string,
  name: string,
  mimeType: string,
  blob: Blob
): Promise<DriveFileItem> {
  const metadata = { name, mimeType };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob);

  const res = await fetch(`${UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink`, {
    method: 'POST',
    headers: authHeaders(token),
    body: form,
  });

  if (res.status === 401) throw new DriveAuthError();
  if (!res.ok) {
    throw new Error(`Gagal menyimpan file baru ke Google Drive (${res.status}).`);
  }
  return res.json() as Promise<DriveFileItem>;
}

export async function updateDriveFileContent(
  token: string,
  fileId: string,
  mimeType: string,
  blob: Blob
): Promise<DriveFileItem> {
  const res = await fetch(
    `${UPLOAD_API}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,mimeType,modifiedTime,webViewLink`,
    {
      method: 'PATCH',
      headers: authHeaders(token, { 'Content-Type': mimeType }),
      body: blob,
    }
  );
  if (res.status === 401) throw new DriveAuthError();
  if (!res.ok) {
    throw new Error(`Gagal memperbarui file di Google Drive (${res.status}).`);
  }
  return res.json() as Promise<DriveFileItem>;
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  if (res.status === 401) throw new DriveAuthError();
  if (!res.ok && res.status !== 204) {
    throw new Error(`Gagal menghapus file dari Google Drive (${res.status}).`);
  }
}

export function detectDocTypeFromMime(mimeType: string, name: string): 'word' | 'excel' | 'powerpoint' | 'cad' {
  const lower = name.toLowerCase();
  if (lower.endsWith('.dxf') || lower.endsWith('.dwg') || mimeType.includes('dxf') || mimeType.includes('dwg') || mimeType.includes('acad')) {
    return 'cad';
  }
  if (
    mimeType === OFFICE_AND_DOCS_MIMES.xlsx ||
    mimeType === OFFICE_AND_DOCS_MIMES.gsheet ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv')
  ) {
    return 'excel';
  }
  if (
    mimeType === OFFICE_AND_DOCS_MIMES.pptx ||
    mimeType === OFFICE_AND_DOCS_MIMES.gslide ||
    lower.endsWith('.pptx') ||
    lower.endsWith('.ppt')
  ) {
    return 'powerpoint';
  }
  return 'word';
}
