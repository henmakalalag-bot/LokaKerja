import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOrthoConstraint,
  exportCadToDxf,
  exportCadToSvg,
  formatCadLength,
  importDxfToCadData,
  measureDistance,
  snapValue,
} from './cadDxf.ts';
import type { CadData } from '../types/workspace.ts';

const sampleCad: CadData = {
  units: 'mm',
  gridSize: 20,
  activeLayerId: 'layer_arch',
  layers: [
    { id: 'layer_arch', name: 'Arsitektur', color: '#38BDF8', visible: true },
    { id: 'layer_dim', name: 'Dimensi', color: '#F43F5E', visible: true },
  ],
  entities: [
    { id: 'e1', kind: 'rect', layerId: 'layer_arch', x1: 100, y1: 100, x2: 300, y2: 200 },
    { id: 'e2', kind: 'circle', layerId: 'layer_arch', cx: 200, cy: 150, r: 25 },
    { id: 'e3', kind: 'text', layerId: 'layer_arch', x1: 120, y1: 140, text: 'PINTU A', fontSize: 12 },
    { id: 'e4', kind: 'dimension', layerId: 'layer_dim', x1: 100, y1: 80, x2: 300, y2: 80, text: '2000 mm' },
  ],
};

describe('cadDxf', () => {
  it('snaps coordinates and applies ortho constraint accurately', () => {
    assert.equal(snapValue(27, 20, true), 20);
    assert.equal(snapValue(33, 20, true), 40);
    assert.equal(snapValue(27.4, 20, false), 27.4);
    assert.deepEqual(applyOrthoConstraint({ x: 10, y: 10 }, { x: 110, y: 30 }), { x: 110, y: 10 });
    assert.deepEqual(applyOrthoConstraint({ x: 10, y: 10 }, { x: 20, y: 120 }), { x: 10, y: 120 });
  });

  it('measures distance and formats CAD length units', () => {
    assert.equal(measureDistance({ x: 0, y: 0 }, { x: 30, y: 40 }), 50);
    assert.equal(formatCadLength(520, 'mm'), '5200 mm');
    assert.equal(formatCadLength(520, 'cm'), '520.0 cm');
    assert.equal(formatCadLength(520, 'm'), '5.20 m');
  });

  it('exports valid AC1009 DXF and round-trips entities via importer', () => {
    const dxf = exportCadToDxf(sampleCad);
    assert.ok(dxf.includes('AC1009'));
    assert.ok(dxf.includes('SECTION'));
    assert.ok(dxf.includes('CIRCLE'));
    assert.ok(dxf.includes('PINTU A'));
    assert.ok(dxf.includes('EOF'));

    const parsed = importDxfToCadData(dxf);
    // rect exports 4 lines + 1 dim line = 5 lines, plus 1 circle, plus 2 texts (label + dim text)
    const lines = parsed.entities.filter((e) => e.kind === 'line');
    const circles = parsed.entities.filter((e) => e.kind === 'circle');
    const texts = parsed.entities.filter((e) => e.kind === 'text');
    assert.equal(lines.length, 5);
    assert.equal(circles.length, 1);
    assert.equal(texts.length, 2);
    assert.equal(circles[0].r, 25);
  });

  it('exports valid SVG with escaped text content', () => {
    const svg = exportCadToSvg({
      ...sampleCad,
      entities: [{ id: 't1', kind: 'text', layerId: 'layer_arch', x1: 10, y1: 20, text: 'A < B & C' }],
    });
    assert.ok(svg.startsWith('<svg'));
    assert.ok(svg.includes('A &lt; B &amp; C'));
    assert.ok(svg.endsWith('</svg>'));
  });
});
