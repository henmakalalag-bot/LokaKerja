import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  CloudUpload,
  Compass,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Grid3x3,
  Layers,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  Ruler,
  Square,
  Type,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CadData,
  CadEntity,
  CadLayer,
  CadPoint,
  CadTool,
  CollaboratorPresence,
} from '../types/workspace';
import {
  applyOrthoConstraint,
  exportCadToDxf,
  exportCadToSvg,
  formatCadLength,
  importDxfToCadData,
  measureDistance,
  snapValue,
} from '../utils/cadDxf';
import { triggerBlobDownload } from '../utils/officeIO';

interface CadEditorProps {
  title: string;
  initialCad: CadData;
  remoteCadUpdate: { cad: CadData; version: number; senderName: string } | null;
  collaborators?: CollaboratorPresence[];
  onChangeCad: (cad: CadData) => void;
  onSaveToDrive: (blob: Blob) => void;
  onCursorInfo?: (info: string) => void;
  hasDriveLink: boolean;
}

const LAYER_COLORS = ['#38BDF8', '#F59E0B', '#22C55E', '#F43F5E', '#A855F7', '#E2E8F0'];

export const CadEditor: React.FC<CadEditorProps> = ({
  title,
  initialCad,
  remoteCadUpdate,
  onChangeCad,
  onSaveToDrive,
  onCursorInfo,
  hasDriveLink,
}) => {
  const [cad, setCad] = useState<CadData>(initialCad);
  const [history, setHistory] = useState<CadEntity[][]>([initialCad.entities]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const [tool, setTool] = useState<CadTool>('line');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [orthoEnabled, setOrthoEnabled] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<CadPoint>({ x: 0, y: 0 });
  const [showLayers, setShowLayers] = useState(true);
  const [newLayerName, setNewLayerName] = useState('');
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Interactive drawing states
  const [cursorWorld, setCursorWorld] = useState<CadPoint>({ x: 0, y: 0 });
  const [dragStart, setDragStart] = useState<CadPoint | null>(null);
  const [dragCurrent, setDragCurrent] = useState<CadPoint | null>(null);
  const [polyPoints, setPolyPoints] = useState<CadPoint[]>([]);
  const [panAnchor, setPanAnchor] = useState<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  // Inline text placement popover (replaces window.prompt)
  const [textDraftPoint, setTextDraftPoint] = useState<CadPoint | null>(null);
  const [textDraftValue, setTextDraftValue] = useState('');

  const svgRef = useRef<SVGSVGElement>(null);
  const dxfInputRef = useRef<HTMLInputElement>(null);
  const lastRemoteVersion = useRef(0);

  useEffect(() => {
    setCad(initialCad);
    setHistory([initialCad.entities]);
    setHistoryIndex(0);
  }, [initialCad]);

  useEffect(() => {
    if (!remoteCadUpdate || remoteCadUpdate.version <= lastRemoteVersion.current) return;
    lastRemoteVersion.current = remoteCadUpdate.version;
    setCad(remoteCadUpdate.cad);
    setStatusNote(`Diperbarui real-time oleh ${remoteCadUpdate.senderName}`);
    window.setTimeout(() => setStatusNote(null), 2500);
  }, [remoteCadUpdate]);

  const layerMap = useMemo(() => {
    const m = new Map<string, CadLayer>();
    cad.layers.forEach((l) => m.set(l.id, l));
    return m;
  }, [cad.layers]);

  const flashNote = (msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => setStatusNote((prev) => (prev === msg ? null : prev)), 3000);
  };

  const commitCad = (next: CadData, pushHistory = true) => {
    setCad(next);
    if (pushHistory) {
      const sliced = history.slice(0, historyIndex + 1);
      const nextHist = [...sliced, next.entities].slice(-30);
      setHistory(nextHist);
      setHistoryIndex(nextHist.length - 1);
    }
    onChangeCad(next);
  };

  const undo = () => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    const next = { ...cad, entities: history[nextIdx] };
    setCad(next);
    onChangeCad(next);
  };

  const redo = () => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    const next = { ...cad, entities: history[nextIdx] };
    setCad(next);
    onChangeCad(next);
  };

  const finishPolyline = () => {
    if (polyPoints.length >= 2) {
      const newEnt: CadEntity = {
        id: `ent_${Date.now().toString(36)}`,
        kind: 'polyline',
        layerId: cad.activeLayerId,
        points: polyPoints,
        lineWidth: 1.8,
      };
      commitCad({ ...cad, entities: [...cad.entities, newEnt] });
    }
    setPolyPoints([]);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (textDraftPoint) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        setDragStart(null);
        setDragCurrent(null);
        setPolyPoints([]);
        setPanAnchor(null);
      } else if (e.key === 'Enter' && tool === 'polyline' && polyPoints.length >= 2) {
        finishPolyline();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key.toLowerCase() === 'v') setTool('select');
      else if (e.key.toLowerCase() === 'l') setTool('line');
      else if (e.key.toLowerCase() === 'r') setTool('rect');
      else if (e.key.toLowerCase() === 'c') setTool('circle');
      else if (e.key.toLowerCase() === 'p') setTool('polyline');
      else if (e.key.toLowerCase() === 'd') setTool('dimension');
      else if (e.key.toLowerCase() === 't') setTool('text');
      else if (e.key.toLowerCase() === 'e') setTool('erase');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const clientToWorld = (clientX: number, clientY: number, applySnap = true): CadPoint => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const rawX = (sx - pan.x) / zoom;
    const rawY = (sy - pan.y) / zoom;
    return {
      x: snapValue(rawX, cad.gridSize, applySnap && snapEnabled),
      y: snapValue(rawY, cad.gridSize, applySnap && snapEnabled),
    };
  };

  const resolveConstrained = (start: CadPoint | null, pt: CadPoint, shiftKey: boolean): CadPoint => {
    if (start && (orthoEnabled || shiftKey) && (tool === 'line' || tool === 'dimension' || tool === 'polyline')) {
      return applyOrthoConstraint(start, pt);
    }
    return pt;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    if (tool === 'select') {
      setPanAnchor({ sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y });
      return;
    }
    if (tool === 'erase') return;

    const pt = clientToWorld(e.clientX, e.clientY);
    if (tool === 'text') {
      setTextDraftPoint(pt);
      setTextDraftValue('');
      return;
    }
    if (tool === 'polyline') {
      const start = polyPoints.length > 0 ? polyPoints[polyPoints.length - 1] : null;
      const nextPt = resolveConstrained(start, pt, e.shiftKey);
      setPolyPoints((prev) => [...prev, nextPt]);
      return;
    }
    setDragStart(pt);
    setDragCurrent(pt);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (panAnchor && tool === 'select') {
      setPan({
        x: panAnchor.ox + (e.clientX - panAnchor.sx),
        y: panAnchor.oy + (e.clientY - panAnchor.sy),
      });
      return;
    }
    const rawPt = clientToWorld(e.clientX, e.clientY);
    const startRef = tool === 'polyline' && polyPoints.length > 0 ? polyPoints[polyPoints.length - 1] : dragStart;
    const finalPt = resolveConstrained(startRef, rawPt, e.shiftKey);
    setCursorWorld(finalPt);
    if (dragStart) {
      setDragCurrent(finalPt);
    }
    onCursorInfo?.(`CAD (${Math.round(finalPt.x * 10)}, ${Math.round(finalPt.y * 10)}) ${cad.units}`);
  };

  const handlePointerUp = () => {
    if (panAnchor) {
      setPanAnchor(null);
      return;
    }
    if (!dragStart || !dragCurrent) return;
    const dist = measureDistance(dragStart, dragCurrent);
    if (dist < 4) {
      setDragStart(null);
      setDragCurrent(null);
      return;
    }

    const id = `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    let created: CadEntity | null = null;
    if (tool === 'line') {
      created = { id, kind: 'line', layerId: cad.activeLayerId, x1: dragStart.x, y1: dragStart.y, x2: dragCurrent.x, y2: dragCurrent.y, lineWidth: 1.8 };
    } else if (tool === 'rect') {
      created = { id, kind: 'rect', layerId: cad.activeLayerId, x1: dragStart.x, y1: dragStart.y, x2: dragCurrent.x, y2: dragCurrent.y, lineWidth: 1.8 };
    } else if (tool === 'circle') {
      created = { id, kind: 'circle', layerId: cad.activeLayerId, cx: dragStart.x, cy: dragStart.y, r: Math.round(dist), lineWidth: 1.8 };
    } else if (tool === 'dimension') {
      created = {
        id,
        kind: 'dimension',
        layerId: cad.layers.find((l) => l.id === 'layer_dim')?.id || cad.activeLayerId,
        x1: dragStart.x,
        y1: dragStart.y,
        x2: dragCurrent.x,
        y2: dragCurrent.y,
        text: formatCadLength(dist, cad.units),
      };
    }

    setDragStart(null);
    setDragCurrent(null);
    if (created) {
      commitCad({ ...cad, entities: [...cad.entities, created] });
    }
  };

  const handleEntityClick = (entityId: string, e: React.MouseEvent) => {
    if (tool !== 'erase') return;
    e.stopPropagation();
    commitCad({ ...cad, entities: cad.entities.filter((en) => en.id !== entityId) });
  };

  const handleConfirmText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textDraftPoint || !textDraftValue.trim()) {
      setTextDraftPoint(null);
      return;
    }
    const newEnt: CadEntity = {
      id: `ent_${Date.now().toString(36)}`,
      kind: 'text',
      layerId: cad.layers.find((l) => l.id === 'layer_text')?.id || cad.activeLayerId,
      x1: textDraftPoint.x,
      y1: textDraftPoint.y,
      text: textDraftValue.trim().slice(0, 120),
      fontSize: 13,
    };
    commitCad({ ...cad, entities: [...cad.entities, newEnt] });
    setTextDraftPoint(null);
    setTextDraftValue('');
  };

  const handleAddLayer = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newLayerName.trim();
    if (!clean) return;
    const id = `layer_${Date.now().toString(36)}`;
    const color = LAYER_COLORS[cad.layers.length % LAYER_COLORS.length];
    commitCad({
      ...cad,
      activeLayerId: id,
      layers: [...cad.layers, { id, name: clean.slice(0, 32), color, visible: true }],
    }, false);
    setNewLayerName('');
  };

  const handleExportDxf = () => {
    const dxf = exportCadToDxf(cad);
    const blob = new Blob([dxf], { type: 'application/dxf' });
    triggerBlobDownload(blob, `${title.replace(/[^\w\- ]+/g, '_') || 'gambar_cad'}.dxf`);
    flashNote('File DXF diekspor (siap dibuka & disimpan ke .dwg di AutoCAD).');
  };

  const handleExportSvg = () => {
    const svg = exportCadToSvg(cad, 960, 600);
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    triggerBlobDownload(blob, `${title.replace(/[^\w\- ]+/g, '_') || 'gambar_cad'}.svg`);
    flashNote('Gambar vektor SVG berhasil diunduh.');
  };

  const handleImportDxf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.dwg')) {
      flashNote('Format biner .dwg perlu dikonversi/simpan sebagai ASCII .dxf di AutoCAD terlebih dahulu untuk diedit di browser.');
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const imported = importDxfToCadData(text, cad.layers);
      commitCad(imported);
      flashNote(`Berhasil mengimpor ${imported.entities.length} objek dari "${file.name}".`);
    } catch {
      flashNote('Gagal membaca file DXF. Pastikan file berformat ASCII DXF.');
    }
    e.target.value = '';
  };

  const handleDriveSave = () => {
    const dxf = exportCadToDxf(cad);
    const blob = new Blob([dxf], { type: 'application/dxf' });
    onSaveToDrive(blob);
  };

  const activeLayerColor = layerMap.get(cad.activeLayerId)?.color || '#38BDF8';

  const tools: { id: CadTool; label: string; icon: React.ReactNode; keyHint: string }[] = [
    { id: 'select', label: 'Geser', icon: <MousePointer2 className="w-4 h-4" />, keyHint: 'V' },
    { id: 'line', label: 'Garis', icon: <Minus className="w-4 h-4 -rotate-45" />, keyHint: 'L' },
    { id: 'rect', label: 'Persegi', icon: <Square className="w-4 h-4" />, keyHint: 'R' },
    { id: 'circle', label: 'Lingkaran', icon: <Circle className="w-4 h-4" />, keyHint: 'C' },
    { id: 'polyline', label: 'Polilin', icon: <Compass className="w-4 h-4" />, keyHint: 'P' },
    { id: 'dimension', label: 'Dimensi', icon: <Ruler className="w-4 h-4" />, keyHint: 'D' },
    { id: 'text', label: 'Teks', icon: <Type className="w-4 h-4" />, keyHint: 'T' },
    { id: 'erase', label: 'Hapus', icon: <Eraser className="w-4 h-4" />, keyHint: 'E' },
  ];

  return (
    <div className="flex flex-col h-full bg-[#090F1D] text-slate-100">
      {/* CAD Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-900 border-b border-slate-800 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTool(t.id);
                setPolyPoints([]);
              }}
              title={`${t.label} (${t.keyHint})`}
              aria-label={`Alat ${t.label}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                tool === t.id
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {t.icon}
              <span className="hidden xl:inline">{t.label}</span>
            </button>
          ))}

          <span className="w-px h-5 bg-slate-700 mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={undo}
            disabled={historyIndex <= 0}
            aria-label="Urungkan"
            title="Urungkan (Ctrl+Z)"
            className="p-1.5 rounded-md text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={historyIndex >= history.length - 1}
            aria-label="Ulangi"
            title="Ulangi (Ctrl+Shift+Z)"
            className="p-1.5 rounded-md text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setSnapEnabled((s) => !s)}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-medium ${
              snapEnabled ? 'bg-slate-700 text-sky-300' : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            <Grid3x3 className="w-3.5 h-3.5" />
            Snap
          </button>
          <button
            type="button"
            onClick={() => setOrthoEnabled((o) => !o)}
            className={`px-2 py-1.5 rounded-md text-[11px] font-medium ${
              orthoEnabled ? 'bg-slate-700 text-sky-300' : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            Ortho 90°
          </button>
          <select
            aria-label="Satuan gambar CAD"
            value={cad.units}
            onChange={(e) => commitCad({ ...cad, units: e.target.value as 'mm' | 'cm' | 'm' }, false)}
            className="bg-slate-800 border border-slate-700 rounded-md px-2 py-1 text-[11px] text-slate-200"
          >
            <option value="mm">mm</option>
            <option value="cm">cm</option>
            <option value="m">m</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => dxfInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Impor DXF</span>
          </button>
          <button
            type="button"
            onClick={handleExportDxf}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-xs font-medium text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ekspor DXF</span>
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
          >
            SVG
          </button>
          <button
            type="button"
            onClick={handleDriveSave}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{hasDriveLink ? 'Perbarui Drive' : 'Simpan Drive'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowLayers((s) => !s)}
            aria-label="Tampilkan panel layer"
            className={`p-1.5 rounded-md border ${
              showLayers ? 'border-sky-500 text-sky-400 bg-sky-950/40' : 'border-slate-700 text-slate-300'
            }`}
          >
            <Layers className="w-4 h-4" />
          </button>
        </div>

        <input
          ref={dxfInputRef}
          type="file"
          accept=".dxf,.dwg"
          className="hidden"
          onChange={handleImportDxf}
        />
      </div>

      {/* Main Canvas + Layers Sidebar */}
      <div className="flex-1 flex overflow-hidden relative">
        <div className="flex-1 relative overflow-hidden bg-[#090F1D]">
          {statusNote && (
            <div className="absolute top-3 left-3 z-10 rounded-lg bg-slate-900/95 border border-sky-500/40 px-3 py-1.5 text-xs text-sky-200">
              {statusNote}
            </div>
          )}

          {tool === 'polyline' && polyPoints.length > 0 && (
            <div className="absolute top-3 right-3 z-10 flex items-center gap-2 rounded-lg bg-slate-900/95 border border-slate-700 px-3 py-1.5 text-xs">
              <span>{polyPoints.length} titik</span>
              <button
                type="button"
                onClick={finishPolyline}
                className="px-2 py-0.5 rounded bg-sky-600 text-white font-medium"
              >
                Selesai (Enter)
              </button>
            </div>
          )}

          <svg
            ref={svgRef}
            className={`w-full h-full touch-none select-none ${
              tool === 'select'
                ? 'cursor-grab active:cursor-grabbing'
                : tool === 'erase'
                  ? 'cursor-pointer'
                  : 'cursor-crosshair'
            }`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onDoubleClick={() => {
              if (tool === 'polyline') finishPolyline();
            }}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 1.12 : 0.89;
              setZoom((z) => Math.max(0.35, Math.min(4, Number((z * delta).toFixed(2)))));
            }}
          >
            <defs>
              <pattern id="cad-grid-minor" width={cad.gridSize} height={cad.gridSize} patternUnits="userSpaceOnUse">
                <path
                  d={`M ${cad.gridSize} 0 L 0 0 0 ${cad.gridSize}`}
                  fill="none"
                  stroke="#1E293B"
                  strokeWidth="0.6"
                />
              </pattern>
              <pattern id="cad-grid-major" width={cad.gridSize * 5} height={cad.gridSize * 5} patternUnits="userSpaceOnUse">
                <rect width={cad.gridSize * 5} height={cad.gridSize * 5} fill="url(#cad-grid-minor)" />
                <path
                  d={`M ${cad.gridSize * 5} 0 L 0 0 0 ${cad.gridSize * 5}`}
                  fill="none"
                  stroke="#334155"
                  strokeWidth="1"
                />
              </pattern>
            </defs>

            <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
              {/* Infinite drafting background grid */}
              <rect x={-2000} y={-2000} width={5000} height={5000} fill="url(#cad-grid-major)" />

              {/* Origin axes */}
              <line x1={-2000} y1={0} x2={3000} y2={0} stroke="#EF4444" strokeOpacity={0.35} strokeWidth={1} />
              <line x1={0} y1={-2000} x2={0} y2={3000} stroke="#22C55E" strokeOpacity={0.35} strokeWidth={1} />

              {/* Rendered CAD entities */}
              {cad.entities.map((ent) => {
                const layer = layerMap.get(ent.layerId);
                if (layer && !layer.visible) return null;
                const stroke = ent.color || layer?.color || '#38BDF8';
                const sw = ent.lineWidth || 1.6;
                const hoverClass = tool === 'erase' ? 'hover:opacity-40' : '';

                if (ent.kind === 'line') {
                  return (
                    <line
                      key={ent.id}
                      x1={ent.x1}
                      y1={ent.y1}
                      x2={ent.x2}
                      y2={ent.y2}
                      stroke={stroke}
                      strokeWidth={sw}
                      className={hoverClass}
                      onClick={(e) => handleEntityClick(ent.id, e)}
                    />
                  );
                }
                if (ent.kind === 'rect') {
                  const x = Math.min(ent.x1 ?? 0, ent.x2 ?? 0);
                  const y = Math.min(ent.y1 ?? 0, ent.y2 ?? 0);
                  const w = Math.abs((ent.x2 ?? 0) - (ent.x1 ?? 0));
                  const h = Math.abs((ent.y2 ?? 0) - (ent.y1 ?? 0));
                  return (
                    <rect
                      key={ent.id}
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      fill="transparent"
                      stroke={stroke}
                      strokeWidth={sw}
                      className={hoverClass}
                      onClick={(e) => handleEntityClick(ent.id, e)}
                    />
                  );
                }
                if (ent.kind === 'circle') {
                  return (
                    <circle
                      key={ent.id}
                      cx={ent.cx}
                      cy={ent.cy}
                      r={ent.r}
                      fill="transparent"
                      stroke={stroke}
                      strokeWidth={sw}
                      className={hoverClass}
                      onClick={(e) => handleEntityClick(ent.id, e)}
                    />
                  );
                }
                if (ent.kind === 'polyline' && ent.points && ent.points.length >= 2) {
                  return (
                    <polyline
                      key={ent.id}
                      points={ent.points.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={sw}
                      className={hoverClass}
                      onClick={(e) => handleEntityClick(ent.id, e)}
                    />
                  );
                }
                if (ent.kind === 'dimension') {
                  const x1 = ent.x1 ?? 0;
                  const y1 = ent.y1 ?? 0;
                  const x2 = ent.x2 ?? 0;
                  const y2 = ent.y2 ?? 0;
                  const mx = (x1 + x2) / 2;
                  const my = (y1 + y2) / 2 - 7;
                  const label = ent.text || formatCadLength(measureDistance({ x: x1, y: y1 }, { x: x2, y: y2 }), cad.units);
                  return (
                    <g key={ent.id} className={hoverClass} onClick={(e) => handleEntityClick(ent.id, e)}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={1.1} strokeDasharray="5 3" />
                      <circle cx={x1} cy={y1} r={2.5} fill={stroke} />
                      <circle cx={x2} cy={y2} r={2.5} fill={stroke} />
                      <text x={mx} y={my} fill={stroke} fontSize={11} fontFamily="monospace" textAnchor="middle">
                        {label}
                      </text>
                    </g>
                  );
                }
                if (ent.kind === 'text') {
                  return (
                    <text
                      key={ent.id}
                      x={ent.x1}
                      y={ent.y1}
                      fill={stroke}
                      fontSize={ent.fontSize ?? 13}
                      fontFamily="sans-serif"
                      className={hoverClass}
                      onClick={(e) => handleEntityClick(ent.id, e)}
                    >
                      {ent.text}
                    </text>
                  );
                }
                return null;
              })}

              {/* Ghost preview while drawing */}
              {dragStart && dragCurrent && tool === 'line' && (
                <line x1={dragStart.x} y1={dragStart.y} x2={dragCurrent.x} y2={dragCurrent.y} stroke={activeLayerColor} strokeDasharray="4 2" strokeWidth={1.5} />
              )}
              {dragStart && dragCurrent && tool === 'rect' && (
                <rect
                  x={Math.min(dragStart.x, dragCurrent.x)}
                  y={Math.min(dragStart.y, dragCurrent.y)}
                  width={Math.abs(dragCurrent.x - dragStart.x)}
                  height={Math.abs(dragCurrent.y - dragStart.y)}
                  fill="none"
                  stroke={activeLayerColor}
                  strokeDasharray="4 2"
                  strokeWidth={1.5}
                />
              )}
              {dragStart && dragCurrent && tool === 'circle' && (
                <circle
                  cx={dragStart.x}
                  cy={dragStart.y}
                  r={measureDistance(dragStart, dragCurrent)}
                  fill="none"
                  stroke={activeLayerColor}
                  strokeDasharray="4 2"
                  strokeWidth={1.5}
                />
              )}
              {dragStart && dragCurrent && tool === 'dimension' && (
                <g>
                  <line x1={dragStart.x} y1={dragStart.y} x2={dragCurrent.x} y2={dragCurrent.y} stroke="#F43F5E" strokeDasharray="4 2" strokeWidth={1.2} />
                  <text
                    x={(dragStart.x + dragCurrent.x) / 2}
                    y={(dragStart.y + dragCurrent.y) / 2 - 8}
                    fill="#F43F5E"
                    fontSize={11}
                    fontFamily="monospace"
                    textAnchor="middle"
                  >
                    {formatCadLength(measureDistance(dragStart, dragCurrent), cad.units)}
                  </text>
                </g>
              )}
              {tool === 'polyline' && polyPoints.length > 0 && (
                <polyline
                  points={[...polyPoints, cursorWorld].map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={activeLayerColor}
                  strokeDasharray="4 2"
                  strokeWidth={1.5}
                />
              )}
            </g>
          </svg>

          {/* Zoom Controls */}
          <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-lg bg-slate-900/90 border border-slate-700 p-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
              aria-label="Perkecil"
              className="p-1 rounded hover:bg-slate-800 text-slate-300"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="px-2 py-0.5 text-[11px] font-mono text-slate-200 tabular-nums hover:bg-slate-800 rounded"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, Number((z + 0.15).toFixed(2))))}
              aria-label="Perbesar"
              className="p-1 rounded hover:bg-slate-800 text-slate-300"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Layers Sidebar */}
        {showLayers && (
          <aside className="w-60 border-l border-slate-800 bg-slate-900 flex flex-col shrink-0">
            <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              <h3 className="font-display text-xs font-semibold text-white">Layer Gambar</h3>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {cad.layers.map((layer) => (
                <div
                  key={layer.id}
                  onClick={() => commitCad({ ...cad, activeLayerId: layer.id }, false)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg cursor-pointer text-xs ${
                    cad.activeLayerId === layer.id
                      ? 'bg-sky-950/60 border border-sky-700/60 text-white'
                      : 'text-slate-300 hover:bg-slate-800 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: layer.color }}
                    />
                    <span className="truncate">{layer.name}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={layer.visible ? `Sembunyikan layer ${layer.name}` : `Tampilkan layer ${layer.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      const nextLayers = cad.layers.map((l) =>
                        l.id === layer.id ? { ...l, visible: !l.visible } : l
                      );
                      commitCad({ ...cad, layers: nextLayers }, false);
                    }}
                    className="text-slate-400 hover:text-white"
                  >
                    {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddLayer} className="p-2.5 border-t border-slate-800 flex gap-1.5">
              <input
                type="text"
                value={newLayerName}
                onChange={(e) => setNewLayerName(e.target.value)}
                placeholder="Tambah layer..."
                className="flex-1 min-w-0 rounded bg-slate-800 border border-slate-700 px-2 py-1 text-xs text-white"
              />
              <button
                type="submit"
                aria-label="Tambah layer baru"
                className="p-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>
            <div className="px-3 py-2.5 border-t border-slate-800 text-[10px] text-slate-400 leading-relaxed">
              Ekspor <strong>.dxf</strong> (R12/AC1009) terbuka langsung di Autodesk AutoCAD, LibreCAD, &amp; FreeCAD untuk disimpan sebagai <strong>.dwg</strong>.
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Status Bar */}
      <div className="px-4 py-1.5 bg-slate-950 border-t border-slate-800 text-[11px] font-mono text-slate-400 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-4 tabular-nums">
          <span>X: {Math.round(cursorWorld.x * 10)} {cad.units}</span>
          <span>Y: {Math.round(cursorWorld.y * 10)} {cad.units}</span>
          <span className="hidden sm:inline">Objek: {cad.entities.length}</span>
        </div>
        <div className="flex items-center gap-3">
          <span>Layer aktif: {layerMap.get(cad.activeLayerId)?.name || '-'}</span>
          <span className="hidden sm:inline text-sky-400">DXF / DWG Compatible</span>
        </div>
      </div>

      {/* Inline Text Entity Modal */}
      {textDraftPoint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleConfirmText}
            className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3"
          >
            <h3 className="font-display text-sm font-semibold text-white">Tambah Teks / Anotasi CAD</h3>
            <input
              autoFocus
              required
              type="text"
              value={textDraftValue}
              onChange={(e) => setTextDraftValue(e.target.value)}
              placeholder="Mis. PINTU UTAMA 900mm"
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTextDraftPoint(null)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-700 text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-700 text-white"
              >
                Tempel Teks
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
