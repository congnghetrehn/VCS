// Convert SimaticBlock → IR (UDT/DB) — @vcs/vendor-siemens (M5 §9, P5.7, C3).
// Chỉ symbols: UDT → IrUdt, GlobalDB/InstanceDB → IrDb; FB/FC/OB/PlcTagTable
// không sinh IR (logic để P5.8). Member kiểu chưa hỗ trợ → SML-U010 + bỏ
// DB/UDT (theo hành vi mặc định `skip` của tags.ts — convert không có
// --on-unsupported riêng). DB thiếu <Number> → SML-W001 + bỏ (cần số DB
// cho registry sym:). InstanceDB thiếu FB → SML-W001 + bỏ, không đoán offset.
// P5.8: InstanceDB của hộp chuẩn (TON/…) → IrDb từ def layout; member kiểu
// hộp chuẩn → struct từ def layout (multi-instance).
import { diag, PID_CATALOG, SML_CATALOG, type Diagnostic } from '@vcs/schemas';
import { getStdBlockDef, isPidCompactAlias, PID_COMPACT_ALIAS_WARNING, type IrBlock, type IrDb, type IrLValue, type IrType, type IrUdt, type TagAddressMap } from '@vcs/runtime-iec';
import { parseDatatype, parseStartValue, type SimaticBlock, type SimaticDatatype, type SimaticMember } from './interface.js';
import { layoutIrDbFields, layoutIrFields, layoutIrSections, type LayoutFieldDecl } from '../scl/typecheck.js';
import { createLogicContext, logicBlockToIr, type LogicBlockResult, type LogicResult } from './logic.js';

export type { LogicResult } from './logic.js';
import type { OnUnsupported } from './tags.js';

export interface ConvertedSimatic {
  udts: IrUdt[];
  dbs: IrDb[];
  diagnostics: Diagnostic[];
  /** Kiểu IR của các UDT (tên → IrType) — dùng cho logic (interface/lowerer). */
  udtTypes: ReadonlyMap<string, IrType>;
}

function smlDiag(code: string, message: string, source: string): Diagnostic {
  const info = SML_CATALOG.get(code) ?? PID_CATALOG.get(code);
  return diag(code, info?.severity ?? 'warning', message, { file: source }, info?.hint);
}

type UdtResolver = (name: string) => IrType | undefined;

/** `SimaticDatatype` → `IrType`, UDT resolve qua resolver (đệ quy, có cycle detection ở caller). */
function datatypeToIrTypeResolved(dt: SimaticDatatype, resolveUdt: UdtResolver): IrType | undefined {
  switch (dt.kind) {
    case 'primitive':
      // 'String' là DataType nhưng không phải IrType — không biểu diễn được ở IR.
      if (dt.type === 'String') return undefined;
      return dt.type;
    case 'array': {
      const elem = datatypeToIrTypeResolved(dt.elem, resolveUdt);
      if (elem === undefined) return undefined;
      return { kind: 'array', elem, lo: dt.lo, hi: dt.hi };
    }
    case 'udt': {
      const resolved = resolveUdt(dt.name);
      if (resolved !== undefined) return resolved;
      // Fallback P5.8: member kiểu hộp chuẩn (vd Static TON — multi-instance)
      // → struct từ def layout (offset tương đối từ đầu hộp).
      const def = getStdBlockDef(dt.name);
      if (def !== undefined) {
        return { kind: 'struct', name: def.name, fields: def.layout };
      }
      return undefined;
    }
  }
}

/** Member → IrType (struct inline qua layoutIrFields để offset lồng đúng). */
export function memberToIrType(m: SimaticMember, resolveUdt: UdtResolver): IrType | undefined {
  if (m.children.length > 0) {
    const decls = membersToIrDecls(m.children, resolveUdt);
    if (decls === undefined) return undefined;
    const { fields } = layoutIrFields(decls);
    return { kind: 'struct', name: m.name, fields };
  }
  const parsed = parseDatatype(m.datatype);
  if (!parsed.ok) return undefined;
  return datatypeToIrTypeResolved(parsed.datatype, resolveUdt);
}

