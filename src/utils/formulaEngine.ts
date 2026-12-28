import type { CellFormat, SheetModel } from '../types/workspace';

export function colIndexToLetter(col: number): string {
  let result = '';
  let n = col;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function letterToColIndex(letters: string): number {
  let result = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result - 1;
}

export function makeCellKey(row: number, col: number): string {
  return `${colIndexToLetter(col)}${row + 1}`;
}

export function parseCellRef(ref: string): { row: number; col: number } | null {
  const match = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(ref.trim());
  if (!match) return null;
  const col = letterToColIndex(match[1]);
  const row = parseInt(match[2], 10) - 1;
  if (row < 0 || col < 0 || Number.isNaN(row)) return null;
  return { row, col };
}

export function expandRange(startRef: string, endRef: string): string[] {
  const a = parseCellRef(startRef);
  const b = parseCellRef(endRef);
  if (!a || !b) return [];
  const rMin = Math.min(a.row, b.row);
  const rMax = Math.max(a.row, b.row);
  const cMin = Math.min(a.col, b.col);
  const cMax = Math.max(a.col, b.col);
  const keys: string[] = [];
  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      keys.push(makeCellKey(r, c));
    }
  }
  return keys;
}

function toNumeric(val: string | number): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = val.trim().replace(/[Rp\s,]/g, '').replace(/%$/, '');
  if (cleaned === '') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function splitTopLevelArgs(argsStr: string): string[] {
  const result: string[] = [];
  let depth = 0;
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < argsStr.length; i++) {
    const ch = argsStr[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (!inQuotes && ch === '(') {
      depth++;
      current += ch;
    } else if (!inQuotes && ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (!inQuotes && depth === 0 && (ch === ',' || ch === ';')) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim() !== '') result.push(current.trim());
  return result;
}

/**
 * Safe recursive-descent arithmetic expression evaluator (no eval / Function).
 */
function evalArithmetic(expr: string): number | string {
  const tokens: string[] = [];
  const regex = /\s*("[^"]*"|\d+(?:\.\d+)?|>=|<=|<>|!=|==|[+\-*/^()=<>])\s*/g;
  let match: RegExpExecArray | null;
  let lastIndex = 0;
  while ((match = regex.exec(expr)) !== null) {
    if (match.index !== lastIndex) {
      const leftover = expr.slice(lastIndex, match.index).trim();
      if (leftover) return '#NAME?';
    }
    tokens.push(match[1]);
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < expr.length && expr.slice(lastIndex).trim()) {
    return '#VALUE!';
  }
  if (tokens.length === 0) return '';

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseComparison(): number | boolean {
    let left = parseAddSub();
    while (['>', '<', '>=', '<=', '=', '==', '<>', '!='].includes(peek())) {
      const op = consume();
      const right = parseAddSub();
      if (op === '>') left = left > right ? 1 : 0;
      else if (op === '<') left = left < right ? 1 : 0;
      else if (op === '>=') left = left >= right ? 1 : 0;
      else if (op === '<=') left = left <= right ? 1 : 0;
      else if (op === '=' || op === '==') left = left === right ? 1 : 0;
      else left = left !== right ? 1 : 0;
    }
    return left;
  }

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(): number {
    let left = parsePower();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parsePower();
      if (op === '/') {
        if (right === 0) throw new Error('#DIV/0!');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    while (peek() === '^') {
      consume();
      const exp = parseUnary();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = peek();
    if (tok === '(') {
      consume();
      const val = parseComparison();
      if (consume() !== ')') throw new Error('#VALUE!');
      return typeof val === 'boolean' ? (val ? 1 : 0) : val;
    }
    if (tok === undefined) throw new Error('#VALUE!');
    consume();
    if (tok.startsWith('"') && tok.endsWith('"')) {
      const n = Number(tok.slice(1, -1));
      if (!Number.isNaN(n)) return n;
      throw new Error('#VALUE!');
    }
    const n = Number(tok);
    if (!Number.isFinite(n)) throw new Error('#VALUE!');
    return n;
  }

  try {
    const res = parseComparison();
    if (pos < tokens.length) return '#VALUE!';
    return typeof res === 'boolean' ? (res ? 1 : 0) : res;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('#')) return err.message;
    return '#VALUE!';
  }
}

export function evaluateCellValue(
  sheet: SheetModel,
  cellKey: string,
  visited: Set<string> = new Set()
): string | number {
  const key = cellKey.toUpperCase();
  if (visited.has(key)) return '#CYCLE!';
  const cell = sheet.cells[key];
  if (!cell || cell.raw === undefined || cell.raw === null) return '';
  const raw = String(cell.raw);
  if (!raw.startsWith('=')) {
    const num = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(num)) return num;
    return raw;
  }

  const nextVisited = new Set(visited);
  nextVisited.add(key);

  const formula = raw.slice(1).trim();
  if (!formula) return '';

  // Handle top-level IF(cond, whenTrue, whenFalse)
  const ifMatch = /^IF\(([\s\S]*)\)$/i.exec(formula);
  if (ifMatch) {
    const parts = splitTopLevelArgs(ifMatch[1]);
    if (parts.length !== 3) return '#VALUE!';
    const condRaw = resolveExpr(parts[0], sheet, nextVisited);
    const truthy = typeof condRaw === 'number' ? condRaw !== 0 : condRaw === 'TRUE' || condRaw === '1';
    const branch = truthy ? parts[1] : parts[2];
    const cleanBranch = branch.trim();
    if (cleanBranch.startsWith('"') && cleanBranch.endsWith('"')) {
      return cleanBranch.slice(1, -1);
    }
    return resolveExpr(cleanBranch, sheet, nextVisited);
  }

  return resolveExpr(formula, sheet, nextVisited);
}

function collectRangeNumbers(argsStr: string, sheet: SheetModel, visited: Set<string>): number[] {
  const args = splitTopLevelArgs(argsStr);
  const nums: number[] = [];
  for (const arg of args) {
    const rangeMatch = /^\$?([A-Za-z]+\$?\d+)\s*:\s*\$?([A-Za-z]+\$?\d+)$/.exec(arg);
    if (rangeMatch) {
      const keys = expandRange(rangeMatch[1], rangeMatch[2]);
      for (const k of keys) {
        const v = evaluateCellValue(sheet, k, visited);
        if (typeof v === 'number' && Number.isFinite(v)) nums.push(v);
        else if (typeof v === 'string' && v.trim() !== '') {
          const n = toNumeric(v);
          if (Number.isFinite(n)) nums.push(n);
        }
      }
    } else if (/^\$?[A-Za-z]+\$?\d+$/.test(arg)) {
      const v = evaluateCellValue(sheet, arg.replace(/\$/g, ''), visited);
      if (typeof v === 'number' && Number.isFinite(v)) nums.push(v);
      else if (typeof v === 'string' && v.trim() !== '') {
        const n = toNumeric(v);
        if (Number.isFinite(n)) nums.push(n);
      }
    } else {
      const val = resolveExpr(arg, sheet, visited);
      if (typeof val === 'number' && Number.isFinite(val)) nums.push(val);
    }
  }
  return nums;
}

function resolveExpr(expr: string, sheet: SheetModel, visited: Set<string>): string | number {
  let processed = expr.trim();

  // Replace aggregate functions innermost-first (max 12 passes)
  const fnRegex = /\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT|ROUND)\(([^()]*)\)/i;
  for (let i = 0; i < 12; i++) {
    const m = fnRegex.exec(processed);
    if (!m) break;
    const fnName = m[1].toUpperCase();
    const argsStr = m[2];
    const nums = collectRangeNumbers(argsStr, sheet, visited);
    let computed = 0;
    if (fnName === 'SUM') computed = nums.reduce((a, b) => a + b, 0);
    else if (fnName === 'AVERAGE' || fnName === 'AVG') {
      computed = nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
    } else if (fnName === 'MIN') computed = nums.length > 0 ? Math.min(...nums) : 0;
    else if (fnName === 'MAX') computed = nums.length > 0 ? Math.max(...nums) : 0;
    else if (fnName === 'COUNT') computed = nums.length;
    else if (fnName === 'ROUND') {
      const parts = splitTopLevelArgs(argsStr);
      const target = Number(resolveExpr(parts[0] || '0', sheet, visited));
      const digits = Number(parts[1] !== undefined ? resolveExpr(parts[1], sheet, visited) : 0);
      const factor = Math.pow(10, Number.isFinite(digits) ? digits : 0);
      computed = Math.round(target * factor) / factor;
    }
    processed =
      processed.slice(0, m.index) + String(computed) + processed.slice(m.index + m[0].length);
  }

  // Replace standalone cell references outside quotes
  let errorToken: string | null = null;
  processed = processed.replace(/\$?([A-Za-z]+)\$?(\d+)/g, (_match, col, row) => {
    const refKey = `${col.toUpperCase()}${row}`;
    const v = evaluateCellValue(sheet, refKey, visited);
    if (typeof v === 'string' && v.startsWith('#')) {
      errorToken = v;
      return '0';
    }
    if (v === '') return '0';
    if (typeof v === 'number') return String(v);
    const num = toNumeric(v);
    return Number.isFinite(num) ? String(num) : `"${v.replace(/"/g, '')}"`;
  });

  if (errorToken) return errorToken;
  if (processed.startsWith('"') && processed.endsWith('"') && processed.indexOf('"', 1) === processed.length - 1) {
    return processed.slice(1, -1);
  }

  return evalArithmetic(processed);
}

export function formatCellDisplay(value: string | number, format?: CellFormat): string {
  if (value === '' || value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (!Number.isFinite(value)) return '#NUM!';
  switch (format) {
    case 'currency':
      return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
      }).format(value);
    case 'percent':
      return `${(value * 100).toFixed(1)}%`;
    case 'number':
      return new Intl.NumberFormat('id-ID', {
        maximumFractionDigits: 2,
      }).format(value);
    default:
      return Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);
  }
}
