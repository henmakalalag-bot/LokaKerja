import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CloudUpload,
  Download,
  Heading1,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Quote,
  Strikethrough,
  Table,
  Underline,
  Upload,
} from 'lucide-react';
import type { CollaboratorPresence } from '../types/workspace';
import { exportWordToDocxBlob, importDocxArrayBuffer, sanitizeHtmlContent, triggerBlobDownload } from '../utils/officeIO';

interface WordEditorProps {
  title: string;
  initialHtml: string;
  remoteHtmlUpdate: { html: string; version: number; senderName: string } | null;
  collaborators: CollaboratorPresence[];
  onChangeHtml: (html: string) => void;
  onSaveToDrive: (blob: Blob) => void;
  onCursorInfo: (info: string) => void;
  hasDriveLink: boolean;
}

export const WordEditor: React.FC<WordEditorProps> = ({
  title,
  initialHtml,
  remoteHtmlUpdate,
  onChangeHtml,
  onSaveToDrive,
  onCursorInfo,
  hasDriveLink,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastAppliedVersion = useRef(0);
  const isRemoteRef = useRef(false);
  const [wordCount, setWordCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const countWords = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  };

  useEffect(() => {
    if (editorRef.current) {
      const safe = sanitizeHtmlContent(initialHtml || '<p></p>');
      editorRef.current.innerHTML = safe;
      setWordCount(countWords(editorRef.current.innerText || ''));
    }
  }, [initialHtml]);

  useEffect(() => {
    if (!remoteHtmlUpdate || remoteHtmlUpdate.version <= lastAppliedVersion.current) return;
    lastAppliedVersion.current = remoteHtmlUpdate.version;
    if (editorRef.current) {
      isRemoteRef.current = true;
      editorRef.current.innerHTML = sanitizeHtmlContent(remoteHtmlUpdate.html);
      setWordCount(countWords(editorRef.current.innerText || ''));
      setStatusMessage(`Diperbarui real-time oleh ${remoteHtmlUpdate.senderName}`);
      setTimeout(() => setStatusMessage(null), 2500);
      isRemoteRef.current = false;
    }
  }, [remoteHtmlUpdate]);

  const emitChange = () => {
    if (isRemoteRef.current || !editorRef.current) return;
    const html = sanitizeHtmlContent(editorRef.current.innerHTML);
    setWordCount(countWords(editorRef.current.innerText || ''));
    onChangeHtml(html);
  };

  const exec = (cmd: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
    emitChange();
  };

  const insertTable = () => {
    const tableHtml = `<table><thead><tr><th>Kolom 1</th><th>Kolom 2</th><th>Kolom 3</th></tr></thead><tbody><tr><td>Data 1</td><td>Data 2</td><td>Data 3</td></tr><tr><td>Data 4</td><td>Data 5</td><td>Data 6</td></tr></tbody></table><p></p>`;
    exec('insertHTML', tableHtml);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const html = await importDocxArrayBuffer(buffer);
      if (editorRef.current) {
        editorRef.current.innerHTML = html;
        setWordCount(countWords(editorRef.current.innerText || ''));
        onChangeHtml(html);
      }
      setStatusMessage(`Berhasil mengimpor "${file.name}"`);
      setTimeout(() => setStatusMessage(null), 3000);
    } catch {
      setStatusMessage('Gagal membaca file .docx. Pastikan format file valid.');
    }
    e.target.value = '';
  };

  const handleExport = async () => {
    const html = editorRef.current?.innerHTML || initialHtml;
    const blob = await exportWordToDocxBlob(title, html);
    triggerBlobDownload(blob, `${title.replace(/[^\w\- ]+/g, '_') || 'dokumen'}.docx`);
  };

  const handleDriveSave = async () => {
    const html = editorRef.current?.innerHTML || initialHtml;
    const blob = await exportWordToDocxBlob(title, html);
    onSaveToDrive(blob);
  };

  return (
    <div className="flex flex-col h-full bg-slate-100 dark:bg-[#090F1D]">
      {/* Formatting toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1">
          <ToolbarBtn label="Tebal" onClick={() => exec('bold')} icon={<Bold className="w-4 h-4" />} />
          <ToolbarBtn label="Miring" onClick={() => exec('italic')} icon={<Italic className="w-4 h-4" />} />
          <ToolbarBtn label="Garis bawah" onClick={() => exec('underline')} icon={<Underline className="w-4 h-4" />} />
          <ToolbarBtn label="Coret" onClick={() => exec('strikeThrough')} icon={<Strikethrough className="w-4 h-4" />} />
          <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" aria-hidden="true" />
          <ToolbarBtn label="Judul 1" onClick={() => exec('formatBlock', 'H1')} icon={<Heading1 className="w-4 h-4" />} />
          <ToolbarBtn label="Judul 2" onClick={() => exec('formatBlock', 'H2')} icon={<Heading2 className="w-4 h-4" />} />
          <ToolbarBtn label="Kutipan" onClick={() => exec('formatBlock', 'BLOCKQUOTE')} icon={<Quote className="w-4 h-4" />} />
          <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" aria-hidden="true" />
          <ToolbarBtn label="Daftar poin" onClick={() => exec('insertUnorderedList')} icon={<List className="w-4 h-4" />} />
          <ToolbarBtn label="Daftar bernomor" onClick={() => exec('insertOrderedList')} icon={<ListOrdered className="w-4 h-4" />} />
          <ToolbarBtn label="Sisipkan tabel" onClick={insertTable} icon={<Table className="w-4 h-4" />} />
          <span className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" aria-hidden="true" />
          <ToolbarBtn label="Rata kiri" onClick={() => exec('justifyLeft')} icon={<AlignLeft className="w-4 h-4" />} />
          <ToolbarBtn label="Rata tengah" onClick={() => exec('justifyCenter')} icon={<AlignCenter className="w-4 h-4" />} />
          <ToolbarBtn label="Rata kanan" onClick={() => exec('justifyRight')} icon={<AlignRight className="w-4 h-4" />} />
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx"
            onChange={handleImport}
            className="hidden"
            aria-label="Impor file Word (.docx)"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Impor .docx
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh .docx
          </button>
          <button
            type="button"
            onClick={handleDriveSave}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {hasDriveLink ? 'Perbarui Drive' : 'Simpan ke Drive'}
          </button>
        </div>
      </div>

      {/* Document paper canvas */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-3xl mx-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 sm:px-12 py-10">
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={emitChange}
            onFocus={() => onCursorInfo('Menyunting isi dokumen')}
            onBlur={emitChange}
            aria-label="Area sunting dokumen Word"
            className="lokadoc-editor text-[15px] text-slate-800 dark:text-slate-100"
          />
        </div>
        <div className="max-w-3xl mx-auto mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">{wordCount} kata</span>
          <span>{statusMessage || 'Siap diekspor ke format Microsoft Word (.docx)'}</span>
        </div>
      </div>
    </div>
  );
};

const ToolbarBtn: React.FC<{ label: string; icon: React.ReactNode; onClick: () => void }> = ({
  label,
  icon,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
  >
    {icon}
  </button>
);
