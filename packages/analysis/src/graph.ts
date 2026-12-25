// Reference graph thuần — @vcs/analysis (M6 §7.4, P6.1.1).
// Đầu vào: snapshot file dự án {path, text}[] (biên I/O đọc đĩa).
// Cạnh refersTo CHỈ từ cấu trúc đã parse: YAML/JSON AST (package yaml),
// expr AST (@vcs/expr), token symbol SCL có nháy. Không regex text tự do
// trên comment/chuỗi mô tả. Tham chiếu chắc chắn tới entity không tồn tại
// → REF-E001; không chắc chắn (symbol PLC lạ) → REF-W001, cạnh uncertain.

import { isMap, isScalar, isSeq, parseDocument, type Scalar } from 'yaml';
import { diag, type Diagnostic } from '@vcs/schemas';
import { parseExpr, type ExprNode } from '@vcs/expr';

export type EntityKind =
  | 'tag'
  | 'equipment'
  | 'controller'
  | 'test'
  | 'hmiScreen'
  | 'hmiWidget'
  | 'ceCell'
  | 'sequence'
  | 'gateway'
  | 'alarm'
  | 'plcSymbol'
  | 'file';

export interface EntityRef {
  kind: EntityKind;
  id: string;
}

export interface Span {
  start: number;
  end: number;
}

export interface RefEntity extends EntityRef {
  file: string;
  line: number;
  col: number;
  /** Span của id tại định nghĩa (để rename sửa đúng chỗ). */
  span: Span;
  meta: Record<string, string | boolean>;
}

export interface RefEdge {
  from: EntityRef;
  to: EntityRef;
  /** Trường/cấu trúc sinh cạnh, ví dụ 'tags[].equipment', 'expr:$EQ.role'. */
  via: string;
  file: string;
  line: number;
  col: number;
  /** Span của đúng token tham chiếu trong file (rename sửa span này). */
  span: Span;
  certainty: 'certain' | 'uncertain';
  /** false khi vị trí sửa không xác định chắc chắn (scalar block...). */
  renameable: boolean;
}

export interface ProjectFile {
  /** Đường dẫn tương đối gốc dự án, dùng '/'. */
  path: string;
  text: string;
}

/** Định nghĩa trùng bị graph bỏ qua (giữ bản đầu) — rename phải chặn. */
export interface DuplicateDefinition extends EntityRef {
  file: string;
  line: number;
  col: number;
  firstFile: string;
  firstLine: number;
}

export interface ReferenceGraph {
  entities: RefEntity[];
  edges: RefEdge[];
  diagnostics: Diagnostic[];
  duplicates: DuplicateDefinition[];
}

export function entityKey(ref: EntityRef): string {
  return `${ref.kind}:${ref.id}`;
}

interface ScalarInfo {
  value: string;
  /** Span phần nội dung (không gồm nháy); null khi scalar block. */
  inner: Span | null;
  span: Span;
}

function scalarInfo(node: unknown): ScalarInfo | null {
  if (!isScalar(node)) return null;
  const s: Scalar = node;
  if (typeof s.value !== 'string' && typeof s.value !== 'number') return null;
  const range = s.range;
  if (range === undefined || range === null) return null;
  const [start, valueEnd] = range;
  const type = s.type;
  let inner: Span | null;
  if (type === 'QUOTE_SINGLE' || type === 'QUOTE_DOUBLE') {
    inner = { start: start + 1, end: valueEnd - 1 };
  } else if (type === 'BLOCK_LITERAL' || type === 'BLOCK_FOLDED') {
    inner = null;
  } else {
    inner = { start, end: valueEnd };
  }
  return { value: String(s.value), inner, span: { start, end: valueEnd } };
}

function mapGet(node: unknown, key: string): unknown {
  if (!isMap(node)) return undefined;
  for (const pair of node.items) {
    if (isScalar(pair.key) && pair.key.value === key) return pair.value;
  }
  return undefined;
}

function mapEntries(node: unknown): Array<{ key: ScalarInfo; value: unknown }> {
  if (!isMap(node)) return [];
  const out: Array<{ key: ScalarInfo; value: unknown }> = [];
  for (const pair of node.items) {
    const k = scalarInfo(pair.key);
    if (k !== null) out.push({ key: k, value: pair.value });
  }
  return out;
}

function seqItems(node: unknown): unknown[] {
  return isSeq(node) ? [...node.items] : [];
}

class Builder {
  readonly entities = new Map<string, RefEntity>();
  readonly edges: RefEdge[] = [];
  readonly diagnostics: Diagnostic[] = [];
  readonly duplicates: DuplicateDefinition[] = [];
  readonly #lineStarts = new Map<string, number[]>();
  readonly #texts = new Map<string, string>();

  constructor(files: readonly ProjectFile[]) {
    for (const f of files) {
      this.#texts.set(f.path, f.text);
      const starts = [0];
      for (let i = 0; i < f.text.length; i += 1) {
        if (f.text[i] === '\n') starts.push(i + 1);
      }
      this.#lineStarts.set(f.path, starts);
    }
  }

