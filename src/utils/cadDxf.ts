import type { CadData, CadEntity, CadLayer, CadPoint } from '../types/workspace';

const DEFAULT_FALLBACK_LAYERS: CadLayer[] = [
  { id: 'layer_arch', name: 'Arsitektur', color: '#38BDF8', visible: true },
  { id: 'layer_struct', name: 'Struktur', color: '#F59E0B', visible: true },
  { id: 'layer_mep', name: 'MEP / Utilitas', color: '#22C55E', visible: true },
  { id: 'layer_dim', name: 'Dimensi', color: '#F43F5E', visible: true },
  { id: 'layer_text', name: 'Anotasi', color: '#E2E8F0', visible: true },
];

export function snapValue(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 0) return Math.round(value * 10) / 10;
  return Math.round(value / gridSize) * gridSize;
}

export function applyOrthoConstraint(start: CadPoint, end: CadPoint): CadPoint {
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);
  if (dx >= dy) {
    return { x: end.x, y: start.y };
  }
  return { x: start.x, y: end.y };
}

export function measureDistance(a: CadPoint, b: CadPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

// 1 canvas unit = 10 mm (so 520px = 5200 mm / 5.2 m)
export function formatCadLength(canvasPx: number, units: 'mm' | 'cm' | 'm'): string {
  const mm = Math.max(0, canvasPx * 10);
  if (units === 'm') return `${(mm / 1000).toFixed(2)} m`;
  if (units === 'cm') return `${(mm / 10).toFixed(1)} cm`;
  return `${Math.round(mm)} mm`;
}

function hexToAci(hex: string): number {
  const clean = hex.toLowerCase();
  if (clean.includes('f43f5e') || clean.includes('ef4444')) return 1; // Red
  if (clean.includes('f59e0b') || clean.includes('eab308')) return 2; // Yellow
  if (clean.includes('22c55e') || clean.includes('16a34a')) return 3; // Green
  if (clean.includes('38bdf8') || clean.includes('06b6d4')) return 4; // Cyan
  if (clean.includes('2563eb') || clean.includes('3b82f6')) return 5; // Blue
  if (clean.includes('a855f7') || clean.includes('d946ef')) return 6; // Magenta
  return 7; // White/Light
}

function aciToHex(aci: number): string {
  switch (aci) {
    case 1: return '#F43F5E';
    case 2: return '#F59E0B';
    case 3: return '#22C55E';
    case 4: return '#38BDF8';
    case 5: return '#3B82F6';
    case 6: return '#A855F7';
    default: return '#E2E8F0';
  }
}

function sanitizeLayerName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\- ]+/g, '').trim().replace(/\s+/g, '_') || 'Layer0';
}

function formatNum(n: number): string {
  return (Math.round(n * 1000) / 1000).toFixed(3);
}

