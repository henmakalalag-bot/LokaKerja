import test from 'node:test';
import assert from 'node:assert/strict';
import {
  colIndexToLetter,
  letterToColIndex,
  evaluateCellValue,
  formatCellDisplay,
  expandRange,
} from './formulaEngine';
import type { SheetModel } from '../types/workspace';

function sampleSheet(): SheetModel {
  return {
    name: 'Uji',
    rows: 10,
    cols: 6,
    cells: {
      A1: { raw: '10' },
      A2: { raw: '20' },
      A3: { raw: '30' },
      A4: { raw: '40' },
      B1: { raw: '=SUM(A1:A4)' },
      B2: { raw: '=AVERAGE(A1:A4)' },
      B3: { raw: '=MIN(A1:A4)' },
      B4: { raw: '=MAX(A1:A4)' },
      B5: { raw: '=COUNT(A1:A4)' },
      C1: { raw: '=A2*A3+5' },
      C2: { raw: '=IF(B1>50, "Tinggi", "Rendah")' },
      C3: { raw: '=10/0' },
      D1: { raw: '=D2' },
      D2: { raw: '=D1' },
      E1: { raw: '=ROUND(B2/3, 2)' },
    },
  };
}

test('column letter conversion round-trips', () => {
  assert.equal(colIndexToLetter(0), 'A');
  assert.equal(colIndexToLetter(25), 'Z');
  assert.equal(colIndexToLetter(26), 'AA');
  assert.equal(letterToColIndex('A'), 0);
  assert.equal(letterToColIndex('AA'), 26);
});

test('range expansion returns all coordinates in order', () => {
  assert.deepEqual(expandRange('A1', 'B2'), ['A1', 'B1', 'A2', 'B2']);
});

test('formula engine evaluates SUM, AVERAGE, MIN, MAX, COUNT, ROUND', () => {
  const sheet = sampleSheet();
  assert.equal(evaluateCellValue(sheet, 'B1'), 100);
  assert.equal(evaluateCellValue(sheet, 'B2'), 25);
  assert.equal(evaluateCellValue(sheet, 'B3'), 10);
  assert.equal(evaluateCellValue(sheet, 'B4'), 40);
  assert.equal(evaluateCellValue(sheet, 'B5'), 4);
  assert.equal(evaluateCellValue(sheet, 'E1'), 8.33);
});

test('formula engine handles arithmetic, IF, divide-by-zero, and circular refs', () => {
  const sheet = sampleSheet();
  assert.equal(evaluateCellValue(sheet, 'C1'), 605);
  assert.equal(evaluateCellValue(sheet, 'C2'), 'Tinggi');
  assert.equal(evaluateCellValue(sheet, 'C3'), '#DIV/0!');
  assert.equal(evaluateCellValue(sheet, 'D1'), '#CYCLE!');
});

test('formatCellDisplay formats IDR currency and percentage', () => {
  const formatted = formatCellDisplay(1500000, 'currency');
  assert.ok(formatted.includes('1.500.000'));
  assert.equal(formatCellDisplay(0.256, 'percent'), '25.6%');
});