function membersToIrDecls(
  members: readonly SimaticMember[],
  resolveUdt: UdtResolver,
  diagnostics?: Diagnostic[],
  source?: string,
): LayoutFieldDecl[] | undefined {
  const decls: LayoutFieldDecl[] = [];
  for (const m of members) {
    const type = memberToIrType(m, resolveUdt);
    if (type === undefined) return undefined;
    if (diagnostics !== undefined && isPidCompactAlias(m.datatype.replace(/^"|"$/g, ''))) {
      diagnostics.push(
        smlDiag('PID-W001', `Member '${m.name}': ${PID_COMPACT_ALIAS_WARNING}`, source ?? ''),
      );
    }
    const decl: LayoutFieldDecl = { name: m.name, type };
    // Remanence (OQ-467): chỉ "Retain" đã đo; giá trị khác → W001 +
    // non-retain, không đoán. Member lồng có Remanence → W001 chưa hỗ trợ
    // (struct/UDT retentive từng field chưa đo mẫu).
    if (m.remanence === 'Retain') {
      decl.retain = true;
    } else if (m.remanence !== undefined && diagnostics !== undefined) {
      diagnostics.push(
        smlDiag(
          'SML-W001',
          `Member '${m.name}' có Remanence="${m.remanence}" chưa đo (chỉ "Retain" đã chứng minh — OQ-467) — coi như non-retain`,
          source ?? '',
        ),
      );
    }
    if (diagnostics !== undefined) {
      const walk = (members: readonly SimaticMember[]): void => {
        for (const child of members) {
          if (child.remanence !== undefined) {
            diagnostics.push(
              smlDiag(
                'SML-W001',
                `Member lồng '${child.name}' có Remanence="${child.remanence}" — retentive trong struct/UDT chưa hỗ trợ (chưa đo mẫu, OQ-467), bỏ qua thuộc tính này`,
                source ?? '',
              ),
            );
          }
          walk(child.children);
        }
      };
      walk(m.children);
    }
    if (m.startValue !== undefined && typeof type === 'string') {
      const initial = parseStartValue(m.startValue, type);
      if (initial !== undefined && typeof initial !== 'string') decl.init = initial;
    }
    decls.push(decl);
  }
  return decls;
}

/** UDT → IrType với cycle detection (UDT tự tham chiếu vòng → U010, bỏ UDT). */
function buildUdtTypes(
  blocks: readonly SimaticBlock[],
  diagnostics: Diagnostic[],
): Map<string, IrType> {
  const byName = new Map<string, SimaticBlock>();
  for (const b of blocks) {
    if (b.kind === 'PlcStruct') byName.set(b.name, b);
  }
  const types = new Map<string, IrType>();
  const resolving = new Set<string>();
  const resolve = (name: string): IrType | undefined => {
    const existing = types.get(name);
    if (existing !== undefined) return existing;
    const block = byName.get(name);
    if (block === undefined) return undefined;
    if (resolving.has(name)) {
      diagnostics.push(
        smlDiag('SML-U010', `UDT '${name}' tự tham chiếu vòng — bỏ UDT này`, block.source),
      );
      return undefined;
    }
    resolving.add(name);
    const decls = membersToIrDecls(block.sections.flatMap((s) => s.members), resolve, diagnostics, block.source);
    resolving.delete(name);
    if (decls === undefined) {
      diagnostics.push(
        smlDiag(
          'SML-U010',
          `UDT '${name}' có member kiểu chưa hỗ trợ hoặc tham chiếu UDT thiếu — bỏ UDT này`,
          block.source,
        ),
      );
      return undefined;
    }
    const { fields } = layoutIrFields(decls);
    const type: IrType = { kind: 'struct', name, fields };
    types.set(name, type);
    return type;
  };
  for (const name of byName.keys()) {
    resolve(name);
  }
  return types;
}