// AutoCAD R12 (AC1009) ASCII DXF generator — opens natively in AutoCAD, LibreCAD, FreeCAD, DraftSight
export function exportCadToDxf(cad: CadData): string {
  const lines: string[] = [];
  const pair = (code: number, value: string | number) => {
    lines.push(String(code), String(value));
  };

  // Flip Y so CAD coordinates follow Cartesian Y-up convention
  const flipY = (y: number) => -y;

  const layerById = new Map<string, CadLayer>();
  cad.layers.forEach((l) => layerById.set(l.id, l));

  // HEADER
  pair(0, 'SECTION');
  pair(2, 'HEADER');
  pair(9, '$ACADVER');
  pair(1, 'AC1009');
  pair(9, '$INSUNITS');
  pair(70, cad.units === 'm' ? 6 : cad.units === 'cm' ? 5 : 4);
  pair(0, 'ENDSEC');

  // TABLES -> LAYER
  pair(0, 'SECTION');
  pair(2, 'TABLES');
  pair(0, 'TABLE');
  pair(2, 'LAYER');
  pair(70, cad.layers.length);
  for (const layer of cad.layers) {
    pair(0, 'LAYER');
    pair(2, sanitizeLayerName(layer.name));
    pair(70, layer.visible ? 0 : 1);
    pair(62, layer.visible ? hexToAci(layer.color) : -hexToAci(layer.color));
    pair(6, 'CONTINUOUS');
  }
  pair(0, 'ENDTAB');
  pair(0, 'ENDSEC');

  // ENTITIES
  pair(0, 'SECTION');
  pair(2, 'ENTITIES');

  const emitLine = (layerName: string, x1: number, y1: number, x2: number, y2: number) => {
    pair(0, 'LINE');
    pair(8, layerName);
    pair(10, formatNum(x1 * 10));
    pair(20, formatNum(flipY(y1) * 10));
    pair(30, '0.000');
    pair(11, formatNum(x2 * 10));
    pair(21, formatNum(flipY(y2) * 10));
    pair(31, '0.000');
  };

  for (const ent of cad.entities) {
    const layer = layerById.get(ent.layerId);
    const layerName = sanitizeLayerName(layer?.name || 'Arsitektur');

    if (ent.kind === 'line') {
      emitLine(layerName, ent.x1 ?? 0, ent.y1 ?? 0, ent.x2 ?? 0, ent.y2 ?? 0);
    } else if (ent.kind === 'rect') {
      const x1 = ent.x1 ?? 0;
      const y1 = ent.y1 ?? 0;
      const x2 = ent.x2 ?? 0;
      const y2 = ent.y2 ?? 0;
      emitLine(layerName, x1, y1, x2, y1);
      emitLine(layerName, x2, y1, x2, y2);
      emitLine(layerName, x2, y2, x1, y2);
      emitLine(layerName, x1, y2, x1, y1);
    } else if (ent.kind === 'polyline' && ent.points && ent.points.length >= 2) {
      for (let i = 0; i < ent.points.length - 1; i++) {
        emitLine(layerName, ent.points[i].x, ent.points[i].y, ent.points[i + 1].x, ent.points[i + 1].y);
      }
    } else if (ent.kind === 'circle') {
      pair(0, 'CIRCLE');
      pair(8, layerName);
      pair(10, formatNum((ent.cx ?? 0) * 10));
      pair(20, formatNum(flipY(ent.cy ?? 0) * 10));
      pair(30, '0.000');
      pair(40, formatNum(Math.max(1, ent.r ?? 10) * 10));
    } else if (ent.kind === 'dimension') {
      const x1 = ent.x1 ?? 0;
      const y1 = ent.y1 ?? 0;
      const x2 = ent.x2 ?? 0;
      const y2 = ent.y2 ?? 0;
      emitLine(layerName, x1, y1, x2, y2);
      const label = ent.text || formatCadLength(measureDistance({ x: x1, y: y1 }, { x: x2, y: y2 }), cad.units);
      pair(0, 'TEXT');
      pair(8, layerName);
      pair(10, formatNum(((x1 + x2) / 2) * 10));
      pair(20, formatNum(flipY((y1 + y2) / 2 - 8) * 10));
      pair(30, '0.000');
      pair(40, formatNum(120));
      pair(1, label);
    } else if (ent.kind === 'text') {
      pair(0, 'TEXT');
      pair(8, layerName);
      pair(10, formatNum((ent.x1 ?? 0) * 10));
      pair(20, formatNum(flipY(ent.y1 ?? 0) * 10));
      pair(30, '0.000');
      pair(40, formatNum((ent.fontSize ?? 13) * 10));
      pair(1, ent.text || '');
    }
  }

  pair(0, 'ENDSEC');
  pair(0, 'EOF');
  return lines.join('\r\n');
}

