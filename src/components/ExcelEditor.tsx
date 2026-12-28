import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  CloudUpload,
  Download,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CellFormat, CollaboratorPresence, SheetCell, WorkbookData } from '../types/workspace';
import {
  colIndexToLetter,
  evaluateCellValue,
  formatCellDisplay,
  makeCellKey,
} from '../utils/formulaEngine';
import {
  exportWorkbookToXlsxBlob,
  importXlsxArrayBuffer,
  triggerBlobDownload,
} from '../utils/officeIO';

interface ExcelEditorProps {
  title: string;
  initialWorkbook: WorkbookData;
  remoteWorkbookUpdate: { workbook: WorkbookData; version: number; senderName: string } | null;
  collaborators: CollaboratorPresence[];
  onChangeWorkbook: (wb: WorkbookData) => void;
  onSaveToDrive: (blob: Blob) => void;
  onActiveCellChange: (cellKey: string) => void;
  hasDriveLink: boolean;
}

export const ExcelEditor: React.FC<ExcelEditorProps> = ({
  title,
  initialWorkbook,
  remoteWorkbookUpdate,
  collaborators,
  onChangeWorkbook,
  onSaveToDrive,
  onActiveCellChange,
  hasDriveLink,
}) => {
  const [workbook, setWorkbook] = useState<WorkbookData>(initialWorkbook);
  const [selectedKey, setSelectedKey] = useState<string>('A1');
  const [editingRaw, setEditingRaw] = useState<string>('');
  const [isEditingInline, setIsEditingInline] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const lastRemoteVersion = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setWorkbook(initialWorkbook);
  }, [initialWorkbook]);

  useEffect(() => {
    if (!remoteWorkbookUpdate || remoteWorkbookUpdate.version <= lastRemoteVersion.current) return;
    lastRemoteVersion.current = remoteWorkbookUpdate.version;
    setWorkbook(remoteWorkbookUpdate.workbook);
    setStatusNote(`Diperbarui real-time oleh ${remoteWorkbookUpdate.senderName}`);
    setTimeout(() => setStatusNote(null), 2500);
  }, [remoteWorkbookUpdate]);

  const activeSheetName = workbook.sheetOrder[workbook.activeSheetIndex] || workbook.sheetOrder[0];
  const activeSheet = workbook.sheets[activeSheetName];

  useEffect(() => {
    if (!activeSheet) return;
    setEditingRaw(activeSheet.cells[selectedKey]?.raw ?? '');
  }, [selectedKey, activeSheetName, activeSheet]);

  const collaboratorCells = useMemo(() => {
    const map = new Map<string, CollaboratorPresence>();
    collaborators.forEach((c) => {
      if (c.activeCell) map.set(c.activeCell.toUpperCase(), c);
    });
    return map;
  }, [collaborators]);

  const commitWorkbook = (next: WorkbookData) => {
    setWorkbook(next);
    onChangeWorkbook(next);
  };

  const updateCell = (key: string, patch: Partial<SheetCell>) => {
    if (!activeSheet) return;
    const prevCell = activeSheet.cells[key] || { raw: '' };
    const nextCell: SheetCell = { ...prevCell, ...patch };
    const nextCells = { ...activeSheet.cells };
    if (nextCell.raw === '' && !nextCell.bold && !nextCell.format) {
      delete nextCells[key];
    } else {
      nextCells[key] = nextCell;
    }
    const nextWb: WorkbookData = {
      ...workbook,
      sheets: {
        ...workbook.sheets,
        [activeSheetName]: {
          ...activeSheet,
          cells: nextCells,
        },
      },
    };
    commitWorkbook(nextWb);
  };

  const selectCell = (key: string) => {
    setSelectedKey(key);
    setIsEditingInline(false);
    onActiveCellChange(key);
  };

  const handleFormulaKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      updateCell(selectedKey, { raw: editingRaw });
      setIsEditingInline(false);
    } else if (e.key === 'Escape') {
      setEditingRaw(activeSheet?.cells[selectedKey]?.raw ?? '');
      setIsEditingInline(false);
    }
  };

  const addSheet = () => {
    const idx = workbook.sheetOrder.length + 1;
    let newName = `Sheet${idx}`;
    while (workbook.sheets[newName]) newName = `Sheet${idx}_${Math.floor(Math.random() * 10)}`;
    const nextWb: WorkbookData = {
      activeSheetIndex: workbook.sheetOrder.length,
      sheetOrder: [...workbook.sheetOrder, newName],
      sheets: {
        ...workbook.sheets,
        [newName]: { name: newName, rows: 20, cols: 10, cells: {} },
      },
    };
    commitWorkbook(nextWb);
  };

  const deleteActiveSheet = () => {
    if (workbook.sheetOrder.length <= 1) return;
    const nextOrder = workbook.sheetOrder.filter((_, i) => i !== workbook.activeSheetIndex);
    const nextSheets = { ...workbook.sheets };
    delete nextSheets[activeSheetName];
    commitWorkbook({
      activeSheetIndex: Math.max(0, workbook.activeSheetIndex - 1),
      sheetOrder: nextOrder,
      sheets: nextSheets,
    });
  };

  const addRow = () => {
    if (!activeSheet || activeSheet.rows >= 60) return;
    commitWorkbook({
      ...workbook,
      sheets: {
        ...workbook.sheets,
        [activeSheetName]: { ...activeSheet, rows: activeSheet.rows + 5 },
      },
    });
  };

  const addColumn = () => {
    if (!activeSheet || activeSheet.cols >= 18) return;
    commitWorkbook({
      ...workbook,
      sheets: {
        ...workbook.sheets,
        [activeSheetName]: { ...activeSheet, cols: activeSheet.cols + 2 },
      },
    });
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const imported = importXlsxArrayBuffer(buf);
      commitWorkbook(imported);
      setStatusNote(`Berhasil mengimpor "${file.name}"`);
      setTimeout(() => setStatusNote(null), 3000);
    } catch {
      setStatusNote('Gagal membaca file Excel (.xlsx/.csv).');
    }
    e.target.value = '';
  };

  const handleExport = () => {
    const blob = exportWorkbookToXlsxBlob(workbook);
    triggerBlobDownload(blob, `${title.replace(/[^\w\- ]+/g, '_') || 'spreadsheet'}.xlsx`);
  };

  const selectedCell = activeSheet?.cells[selectedKey];

  if (!activeSheet) return null;

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => updateCell(selectedKey, { bold: !selectedCell?.bold })}
            aria-label="Tebalkan sel"
            className={`p-2 rounded-md transition-colors ${
              selectedCell?.bold
                ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Bold className="w-4 h-4" />
          </button>
          <select
            aria-label="Format angka sel"
            value={selectedCell?.format || 'general'}
            onChange={(e) => updateCell(selectedKey, { format: e.target.value as CellFormat })}
            className="h-8 px-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="general">Umum</option>
            <option value="number">Angka</option>
            <option value="currency">Rupiah (IDR)</option>
            <option value="percent">Persen (%)</option>
          </select>
          <button
            type="button"
            onClick={addRow}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            + Baris
          </button>
          <button
            type="button"
            onClick={addColumn}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            + Kolom
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleImport}
            className="hidden"
            aria-label="Impor file Excel"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Impor .xlsx
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh .xlsx
          </button>
          <button
            type="button"
            onClick={() => onSaveToDrive(exportWorkbookToXlsxBlob(workbook))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {hasDriveLink ? 'Perbarui Drive' : 'Simpan ke Drive'}
          </button>
        </div>
      </div>

      {/* Formula bar */}
      <div className="flex items-center gap-2 px-4 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
        <span className="w-14 text-center font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 pr-2 tabular-nums">
          {selectedKey}
        </span>
        <span className="font-mono text-xs text-slate-400 select-none">fx</span>
        <input
          type="text"
          value={editingRaw}
          onChange={(e) => setEditingRaw(e.target.value)}
          onKeyDown={handleFormulaKeyDown}
          onBlur={() => updateCell(selectedKey, { raw: editingRaw })}
          aria-label="Bilah formula"
          placeholder="Ketik nilai atau formula, mis. =SUM(C2:C4)"
          className="flex-1 bg-transparent text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none py-1"
        />
        {statusNote && (
          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
            {statusNote}
          </span>
        )}
      </div>

      {/* Grid */}
      <div className="flex-1 overflow-auto">
        <table className="border-collapse table-fixed min-w-full">
          <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800">
            <tr>
              <th className="w-11 border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-400 py-1.5" />
              {Array.from({ length: activeSheet.cols }).map((_, c) => (
                <th
                  key={c}
                  className="w-32 min-w-[112px] border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 py-1.5"
                >
                  {colIndexToLetter(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: activeSheet.rows }).map((_, r) => (
              <tr key={r}>
                <td className="border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-center text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums select-none">
                  {r + 1}
                </td>
                {Array.from({ length: activeSheet.cols }).map((__, c) => {
                  const key = makeCellKey(r, c);
                  const cell = activeSheet.cells[key];
                  const isSelected = key === selectedKey;
                  const remoteUser = collaboratorCells.get(key);
                  const rawValue = evaluateCellValue(activeSheet, key);
                  const formatted = formatCellDisplay(rawValue, cell?.format);

                  return (
                    <td
                      key={key}
                      onClick={() => selectCell(key)}
                      onDoubleClick={() => {
                        selectCell(key);
                        setIsEditingInline(true);
                      }}
                      className={`border border-slate-200 dark:border-slate-800 px-2 h-8 text-xs relative cursor-cell ${
                        isSelected
                          ? 'ring-2 ring-inset ring-blue-600 bg-blue-50/40 dark:bg-blue-950/30 z-[1]'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                      style={
                        remoteUser && !isSelected
                          ? { boxShadow: `inset 0 0 0 2px ${remoteUser.color}` }
                          : undefined
                      }
                    >
                      {isSelected && isEditingInline ? (
                        <input
                          autoFocus
                          type="text"
                          value={editingRaw}
                          onChange={(e) => setEditingRaw(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              updateCell(key, { raw: editingRaw });
                              setIsEditingInline(false);
                              const nextKey = makeCellKey(Math.min(activeSheet.rows - 1, r + 1), c);
                              selectCell(nextKey);
                            } else if (e.key === 'Escape') {
                              setEditingRaw(cell?.raw ?? '');
                              setIsEditingInline(false);
                            }
                          }}
                          onBlur={() => {
                            updateCell(key, { raw: editingRaw });
                            setIsEditingInline(false);
                          }}
                          className="w-full h-full bg-transparent font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                        />
                      ) : (
                        <div
                          className={`truncate font-mono tabular-nums ${
                            cell?.bold ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-200'
                          } ${
                            cell?.align === 'right' || typeof rawValue === 'number'
                              ? 'text-right'
                              : cell?.align === 'center'
                                ? 'text-center'
                                : 'text-left'
                          }`}
                        >
                          {formatted}
                        </div>
                      )}
                      {remoteUser && !isSelected && (
                        <span
                          className="absolute -top-4 left-0 px-1 text-[9px] text-white rounded-t whitespace-nowrap pointer-events-none"
                          style={{ backgroundColor: remoteUser.color }}
                        >
                          {remoteUser.initials}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Sheet tabs */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 overflow-x-auto">
        <div className="flex items-center gap-1">
          {workbook.sheetOrder.map((name, idx) => (
            <button
              key={name}
              type="button"
              onClick={() => setWorkbook({ ...workbook, activeSheetIndex: idx })}
              className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                idx === workbook.activeSheetIndex
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 border border-slate-200 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {name}
            </button>
          ))}
          <button
            type="button"
            onClick={addSheet}
            aria-label="Tambah sheet baru"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {workbook.sheetOrder.length > 1 && (
            <button
              type="button"
              onClick={deleteActiveSheet}
              aria-label={`Hapus sheet ${activeSheetName}`}
              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap hidden sm:inline">
          Formula didukung: SUM · AVERAGE · MIN · MAX · COUNT · IF · ROUND
        </span>
      </div>
    </div>
  );
};