  lineCol(file: string, offset: number): { line: number; col: number } {
    const starts = this.#lineStarts.get(file) ?? [0];
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi + 1) / 2);
      if ((starts[mid] ?? 0) <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, col: offset - (starts[lo] ?? 0) + 1 };
  }

  text(file: string): string {
    return this.#texts.get(file) ?? '';
  }

  addEntity(
    kind: EntityKind,
    id: string,
    file: string,
    span: Span,
    meta: Record<string, string | boolean> = {},
  ): RefEntity {
    const key = `${kind}:${id}`;
    const existing = this.entities.get(key);
    if (existing !== undefined) {
      const { line, col } = this.lineCol(file, span.start);
      this.duplicates.push({
        kind,
        id,
        file,
        line,
        col,
        firstFile: existing.file,
        firstLine: existing.line,
      });
      this.diagnostics.push(
        diag(
          'REF-W003',
          'warning',
          `Định nghĩa trùng ${kind} '${id}' (đã có ở ${existing.file}:${String(existing.line)}) — graph giữ định nghĩa đầu tiên`,
          { file, line, col },
          'Đổi tên một trong hai định nghĩa trùng, hoặc xóa bản thừa.',
        ),
      );
      return existing;
    }
    const { line, col } = this.lineCol(file, span.start);
    const entity: RefEntity = { kind, id, file, line, col, span, meta };
    this.entities.set(key, entity);
    return entity;
  }

  addEdge(
    from: EntityRef,
    to: EntityRef,
    via: string,
    file: string,
    span: Span,
    opts: { certainty?: 'certain' | 'uncertain'; renameable?: boolean } = {},
  ): void {
    if (to.id === '') return;
    const { line, col } = this.lineCol(file, span.start);
    this.edges.push({
      from: { kind: from.kind, id: from.id },
      to,
      via,
      file,
      line,
      col,
      span,
      certainty: opts.certainty ?? 'certain',
      renameable: opts.renameable ?? true,
    });
  }

  /** Cạnh từ một scalar chuỗi; scalar block → không renameable. */
  scalarEdge(from: EntityRef, toKind: EntityKind, via: string, file: string, info: ScalarInfo): void {
    const span = info.inner ?? info.span;
    this.addEdge(from, { kind: toKind, id: info.value }, via, file, span, {
      renameable: info.inner !== null,
    });
  }

  /** Cạnh từ biểu thức đã parse; offset map vào scalar khi text khớp nguyên văn. */
  exprEdges(from: EntityRef, via: string, file: string, info: ScalarInfo): void {
    const parsed = parseExpr(info.value, file);
    if (!parsed.ok) return; // lỗi cú pháp expr do validator nguồn báo, không nhân đôi ở đây
    const raw =
      info.inner !== null ? this.text(file).slice(info.inner.start, info.inner.end) : null;
    const mappable = raw !== null && raw === info.value;
    const walk = (node: ExprNode): void => {
      switch (node.kind) {
        case 'tag': {
          if (node.name === '') break;
          const start = mappable && info.inner !== null ? info.inner.start + node.pos.offset : info.span.start;
          this.addEdge(from, { kind: 'tag', id: node.name }, via, file, {
            start,
            end: start + node.name.length,
          }, { renameable: mappable });
          break;
        }
        case 'quoted': {
          // "TAG" trong expr là symbol PLC/tag có nháy.
          const start = mappable && info.inner !== null ? info.inner.start + node.pos.offset + 1 : info.span.start;
          this.addEdge(from, { kind: 'tag', id: node.value }, via, file, {
            start,
            end: start + node.value.length,
          }, { renameable: mappable });
          break;
        }
        case 'alarm': {
          // @ALM:<id>.<field>: span trỏ id sau '@ALM:' (5 ký tự).
          const start = mappable && info.inner !== null ? info.inner.start + node.pos.offset + 5 : info.span.start;
          this.addEdge(from, { kind: 'alarm', id: node.id }, via, file, {
            start,
            end: start + node.id.length,
          }, { renameable: false });
          break;
        }
        case 'role':
        case 'obs': {
          const start = mappable && info.inner !== null ? info.inner.start + node.pos.offset + 1 : info.span.start;
          this.addEdge(from, { kind: 'equipment', id: node.equip }, via, file, {
            start,
            end: start + node.equip.length,
          }, { renameable: mappable });
          break;
        }
        case 'call':
          for (const arg of node.args) walk(arg);
          break;
        case 'unary':
          walk(node.arg);
          break;
        case 'binary':
          walk(node.left);
          walk(node.right);
          break;
        default:
          break;
      }
    };
    walk(parsed.ast);
  }
}

const EXPR_KEYS = new Set(['expr', 'assert', 'never', 'guard', 'condition', 'visible', 'on', 'until', 'waitFor']);

/**
 * Quét cấu trúc đã biết trong một node YAML/JSON: trường tag/equipment/
 * controller/eq/faultTag/navigate, map `set` (khóa = tag), trường *Expr và
 * expr-key, `inputs` của widget HMI (giá trị = expr). Chỉ khóa cấu trúc,
 * không đoán từ text tự do.
 */
