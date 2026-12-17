/**
 * Điều phối SimaticBlock → IR logic (P5.8, spec §9.6).
 *
 * - Interface IR dựng từ sections (bỏ member informative; FC: Return section
 *   → returnType + temp mang tên FC, OQ-112). Member kiểu chưa hỗ trợ →
 *   SML-U010, block SKIPPED (B10 — logic mode bỏ cả block).
 * - SCL/ST: dựng lại text (structured-text.ts) → biên dịch bằng pipeline M1
 *   (`compileScl`, không parser mới — A5). Lỗi parse/typecheck giữ nguyên
 *   diagnostic SCL-* gốc, chỉ đổi file/line/col về XML qua `tokenMap` (B8).
 *   Stub (`--on-unsupported stub`) chỉ cho call ở vị trí câu lệnh: cắt text
 *   (giữ newline để số dòng không đổi), biên dịch lại, rồi chèn sentinel
 *   `callSys __SML_UNSUPPORTED__` vào IR tại dòng của câu lệnh đã cắt. Call
 *   ở vị trí biểu thức + stub → fallback skip cả block + SML-U003 (B8).
 * - LAD/FBD: `parseFlgNet` → `lowerPinGraph` (mỗi mạng một srcMap; UId lặp
 *   lại giữa các mạng nên srcMap của block khóa theo `${networkIndex}:${uid}`
 *   — B9). Mạng lỗi (E010) → bỏ cả block (không hạ nửa vời rồi chạy sai im).
 * - Ngôn ngữ khác (STL/GRAPH/…) → SML-U001, bỏ block (stub không áp dụng
 *   được cho cả ngôn ngữ). `--on-unsupported fail` ném Error (dừng import).
 * - `memberType` được tiêm vào (convert.ts buộc với `memberToIrType`) để
 *   module này không import ngược convert.ts (tránh cycle).
 */
import { diag, SML_CATALOG, type Diagnostic } from '@vcs/schemas';
import {
  getStdBlockDef,
  type IrBlock,
  type IrDb,
  type IrExpr,
  type IrInterface,
  type IrLValue,
  type IrStmt,
  type IrType,
  type IrUdt,
  type TagAddressMap,
} from '@vcs/runtime-iec';
import { compileScl, createCompileContext, type CompileContext } from '../scl/compile.js';
import { parseScl } from '../scl/parser.js';
import { classifyIntrinsic } from '../scl/typecheck.js';
import type { SclCallArg, SclExpr, SclFile, SclLValue, SclStmt, SrcLoc } from '../scl/ast.js';
import { parseStartValue, type SimaticBlock, type SimaticMember } from './interface.js';
import { reconstructSclText } from './structured-text.js';
import { parseFlgNet } from './flgnet.js';
import { lowerPinGraph, SML_UNSUPPORTED_SENTINEL, type FlgLowerContext } from './flgnet-lower.js';
import type { OnUnsupported } from './tags.js';
import type { XmlNode } from './xml.js';

/** Diagnostic SML cho module này (cùng mẫu interface.ts/convert.ts/import.ts). */
function smlDiag(code: string, message: string, source: string): Diagnostic {
  return diag(code, SML_CATALOG.get(code)?.severity ?? 'warning', message, { file: source }, SML_CATALOG.get(code)?.hint);
}

export type LogicBlockStatus = 'converted' | 'skipped' | 'partial';

export interface LogicBlockResult {
  block: string;
  kind: 'OB' | 'FC' | 'FB';
  status: LogicBlockStatus;
  irBlock?: IrBlock;
  generatedScl?: string;
  diagnostics: Diagnostic[];
  unsupported: string[];
  networksConverted: number;
  networksTotal: number;
  /** Số mạng `<NetworkSource />` rỗng đã bỏ qua (OQ-447, T-OQ-006). */
  networksEmpty: number;
  /** Số dòng SCL (text dựng lại) của block — để cộng vào metrics. */
  sclLines: number;
  /** `${networkIndex}:${uid}` → chỉ số câu lệnh IR trong body của block. */
  srcMap: Record<string, number[]>;
}

export interface LogicMetrics {
  blocksConverted: number;
  blocksSkipped: number;
  blocksPartial: number;
  blocksTotal: number;
  networksConverted: number;
  networksTotal: number;
  /** Tổng số mạng rỗng đã bỏ qua (OQ-447, T-OQ-006). */
  networksEmpty: number;
  sclLines: number;
  unsupported: string[];
}

export interface LogicResult {
  irBlocks: IrBlock[];
  generatedScl: { block: string; scl: string }[];
  diagnostics: Diagnostic[];
  blocks: LogicBlockResult[];
  metrics: LogicMetrics;
}

/** Tùy chọn điều phối logic (convert.ts buộc memberType + resolveGlobal). */
export interface LogicOptions {
  onUnsupported: OnUnsupported;
  udtTypes: ReadonlyMap<string, IrType>;
  udts: readonly IrUdt[];
  dbs: readonly IrDb[];
  /** Resolve biến global (tag table / DB) — import.ts dựng từ tags đã sinh. */
  resolveGlobal: (components: readonly string[]) => { ref: IrLValue; type: IrType } | undefined;
  /** Tag map cho `compileScl` (`"NAME"` → địa chỉ); không có → chỉ DB/block. */
  tags?: TagAddressMap;
  /** Member → IrType (convert.ts buộc với memberToIrType + resolveUdt). */
  memberType: (m: SimaticMember) => IrType | undefined;
}