export function simaticBlocksToIr(blocks: readonly SimaticBlock[]): ConvertedSimatic {
  const diagnostics: Diagnostic[] = [];
  const udtTypes = buildUdtTypes(blocks, diagnostics);
  const udts: IrUdt[] = [];
  const dbs: IrDb[] = [];
  const fbs = new Map<string, SimaticBlock>();
  for (const b of blocks) {
    if (b.kind === 'FB') fbs.set(b.name.toLowerCase(), b);
  }
  const resolveUdt: UdtResolver = (name) => udtTypes.get(name);
  for (const block of blocks) {
    if (block.kind === 'PlcStruct') {
      if (!udtTypes.has(block.name)) continue; // Đã báo U010 trong buildUdtTypes.
      const decls = membersToIrDecls(block.sections.flatMap((s) => s.members), resolveUdt, diagnostics, block.source);
      if (decls === undefined) continue; // Đã báo U010.
      const { fields, size } = layoutIrFields(decls);
      udts.push({ id: block.name, name: block.name, fields, size });
      continue;
    }
    if (block.kind === 'GlobalDB') {
      if (block.number === undefined) {
        diagnostics.push(
          smlDiag('SML-W001', `DB '${block.name}' thiếu <Number> — không convert sang IR (cần số DB cho registry sym:)`, block.source),
        );
        continue;
      }
      const decls = membersToIrDecls(block.sections.flatMap((s) => s.members), resolveUdt, diagnostics, block.source);
      if (decls === undefined) {
        diagnostics.push(
          smlDiag('SML-U010', `DB '${block.name}' có member kiểu chưa hỗ trợ hoặc tham chiếu UDT thiếu — bỏ DB này`, block.source),
        );
        continue;
      }
      const { fields, size } = layoutIrDbFields(decls);
      dbs.push({ id: block.name, name: block.name, number: block.number, fields, size });
      continue;
    }
    if (block.kind === 'InstanceDB') {
      if (block.number === undefined) {
        diagnostics.push(
          smlDiag('SML-W001', `DB '${block.name}' thiếu <Number> — không convert sang IR (cần số DB cho registry sym:)`, block.source),
        );
        continue;
      }
      const fb = block.instanceOfName !== undefined ? fbs.get(block.instanceOfName.toLowerCase()) : undefined;
      if (fb === undefined) {
        // P5.8: InstanceDB của hộp chuẩn (TON/…) → IrDb từ def layout.
        const stdDef = block.instanceOfName !== undefined ? getStdBlockDef(block.instanceOfName) : undefined;
        if (stdDef !== undefined) {
          if (block.instanceOfName !== undefined && isPidCompactAlias(block.instanceOfName)) {
            diagnostics.push(
              smlDiag('PID-W001', `InstanceDB '${block.name}': ${PID_COMPACT_ALIAS_WARNING}`, block.source),
            );
          }
          dbs.push({
            id: block.name,
            name: block.name,
            number: block.number,
            // fbName chuẩn hóa về tên def (PID_Compact/TON_TIME -> PID_SIM/TON)
            // để lower callSys tìm đúng handler.
            fbName: stdDef.name,
            fields: stdDef.layout,
            size: stdDef.size,
          });
          continue;
        }
        diagnostics.push(
          smlDiag(
            'SML-W001',
            `InstanceDB '${block.name}' tham chiếu FB '${block.instanceOfName ?? '?'}' không có trong đợt import — bỏ qua, không đoán offset`,
            block.source,
          ),
        );
        continue;
      }
      const names = ['Input', 'Output', 'InOut', 'Static'];
      const sections: LayoutFieldDecl[][] = [[], [], [], []];
      let ok = true;
      for (const section of fb.sections) {
        const idx = names.indexOf(section.name);
        if (idx < 0) continue;
        const decls = membersToIrDecls(section.members, resolveUdt, diagnostics, block.source);
        if (decls === undefined) {
          ok = false;
          break;
        }
        (sections[idx] as LayoutFieldDecl[]).push(...decls);
      }
      if (!ok) {
        diagnostics.push(
          smlDiag('SML-U010', `InstanceDB '${block.name}' (FB '${fb.name}') có member kiểu chưa hỗ trợ hoặc tham chiếu UDT thiếu — bỏ DB này`, block.source),
        );
        continue;
      }
      const { fields, size } = layoutIrSections(sections);
      dbs.push({
        id: block.name,
        name: block.name,
        number: block.number,
        ...(block.instanceOfName !== undefined ? { fbName: block.instanceOfName } : {}),
        fields,
        size,
      });
      continue;
    }
    // FB/FC/OB/PlcTagTable: không sinh IR (logic để P5.8).
  }
  return { udts, dbs, diagnostics, udtTypes };
}

/** Tùy chọn convert logic (P5.8). */
export interface SimaticLogicConvertOptions {
  onUnsupported: OnUnsupported;
  /** Resolve biến global (tag table / DB) — import.ts dựng từ tags đã sinh. */
  resolveGlobal?: (components: readonly string[]) => { ref: IrLValue; type: IrType } | undefined;
  /** Tag map cho `compileScl` (`"NAME"` → địa chỉ). */
  tags?: TagAddressMap;
}