function scanNode(
  b: Builder,
  node: unknown,
  from: EntityRef,
  file: string,
  viaPrefix: string,
  depth = 0,
): void {
  if (depth > 24) return;
  if (isSeq(node)) {
    for (const item of node.items) scanNode(b, item, from, file, viaPrefix, depth + 1);
    return;
  }
  if (!isMap(node)) return;
  for (const { key, value } of mapEntries(node)) {
    const k = key.value;
    const info = scalarInfo(value);
    if (info !== null && info.value !== '') {
      if (k === 'tag' || k === 'faultTag') {
        b.scalarEdge(from, 'tag', `${viaPrefix}.${k}`, file, info);
        continue;
      }
      if (k === 'equipment' || k === 'equipmentId' || k === 'eq') {
        b.scalarEdge(from, 'equipment', `${viaPrefix}.${k}`, file, info);
        continue;
      }
      if (k === 'controller') {
        b.scalarEdge(from, 'controller', `${viaPrefix}.controller`, file, info);
        continue;
      }
      if (k === 'navigate' || k === 'startScreen' || k === 'screen') {
        b.scalarEdge(from, 'hmiScreen', `${viaPrefix}.${k}`, file, info);
        continue;
      }
      if (k.endsWith('Expr') || EXPR_KEYS.has(k)) {
        b.exprEdges(from, `${viaPrefix}.${k}`, file, info);
        continue;
      }
    }
    if (k === 'set' && isMap(value)) {
      for (const entry of mapEntries(value)) {
        b.scalarEdge(from, 'tag', `${viaPrefix}.set`, file, entry.key);
      }
      continue;
    }
    if (k === 'inputs' && isMap(value)) {
      for (const entry of mapEntries(value)) {
        const v = scalarInfo(entry.value);
        if (v === null) continue;
        // OQ-695: inputs.mode của định nghĩa equivalence
        // (verify/equivalence/*.yaml) là enum openLoop/closedLoop
        // (dạng tắt openLoopReplay), không phải expr/tên tag — miễn
        // đúng trường enum này; entry inputs khác vẫn quét expr như
        // widget HMI nên tag treo thật vẫn REF-E001.
        if (
          viaPrefix === 'file' &&
          entry.key.value === 'mode' &&
          /^verify\/equivalence\/[^/]+\.ya?ml$/.test(file) &&
          (v.value === 'openLoop' || v.value === 'closedLoop' || v.value === 'openLoopReplay')
        ) {
          continue;
        }
        b.exprEdges(from, `${viaPrefix}.inputs.${entry.key.value}`, file, v);
      }
      continue;
    }
    scanNode(b, value, from, file, `${viaPrefix}.${k}`, depth + 1);
  }
}

function parseYamlRoot(b: Builder, file: ProjectFile): unknown {
  const doc = parseDocument(file.text, { strict: true, uniqueKeys: true });
  if (doc.errors.length > 0) {
    const err = doc.errors[0];
    const pos = err?.pos[0] ?? 0;
    const { line, col } = b.lineCol(file.path, pos);
    b.diagnostics.push(
      diag(
        'REF-W003',
        'warning',
        `Không parse được ${file.path} để dựng reference graph: ${err?.message ?? 'lỗi YAML'}`,
        { file: file.path, line, col },
        'Sửa cú pháp YAML/JSON của file; graph bỏ qua file này tới khi parse được.',
      ),
    );
    return undefined;
  }
  return doc.contents;
}

function extractProject(b: Builder, file: ProjectFile, root: unknown): void {
  const from: EntityRef = { kind: 'file', id: file.path };
  for (const item of seqItems(mapGet(root, 'controllers'))) {
    const id = scalarInfo(mapGet(item, 'id'));
    if (id === null) continue;
    const mode = scalarInfo(mapGet(item, 'mode'));
    b.addEntity('controller', id.value, file.path, id.inner ?? id.span, {
      ...(mode !== null ? { mode: mode.value } : {}),
    });
    b.scalarEdge(from, 'controller', 'controllers[].id', file.path, id);
  }
}

function extractTags(b: Builder, file: ProjectFile, root: unknown): void {
  const list = isSeq(root) ? seqItems(root) : seqItems(mapGet(root, 'tags'));
  for (const item of list) {
    const name = scalarInfo(mapGet(item, 'name'));
    if (name === null) continue;
    const meta: Record<string, string | boolean> = {};
    for (const field of ['type', 'area', 'address', 'provenance', 'equipment', 'role', 'controller']) {
      const v = scalarInfo(mapGet(item, field));
      if (v !== null) meta[field] = v.value;
    }
    const origin = mapGet(item, 'origin');
    if (origin !== undefined) {
      const of = scalarInfo(mapGet(origin, 'file'));
      if (of !== null) meta['originFile'] = of.value;
    }
    const entity = b.addEntity('tag', name.value, file.path, name.inner ?? name.span, meta);
    const equipment = scalarInfo(mapGet(item, 'equipment'));
    if (equipment !== null) b.scalarEdge(entity, 'equipment', 'tags[].equipment', file.path, equipment);
    const controller = scalarInfo(mapGet(item, 'controller'));
    if (controller !== null) b.scalarEdge(entity, 'controller', 'tags[].controller', file.path, controller);
  }
}