/** Ngữ cảnh hạ logic cho cả đợt import (dùng chung cho mọi block). */
export interface LogicContext {
  opts: LogicOptions;
  /** Interface IR của các FB/FC/OB trong đợt import (tên lowercase → iface). */
  interfaces: ReadonlyMap<string, IrInterface>;
  /** CompileContext SCL dùng chung (đã seed UDT/DB + block interface-only). */
  sclCtx: CompileContext;
}

/** Ngôn ngữ logic chuẩn hóa: 'SCL' | 'LAD' | 'FBD' | undefined (không hỗ trợ). */
function normalizeLogicLanguage(raw: string | undefined): 'SCL' | 'LAD' | 'FBD' | undefined {
  if (raw === undefined) return undefined;
  const upper = raw.trim().toUpperCase();
  if (upper === 'SCL' || upper === 'ST') return 'SCL';
  if (upper === 'LAD') return 'LAD';
  if (upper === 'FBD') return 'FBD';
  return undefined;
}

/**
 * Dựng IrInterface từ sections của block (bỏ member informative).
 * FC: Return section → returnType + temp mang tên FC (OQ-112).
 * Member kiểu chưa hỗ trợ → SML-U010, iface undefined (bỏ block).
 */
export function simaticInterfaceToIr(
  block: SimaticBlock,
  memberType: (m: SimaticMember) => IrType | undefined,
): { iface?: IrInterface; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const iface: IrInterface = { input: [], output: [], inout: [], static: [], temp: [] };
  const sectionMap: Record<string, 'input' | 'output' | 'inout' | 'static' | 'temp'> = {
    Input: 'input',
    Output: 'output',
    InOut: 'inout',
    Static: 'static',
    Temp: 'temp',
  };
  let returnType: IrType | undefined;
  for (const section of block.sections) {
    if (section.name === 'Return') {
      const members = section.members.filter((m) => !m.informative);
      if (members.length > 1) {
        diagnostics.push(
          smlDiag('SML-U010', `FC '${block.name}' có ${String(members.length)} member Return — chỉ lấy member đầu`, block.source),
        );
      }
      const first = members[0];
      if (first !== undefined) {
        const type = memberType(first);
        if (type === undefined) {
          diagnostics.push(
            smlDiag('SML-U010', `FC '${block.name}': kiểu trả về '${first.datatype}' chưa hỗ trợ — bỏ block`, block.source),
          );
          return { diagnostics };
        }
        returnType = type;
      }
      continue;
    }
    const target = sectionMap[section.name];
    if (target === undefined) continue; // Constant/khác: không thuộc interface IR.
    for (const m of section.members) {
      if (m.informative) continue;
      const type = memberType(m);
      if (type === undefined) {
        diagnostics.push(
          smlDiag('SML-U010', `Block '${block.name}': member '${m.name}' kiểu '${m.datatype}' chưa hỗ trợ — bỏ block`, block.source),
        );
        return { diagnostics };
      }
      const v: { name: string; type: IrType; init?: number | boolean; retain?: boolean } = {
        name: m.name,
        type,
      };
      if (m.remanence === 'Retain' && target === 'static') v.retain = true;
      if (m.startValue !== undefined && typeof type === 'string') {
        const initial = parseStartValue(m.startValue, type);
        if (initial !== undefined && typeof initial !== 'string') v.init = initial;
      }
      iface[target].push(v);
    }
  }
  if (returnType !== undefined) {
    iface.returnType = returnType;
    // Temp mang tên FC giữ giá trị trả (quy ước M1, OQ-112).
    iface.temp.push({ name: block.name, type: returnType });
  }
  return { iface, diagnostics };
}

/** Dựng ngữ cảnh logic cho cả đợt import (interface + seed SCL ctx). */
export function createLogicContext(
  blocks: readonly SimaticBlock[],
  opts: LogicOptions,
): { ctx?: LogicContext; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const interfaces = new Map<string, IrInterface>();
  for (const block of blocks) {
    if (block.kind !== 'FB' && block.kind !== 'FC' && block.kind !== 'OB') continue;
    const { iface, diagnostics: diags } = simaticInterfaceToIr(block, opts.memberType);
    diagnostics.push(...diags);
    if (iface === undefined) continue;
    interfaces.set(block.name.toLowerCase(), iface);
  }
  const sclCtx = createCompileContext();
  for (const u of opts.udts) sclCtx.udts.set(u.name.toLowerCase(), u);
  for (const d of opts.dbs) sclCtx.dbs.set(d.name.toLowerCase(), d);
  if (opts.tags !== undefined) sclCtx.tags = opts.tags;
  // Seed block interface-only để SCL gọi chéo nhau typecheck được; compileScl
  // thay seed bằng block thật khi biên dịch xong (updateCtx ghi đè theo tên).
  for (const block of blocks) {
    if (block.kind !== 'FB' && block.kind !== 'FC' && block.kind !== 'OB') continue;
    const iface = interfaces.get(block.name.toLowerCase());
    if (iface === undefined) continue;
    sclCtx.blocks.set(block.name.toLowerCase(), {
      id: block.name,
      kind: block.kind,
      name: block.name,
      ...(block.number !== undefined ? { number: block.number } : {}),
      interface: iface,
      body: [],
    });
  }
  return { ctx: { opts, interfaces, sclCtx }, diagnostics };
}

