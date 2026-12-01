// Parse ma trận C&E từ RawGrid theo ce-profile.yaml (M3 §7.2–§7.4, P3.5).
// Hàm thuần: lưới + profile + project (tags/equipment đã biết) → CeMatrix
// + diagnostics. Không đọc file (đọc ở biên CLI — reader của @vcs/importers).
//
// Phân tầng diagnostics (xem validate.ts):
// - parse phát: CE-E002 (vùng ma trận/profile sai), CE-E003 (ký hiệu lạ),
//   CE-E004 (delay không parse được), CE-W002 (equipment lạ), CE-W004 (ô
//   chỉ có delay), CE-W005 (tag lạ), CE-W006 (delay quá lớn), CE-I001
//   (dòng/cột bỏ qua).
// - validate phát: CE-E001 (trùng id cause), CE-W001 (cause không effect),
//   CE-W003 (effect không cause).
// Ô/hàng/cột lỗi được BỎ QUA (không bịa) nhưng diagnostic lỗi chặn commit
// ở CLI (exit 2) nên không có dữ liệu sai im lặng.
//
// Quyết định tier A (ghi ở docs/STATE.md/§36 kết quả P3.5):
// - A2: hàng header của cột cause = hàng action/single trước, rồi quét các
//   hàng trên firstCauseRow tìm hàng chứa ĐỦ tên cột cause; không thấy →
//   CE-E002. Giá trị causeColumns dạng chữ cột/số cũng chấp nhận.
// - A3: header action có chữ nhưng không khớp từ điển động từ → CE-E002
//   (cột đó bỏ qua, import lỗi ồn).
// - A4: condition không khớp bảng nào → confidence chặn ở 0.5.
// - A7: delay lẻ ms (vd "1,5ms") làm tròn tới ms nguyên gần nhất.
// - A10: delayPattern áp dụng không phân biệt hoa/thường ở đơn vị.