function extractEquipment(b: Builder, file: ProjectFile, root: unknown): void {
  const list = isSeq(root) ? seqItems(root) : seqItems(mapGet(root, 'equipment'));
  for (const item of list) {
    const id = scalarInfo(mapGet(item, 'id'));
    if (id === null) continue;
    const model = scalarInfo(mapGet(item, 'model'));
    const entity = b.addEntity('equipment', id.value, file.path, id.inner ?? id.span, {
      ...(model !== null ? { model: model.value } : {}),
    });
    const controller = scalarInfo(mapGet(item, 'controller'));
    if (controller !== null) b.scalarEdge(entity, 'controller', 'equipment[].controller', file.path, controller);
    for (const entry of mapEntries(mapGet(item, 'signals'))) {
      const tag = scalarInfo(entry.value);
      if (tag !== null) b.scalarEdge(entity, 'tag', `equipment[].signals.${entry.key.value}`, file.path, tag);
    }
    // source/sources: liên kết nguồn từ equipment khác (cấu trúc plant).
    for (const field of ['source', 'sources']) {
      const node = mapGet(item, field);
      if (node === undefined) continue;
      scanNode(b, node, entity, file.path, `equipment[].${field}`);
    }
  }
}

/** plant/topology.yaml (P6.1.4): node.equipment + cạnh from/to là tham
 *  chiếu equipment, viaTag là tham chiếu tag — rename equipment/tag quét
 *  cập nhật topology cùng giao dịch, node mồ côi lộ REF-E001 ở graph
 *  (TOP-E001 ở validate topology). */
function extractTopology(b: Builder, file: ProjectFile, root: unknown): void {
  const from: EntityRef = { kind: 'file', id: file.path };
  for (const item of seqItems(mapGet(root, 'nodes'))) {
    const equipment = scalarInfo(mapGet(item, 'equipment'));
    if (equipment !== null) {
      b.scalarEdge(from, 'equipment', 'topology.nodes[].equipment', file.path, equipment);
    }
  }
  for (const item of seqItems(mapGet(root, 'edges'))) {
    for (const field of ['from', 'to']) {
      const end = scalarInfo(mapGet(item, field));
      if (end !== null) {
        b.scalarEdge(from, 'equipment', `topology.edges[].${field}`, file.path, end);
      }
    }
    const viaTag = scalarInfo(mapGet(item, 'viaTag'));
    if (viaTag !== null) {
      b.scalarEdge(from, 'tag', 'topology.edges[].viaTag', file.path, viaTag);
    }
  }
}

/** tests/design-review.yaml (P6.1.5): acceptance subject là tham chiếu
 * equipment/tag/ceCell — rename quét cập nhật cùng giao dịch, khóa
 * finding suy từ subject nên acceptance đi theo tên mới. */
function extractDesignReview(b: Builder, file: ProjectFile, root: unknown): void {
  const from: EntityRef = { kind: 'file', id: file.path };
  for (const item of seqItems(mapGet(root, 'acceptances'))) {
    for (const field of ['equipment', 'relatedEquipment']) {
      const eq = scalarInfo(mapGet(item, field));
      if (eq !== null) {
        b.scalarEdge(from, 'equipment', `designReview.acceptances[].${field}`, file.path, eq);
      }
    }
    for (const member of seqItems(mapGet(item, 'members'))) {
      const eq = scalarInfo(member);
      if (eq !== null) {
        b.scalarEdge(from, 'equipment', 'designReview.acceptances[].members', file.path, eq);
      }
    }
    const tag = scalarInfo(mapGet(item, 'tag'));
    if (tag !== null) b.scalarEdge(from, 'tag', 'designReview.acceptances[].tag', file.path, tag);
    for (const field of ['cause', 'effect']) {
      const cell = scalarInfo(mapGet(item, field));
      if (cell !== null) {
        b.scalarEdge(from, 'ceCell', `designReview.acceptances[].${field}`, file.path, cell);
      }
    }
  }
}

/** run/layouts.yaml (P6.2.3 Q3): watch item tag/equipment/expr, tín hiệu
 * scope tag, trigger tag/expr là tham chiếu — rename tag/equipment quét
 * cập nhật bố cục cùng giao dịch, mục treo lộ REF-E001. Khóa cấu trúc
 * đúng tập scanNode đã biết nên không đoán text tự do. */
function extractRunLayouts(b: Builder, file: ProjectFile, root: unknown): void {
  scanNode(b, root, { kind: 'file', id: file.path }, file.path, 'runLayouts');
}