/**
 * Convert logic của các block FB/FC/OB thành IrBlock (P5.8).
 * UDT/DB lấy từ `simaticBlocksToIr` (gồm InstanceDB hộp chuẩn); interface
 * dựng từ sections; SCL biên dịch bằng pipeline M1; LAD/FBD hạ FlgNet.
 * Block lỗi → SKIPPED (diagnostics ghi rõ), không đoán, không im lặng.
 */
export function simaticBlocksToLogic(
  blocks: readonly SimaticBlock[],
  opts: SimaticLogicConvertOptions,
): LogicResult {
  const converted = simaticBlocksToIr(blocks);
  const diagnostics: Diagnostic[] = [...converted.diagnostics];
  const resolveUdt: UdtResolver = (name) => converted.udtTypes.get(name);
  const memberType = (m: SimaticMember): IrType | undefined => memberToIrType(m, resolveUdt);
  // Resolve global từ DB đã convert (tên DB → dbField; field theo path,
  // tên chuẩn hóa theo layout) rồi mới tới resolveGlobal của caller (tags).
  const dbByName = new Map(converted.dbs.map((d) => [d.name.toLowerCase(), d]));
  const dbResolve = (components: readonly string[]): { ref: IrLValue; type: IrType } | undefined => {
    const first = components[0];
    if (first === undefined) return undefined;
    const db = dbByName.get(first.toLowerCase());
    if (db === undefined) return undefined;
    const path: string[] = [];
    let fields = db.fields;
    let type: IrType | undefined;
    for (const seg of components.slice(1)) {
      const f = fields.find((x) => x.name.toLowerCase() === seg.toLowerCase());
      if (f === undefined) return undefined;
      path.push(f.name);
      type = f.type;
      fields = typeof f.type === 'object' && f.type.kind === 'struct' ? f.type.fields : [];
    }
    if (type === undefined) {
      type = { kind: 'struct', name: db.fbName ?? db.name, fields: db.fields };
    }
    return { ref: { k: 'dbField', db: db.name, path }, type };
  };
  const resolveGlobal =
    opts.resolveGlobal !== undefined
      ? (components: readonly string[]): { ref: IrLValue; type: IrType } | undefined =>
          dbResolve(components) ?? opts.resolveGlobal?.(components)
      : dbResolve;
  const { ctx, diagnostics: ctxDiags } = createLogicContext(blocks, {
    onUnsupported: opts.onUnsupported,
    udtTypes: converted.udtTypes,
    udts: converted.udts,
    dbs: converted.dbs,
    resolveGlobal,
    ...(opts.tags !== undefined ? { tags: opts.tags } : {}),
    memberType,
  });
  diagnostics.push(...ctxDiags);
  if (ctx === undefined) {
    return {
      irBlocks: [],
      generatedScl: [],
      diagnostics,
      blocks: [],
      metrics: {
        blocksConverted: 0,
        blocksSkipped: 0,
        blocksPartial: 0,
        blocksTotal: 0,
        networksConverted: 0,
        networksTotal: 0,
        networksEmpty: 0,
        sclLines: 0,
        unsupported: [],
      },
    };
  }
  const results: LogicBlockResult[] = [];
  const irBlocks: IrBlock[] = [];
  const generatedScl: { block: string; scl: string }[] = [];
  for (const block of blocks) {
    if (block.kind !== 'FB' && block.kind !== 'FC' && block.kind !== 'OB') continue;
    const r = logicBlockToIr(block, ctx);
    results.push(r);
    diagnostics.push(...r.diagnostics);
    if (r.irBlock !== undefined) irBlocks.push(r.irBlock);
    if (r.generatedScl !== undefined) generatedScl.push({ block: block.name, scl: r.generatedScl });
  }
  const metrics = {
    blocksConverted: results.filter((r) => r.status === 'converted').length,
    blocksSkipped: results.filter((r) => r.status === 'skipped').length,
    blocksPartial: results.filter((r) => r.status === 'partial').length,
    blocksTotal: results.length,
    networksConverted: results.reduce((n, r) => n + r.networksConverted, 0),
    networksTotal: results.reduce((n, r) => n + r.networksTotal, 0),
    networksEmpty: results.reduce((n, r) => n + r.networksEmpty, 0),
    sclLines: results.reduce((n, r) => n + r.sclLines, 0),
    unsupported: [...new Set(results.flatMap((r) => r.unsupported))].sort(),
  };
  return { irBlocks, generatedScl, diagnostics, blocks: results, metrics };
}