import {
  columnIndexToLetter,
  columnLetterToIndex,
  normalizeTagName,
  parseMergeRange,
  type CellValue,
  type MergeRange,
  type RawGrid,
} from '@vcs/importers';
import {
  diag,
  sortDiagnostics,
  type CeAction,
  type CeProfile,
  type Diagnostic,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';
import type { Cause, CeAnalogOp, CeCondition, CeMatrix, Cell, Effect } from './model.js';
import { toPosixPath } from './posix-path.js';

/** Bối cảnh tra cứu: tag + equipment đã biết trong project. */
export interface CeParseContext {
  tags: TagDef[];
  equipment: EquipmentInstance[];
}

export interface CeParseResult {
  /** null khi không tìm thấy vùng ma trận / profile sai (CE-E002). */
  matrix: CeMatrix | null;
  diagnostics: Diagnostic[];
}

type AttrName = 'id' | 'tag' | 'description' | 'condition' | 'delay';

const CAUSE_ATTRS: readonly AttrName[] = ['id', 'tag', 'description', 'condition', 'delay'];

/** Một ô trong lưới thô thành chuỗi đã trim; null khi trống. */
function cellText(v: CellValue): string | null {
  if (v === null) return null;
  if (typeof v === 'string') {
    const t = v.trim();
    return t === '' ? null : t;
  }
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null;
  return v ? 'true' : 'false';
}

/** Bỏ dấu + thường hóa để khớp từ điển vi/en/de (M3 §7.3/§7.4). Giữ `_`,
 *  `.`, `-` trong từ (tên tag/equipment có các ký tự này). */
export function normalizeCeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function wordsOf(text: string): string[] {
  const n = normalizeCeText(text);
  return n === '' ? [] : n.split(' ');
}

/** Từ/cụm từ có xuất hiện liên tiếp trong text không (khớp theo từ). */
function containsWords(text: string, phrase: readonly string[]): boolean {
  const words = wordsOf(text);
  if (phrase.length === 0 || phrase.length > words.length) return false;
  for (let i = 0; i + phrase.length <= words.length; i += 1) {
    if (phrase.every((w, j) => w === words[i + j])) return true;
  }
  return false;
}

/** Từ điển động từ (M3 §7.3) — cụm nhiều từ trước ("start inhibit" thắng
 *  "start", "khoa khoi dong" thắng "khoi dong"). */
const VERB_KEYWORDS: ReadonlyArray<{ verb: CeAction; words: readonly string[] }> = [
  { verb: 'inhibit', words: ['start', 'inhibit'] },
  { verb: 'inhibit', words: ['block', 'start'] },
  { verb: 'inhibit', words: ['khoa', 'khoi', 'dong'] },
  { verb: 'inhibit', words: ['cam', 'chay'] },
  { verb: 'alarm', words: ['bao', 'dong'] },
  { verb: 'alarm', words: ['canh', 'bao'] },
  { verb: 'start', words: ['khoi', 'dong'] },
  { verb: 'trip', words: ['trip'] },
  { verb: 'stop', words: ['stop'] },
  { verb: 'stop', words: ['shutdown'] },
  { verb: 'stop', words: ['off'] },
  { verb: 'stop', words: ['dung'] },
  { verb: 'stop', words: ['ngung'] },
  { verb: 'stop', words: ['tat'] },
  { verb: 'stop', words: ['stopp'] },
  { verb: 'stop', words: ['abschalten'] },
  { verb: 'inhibit', words: ['inhibit'] },
  { verb: 'inhibit', words: ['interlock'] },
  { verb: 'inhibit', words: ['startsperre'] },
  { verb: 'alarm', words: ['alarm'] },
  { verb: 'alarm', words: ['warning'] },
  { verb: 'alarm', words: ['storung'] },
  { verb: 'alarm', words: ['alarmierung'] },
  { verb: 'start', words: ['start'] },
  { verb: 'start', words: ['run'] },
  { verb: 'start', words: ['enable'] },
  { verb: 'start', words: ['chay'] },
  { verb: 'open', words: ['open'] },
  { verb: 'open', words: ['mo'] },
  { verb: 'open', words: ['offnen'] },
  { verb: 'close', words: ['close'] },
  { verb: 'close', words: ['dong'] },
  { verb: 'close', words: ['schliessen'] },
  { verb: 'reset', words: ['reset'] },
  { verb: 'reset', words: ['quittieren'] },
];

/** Tìm động từ trong text header; null khi không khớp từ điển nào. */
export function findVerb(text: string): CeAction | null {
  for (const { verb, words } of VERB_KEYWORDS) {
    if (words.length === 0) continue;
    if (containsWords(text, words)) return verb;
  }
  return null;
}

/** Từ điển trạng thái (M3 §7.4). Số "0"/"1" chỉ khớp nguyên chuỗi. */
const STATE_KEYWORDS: ReadonlyArray<{ state: string; words: readonly string[]; exactOnly?: boolean }> = [
  { state: 'lostFeedback', words: ['no', 'feedback'] },
  { state: 'lostFeedback', words: ['mat', 'phan', 'hoi'] },
  { state: 'active', words: ['da', 'kich'] },
  { state: 'fault', words: ['qua', 'tai'] },
  { state: 'false', words: ['not', 'ok'] },
  { state: 'active', words: ['active'] },
  { state: 'active', words: ['triggered'] },
  { state: 'active', words: ['pressed'] },
  { state: 'active', words: ['on'] },
  { state: 'active', words: ['high'] },
  { state: 'active', words: ['ausgelost'] },
  { state: 'fault', words: ['overload'] },
  { state: 'fault', words: ['trip'] },
  { state: 'fault', words: ['fault'] },
  { state: 'fault', words: ['loi'] },
  { state: 'fault', words: ['storung'] },
  { state: 'low', words: ['low'] },
  { state: 'low', words: ['thap'] },
  { state: 'low', words: ['niedrig'] },
  { state: 'lostFeedback', words: ['lost'] },
  { state: 'lostFeedback', words: ['mat'] },
  { state: 'false', words: ['0'], exactOnly: true },
  { state: 'false', words: ['false'] },
  { state: 'false', words: ['off'] },
  { state: 'true', words: ['1'], exactOnly: true },
  { state: 'true', words: ['true'] },
  { state: 'true', words: ['ok'] },
];

function findState(text: string): string | null {
  const norm = normalizeCeText(text);
  for (const { state, words, exactOnly } of STATE_KEYWORDS) {
    if (exactOnly === true) {
      if (norm === words.join(' ')) return state;
    } else if (containsWords(text, words)) {
      return state;
    }
  }
  return null;
}

/** So sánh số: `> 90`, `<= 10 %`, `LT01 > 90%` (token tag đầu bỏ qua, B24). */
const ANALOG_RE = /^(?:([A-Za-z0-9_.]+)\s+)?(>=|<=|>|<|==|=|!=)\s*(\d+(?:[.,]\d+)?)\s*(.*)$/;

export interface ParsedCondition {
  condition: CeCondition;
  /** false khi chuỗi không khớp bảng nào (A4: confidence chặn ở 0.5). */
  recognized: boolean;
  /** Lý do để ghi vào Cause.reasons. */
  reason: string;
}

/** Phân tích chuỗi condition (M3 §7.4 + B15/B24). */
export function parseCondition(raw: CellValue): ParsedCondition {
  const text = cellText(raw);
  if (text === null) return { condition: { kind: 'state' }, recognized: false, reason: 'không có condition' };
  const m = ANALOG_RE.exec(text);
  if (m !== null) {
    const opRaw = m[2] as string;
    const value = Number.parseFloat((m[3] as string).replace(',', '.'));
    if (Number.isFinite(value)) {
      const op = (opRaw === '=' ? '==' : opRaw) as CeAnalogOp;
      const unitRaw = (m[4] ?? '').trim();
      const condition: CeCondition = { kind: 'analog', op, value };
      if (unitRaw !== '') condition.unit = unitRaw;
      return { condition, recognized: true, reason: `condition so sánh '${text}'` };
    }
  }
  const state = findState(text);
  if (state !== null) {
    return { condition: { kind: 'state', state }, recognized: true, reason: `condition keyword '${text}'` };
  }
  return { condition: { kind: 'state' }, recognized: false, reason: 'condition không khớp bảng từ khóa' };
}

/** Đổi delay (số + đơn vị) ra ms nguyên. Đơn vị vắng = giây (B20). */
function delayToMs(numText: string, unit: string | undefined): number {
  const n = Number.parseFloat(numText.replace(',', '.'));
  const u = unit === undefined ? '' : unit.toLowerCase();
  const mult = u === 'ms' ? 1 : u === 'm' || u === 'min' ? 60000 : 1000;
  return Math.round(n * mult);
}

export interface ParsedCell {
  action: CeAction;
  delayMs?: number;
  /** true khi ô chỉ có delay, không có ký hiệu (CE-W004). */
  bareDelay: boolean;
}

export type CellParseError = { kind: 'unknown-symbol'; symbol: string } | { kind: 'bad-delay' };

/** Phân tích nội dung một ô (M3 §7.2): ký hiệu + delay tùy chọn.
 *  Dạng cho phép: `X`, `X10`, `X 10s`, `X/10s`, `T 2min`, chỉ `5s`. */
export function parseCellText(text: string, profile: CeProfile): { ok: true; cell: ParsedCell } | { ok: false; error: CellParseError } {
  const t = text.trim();
  const delayRe = new RegExp(`^(?:${profile.delayPattern})$`, 'i');
  const bare = delayRe.exec(t);
  if (bare !== null && bare[1] !== undefined) {
    const delayMs = delayToMs(bare[1], bare[2]);
    return { ok: true, cell: { action: 'stop', delayMs, bareDelay: true } };
  }
  // Ký hiệu = tiền tố dài nhất khớp bảng symbols (khớp chính xác, có phân biệt hoa/thường).
  const symbols = Object.keys(profile.symbols).sort((a, b) => b.length - a.length);
  for (const sym of symbols) {
    if (!t.startsWith(sym)) continue;
    const action = profile.symbols[sym] as CeAction;
    let rest = t.slice(sym.length).trim();
    if (rest.startsWith('/')) rest = rest.slice(1).trim();
    if (rest === '') return { ok: true, cell: { action, bareDelay: false } };
    const dm = delayRe.exec(rest);
    if (dm !== null && dm[1] !== undefined) {
      return { ok: true, cell: { action, delayMs: delayToMs(dm[1], dm[2]), bareDelay: false } };
    }
    return { ok: false, error: { kind: 'bad-delay' } };
  }
  // Không có ký hiệu: bắt đầu bằng số → delay hỏng; còn lại → ký hiệu lạ.
  if (/^[0-9]/.test(t)) return { ok: false, error: { kind: 'bad-delay' } };
  const symMatch = /^[^\d\s/]+/.exec(t);
  return { ok: false, error: { kind: 'unknown-symbol', symbol: symMatch !== null ? symMatch[0] : t } };
}

/** Khớp token dài nhất với equipment id/tag đã biết (M3 §7.3). */
function matchKnownToken(text: string, known: readonly string[]): string | null {
  let best: string | null = null;
  for (const id of known) {
    const nid = normalizeCeText(id);
    if (nid === '') continue;
    if (!containsWords(text, nid.split(' '))) continue;
    if (best === null || nid.length > normalizeCeText(best).length) best = id;
  }
  return best;
}

// --- Tọa độ lưới (xem B27: cùng tên trường, đổi trục ở hướng transposed) ---

/** Chỉ số dòng trong grid.rows cho một số dòng Excel 1-based. */
function rowIndexOf(grid: RawGrid, excelRow: number): number | null {
  const idx = grid.rowNumbers?.indexOf(excelRow) ?? excelRow - 1;
  return idx >= 0 && idx < grid.rows.length ? idx : null;
}

/** Số dòng/cột 1-based từ ref (số, chuỗi số, hoặc chữ cột "F" → 6). */
function lineNumber(ref: string | number): number | null {
  if (typeof ref === 'number') return Number.isInteger(ref) && ref >= 1 ? ref : null;
  const t = ref.trim();
  if (/^\d+$/.test(t)) return Number.parseInt(t, 10);
  if (/^[A-Za-z]{1,3}$/.test(t)) return columnLetterToIndex(t) + 1;
  return null;
}

/** Chỉ số cột 0-based từ ref chữ/số; null khi ngoài phạm vi. */
function columnIndex(ref: string | number, maxCols: number): number | null {
  const n = lineNumber(ref);
  if (n === null || n < 1 || n > maxCols) return null;
  return n - 1;
}

interface ResolvedCoords {
  orientation: 'causesInRows' | 'causesInColumns';
  /** Hàng header (rows): equipment/action/single — chỉ số dòng grid.rows. */
  equipmentRowIdx?: number;
  actionRowIdx?: number;
  singleRowIdx?: number;
  /** Cột header (columns): equipment/action/single — chỉ số cột 0-based. */
  equipmentColIdx?: number;
  actionColIdx?: number;
  singleColIdx?: number;
  /** Cause bắt đầu: chỉ số dòng (rows) hoặc cột (columns). */
  firstCauseIdx: number;
  /** Cause cuối (bao hàm): chỉ số dòng (rows) hoặc cột (columns). -1 = không có cause nào. */
  lastCauseIdx: number;
  /** Effect bắt đầu: chỉ số cột (rows) hoặc dòng (columns). */
  firstEffectIdx: number;
  /** Effect cuối (bao hàm): chỉ số cột (rows) hoặc dòng (columns). */
  lastEffectIdx: number;
  /** Cột thuộc tính cause (rows): attr → chỉ số cột. */
  causeColByAttr: Partial<Record<AttrName, number>>;
  /** Dòng thuộc tính cause (columns): attr → chỉ số dòng grid.rows. */
  causeRowByAttr: Partial<Record<AttrName, number>>;
}

/** Giá trị hiệu dụng của một ô (ô gộp lấy giá trị ô top-left, B22).
 *  Chú ý: `MergeRange` của @vcs/importers trộn hai gốc — col 0-based
 *  (`columnLetterToIndex`), row 1-based — nên so sánh col với chỉ số
 *  0-based, row với số dòng Excel 1-based. */
function makeCellReader(grid: RawGrid): (rowIdx: number, colIdx: number) => CellValue {
  const merges: MergeRange[] = [];
  for (const m of grid.meta?.merges ?? []) {
    const parsed = parseMergeRange(m);
    if (parsed !== null) merges.push(parsed);
  }
  return (rowIdx, colIdx) => {
    const row = grid.rows[rowIdx];
    const direct = row === undefined ? null : (row[colIdx] ?? null);
    if (direct !== null) return direct;
    const excelRow = grid.rowNumbers?.[rowIdx] ?? rowIdx + 1;
    for (const mg of merges) {
      if (excelRow < mg.startRow || excelRow > mg.endRow || colIdx < mg.startCol || colIdx > mg.endCol) continue;
      if (excelRow === mg.startRow && colIdx === mg.startCol) return null;
      const masterRowIdx = rowIndexOf(grid, mg.startRow);
      if (masterRowIdx === null) return null;
      const masterRow = grid.rows[masterRowIdx];
      return masterRow === undefined ? null : (masterRow[mg.startCol] ?? null);
    }
    return null;
  };
}

/** So khớp tên header (trim, không phân biệt hoa/thường, bỏ '.' cuối). */
function headerNameMatches(cell: CellValue, name: string): boolean {
  const t = cellText(cell);
  if (t === null) return false;
  const norm = (s: string): string => s.trim().toLowerCase().replace(/\.+$/, '');
  return norm(t) === norm(name);
}

function resolveCoords(grid: RawGrid, profile: CeProfile, diagnostics: Diagnostic[]): ResolvedCoords | null {
  // Chuẩn hóa về POSIX: `grid.origin.file` là đường dẫn OS (`\` trên
  // Windows) — nhúng nguyên vào `src.file`/diagnostics thì output lệch
  // theo OS (winfix PR #70: YAML golden kỳ vọng `/`).
  const file = toPosixPath(grid.origin.file);
  const maxCols = grid.rows.reduce((m, r) => Math.max(m, r.length), 0);
  const readCell = makeCellReader(grid);
  const fail = (message: string): null => {
    diagnostics.push(diag('CE-E002', 'error', message, { file }));
    return null;
  };

  if (profile.orientation === 'causesInRows') {
    const firstCauseIdx = rowIndexOf(grid, lineNumber(profile.firstCauseRow) ?? -1);
    if (firstCauseIdx === null) return fail(`firstCauseRow ${String(profile.firstCauseRow)} ngoài phạm vi file — kiểm tra ce-profile.yaml`);
    const firstEffectIdx = columnIndex(profile.firstEffectColumn, maxCols);
    if (firstEffectIdx === null) return fail(`firstEffectColumn ${String(profile.firstEffectColumn)} ngoài phạm vi file — kiểm tra ce-profile.yaml`);
    const coords: ResolvedCoords = {
      orientation: 'causesInRows',
      firstCauseIdx,
      lastCauseIdx: firstCauseIdx - 1,
      firstEffectIdx,
      lastEffectIdx: firstEffectIdx - 1,
      causeColByAttr: {},
      causeRowByAttr: {},
    };
    // Hàng header effect.
    if ('single' in profile.effectHeaderRows) {
      const idx = rowIndexOf(grid, lineNumber(profile.effectHeaderRows.single) ?? -1);
      if (idx === null) return fail(`effectHeaderRows.single ${String(profile.effectHeaderRows.single)} ngoài phạm vi file — kiểm tra ce-profile.yaml`);
      coords.singleRowIdx = idx;
    } else {
      const eIdx = rowIndexOf(grid, lineNumber(profile.effectHeaderRows.equipment) ?? -1);
      const aIdx = rowIndexOf(grid, lineNumber(profile.effectHeaderRows.action) ?? -1);
      if (eIdx === null || aIdx === null) return fail('effectHeaderRows.equipment/action ngoài phạm vi file — kiểm tra ce-profile.yaml');
      coords.equipmentRowIdx = eIdx;
      coords.actionRowIdx = aIdx;
    }
    // Cột effect cuối: cột cuối có header (null = tới cột cuối có header).
    let lastEffectIdx = firstEffectIdx - 1;
    if (profile.lastEffectColumn !== undefined && profile.lastEffectColumn !== null) {
      const idx = columnIndex(profile.lastEffectColumn, maxCols);
      if (idx === null || idx < firstEffectIdx) return fail(`lastEffectColumn ${String(profile.lastEffectColumn)} ngoài phạm vi file — kiểm tra ce-profile.yaml`);
      lastEffectIdx = idx;
    } else {
      for (let c = firstEffectIdx; c < maxCols; c += 1) {
        const hasHeader =
          (coords.equipmentRowIdx !== undefined && readCell(coords.equipmentRowIdx, c) !== null) ||
          (coords.actionRowIdx !== undefined && readCell(coords.actionRowIdx, c) !== null) ||
          (coords.singleRowIdx !== undefined && readCell(coords.singleRowIdx, c) !== null);
        if (hasHeader) lastEffectIdx = c;
      }
    }
    if (lastEffectIdx < firstEffectIdx) return fail('Không tìm thấy cột effect nào (header effect trống) — kiểm tra ce-profile.yaml');
    coords.lastEffectIdx = lastEffectIdx;
    // Cột thuộc tính cause: số/chữ cột → trực tiếp; tên → tìm trong hàng header.
    const headerRowIdx = coords.actionRowIdx ?? coords.singleRowIdx ?? -1;
    const nameAttrs: { attr: AttrName; name: string }[] = [];
    for (const attr of CAUSE_ATTRS) {
      const ref = profile.causeColumns[attr];
      if (ref === undefined || ref === null) continue;
      if (typeof ref === 'number') {
        if (ref < 1 || ref > maxCols) return fail(`causeColumns.${attr} = ${String(ref)} ngoài phạm vi file — kiểm tra ce-profile.yaml`);
        coords.causeColByAttr[attr] = ref - 1;
      } else if (/^[A-Za-z]{1,3}$/.test(ref.trim()) && !nameAttrs.some((n) => n.attr === attr)) {
        // Chữ cột — nhưng thử khớp tên trước ở vòng dưới (tên "A" hiếm); ở
        // đây ghi nhận để vòng tên xét sau.
        nameAttrs.push({ attr, name: ref });
      } else {
        nameAttrs.push({ attr, name: ref });
      }
    }
    // Tìm hàng chứa đủ tên cột cause (hàng action/single trước, rồi quét lên trên).
    if (nameAttrs.length > 0) {
      const candidates: number[] = [headerRowIdx];
      for (let r = firstCauseIdx - 1; r >= 0; r -= 1) candidates.push(r);
      let foundRow: number | null = null;
      for (const r of candidates) {
        if (r < 0) continue;
        // Gán thử vào trial; chỉ commit khi hàng này chứa đủ tên cột.
        const trial = new Map<AttrName, number>();
        const ok = nameAttrs.every(({ attr, name }) => {
          // Chữ cột 1–2 ký tự: khớp tên trước, không thì dùng làm chữ cột.
          if (/^[A-Za-z]{1,3}$/.test(name.trim())) {
            for (let c = 0; c < maxCols; c += 1) {
              if (headerNameMatches(readCell(r, c), name)) {
                trial.set(attr, c);
                return true;
              }
            }
            const idx = columnIndex(name, maxCols);
            if (idx !== null) {
              trial.set(attr, idx);
              return true;
            }
            return false;
          }
          for (let c = 0; c < maxCols; c += 1) {
            if (headerNameMatches(readCell(r, c), name)) {
              trial.set(attr, c);
              return true;
            }
          }
          return false;
        });
        if (ok) {
          for (const [attr, c] of trial) coords.causeColByAttr[attr] = c;
          foundRow = r;
          break;
        }
      }
      if (foundRow === null) {
        return fail(`Không tìm thấy hàng header chứa các cột cause (${nameAttrs.map((n) => n.name).join(', ')}) — kiểm tra ce-profile.yaml`);
      }
    }
    // Dòng dữ liệu cuối: dòng cuối có ô nào đó trong vùng ma trận.
    const causeCols = new Set(Object.values(coords.causeColByAttr));
    for (let r = firstCauseIdx; r < grid.rows.length; r += 1) {
      let any = false;
      for (const c of causeCols) {
        if (readCell(r, c) !== null) {
          any = true;
          break;
        }
      }
      if (!any) {
        for (let c = firstEffectIdx; c <= lastEffectIdx; c += 1) {
          if (readCell(r, c) !== null) {
            any = true;
            break;
          }
        }
      }
      if (any) coords.lastCauseIdx = r;
    }
    return coords;
  }

  // --- Hướng transposed (B27): cause theo cột, effect theo hàng. ---
  const firstCauseIdx = columnIndex(profile.firstCauseRow, maxCols);
  if (firstCauseIdx === null) return fail(`firstCauseRow ${String(profile.firstCauseRow)} (cột cause đầu tiên) ngoài phạm vi file — kiểm tra ce-profile.yaml`);
  const firstEffectIdx = rowIndexOf(grid, lineNumber(profile.firstEffectColumn) ?? -1);
  if (firstEffectIdx === null) return fail(`firstEffectColumn ${String(profile.firstEffectColumn)} (hàng effect đầu tiên) ngoài phạm vi file — kiểm tra ce-profile.yaml`);
  const coords: ResolvedCoords = {
    orientation: 'causesInColumns',
    firstCauseIdx,
    lastCauseIdx: firstCauseIdx - 1,
    firstEffectIdx,
    lastEffectIdx: firstEffectIdx - 1,
    causeColByAttr: {},
    causeRowByAttr: {},
  };
  if ('single' in profile.effectHeaderRows) {
    const idx = columnIndex(profile.effectHeaderRows.single, maxCols);
    if (idx === null) return fail(`effectHeaderRows.single ${String(profile.effectHeaderRows.single)} ngoài phạm vi file — kiểm tra ce-profile.yaml`);
    coords.singleColIdx = idx;
  } else {
    const eIdx = columnIndex(profile.effectHeaderRows.equipment, maxCols);
    const aIdx = columnIndex(profile.effectHeaderRows.action, maxCols);
    if (eIdx === null || aIdx === null) return fail('effectHeaderRows.equipment/action ngoài phạm vi file — kiểm tra ce-profile.yaml');
    coords.equipmentColIdx = eIdx;
    coords.actionColIdx = aIdx;
  }
  // Hàng effect cuối: hàng cuối có header.
  let lastEffectIdx = firstEffectIdx - 1;
  if (profile.lastEffectColumn !== undefined && profile.lastEffectColumn !== null) {
    const idx = rowIndexOf(grid, lineNumber(profile.lastEffectColumn) ?? -1);
    if (idx === null || idx < firstEffectIdx) return fail(`lastEffectColumn ${String(profile.lastEffectColumn)} ngoài phạm vi file — kiểm tra ce-profile.yaml`);
    lastEffectIdx = idx;
  } else {
    for (let r = firstEffectIdx; r < grid.rows.length; r += 1) {
      const hasHeader =
        (coords.equipmentColIdx !== undefined && readCell(r, coords.equipmentColIdx) !== null) ||
        (coords.actionColIdx !== undefined && readCell(r, coords.actionColIdx) !== null) ||
        (coords.singleColIdx !== undefined && readCell(r, coords.singleColIdx) !== null);
      if (hasHeader) lastEffectIdx = r;
    }
  }
  if (lastEffectIdx < firstEffectIdx) return fail('Không tìm thấy hàng effect nào (header effect trống) — kiểm tra ce-profile.yaml');
  coords.lastEffectIdx = lastEffectIdx;
  // Dòng thuộc tính cause: số → dòng trực tiếp; tên → tìm trong vùng nhãn
  // (các cột trước cột cause đầu — nhãn thường ở cột A, không phải cột
  // header action).
  for (const attr of CAUSE_ATTRS) {
    const ref = profile.causeColumns[attr];
    if (ref === undefined || ref === null) continue;
    if (typeof ref === 'number') {
      const idx = rowIndexOf(grid, ref);
      if (idx === null) return fail(`causeColumns.${attr} = ${String(ref)} ngoài phạm vi file — kiểm tra ce-profile.yaml`);
      coords.causeRowByAttr[attr] = idx;
    } else {
      let found: number | null = null;
      for (let r = 0; r < grid.rows.length && found === null; r += 1) {
        for (let c = 0; c < firstCauseIdx; c += 1) {
          if (headerNameMatches(readCell(r, c), ref)) {
            found = r;
            break;
          }
        }
      }
      if (found === null) return fail(`Không tìm thấy hàng thuộc tính cause '${ref}' trong vùng nhãn — kiểm tra ce-profile.yaml`);
      coords.causeRowByAttr[attr] = found;
    }
  }
  // Cột dữ liệu cuối: cột cuối có ô nào đó trong vùng ma trận.
  const causeRows = new Set(Object.values(coords.causeRowByAttr));
  for (let c = firstCauseIdx; c < maxCols; c += 1) {
    let any = false;
    for (const r of causeRows) {
      if (readCell(r, c) !== null) {
        any = true;
        break;
      }
    }
    if (!any) {
      for (let r = firstEffectIdx; r <= lastEffectIdx; r += 1) {
        if (readCell(r, c) !== null) {
          any = true;
          break;
        }
      }
    }
    if (any) coords.lastCauseIdx = c;
  }
  return coords;
}

/** Parse ma trận C&E từ lưới thô theo profile. */
export function parseCeMatrix(grid: RawGrid, profile: CeProfile, ctx: CeParseContext): CeParseResult {
  const diagnostics: Diagnostic[] = [];
  // Chuẩn hóa về POSIX như trên (winfix PR #70): `src.file` trong
  // CeMatrix phải tất định theo OS.
  const file = toPosixPath(grid.origin.file);
  const coords = resolveCoords(grid, profile, diagnostics);
  if (coords === null) return { matrix: null, diagnostics: sortDiagnostics(diagnostics) };
  const readCell = makeCellReader(grid);
  const excelRow = (rowIdx: number): number => grid.rowNumbers?.[rowIdx] ?? rowIdx + 1;
  const knownTokens = [...ctx.equipment.map((e) => e.id), ...ctx.tags.map((t) => t.name)];

  const causeCount = Math.max(0, coords.lastCauseIdx - coords.firstCauseIdx + 1);
  const effectCount = coords.lastEffectIdx - coords.firstEffectIdx + 1;
  const isRows = coords.orientation === 'causesInRows';

  // Vị trí Excel của một ô logic (cause ci, effect ei).
  const cellPos = (ci: number, ei: number): { line: number; col: number } =>
    isRows
      ? { line: excelRow(coords.firstCauseIdx + ci), col: coords.firstEffectIdx + ei + 1 }
      : { line: excelRow(coords.firstEffectIdx + ei), col: coords.firstCauseIdx + ci + 1 };
  const cellAt = (ci: number, ei: number): CellValue =>
    isRows
      ? readCell(coords.firstCauseIdx + ci, coords.firstEffectIdx + ei)
      : readCell(coords.firstEffectIdx + ei, coords.firstCauseIdx + ci);
  const causeAttrAt = (ci: number, attr: AttrName): CellValue => {
    if (isRows) {
      const c = coords.causeColByAttr[attr];
      return c === undefined ? null : readCell(coords.firstCauseIdx + ci, c);
    }
    const r = coords.causeRowByAttr[attr];
    return r === undefined ? null : readCell(r, coords.firstCauseIdx + ci);
  };
  const causeAttrPos = (ci: number, attr: AttrName): { line: number; col: number } => {
    if (isRows) {
      const c = coords.causeColByAttr[attr] ?? 0;
      return { line: excelRow(coords.firstCauseIdx + ci), col: c + 1 };
    }
    const r = coords.causeRowByAttr[attr] ?? 0;
    return { line: excelRow(r), col: coords.firstCauseIdx + ci + 1 };
  };
  const effectHeaderAt = (ei: number, which: 'equipment' | 'action'): CellValue => {
    if (isRows) {
      if (which === 'equipment') {
        return coords.equipmentRowIdx === undefined ? null : readCell(coords.equipmentRowIdx, coords.firstEffectIdx + ei);
      }
      const r = coords.actionRowIdx ?? coords.singleRowIdx;
      return r === undefined ? null : readCell(r, coords.firstEffectIdx + ei);
    }
    if (which === 'equipment') {
      return coords.equipmentColIdx === undefined ? null : readCell(coords.firstEffectIdx + ei, coords.equipmentColIdx);
    }
    const c = coords.actionColIdx ?? coords.singleColIdx;
    return c === undefined ? null : readCell(coords.firstEffectIdx + ei, c);
  };
  const effectHeaderPos = (ei: number, which: 'equipment' | 'action'): { line: number; col: number } => {
    if (isRows) {
      const r =
        which === 'equipment'
          ? (coords.equipmentRowIdx ?? coords.singleRowIdx ?? 0)
          : (coords.actionRowIdx ?? coords.singleRowIdx ?? 0);
      return { line: excelRow(r), col: coords.firstEffectIdx + ei + 1 };
    }
    const c =
      which === 'equipment'
        ? (coords.equipmentColIdx ?? coords.singleColIdx ?? 0)
        : (coords.actionColIdx ?? coords.singleColIdx ?? 0);
    return { line: excelRow(coords.firstEffectIdx + ei), col: c + 1 };
  };

  // --- Effects ---
  const effects: Effect[] = [];
  const effectIdByIndex = new Map<number, string>();
  for (let ei = 0; ei < effectCount; ei += 1) {
    const id = `E-${String(ei + 1).padStart(2, '0')}`;
    const colLetter = columnIndexToLetter((isRows ? coords.firstEffectIdx : coords.firstEffectIdx) + ei);
    const equipRaw = cellText(effectHeaderAt(ei, 'equipment'));
    const actionRaw = cellText(effectHeaderAt(ei, 'action'));
    const headerPos = effectHeaderPos(ei, 'equipment');
    if (equipRaw === null && actionRaw === null) {
      diagnostics.push(
        diag('CE-I001', 'info', `Cột effect ${colLetter} bị bỏ qua (trống)`, {
          file,
          line: headerPos.line,
          col: headerPos.col,
        }),
      );
      continue;
    }
    const single = 'single' in profile.effectHeaderRows;
    let verb: CeAction | null = null;
    let equipmentId: string | undefined;
    let confidence: number;
    const reasons: string[] = [];
    if (single) {
      // Header gộp: "Stop BC01" — tách động từ + token equipment.
      verb = actionRaw === null ? null : findVerb(actionRaw);
      if (verb === null) {
        diagnostics.push(
          diag(
            'CE-E002',
            'error',
            `Không phân tích được động từ ở header cột ${colLetter} ("${actionRaw ?? ''}") — kiểm tra ce-profile.yaml`,
            { file, line: headerPos.line, col: headerPos.col },
          ),
        );
        continue;
      }
      const matched = actionRaw === null ? null : matchKnownToken(actionRaw, knownTokens);
      if (matched !== null) {
        equipmentId = matched;
        confidence = 0.8;
      } else {
        confidence = 0;
        diagnostics.push(
          diag('CE-W002', 'warning', `Effect ${id}: không khớp equipment nào trong header "${actionRaw ?? ''}" — gán tay trong file normalized`, {
            file,
            line: headerPos.line,
            col: headerPos.col,
          }),
        );
      }
      reasons.push('single header row');
    } else {
      verb = actionRaw === null ? null : findVerb(actionRaw);
      if (verb === null) {
        diagnostics.push(
          diag(
            'CE-E002',
            'error',
            `Không phân tích được động từ ở header cột ${colLetter} ("${actionRaw ?? ''}") — kiểm tra ce-profile.yaml`,
            { file, line: headerPos.line, col: headerPos.col },
          ),
        );
        continue;
      }
      if (equipRaw !== null) {
        equipmentId = equipRaw;
        if (!knownTokens.some((k) => k.toLowerCase() === equipRaw.toLowerCase())) {
          confidence = 0;
          diagnostics.push(
            diag('CE-W002', 'warning', `Effect ${id}: equipment '${equipRaw}' không tồn tại trong dự án — gán tay trong file normalized`, {
              file,
              line: headerPos.line,
              col: headerPos.col,
            }),
          );
        } else {
          confidence = 1.0;
        }
      } else {
        // Không có hàng equipment riêng: khớp token trong ô action.
        const matched = actionRaw === null ? null : matchKnownToken(actionRaw, knownTokens);
        if (matched !== null) {
          equipmentId = matched;
          confidence = 1.0;
        } else {
          confidence = 0;
          diagnostics.push(
            diag('CE-W002', 'warning', `Effect ${id}: không khớp equipment nào trong header "${actionRaw ?? ''}" — gán tay trong file normalized`, {
              file,
              line: headerPos.line,
              col: headerPos.col,
            }),
          );
        }
      }
      reasons.push('header 2 hàng');
    }
    const verbLabel = verb.charAt(0).toUpperCase() + verb.slice(1);
    const description = single
      ? (actionRaw ?? verbLabel)
      : equipmentId !== undefined
        ? `${verbLabel} ${equipmentId}`
        : verbLabel;
    const effect: Effect = {
      id,
      verb,
      description,
      confidence,
      reasons,
      src: { file, line: headerPos.line, col: headerPos.col },
    };
    if (equipmentId !== undefined) effect.equipmentId = equipmentId;
    effects.push(effect);
    effectIdByIndex.set(ei, id);
  }

  // --- Causes ---
  const causes: Cause[] = [];
  const causeIdByIndex = new Map<number, string>();
  for (let ci = 0; ci < causeCount; ci += 1) {
    const idRaw = causeAttrAt(ci, 'id');
    const tagRaw = causeAttrAt(ci, 'tag');
    const descRaw = causeAttrAt(ci, 'description');
    const condRaw = causeAttrAt(ci, 'condition');
    const pos = causeAttrPos(ci, 'tag');
    // Hàng trống hoàn toàn (mọi thuộc tính + mọi cell đều trống) → bỏ qua + CE-I001 (B23).
    let anyContent = false;
    for (const attr of CAUSE_ATTRS) {
      if (causeAttrAt(ci, attr) !== null) {
        anyContent = true;
        break;
      }
    }
    if (!anyContent) {
      for (let ei = 0; ei < effectCount; ei += 1) {
        if (cellAt(ci, ei) !== null) {
          anyContent = true;
          break;
        }
      }
    }
    if (!anyContent) {
      diagnostics.push(
        diag('CE-I001', 'info', `Dòng cause ${String(pos.line)} bị bỏ qua (trống)`, {
          file,
          line: pos.line,
          col: pos.col,
        }),
      );
      continue;
    }
    const excelRowNum = pos.line;
    let id: string;
    if (typeof idRaw === 'number') {
      id = `CE-${String(Math.trunc(idRaw)).padStart(3, '0')}`;
    } else {
      const idText = cellText(idRaw);
      // CSV cho id dạng chuỗi ("1") — chuỗi toàn số cũng là số thứ tự (B14).
      id = idText === null ? `CE-${String(excelRowNum)}` : /^\d+$/.test(idText) ? `CE-${idText.padStart(3, '0')}` : idText;
    }
    const tagText = cellText(tagRaw);
    let equipmentId: string | undefined;
    let role: string | undefined;
    let confidence: number;
    const reasons: string[] = [];
    if (tagText === null) {
      confidence = 0.7;
      reasons.push('không có tag');
    } else {
      const normalized = normalizeTagName(tagText).tag;
      const found = ctx.tags.find((t) => t.name.toLowerCase() === normalized.toLowerCase());
      if (found === undefined) {
        confidence = 0.5;
        reasons.push('tag không có trong tags.yaml');
        diagnostics.push(
          diag('CE-W005', 'warning', `Cause ${id}: tag '${tagText}' không có trong tags.yaml`, {
            file,
            line: pos.line,
            col: pos.col,
          }),
        );
      } else {
        confidence = 1.0;
        reasons.push('tag khớp tags.yaml');
        if (found.equipment !== undefined) equipmentId = found.equipment;
        if (found.role !== undefined) role = found.role;
      }
    }
    const parsedCond = parseCondition(condRaw);
    reasons.push(parsedCond.reason);
    if (!parsedCond.recognized && parsedCond.reason !== 'không có condition') {
      confidence = Math.min(confidence, 0.5);
    }
    const description = cellText(descRaw) ?? '';
    const cause: Cause = {
      id,
      description,
      condition: parsedCond.condition,
      confidence,
      reasons,
      src: { file, line: pos.line, col: pos.col },
    };
    if (tagText !== null) cause.tag = normalizeTagName(tagText).tag;
    if (equipmentId !== undefined) cause.equipmentId = equipmentId;
    if (role !== undefined) cause.role = role;
    causes.push(cause);
    causeIdByIndex.set(ci, id);
  }

  // --- Cells ---
  const cells: Cell[] = [];
  for (let ci = 0; ci < causeCount; ci += 1) {
    const causeId = causeIdByIndex.get(ci);
    if (causeId === undefined) continue; // hàng trống đã bỏ qua
    // Delay mặc định của hàng (cột delay trong profile, B20).
    const delayRaw = causeAttrAt(ci, 'delay');
    let rowDelayMs: number | undefined;
    if (delayRaw !== null) {
      const delayText = cellText(delayRaw);
      if (delayText !== null) {
        const delayRe = new RegExp(`^(?:${profile.delayPattern})$`, 'i');
        const dm = delayRe.exec(delayText);
        const pos = causeAttrPos(ci, 'delay');
        if (dm !== null && dm[1] !== undefined) {
          rowDelayMs = delayToMs(dm[1], dm[2]);
        } else if (/^\d/.test(delayText)) {
          // Số trần trong cột delay = giây (B20); dạng khác → CE-E004.
          const num = Number.parseFloat(delayText.replace(',', '.'));
          if (Number.isFinite(num)) rowDelayMs = Math.round(num * 1000);
          else {
            diagnostics.push(
              diag('CE-E004', 'error', `Cause ${causeId}: delay "${delayText}" không parse được — kiểm tra delayPattern trong ce-profile.yaml`, {
                file,
                line: pos.line,
                col: pos.col,
              }),
            );
          }
        } else {
          diagnostics.push(
            diag('CE-E004', 'error', `Cause ${causeId}: delay "${delayText}" không parse được — kiểm tra delayPattern trong ce-profile.yaml`, {
              file,
              line: pos.line,
              col: pos.col,
            }),
          );
        }
      }
    }
    for (let ei = 0; ei < effectCount; ei += 1) {
      const effectId = effectIdByIndex.get(ei);
      if (effectId === undefined) continue; // cột effect bỏ qua
      const raw = cellAt(ci, ei);
      if (raw === null) continue;
      const text = cellText(raw);
      if (text === null || profile.ignoreSymbols.includes(text)) continue;
      const pos = cellPos(ci, ei);
      const parsed = parseCellText(text, profile);
      if (!parsed.ok) {
        if (parsed.error.kind === 'unknown-symbol') {
          diagnostics.push(
            diag('CE-E003', 'error', `Cause ${causeId} / effect ${effectId}: ký hiệu "${parsed.error.symbol}" không có trong bảng symbols (ô "${text}")`, {
              file,
              line: pos.line,
              col: pos.col,
            }),
          );
        } else {
          diagnostics.push(
            diag('CE-E004', 'error', `Cause ${causeId} / effect ${effectId}: delay trong ô "${text}" không parse được — kiểm tra delayPattern trong ce-profile.yaml`, {
              file,
              line: pos.line,
              col: pos.col,
            }),
          );
        }
        continue;
      }
      const { action, bareDelay } = parsed.cell;
      const delayMs = parsed.cell.delayMs ?? rowDelayMs;
      if (bareDelay) {
        diagnostics.push(
          diag('CE-W004', 'warning', `Cause ${causeId} / effect ${effectId}: ô chỉ có delay ("${text}"), không có ký hiệu — dùng action mặc định stop`, {
            file,
            line: pos.line,
            col: pos.col,
          }),
        );
      }
      if (delayMs !== undefined && delayMs > profile.maxSimTimeMs) {
        diagnostics.push(
          diag('CE-W006', 'warning', `Cause ${causeId} / effect ${effectId}: delay ${String(delayMs)} ms vượt maxSimTimeMs ${String(profile.maxSimTimeMs)} ms`, {
            file,
            line: pos.line,
            col: pos.col,
          }),
        );
      }
      const cell: Cell = {
        cause: causeId,
        effect: effectId,
        action,
        symbol: text,
        src: { file, line: pos.line, col: pos.col },
      };
      if (delayMs !== undefined) cell.delayMs = delayMs;
      cells.push(cell);
    }
  }

  return { matrix: { causes, effects, cells }, diagnostics: sortDiagnostics(diagnostics) };
}