function extractBindings(b: Builder, file: ProjectFile, root: unknown): void {
  const from: EntityRef = { kind: 'file', id: file.path };
  const global = mapGet(root, 'global');
  if (global !== undefined) {
    scanNode(b, mapGet(global, 'setup'), from, file.path, 'bindings.global.setup');
    for (const item of seqItems(mapGet(global, 'startOrder'))) {
      const eq = scalarInfo(item);
      if (eq !== null) b.scalarEdge(from, 'equipment', 'bindings.global.startOrder', file.path, eq);
    }
  }
  for (const entry of mapEntries(mapGet(root, 'equipment'))) {
    const eqRef: EntityRef = { kind: 'equipment', id: entry.key.value };
    b.scalarEdge(from, 'equipment', 'bindings.equipment', file.path, entry.key);
    scanNode(b, entry.value, eqRef, file.path, 'bindings.equipment[]');
  }
  // groups.<sequenceId> (P6.3.2): khóa là tham chiếu sequence, thân quét
  // tag lệnh/E-stop/block/restore (set/pulse) + biểu thức nhóm (*Expr)
  // để rename tag/equipment cập nhật bindings nhóm cùng giao dịch.
  for (const entry of mapEntries(mapGet(root, 'groups'))) {
    const seqRef: EntityRef = { kind: 'sequence', id: entry.key.value };
    b.scalarEdge(from, 'sequence', 'bindings.groups', file.path, entry.key);
    scanNode(b, entry.value, seqRef, file.path, 'bindings.groups[]');
  }
}

/** sequences/*.yaml (P6.3.2): id là entity sequence; group/materialPath/
 * trip.explicit/start/stop eq là tham chiếu equipment, waitFor/permissive
 * expr là tham chiếu tag/equipment — rename equipment/tag quét sequence. */
function extractSequence(b: Builder, file: ProjectFile, root: unknown): void {
  const id = scalarInfo(mapGet(root, 'id'));
  const from: EntityRef =
    id !== null
      ? b.addEntity('sequence', id.value, file.path, id.inner ?? id.span)
      : { kind: 'file', id: file.path };
  for (const field of ['group', 'materialPath']) {
    for (const item of seqItems(mapGet(root, field))) {
      const eq = scalarInfo(item);
      if (eq !== null) b.scalarEdge(from, 'equipment', `sequence.${field}`, file.path, eq);
    }
  }
  for (const item of seqItems(mapGet(mapGet(root, 'trip'), 'explicit'))) {
    const eq = scalarInfo(item);
    if (eq !== null) b.scalarEdge(from, 'equipment', 'sequence.trip.explicit', file.path, eq);
  }
  for (const section of ['start', 'stop', 'permissives']) {
    scanNode(b, mapGet(root, section), from, file.path, `sequence.${section}`);
  }
}

function extractTests(b: Builder, file: ProjectFile, root: unknown): void {
  const generated = file.path.includes('/generated/') || file.path.startsWith('tests/generated/');
  for (const item of seqItems(mapGet(root, 'tests'))) {
    const id = scalarInfo(mapGet(item, 'id'));
    if (id === null) continue;
    const title = scalarInfo(mapGet(item, 'title'));
    const entity = b.addEntity('test', id.value, file.path, id.inner ?? id.span, {
      generated,
      ...(title !== null ? { title: title.value } : {}),
    });
    scanNode(b, item, entity, file.path, 'tests[]');
  }
}

function extractCe(b: Builder, file: ProjectFile, root: unknown): void {
  for (const section of ['causes', 'effects']) {
    for (const item of seqItems(mapGet(root, section))) {
      const id = scalarInfo(mapGet(item, 'id'));
      if (id === null) continue;
      const entity = b.addEntity('ceCell', id.value, file.path, id.inner ?? id.span, { section });
      scanNode(b, item, entity, file.path, `ce.${section}[]`);
    }
  }
}

function extractHmiConfig(b: Builder, file: ProjectFile, root: unknown): void {
  const from: EntityRef = { kind: 'file', id: file.path };
  const start = scalarInfo(mapGet(root, 'startScreen'));
  if (start !== null) b.scalarEdge(from, 'hmiScreen', 'hmi.startScreen', file.path, start);
}

function extractScreen(b: Builder, file: ProjectFile, root: unknown): void {
  const id = scalarInfo(mapGet(root, 'id'));
  if (id === null) return;
  const title = scalarInfo(mapGet(root, 'title'));
  const screen = b.addEntity('hmiScreen', id.value, file.path, id.inner ?? id.span, {
    ...(title !== null ? { title: title.value } : {}),
  });
  for (const widget of seqItems(mapGet(root, 'widgets'))) {
    const wid = scalarInfo(mapGet(widget, 'id'));
    const type = scalarInfo(mapGet(widget, 'type'));
    const from: EntityRef =
      wid !== null
        ? b.addEntity('hmiWidget', `${id.value}/${wid.value}`, file.path, wid.inner ?? wid.span, {
            screen: id.value,
            ...(type !== null ? { type: type.value } : {}),
          })
        : screen;
    if (wid !== null) {
      b.addEdge(screen, from, 'hmiScreen.widgets[]', file.path, wid.inner ?? wid.span);
    }
    scanNode(b, widget, from, file.path, 'hmiScreen.widgets[]');
  }
}