/** UId → vị trí (line, col) trong XML gốc (để đổi diagnostic về file XML). */
function uidPositions(st: XmlNode): ReadonlyMap<string, { line: number; col: number }> {
  const map = new Map<string, { line: number; col: number }>();
  const walk = (node: XmlNode): void => {
    const uid = node.attrs.UId;
    if (uid !== undefined && node.line !== undefined && node.col !== undefined) {
      map.set(uid, { line: node.line, col: node.col });
    }
    for (const child of node.children) walk(child);
  };
  walk(st);
  return map;
}

/**
 * Đổi diagnostic SCL (vị trí trong text đã bọc) về file XML gốc qua
 * tokenMap (B8): giữ nguyên code/message/severity/hint của diagnostic M1.
 * `bodyStartLine` là dòng bắt đầu của thân trong text đã bọc — diagnostic
 * ở dòng thân được đổi về dòng tương ứng trong text dựng lại.
 */
function remapSclDiagnostics(
  diags: readonly Diagnostic[],
  tokenMap: ReadonlyMap<string, string>,
  positions: ReadonlyMap<string, { line: number; col: number }>,
  source: string,
  bodyStartLine: number,
): Diagnostic[] {
  // Token theo dòng, sắp xếp theo cột — để tìm token gần nhất trước vị trí lỗi.
  const byLine = new Map<number, { col: number; uid: string }[]>();
  for (const [key, uid] of tokenMap) {
    const [lineRaw, colRaw] = key.split(':');
    const line = Number(lineRaw);
    const col = Number(colRaw);
    if (!Number.isInteger(line) || !Number.isInteger(col)) continue;
    const list = byLine.get(line) ?? [];
    list.push({ col, uid });
    byLine.set(line, list);
  }
  for (const list of byLine.values()) list.sort((a, b) => a.col - b.col);
  return diags.map((d) => {
    if (d.line === undefined) return { ...d, file: source };
    // Dòng trong text đã bọc → dòng trong text dựng lại (chỉ thân).
    const bodyLine = d.line - (bodyStartLine - 1);
    const tokens = byLine.get(bodyLine) ?? [];
    let uid: string | undefined;
    for (const t of tokens) {
      if (t.col <= (d.col ?? 1)) uid = t.uid;
      else break;
    }
    if (uid === undefined) uid = tokens[0]?.uid;
    const pos = uid !== undefined ? positions.get(uid) : undefined;
    if (pos === undefined) return { ...d, file: source };
    return { ...d, file: source, line: pos.line, col: pos.col };
  });
}

/** Tên callee của một call (ident / local / global); undefined khi không gọi tên được (vd địa chỉ tuyệt đối). */
function callCalleeName(callee: { kind: string; name?: string }): string | undefined {
  if (callee.kind === 'ident' || callee.kind === 'local' || callee.kind === 'global') {
    return callee.name;
  }
  return undefined;
}

/** Call có phải tới block/intrinsic đã biết trong ctx không. */
function isKnownCallee(name: string, ctx: LogicContext): boolean {
  const lower = name.toLowerCase();
  if (ctx.interfaces.has(lower)) return true;
  if (ctx.sclCtx.blocks.has(lower)) return true;
  if (getStdBlockDef(name) !== undefined) return true;
  if (classifyIntrinsic(name) !== undefined) return true;
  return false;
}

interface UnknownCalls {
  /** Call ở vị trí câu lệnh (stub được). */
  stmtCalls: { name: string; loc: SrcLoc }[];
  /** Call ở vị trí biểu thức (stub KHÔNG được → skip + U003). */
  exprCalls: { name: string; loc: SrcLoc }[];
}