// Parse ASCII DXF entities (LINE, CIRCLE, TEXT, LWPOLYLINE) into CadData
export function importDxfToCadData(dxfText: string, baseLayers: CadLayer[] = DEFAULT_FALLBACK_LAYERS): CadData {
  const rawLines = dxfText.split(/\r?\n/).map((l) => l.trim());
  const pairs: { code: number; value: string }[] = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = Number(rawLines[i]);
    if (Number.isFinite(code)) {
      pairs.push({ code, value: rawLines[i + 1] });
    }
  }

  const layers: CadLayer[] = baseLayers.map((l) => ({ ...l }));
  const layerMapByName = new Map<string, string>();
  layers.forEach((l) => layerMapByName.set(sanitizeLayerName(l.name).toLowerCase(), l.id));

  const ensureLayer = (rawName: string, aciColor?: number): string => {
    const clean = sanitizeLayerName(rawName || 'Arsitektur');
    const key = clean.toLowerCase();
    const existing = layerMapByName.get(key);
    if (existing) return existing;
    const id = `layer_${key.slice(0, 24)}_${layers.length}`;
    layers.push({
      id,
      name: clean,
      color: aciToHex(aciColor ?? 7),
      visible: true,
    });
    layerMapByName.set(key, id);
    return id;
  };

  let section = '';
  const entities: CadEntity[] = [];
  let idx = 0;
  let counter = 1;

  while (idx < pairs.length) {
    const p = pairs[idx];
    if (p.code === 0 && p.value === 'SECTION' && pairs[idx + 1]?.code === 2) {
      section = pairs[idx + 1].value.toUpperCase();
      idx += 2;
      continue;
    }
    if (p.code === 0 && p.value === 'ENDSEC') {
      section = '';
      idx += 1;
      continue;
    }

    if (section === 'TABLES' && p.code === 0 && p.value === 'LAYER') {
      let name = '';
      let color = 7;
      idx += 1;
      while (idx < pairs.length && pairs[idx].code !== 0) {
        if (pairs[idx].code === 2) name = pairs[idx].value;
        if (pairs[idx].code === 62) color = Math.abs(Number(pairs[idx].value) || 7);
        idx += 1;
      }
      if (name && name !== '0') ensureLayer(name, color);
      continue;
    }

    if (section === 'ENTITIES' && p.code === 0) {
      const entityType = p.value.toUpperCase();
      let layerName = 'Arsitektur';
      const coords: Record<number, number> = {};
      let textVal = '';
      const polyPts: CadPoint[] = [];
      let pendingX: number | null = null;

      idx += 1;
      while (idx < pairs.length && pairs[idx].code !== 0) {
        const cur = pairs[idx];
        if (cur.code === 8) layerName = cur.value;
        else if (cur.code === 1) textVal = cur.value;
        else if (cur.code === 10) {
          const v = Number(cur.value);
          coords[10] = v;
          pendingX = v;
        } else if (cur.code === 20) {
          const v = Number(cur.value);
          coords[20] = v;
          if (entityType === 'LWPOLYLINE' && pendingX !== null) {
            polyPts.push({ x: pendingX / 10, y: -v / 10 });
            pendingX = null;
          }
        } else if (cur.code === 11 || cur.code === 21 || cur.code === 40) {
          coords[cur.code] = Number(cur.value);
        }
        idx += 1;
      }

      const layerId = ensureLayer(layerName);
      if (entityType === 'LINE' && Number.isFinite(coords[10]) && Number.isFinite(coords[11])) {
        entities.push({
          id: `imp_${counter++}`,
          kind: 'line',
          layerId,
          x1: coords[10] / 10,
          y1: -(coords[20] || 0) / 10,
          x2: coords[11] / 10,
          y2: -(coords[21] || 0) / 10,
          lineWidth: 1.5,
        });
      } else if (entityType === 'CIRCLE' && Number.isFinite(coords[10]) && Number.isFinite(coords[40])) {
        entities.push({
          id: `imp_${counter++}`,
          kind: 'circle',
          layerId,
          cx: coords[10] / 10,
          cy: -(coords[20] || 0) / 10,
          r: Math.max(1, coords[40] / 10),
          lineWidth: 1.5,
        });
      } else if (entityType === 'TEXT' && Number.isFinite(coords[10]) && textVal) {
        entities.push({
          id: `imp_${counter++}`,
          kind: 'text',
          layerId,
          x1: coords[10] / 10,
          y1: -(coords[20] || 0) / 10,
          text: textVal.slice(0, 120),
          fontSize: Math.max(10, Math.min(36, Math.round((coords[40] || 130) / 10))),
        });
      } else if (entityType === 'LWPOLYLINE' && polyPts.length >= 2) {
        entities.push({
          id: `imp_${counter++}`,
          kind: 'polyline',
          layerId,
          points: polyPts,
          lineWidth: 1.5,
        });
      }
      continue;
    }
    idx += 1;
  }

  return {
    units: 'mm',
    gridSize: 20,
    activeLayerId: layers[0]?.id || 'layer_arch',
    layers,
    entities: entities.slice(0, 600),
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportCadToSvg(cad: CadData, width = 960, height = 600): string {
  const layerMap = new Map<string, CadLayer>();
  cad.layers.forEach((l) => layerMap.set(l.id, l));

  const body: string[] = [];
  for (const ent of cad.entities) {
    const layer = layerMap.get(ent.layerId);
    if (layer && !layer.visible) continue;
    const stroke = ent.color || layer?.color || '#38BDF8';
    const sw = ent.lineWidth || 1.5;

    if (ent.kind === 'line') {
      body.push(`<line x1="${ent.x1 ?? 0}" y1="${ent.y1 ?? 0}" x2="${ent.x2 ?? 0}" y2="${ent.y2 ?? 0}" stroke="${stroke}" stroke-width="${sw}" />`);
    } else if (ent.kind === 'rect') {
      const x = Math.min(ent.x1 ?? 0, ent.x2 ?? 0);
      const y = Math.min(ent.y1 ?? 0, ent.y2 ?? 0);
      const w = Math.abs((ent.x2 ?? 0) - (ent.x1 ?? 0));
      const h = Math.abs((ent.y2 ?? 0) - (ent.y1 ?? 0));
      body.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${stroke}" stroke-width="${sw}" />`);
    } else if (ent.kind === 'circle') {
      body.push(`<circle cx="${ent.cx ?? 0}" cy="${ent.cy ?? 0}" r="${ent.r ?? 10}" fill="none" stroke="${stroke}" stroke-width="${sw}" />`);
    } else if (ent.kind === 'polyline' && ent.points && ent.points.length >= 2) {
      const pts = ent.points.map((p) => `${p.x},${p.y}`).join(' ');
      body.push(`<polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="${sw}" />`);
    } else if (ent.kind === 'dimension') {
      const x1 = ent.x1 ?? 0;
      const y1 = ent.y1 ?? 0;
      const x2 = ent.x2 ?? 0;
      const y2 = ent.y2 ?? 0;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2 - 6;
      const label = ent.text || formatCadLength(measureDistance({ x: x1, y: y1 }, { x: x2, y: y2 }), cad.units);
      body.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="1" stroke-dasharray="4 2" />`);
      body.push(`<text x="${mx}" y="${my}" fill="${stroke}" font-family="monospace" font-size="11" text-anchor="middle">${escapeXml(label)}</text>`);
    } else if (ent.kind === 'text') {
      body.push(`<text x="${ent.x1 ?? 0}" y="${ent.y1 ?? 0}" fill="${stroke}" font-family="sans-serif" font-size="${ent.fontSize ?? 13}">${escapeXml(ent.text || '')}</text>`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="background:#0B1220">${body.join('')}</svg>`;
}