function extractComms(b: Builder, file: ProjectFile, root: unknown): void {
  for (const section of ['modbusServers', 'opcuaServers', 's7Servers', 'gateways']) {
    for (const item of seqItems(mapGet(root, section))) {
      const id = scalarInfo(mapGet(item, 'id'));
      if (id === null) continue;
      const entity = b.addEntity('gateway', id.value, file.path, id.inner ?? id.span, { section });
      scanNode(b, item, entity, file.path, `comms.${section}[]`);
    }
  }
}

const SCL_BLOCK_RE = /^\s*(FUNCTION_BLOCK|DATA_BLOCK|ORGANIZATION_BLOCK|FUNCTION)\s+"([^"]+)"/gm;
const SCL_QUOTED_RE = /"([^"\n]+)"/g;

/**
 * Che comment/chuỗi SCL bằng khoảng trắng (giữ offset + xuống dòng) để
 * regex symbol chỉ thấy code thật: comment dòng `//`, comment khối
 * `(* *)` lồng nhau (OQ-465, đo TIA V21 — khớp lexer vendor-siemens),
 * chuỗi nháy đơn `'...'`. Symbol nháy kép `"..."` là code, giữ nguyên;
 * bên trong nó `//`/`(*`/`'` không mở comment/chuỗi. Comment/chuỗi
 * không đóng: che tới hết dòng (chuỗi) hoặc hết file (comment khối) —
 * lỗi cú pháp do lexer SCL báo, graph không bịa tham chiếu từ đó.
 */
function maskSclNonCode(text: string): string {
  const out = text.split('');
  const blank = (from: number, to: number): void => {
    for (let i = from; i < to; i += 1) {
      if (out[i] !== '\n') out[i] = ' ';
    }
  };
  let i = 0;
  while (i < text.length) {
    const two = text.slice(i, i + 2);
    if (two === '//') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      blank(i, stop);
      i = stop;
    } else if (two === '(*') {
      let depth = 0;
      let j = i;
      while (j < text.length) {
        if (text.startsWith('(*', j)) {
          depth += 1;
          j += 2;
        } else if (text.startsWith('*)', j)) {
          depth -= 1;
          j += 2;
          if (depth === 0) break;
        } else {
          j += 1;
        }
      }
      blank(i, j);
      i = j;
    } else if (text[i] === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== "'" && text[j] !== '\n') j += 1;
      const stop = j < text.length && text[j] === "'" ? j + 1 : j;
      blank(i, stop);
      i = stop;
    } else if (text[i] === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"' && text[j] !== '\n') j += 1;
      i = j < text.length && text[j] === '"' ? j + 1 : j;
    } else {
      i += 1;
    }
  }
  return out.join('');
}

function extractScl(b: Builder, file: ProjectFile, knownTags: ReadonlySet<string>): void {
  const from: EntityRef = { kind: 'file', id: file.path };
  const code = maskSclNonCode(file.text);
  const defs = new Set<string>();
  for (const m of code.matchAll(SCL_BLOCK_RE)) {
    const name = m[2] ?? '';
    const start = m.index + m[0].indexOf(`"${name}"`) + 1;
    if (!b.entities.has(`plcSymbol:${name}`)) {
      b.addEntity('plcSymbol', name, file.path, { start, end: start + name.length }, {
        block: m[1] ?? '',
      });
    }
    defs.add(name);
  }
  // Token symbol có nháy trong code thật (comment/chuỗi đã che).
  const lines = code.split('\n');
  let offset = 0;
  for (const lineText of lines) {
    for (const m of lineText.matchAll(SCL_QUOTED_RE)) {
      const name = m[1] ?? '';
      const start = offset + m.index + 1;
      const span = { start, end: start + name.length };
      if (defs.has(name) && lineText.trimStart().match(/^(FUNCTION_BLOCK|DATA_BLOCK|ORGANIZATION_BLOCK|FUNCTION)\b/) !== null) {
        continue; // chính dòng định nghĩa block
      }
      if (knownTags.has(name)) {
        b.addEdge(from, { kind: 'tag', id: name }, 'plc.symbol', file.path, span);
      } else if (b.entities.has(`plcSymbol:${name}`)) {
        b.addEdge(from, { kind: 'plcSymbol', id: name }, 'plc.symbol', file.path, span, {
          renameable: false,
        });
      } else {
        const { line, col } = b.lineCol(file.path, start);
        b.addEdge(from, { kind: 'plcSymbol', id: name }, 'plc.symbol', file.path, span, {
          certainty: 'uncertain',
          renameable: false,
        });
        b.diagnostics.push(
          diag(
            'REF-W001',
            'warning',
            `Symbol PLC "${name}" ở ${file.path} không khớp tag/block đã biết — không chắc chắn là tham chiếu tag`,
            { file: file.path, line, col },
            'Kiểm tra symbol trong TIA/PLCSIM; nếu là tag thì khai báo trong tags/, nếu là DB/FB thì định nghĩa block trong plc/.',
          ),
        );
      }
    }
    offset += lineText.length + 1;
  }
}