/** Quét AST tìm call tới tên chưa biết (để stub SCL theo B8). */
function findUnknownCalls(file: SclFile, ctx: LogicContext): UnknownCalls {
  const found: UnknownCalls = { stmtCalls: [], exprCalls: [] };
  const checkStmtCall = (callee: { kind: string; name?: string }, loc: SrcLoc): void => {
    const name = callCalleeName(callee);
    if (name === undefined) return;
    if (!isKnownCallee(name, ctx)) found.stmtCalls.push({ name, loc });
  };
  const checkExprCall = (callee: { kind: string; name?: string }, loc: SrcLoc): void => {
    const name = callCalleeName(callee);
    if (name === undefined) return;
    if (!isKnownCallee(name, ctx)) found.exprCalls.push({ name, loc });
  };
  const walkCallArgs = (args: readonly SclCallArg[]): void => {
    for (const a of args) {
      if (a.kind === 'namedOut') walkLValue(a.target);
      else walkExpr(a.value);
    }
  };
  const walkExpr = (e: SclExpr): void => {
    if (e.kind === 'call') {
      checkExprCall(e.callee, e.loc);
      walkCallArgs(e.args);
      return;
    }
    if (e.kind === 'unary') {
      walkExpr(e.operand);
      return;
    }
    if (e.kind === 'binary') {
      walkExpr(e.left);
      walkExpr(e.right);
      return;
    }
    // literal/ref: không chứa call.
  };
  const walkLValue = (lv: SclLValue): void => {
    for (const p of lv.path) {
      if (p.kind === 'index') walkExpr(p.index);
    }
  };
  const walkStmts = (stmts: readonly SclStmt[]): void => {
    for (const s of stmts) {
      if (s.kind === 'call') {
        checkStmtCall(s.callee, s.loc);
        walkCallArgs(s.args);
      } else if (s.kind === 'assign') {
        walkLValue(s.target);
        walkExpr(s.value);
      } else if (s.kind === 'if') {
        walkExpr(s.cond);
        walkStmts(s.then);
        for (const e of s.elsif) {
          walkExpr(e.cond);
          walkStmts(e.body);
        }
        if (s.else !== undefined) walkStmts(s.else);
      } else if (s.kind === 'case') {
        walkExpr(s.sel);
        for (const arm of s.arms) {
          for (const label of arm.labels) {
            if (label.kind === 'range') {
              walkExpr(label.lo);
              walkExpr(label.hi);
            } else {
              walkExpr(label);
            }
          }
          walkStmts(arm.body);
        }
        if (s.else !== undefined) walkStmts(s.else);
      } else if (s.kind === 'for') {
        walkLValue(s.var);
        walkExpr(s.from);
        walkExpr(s.to);
        if (s.by !== undefined) walkExpr(s.by);
        walkStmts(s.body);
      } else if (s.kind === 'while') {
        walkExpr(s.cond);
        walkStmts(s.body);
      } else if (s.kind === 'repeat') {
        walkStmts(s.body);
        walkExpr(s.until);
      }
      // exit/continue/return/empty: không chứa call.
    }
  };
  for (const b of file.blocks) {
    if (b.kind === 'OB' || b.kind === 'FC' || b.kind === 'FB') walkStmts(b.body);
  }
  return found;
}

/** Cắt text tại [offset, offset+length) thành khoảng trắng (giữ newline để số dòng không đổi). */
function blankSpan(text: string, offset: number, length: number): string {
  const head = text.slice(0, offset);
  const span = text.slice(offset, offset + length);
  const blanked = span.replace(/[^\n\r]/g, ' ');
  return head + blanked + text.slice(offset + length);
}

/** Chèn sentinel vào body IR tại dòng của câu lệnh đã cắt (câu lệnh đầu tiên có src.line lớn hơn). */
function insertSentinels(body: IrStmt[], lines: readonly number[]): IrStmt[] {
  const out = [...body];
  // Chèn từ dòng lớn xuống nhỏ để chỉ số không lệch.
  const sorted = [...lines].sort((a, b) => b - a);
  for (const line of sorted) {
    const sentinel: IrStmt = { op: 'callSys', fn: SML_UNSUPPORTED_SENTINEL, inArgs: [], outArgs: [] };
    let idx = out.findIndex((s) => s.src !== undefined && s.src.line > line);
    if (idx < 0) idx = out.length;
    out.splice(idx, 0, sentinel);
  }
  return out;
}

/** srcMap của một block SCL đã biên dịch: stmt index → UId qua tokenMap (dòng/cột của src). */
function sclSrcMap(
  block: IrBlock,
  tokenMap: ReadonlyMap<string, string>,
  bodyStartLine: number,
): Record<string, number[]> {
  const map: Record<string, number[]> = {};
  // Token theo dòng, sắp xếp theo cột.
  const byLine = new Map<number, { col: number; uid: string }[]>();
  for (const [key, uid] of tokenMap) {
    const [lineRaw, colRaw] = key.split(':');
    const line = Number(lineRaw);
    const col = Number(colRaw);
    if (!Number.isInteger(line) || !Number.isInteger(col)) continue;
    const list = byLine.get(line) ?? [];
    list.push({ col, uid });
    byLine.set(line, list);
  }
  for (const list of byLine.values()) list.sort((a, b) => a.col - b.col);
  block.body.forEach((stmt, index) => {
    if (stmt.src === undefined) return;
    // src.line là dòng trong text đã bọc (header + body); tokenMap dùng dòng
    // trong text dựng lại (chỉ body) → trừ đi số dòng header.
    const line = stmt.src.line - (bodyStartLine - 1);
    const tokens = byLine.get(line) ?? [];
    let uid: string | undefined;
    for (const t of tokens) {
      if (t.col <= stmt.src.col) uid = t.uid;
      else break;
    }
    if (uid === undefined) return;
    const list = map[uid] ?? [];
    list.push(index);
    map[uid] = list;
  });
  return map;
}

function hasErrorDiags(diags: readonly Diagnostic[]): boolean {
  return diags.some((d) => d.severity === 'error');
}

/** Khai báo một member trong wrapper SCL (struct inline → STRUCT lồng). */
function sclVarDecl(m: SimaticMember, indent: string): string[] {
  if (m.children.length > 0) {
    const lines = [`${indent}${m.name} : STRUCT`];
    for (const c of m.children) lines.push(...sclVarDecl(c, `${indent}  `));
    lines.push(`${indent}END_STRUCT;`);
    return lines;
  }
  const init = m.startValue !== undefined ? ` := ${m.startValue}` : '';
  return [`${indent}${m.name} : ${m.datatype}${init};`];
}

/**
 * Bọc các câu lệnh SCL dựng lại thành file SCL đầy đủ (FUNCTION_BLOCK /
 * FUNCTION / ORGANIZATION_BLOCK) để `compileScl` biên dịch được. Text dựng
 * lại chỉ là thân (câu lệnh), không có header/interface.
 * Trả về text đầy đủ + dòng bắt đầu của thân (để đổi diagnostic/srcMap về
 * tọa độ text dựng lại qua tokenMap).
 */
export function wrapSclBlock(
  block: SimaticBlock,
  statements: string,
): { text: string; bodyStartLine: number } {
  const byName = new Map(block.sections.map((s) => [s.name, s]));
  const decls = (sectionName: string, varKind: string): string[] => {
    const section = byName.get(sectionName);
    if (section === undefined) return [];
    const members = section.members.filter((m) => !m.informative);
    if (members.length === 0) return [];
    const lines = [`  ${varKind}`];
    for (const m of members) lines.push(...sclVarDecl(m, '    '));
    lines.push('  END_VAR');
    return lines;
  };
  const lines: string[] = [];
  if (block.kind === 'OB') {
    lines.push(`ORGANIZATION_BLOCK "${block.name}"`);
    lines.push(...decls('Temp', 'VAR_TEMP'));
    lines.push(...decls('Constant', 'VAR CONSTANT'));
  } else if (block.kind === 'FB') {
    lines.push(`FUNCTION_BLOCK "${block.name}"`);
    lines.push(...decls('Input', 'VAR_INPUT'));
    lines.push(...decls('Output', 'VAR_OUTPUT'));
    lines.push(...decls('InOut', 'VAR_IN_OUT'));
    lines.push(...decls('Static', 'VAR'));
    lines.push(...decls('Temp', 'VAR_TEMP'));
    lines.push(...decls('Constant', 'VAR CONSTANT'));
  } else {
    const retSection = byName.get('Return');
    const retMember = retSection?.members.find((m) => !m.informative);
    const retType = retMember !== undefined ? ` : ${retMember.datatype}` : '';
    lines.push(`FUNCTION "${block.name}"${retType}`);
    lines.push(...decls('Input', 'VAR_INPUT'));
    lines.push(...decls('Output', 'VAR_OUTPUT'));
    lines.push(...decls('InOut', 'VAR_IN_OUT'));
    lines.push(...decls('Temp', 'VAR_TEMP'));
    lines.push(...decls('Constant', 'VAR CONSTANT'));
  }
  lines.push('BEGIN');
  const bodyStartLine = lines.length + 1;
  const text = `${lines.join('\n')}\n${statements}\n${block.kind === 'OB' ? 'END_ORGANIZATION_BLOCK' : block.kind === 'FB' ? 'END_FUNCTION_BLOCK' : 'END_FUNCTION'}\n`;
  return { text, bodyStartLine };
}