function extractAlarms(b: Builder, file: ProjectFile, root: unknown): void {
  for (const item of seqItems(mapGet(root, 'alarms'))) {
    const id = scalarInfo(mapGet(item, 'id'));
    if (id === null) continue;
    const cls = scalarInfo(mapGet(item, 'class'));
    const entity = b.addEntity('alarm', id.value, file.path, id.inner ?? id.span, {
      ...(cls !== null ? { class: cls.value } : {}),
    });
    for (const field of ['source', 'suppressWhen']) {
      const expr = scalarInfo(mapGet(item, field));
      if (expr !== null) b.exprEdges(entity, `alarms[].${field}`, file.path, expr);
    }
    const equipment = scalarInfo(mapGet(item, 'equipment'));
    if (equipment !== null) b.scalarEdge(entity, 'equipment', 'alarms[].equipment', file.path, equipment);
    const ackTag = scalarInfo(mapGet(item, 'ackWriteTag'));
    if (ackTag !== null) b.scalarEdge(entity, 'tag', 'alarms[].ackWriteTag', file.path, ackTag);
  }
}

function classify(path: string): string {
  if (path === 'vcs.project.yaml' || path === 'vcs.project.yml') return 'project';
  if (/^tags\/[^/]+\.ya?ml$/.test(path) || path === 'tags.yaml') return 'tags';
  if (path === 'plant/equipment.yaml' || path === 'plant/equipment.yml') return 'equipment';
  if (path === 'plant/topology.yaml' || path === 'plant/topology.yml') return 'topology';
  if (/^tests\/bindings(\.expected)?\.ya?ml$/.test(path)) return 'bindings';
  if (/^sequences\/[^/]+\.ya?ml$/.test(path)) return 'sequence';
  if (path === 'tests/design-review.yaml' || path === 'tests/design-review.yml') return 'designReview';
  if (path === 'run/layouts.yaml' || path === 'run/layouts.yml') return 'runLayouts';
  if (/^tests\/.*ce-matrix.*\.ya?ml$/.test(path)) return 'ce';
  if (/^tests\/.*\.test\.ya?ml$/.test(path)) return 'tests';
  if (path === 'hmi/hmi.yaml' || path === 'hmi/hmi.yml') return 'hmiConfig';
  if (/^hmi\/screens\/[^/]+\.json$/.test(path)) return 'screen';
  if (/^comms\/[^/]+\.ya?ml$/.test(path) || path === 'comms.yaml') return 'comms';
  if (path === 'alarms/alarms.yaml' || path === 'alarms/alarms.yml') return 'alarms';
  // Hồ sơ import (HOTFIX 2026-12-24): giá trị tag/condition/equipment/
  // controller trong ce-profile (causeColumns/effectHeaderRows) và
  // import-profile (mapping) là tên header cột hoặc số hàng/cột Excel,
  // không phải tham chiếu — không quét generic hai vùng đó (file entity
  // vẫn tạo ở vòng đầu; YAML hỏng vẫn REF-W003). Riêng
  // import-profile.defaults là giá trị thật áp khi import — quét đúng
  // subtree đó ở switch dưới.
  if (/^io\/ce-profile\.ya?ml$/.test(path)) return 'ceProfile';
  if (/^io\/import-profile\.ya?ml$/.test(path)) return 'importProfile';
  // OQ-694: profile sổ nguồn (sources/profiles/<id>.yaml) cùng lớp hồ
  // sơ import — mapping/headers là tên cột, defaults là giá trị thật
  // (quét đúng subtree defaults ở switch dưới, rename cập nhật defaults).
  if (/^sources\/profiles\/[^/]+\.ya?ml$/.test(path)) return 'importProfile';
  if (/^plc\/.*\.scl$/i.test(path)) return 'scl';
  if (/\.(ya?ml|json)$/.test(path)) return 'generic';
  return 'ignore';
}