/** Hạ một mạng SCL: dựng text → bọc → compileScl (kèm stub B8 khi cần). */
function lowerSclNetwork(
  block: SimaticBlock,
  netIndex: number,
  source: XmlNode,
  ctx: LogicContext,
  result: LogicBlockResult,
): { irBlock?: IrBlock; sclText?: string; sclLines: number } {
  const fileName = `${block.name}.scl`;
  const reconstructed = reconstructSclText(source, block.source);
  if (!reconstructed.ok || reconstructed.scl === undefined) {
    result.diagnostics.push(...reconstructed.diagnostics);
    return { sclLines: 0 };
  }
  const statements = reconstructed.scl.text;
  const tokenMap = reconstructed.scl.tokenMap;
  const positions = uidPositions(source);
  const wrapped = wrapSclBlock(block, statements);
  const text = wrapped.text;
  const bodyStartLine = wrapped.bodyStartLine;
  const sclLines = text.split('\n').length;
  const compiled = compileScl(text, fileName, ctx.sclCtx);
  if (!hasErrorDiags(compiled.diagnostics)) {
    const irBlock = compiled.blocks[0];
    if (irBlock === undefined) {
      result.diagnostics.push(
        smlDiag('SML-E010', `Block '${block.name}': biên dịch SCL xong nhưng không có IrBlock — bỏ block`, block.source),
      );
      return { sclLines };
    }
    // Số OB + id/name theo SimaticBlock (compileScl không có số OB trong nguồn).
    if (block.number !== undefined) irBlock.number = block.number;
    irBlock.id = block.name;
    irBlock.name = block.name;
    // srcMap của mạng này (khóa theo networkIndex ở caller).
    for (const [uid, indices] of Object.entries(sclSrcMap(irBlock, tokenMap, bodyStartLine))) {
      result.srcMap[`${String(netIndex)}:${uid}`] = indices;
    }
    result.diagnostics.push(...compiled.diagnostics);
    return { irBlock, sclText: text, sclLines };
  }
  // Lỗi biên dịch: xác định call chưa biết (B8) — stub/skip theo onUnsupported.
  const parsed = parseScl(text, fileName);
  const unknown = !hasErrorDiags(parsed.diagnostics) ? findUnknownCalls(parsed.ast, ctx) : { stmtCalls: [], exprCalls: [] };
  if (ctx.opts.onUnsupported === 'stub' && unknown.exprCalls.length === 0 && unknown.stmtCalls.length > 0) {
    let spliced = text;
    const lines: number[] = [];
    const sorted = [...unknown.stmtCalls].sort((a, b) => b.loc.offset - a.loc.offset);
    for (const c of sorted) {
      spliced = blankSpan(spliced, c.loc.offset, c.loc.length);
      lines.push(c.loc.line);
    }
    const retry = compileScl(spliced, fileName, ctx.sclCtx);
    if (!hasErrorDiags(retry.diagnostics)) {
      const irBlock = retry.blocks[0];
      if (irBlock !== undefined) {
        if (block.number !== undefined) irBlock.number = block.number;
        irBlock.id = block.name;
        irBlock.name = block.name;
        irBlock.body = insertSentinels(irBlock.body, lines);
        for (const c of unknown.stmtCalls) {
          result.unsupported.push(`Call ${c.name}`);
          result.diagnostics.push(
            smlDiag(
              'SML-U003',
              `Lệnh 'Call ${c.name}' chưa hỗ trợ trong logic (block '${block.name}') — đã stub bằng sentinel ${SML_UNSUPPORTED_SENTINEL}`,
              block.source,
            ),
          );
        }
        for (const [uid, indices] of Object.entries(sclSrcMap(irBlock, tokenMap, bodyStartLine))) {
          result.srcMap[`${String(netIndex)}:${uid}`] = indices;
        }
        result.diagnostics.push(...retry.diagnostics);
        return { irBlock, sclText: text, sclLines };
      }
    }
  }
  // Lỗi do call chưa biết (stub thất bại / skip / fail): báo SML-U003, bỏ
  // block — không giữ diagnostic SCL-* (nó chỉ là hệ quả của call lạ).
  if (unknown.exprCalls.length > 0 || unknown.stmtCalls.length > 0) {
    for (const c of [...unknown.exprCalls, ...unknown.stmtCalls]) {
      result.diagnostics.push(
        smlDiag(
          'SML-U003',
          `Lệnh 'Call ${c.name}' chưa hỗ trợ trong logic (block '${block.name}') — call ở vị trí biểu thức hoặc stub thất bại, bỏ block`,
          block.source,
        ),
      );
    }
    return { sclLines };
  }
  // Skip block, giữ nguyên diagnostic SCL-* gốc (đổi vị trí về XML qua tokenMap).
  result.diagnostics.push(...remapSclDiagnostics(compiled.diagnostics, tokenMap, positions, block.source, bodyStartLine));
  return { sclLines };
}

/**
 * Render IR thành SCL dạng đơn giản (tier C, OQ-444): để ghi
 * `plc/generated/*.scl` cho block LAD/FBD. Chỉ là văn bản đọc được — không
 * đảm bảo biên dịch lại được (tên temp nội bộ, địa chỉ tuyệt đối viết gọn).
 */
export function renderIrAsScl(blockName: string, body: readonly IrStmt[]): string {
  const binOp: Record<string, string> = {
    add: '+', sub: '-', mul: '*', div: '/', mod: 'MOD',
    eq: '=', ne: '<>', lt: '<', le: '<=', gt: '>', ge: '>=',
    and: 'AND', or: 'OR', xor: 'XOR',
  };
  const ref = (r: IrLValue): string => {
    switch (r.k) {
      case 'local':
        return `#${r.name}`;
      case 'static':
        return `#${r.path.join('.')}`;
      case 'dbField':
        return r.path.length === 0 ? `"${r.db}"` : `"${r.db}".${r.path.join('.')}`;
      case 'abs': {
        const bit = r.bit !== undefined ? `.${String(r.bit)}` : '';
        return `%${r.area}${String(r.byte)}${bit}`;
      }
      case 'absDb': {
        const bit = r.bit !== undefined ? `.${String(r.bit)}` : '';
        return `DB${String(r.db)}.DBW${String(r.byte)}${bit}`;
      }
      case 'index':
        return `${ref(r.base)}[${expr(r.index)}]`;
      case 'member':
        return `${ref(r.base)}.${r.field}`;
    }
  };
  const typeName = (t: IrType): string =>
    typeof t === 'string' ? t : t.kind === 'struct' ? (t.name ?? 'struct') : `Array[${String(t.lo)}..${String(t.hi)}] of ${typeName(t.elem)}`;
  const expr = (e: IrExpr): string => {
    switch (e.op) {
      case 'const':
        return typeof e.value === 'boolean' ? (e.value ? 'TRUE' : 'FALSE') : String(e.value);
      case 'load':
        return ref(e.ref);
      case 'unary':
        return e.fn === 'not' ? `(NOT ${expr(e.a)})` : `(-${expr(e.a)})`;
      case 'binary':
        return `(${expr(e.a)} ${binOp[e.fn] ?? e.fn} ${expr(e.b)})`;
      case 'convert':
        return `${typeName(e.to)}_TO_${typeName(e.from)}(${expr(e.a)})`;
      case 'intrinsic':
        return `${e.fn}(${e.args.map(expr).join(', ')})`;
      case 'callFcExpr':
        return `${e.block}(${e.args.map(([n, v]) => `${n} := ${expr(v)}`).join(', ')})`;
    }
  };
  const stmt = (s: IrStmt, indent: string): string[] => {
    const lines: string[] = [];
    switch (s.op) {
      case 'assign':
        lines.push(`${indent}${ref(s.target)} := ${expr(s.value)};`);
        break;
      case 'if': {
        lines.push(`${indent}IF ${expr(s.cond)} THEN`);
        for (const t of s.then) lines.push(...stmt(t, `${indent}  `));
        for (const e of s.elsif) {
          lines.push(`${indent}ELSIF ${expr(e.cond)} THEN`);
          for (const t of e.body) lines.push(...stmt(t, `${indent}  `));
        }
        if (s.else.length > 0) {
          lines.push(`${indent}ELSE`);
          for (const t of s.else) lines.push(...stmt(t, `${indent}  `));
        }
        lines.push(`${indent}END_IF;`);
        break;
      }
      case 'case': {
        lines.push(`${indent}CASE ${expr(s.sel)} OF`);
        for (const arm of s.arms) {
          const labels = arm.labels.map((l) => (typeof l === 'number' ? String(l) : `${String(l[0])}..${String(l[1])}`)).join(', ');
          lines.push(`${indent}  ${labels}:`);
          for (const t of arm.body) lines.push(...stmt(t, `${indent}    `));
        }
        if (s.else.length > 0) {
          lines.push(`${indent}ELSE`);
          for (const t of s.else) lines.push(...stmt(t, `${indent}  `));
        }
        lines.push(`${indent}END_CASE;`);
        break;
      }
      case 'for': {
        const by = s.by !== undefined ? ` BY ${expr(s.by)}` : '';
        lines.push(`${indent}FOR #${s.var} := ${expr(s.from)} TO ${expr(s.to)}${by} DO`);
        for (const t of s.body) lines.push(...stmt(t, `${indent}  `));
        lines.push(`${indent}END_FOR;`);
        break;
      }
      case 'while':
        lines.push(`${indent}WHILE ${expr(s.cond)} DO`);
        for (const t of s.body) lines.push(...stmt(t, `${indent}  `));
        lines.push(`${indent}END_WHILE;`);
        break;
      case 'repeat':
        lines.push(`${indent}REPEAT`);
        for (const t of s.body) lines.push(...stmt(t, `${indent}  `));
        lines.push(`${indent}UNTIL ${expr(s.until)}`);
        lines.push(`${indent}END_REPEAT;`);
        break;
      case 'exit':
        lines.push(`${indent}EXIT;`);
        break;
      case 'continue':
        lines.push(`${indent}CONTINUE;`);
        break;
      case 'return':
        lines.push(`${indent}RETURN;`);
        break;
      case 'callFb': {
        const args = [
          ...s.inArgs.map(([n, v]) => `${n} := ${expr(v)}`),
          ...s.outArgs.map(([n, v]) => `${n} => ${ref(v)}`),
          ...s.inoutArgs.map(([n, v]) => `${n} := ${ref(v)}`),
        ];
        lines.push(`${indent}${ref(s.instance)}("${s.block}"${args.length > 0 ? `, ${args.join(', ')}` : ''});`);
        break;
      }
      case 'callFc': {
        const args = s.args.map(([n, v]) => `${n} := ${expr(v)}`).join(', ');
        const ret = s.ret !== undefined ? `${ref(s.ret)} := ` : '';
        lines.push(`${indent}${ret}${s.block}(${args});`);
        break;
      }
      case 'callSys': {
        const parts = [
          ...(s.instance !== undefined ? [ref(s.instance)] : []),
          ...s.inArgs.map(([n, v]) => `${n} := ${expr(v)}`),
          ...s.outArgs.map(([n, v]) => `${n} => ${ref(v)}`),
        ];
        lines.push(`${indent}${s.fn}(${parts.join(', ')});`);
        break;
      }
    }
    return lines;
  };
  const lines = [`// Generated SCL (simple render) for LAD/FBD block "${blockName}" — P5.8/C3`];
  for (const s of body) lines.push(...stmt(s, ''));
  return lines.join('\n');
}

/** Hạ một mạng FlgNet: parse → lowerPinGraph. */
function lowerFlgNetwork(
  block: SimaticBlock,
  netIndex: number,
  source: XmlNode,
  ctx: LogicContext,
  iface: IrInterface,
  result: LogicBlockResult,
): { stmts?: IrStmt[]; temps: { name: string; type: IrType }[] } {
  const parsed = parseFlgNet(source, block.source);
  result.diagnostics.push(...parsed.diagnostics);
  if (parsed.graph === undefined) return { temps: [] };
  const flgCtx: FlgLowerContext = {
    block,
    iface,
    interfaces: ctx.interfaces,
    resolveGlobal: ctx.opts.resolveGlobal,
    udtTypes: ctx.opts.udtTypes,
    dbs: new Map(ctx.opts.dbs.map((d) => [d.name.toLowerCase(), d])),
    source: block.source,
  };
  const lowered = lowerPinGraph(parsed.graph, flgCtx, { onUnsupported: ctx.opts.onUnsupported });
  result.diagnostics.push(...lowered.diagnostics);
  if (lowered.lowered === undefined) return { temps: [] };
  for (const [uid, indices] of Object.entries(lowered.lowered.srcMap)) {
    result.srcMap[`${String(netIndex)}:${uid}`] = indices;
  }
  result.unsupported.push(...lowered.lowered.unsupported);
  return { stmts: lowered.lowered.stmts, temps: lowered.lowered.temps };
}