/** Dựng reference graph từ snapshot file dự án (thuần, tất định). */
export function buildReferenceGraph(files: readonly ProjectFile[]): ReferenceGraph {
  const b = new Builder(files);
  const sorted = [...files].sort((a, c) => (a.path < c.path ? -1 : a.path > c.path ? 1 : 0));
  for (const file of sorted) {
    b.addEntity('file', file.path, file.path, { start: 0, end: 0 });
  }
  // Pass 1: định nghĩa (project/tags/equipment/screen/test/ce/gateway) để
  // pass SCL biết tag/block đã biết; cạnh sinh cùng lúc, dangling xét sau.
  const sclFiles: ProjectFile[] = [];
  for (const file of sorted) {
    const kind = classify(file.path);
    if (kind === 'ignore') continue;
    if (kind === 'scl') {
      sclFiles.push(file);
      continue;
    }
    const root = parseYamlRoot(b, file);
    if (root === undefined || root === null) continue;
    switch (kind) {
      case 'project':
        extractProject(b, file, root);
        break;
      case 'tags':
        extractTags(b, file, root);
        break;
      case 'equipment':
        extractEquipment(b, file, root);
        break;
      case 'topology':
        extractTopology(b, file, root);
        break;
      case 'bindings':
        extractBindings(b, file, root);
        break;
      case 'tests':
        extractTests(b, file, root);
        break;
      case 'ce':
        extractCe(b, file, root);
        break;
      case 'designReview':
        extractDesignReview(b, file, root);
        break;
      case 'sequence':
        extractSequence(b, file, root);
        break;
      case 'runLayouts':
        extractRunLayouts(b, file, root);
        break;
      case 'hmiConfig':
        extractHmiConfig(b, file, root);
        break;
      case 'screen':
        extractScreen(b, file, root);
        break;
      case 'comms':
        extractComms(b, file, root);
        break;
      case 'alarms':
        extractAlarms(b, file, root);
        break;
      case 'ceProfile':
        // Chỉ file entity (where-used cấp file); nội dung là header
        // cột/hàng Excel — rename tag/equipment không được sửa vào đây.
        break;
      case 'importProfile':
        // mapping/transforms/headers là tên cột — không quét; defaults
        // là giá trị thật (equipment/controller mặc định khi import)
        // nên treo phải REF-E001 và rename phải cập nhật.
        scanNode(
          b,
          mapGet(root, 'defaults'),
          { kind: 'file', id: file.path },
          file.path,
          'file.defaults',
        );
        break;
      default:
        // File YAML/JSON khác (scenarios/, alarms/, twin/...):
        // chỉ quét khóa cấu trúc đã biết, không đoán schema mới (Q2 P6.1.1).
        scanNode(b, root, { kind: 'file', id: file.path }, file.path, 'file');
        break;
    }
  }
  const knownTags = new Set(
    [...b.entities.values()].filter((e) => e.kind === 'tag').map((e) => e.id),
  );
  // Block PLC định nghĩa trước, rồi mới xét symbol dùng (2 lượt trong extractScl
  // cần entity block của mọi file: chạy defs trước bằng cách gọi theo thứ tự
  // file — symbol tới block ở file sau sẽ uncertain; khắc phục: pre-pass defs).
  for (const file of sclFiles) {
    for (const m of maskSclNonCode(file.text).matchAll(SCL_BLOCK_RE)) {
      const name = m[2] ?? '';
      const start = m.index + m[0].indexOf(`"${name}"`) + 1;
      if (!b.entities.has(`plcSymbol:${name}`)) {
        b.addEntity('plcSymbol', name, file.path, { start, end: start + name.length }, {
          block: m[1] ?? '',
        });
      }
    }
  }
  for (const file of sclFiles) extractScl(b, file, knownTags);

  // Tham chiếu treo: cạnh certain tới entity không tồn tại → REF-E001.
  for (const edge of b.edges) {
    if (edge.certainty !== 'certain') continue;
    if (b.entities.has(entityKey(edge.to))) continue;
    b.diagnostics.push(
      diag(
        'REF-E001',
        'error',
        `Tham chiếu treo: ${edge.from.kind} '${edge.from.id}' → ${edge.to.kind} '${edge.to.id}' (${edge.via}) không tồn tại`,
        { file: edge.file, line: edge.line, col: edge.col },
        `Khai báo ${edge.to.kind} '${edge.to.id}' hoặc sửa tham chiếu ở ${edge.file}:${String(edge.line)}.`,
      ),
    );
  }

  const entities = [...b.entities.values()].sort((a, c) =>
    a.kind === c.kind ? (a.id < c.id ? -1 : 1) : a.kind < c.kind ? -1 : 1,
  );
  const diagnostics = [...b.diagnostics].sort((a, c) =>
    (a.file ?? '') === (c.file ?? '')
      ? (a.line ?? 0) - (c.line ?? 0) || (a.code < c.code ? -1 : 1)
      : (a.file ?? '') < (c.file ?? '')
        ? -1
        : 1,
  );
  return { entities, edges: b.edges, diagnostics, duplicates: b.duplicates };
}

export interface ImpactResult {
  entity: RefEntity | undefined;
  /** Cạnh tới entity (dùng ở đâu). */
  usedBy: RefEdge[];
  /** Cạnh từ entity (nó dùng gì). */
  uses: RefEdge[];
  affectedFiles: string[];
  diagnostics: Diagnostic[];
}

/** Impact/where-used của một entity trong graph. */
export function impactOf(graph: ReferenceGraph, kind: EntityKind, id: string): ImpactResult {
  const entity = graph.entities.find((e) => e.kind === kind && e.id === id);
  const usedBy = graph.edges.filter((e) => e.to.kind === kind && e.to.id === id);
  const uses = graph.edges.filter((e) => e.from.kind === kind && e.from.id === id);
  const affected = new Set<string>();
  if (entity !== undefined) affected.add(entity.file);
  for (const e of usedBy) affected.add(e.file);
  const diagnostics =
    entity === undefined
      ? [
          diag(
            'REF-E004',
            'error',
            `Không tìm thấy ${kind} '${id}' trong reference graph`,
            undefined,
            'Kiểm tra lại kind/id; xem danh sách entity ở GET /api/v1/data/refs.',
          ),
        ]
      : graph.diagnostics.filter(
          (d) =>
            d.code === 'REF-E001' &&
            usedBy.some((e) => e.file === d.file && e.line === d.line),
        );
  return { entity, usedBy, uses, affectedFiles: [...affected].sort(), diagnostics };
}