/**
 * Hạ một block logic (FB/FC/OB) thành IrBlock.
 * Trả về status 'converted' | 'skipped' | 'partial' (partial = đã chuyển
 * nhưng có lệnh stub — U003 đã báo, sentinel sẽ fault khi chạy).
 */
export function logicBlockToIr(block: SimaticBlock, ctx: LogicContext): LogicBlockResult {
  const result: LogicBlockResult = {
    block: block.name,
    kind: block.kind as 'OB' | 'FC' | 'FB',
    status: 'skipped',
    diagnostics: [],
    unsupported: [],
    networksConverted: 0,
    networksTotal: block.networks.length,
    networksEmpty: 0,
    sclLines: 0,
    srcMap: {},
  };
  const iface = ctx.interfaces.get(block.name.toLowerCase());
  if (iface === undefined) {
    result.diagnostics.push(
      smlDiag('SML-U010', `Block '${block.name}': không dựng được interface (member kiểu chưa hỗ trợ) — bỏ block`, block.source),
    );
    return result;
  }
  // Block không có mạng nào: IrBlock rỗng (chỉ interface) + SCL skeleton.
  if (block.networks.length === 0) {
    const language = normalizeLogicLanguage(block.language);
    if (language === undefined) {
      result.diagnostics.push(
        smlDiag('SML-U001', `Block '${block.name}': ngôn ngữ '${block.language ?? '?'}' chưa hỗ trợ trong logic — bỏ block`, block.source),
      );
      return result;
    }
    result.irBlock = {
      id: block.name,
      kind: block.kind as 'OB' | 'FC' | 'FB',
      name: block.name,
      ...(block.number !== undefined ? { number: block.number } : {}),
      interface: iface,
      body: [],
    };
    result.generatedScl = language === 'SCL' ? wrapSclBlock(block, '').text : renderIrAsScl(block.name, []);
    result.status = 'converted';
    return result;
  }
  const allStmts: IrStmt[] = [];
  const allTemps: { name: string; type: IrType }[] = [];
  let generatedScl: string | undefined;
  let sclBlock: IrBlock | undefined;
  let failed = false;
  for (const net of block.networks) {
    const language = normalizeLogicLanguage(net.language ?? block.language);
    if (language === undefined) {
      const code = 'SML-U001';
      result.diagnostics.push(
        smlDiag(code, `Block '${block.name}': ngôn ngữ '${net.language ?? block.language ?? '?'}' chưa hỗ trợ trong logic — bỏ block`, block.source),
      );
      if (ctx.opts.onUnsupported === 'fail') {
        throw new Error(`SML-U001: block '${block.name}' dùng ngôn ngữ '${net.language ?? block.language ?? '?'}' chưa hỗ trợ (--on-unsupported fail)`);
      }
      failed = true;
      break;
    }
    if (net.source === undefined) {
      // B3/OQ-447: <NetworkSource /> rỗng — bỏ qua nhưng đếm vào report.
      result.networksEmpty += 1;
      continue;
    }
    if (language === 'SCL') {
      const lowered = lowerSclNetwork(block, net.index, net.source, ctx, result);
      result.sclLines += lowered.sclLines;
      if (lowered.irBlock === undefined) {
        failed = true;
        break;
      }
      sclBlock = lowered.irBlock;
      generatedScl = lowered.sclText;
      result.networksConverted += 1;
      continue;
    }
    // LAD/FBD → FlgNet.
    const lowered = lowerFlgNetwork(block, net.index, net.source, ctx, iface, result);
    if (lowered.stmts === undefined) {
      failed = true;
      break;
    }
    allStmts.push(...lowered.stmts);
    allTemps.push(...lowered.temps);
    result.networksConverted += 1;
  }
  if (failed) {
    result.status = 'skipped';
    return result;
  }
  if (sclBlock !== undefined) {
    // SCL path: block đã biên dịch xong (interface + body từ compileScl).
    result.irBlock = sclBlock;
    if (generatedScl !== undefined) result.generatedScl = generatedScl;
  } else {
    const ifaceWithTemps: IrInterface = { ...iface, temp: [...iface.temp, ...allTemps] };
    result.irBlock = {
      id: block.name,
      kind: block.kind as 'OB' | 'FC' | 'FB',
      name: block.name,
      ...(block.number !== undefined ? { number: block.number } : {}),
      interface: ifaceWithTemps,
      body: allStmts,
    };
    // C3: render SCL dạng đơn giản cho LAD/FBD (để ghi plc/generated/*.scl).
    result.generatedScl = renderIrAsScl(block.name, allStmts);
  }
  result.status = result.unsupported.length > 0 ? 'partial' : 'converted';
  return result;
}
