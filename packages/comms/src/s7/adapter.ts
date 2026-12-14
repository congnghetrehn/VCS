// S7 adapter (external:s7) — @vcs/comms (M5 §7.3, §7.5, P5.5).
// Đọc Q từ CPU (gom khoảng byte liên tục, gapMax), ghi I khi đổi (từng tag —
// chưa gộp khối ghi, tier B), introspection M/DB qua IntrospectionCache
// (watch set đọc theo lô, ghi xếp hàng; force/unforce không hỗ trợ —
// dùng bảng force của TIA, như PlcsimAdapter).
// S7-E010: tag `sym:` phát một lần/tag lúc dựng. S7-E011: CPU từ chối
// (0x81 0x04) phát một lần/mỗi lần nối (flag reset khi nối thành công).
// S7-W020: ghi I trên CPU thật phát một lần/mỗi lần nối thành công.
// KHÔNG dùng mã VER-* (OQ-424/D-013, P5.1b).

import { z } from 'zod';
import { S7_CATALOG, diag, type DataType, type Diagnostic, type TagDef, type TagValue } from '@vcs/schemas';
import type {
  ControllerDiagnostics,
  ControllerIntrospection,
} from '@vcs/kernel';
import { ExternalAdapterBase, type ExternalAdapterOptions } from '../external/adapter.js';
import { IntrospectionCache } from '../external/introspection-cache.js';
import {
  decodeS7Value,
  encodeS7Value,
  parseS7Address,
  s7ReadItemBits,
  s7ReadItemBytes,
  s7TypeSizeBytes,
  type S7Area,
  type S7ReadItemResult,
  type S7VarItem,
  type S7WriteItem,
} from './codec.js';
import { S7CodecError } from './errors.js';
import type { S7ClientEvent } from './client.js';

/** Cấu hình adapter trong `ControllerDef.config` (endpoint lấy từ `def.endpoint`). */
export const s7AdapterConfigSchema = z.object({
  rack: z.number().int().min(0).max(7).default(0),
  slot: z.number().int().min(0).max(31).default(1),
  pollMs: z.number().int().min(1).default(50),
  writeMs: z.number().int().min(1).default(20),
  timeoutMs: z.number().int().min(1).default(1000),
  retries: z.number().int().min(0).default(2),
  /** PDU tối đa xin đàm phán (mặc định 960 — lấy min với CPU, B5). */
  pduSize: z.number().int().min(240).max(960).default(960),
  onDisconnect: z.enum(['hold', 'zero']).default('hold'),
  /** Loại CPU: 'plcsim' (ghi I vào image được) | 'real' (ghi I → S7-W020). */
  cpuKind: z.enum(['plcsim', 'real']).default('real'),
  /** Ghi I đi đâu: 'image' (mặc định) | 'db:<n>' (chuyển sang DB theo mapping file). */
  writeInputsTo: z.union([z.literal('image'), z.string().regex(/^db:\d+$/)]).default('image'),
  /** Đường dẫn file mapping (YAML `{map: [{tag, area, db, byte, bit}]}`), tương đối projectDir. */
  mapping: z.string().min(1).optional(),
  /** Khoảng trống tối đa (byte) khi gom khoảng đọc (mặc định 4, như Modbus). */
  gapMax: z.number().int().min(0).default(4),
  watchMax: z.number().int().min(1).max(10000).default(2000),
});

export type S7AdapterConfig = z.output<typeof s7AdapterConfigSchema>;

/** Một mục trong file mapping YAML (ghi đè địa chỉ của tag). */
export interface S7MappingOverride {
  area: S7Area;
  db: number;
  byte: number;
  bit: number;
}

/** Giao diện client S7 mà adapter cần — S7TcpClient thỏa mãn theo cấu trúc; test tiêm stub. */
export interface S7AdapterClient {
  readonly connected: boolean;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  setOnEvent(cb: ((e: S7ClientEvent) => void) | undefined): void;
  readVar(items: readonly S7VarItem[]): Promise<S7ReadItemResult[]>;
  writeVar(items: readonly S7WriteItem[]): Promise<number[]>;
}

function s7Diag(code: 'S7-E010' | 'S7-E011' | 'S7-W020', message: string): Diagnostic {
  const info = S7_CATALOG.get(code);
  return diag(code, info?.severity ?? 'error', message, undefined, info?.hint);
}

export interface S7AdapterEntry {
  tag: string;
  area: S7Area;
  db: number;
  byte: number;
  bit: number;
  sizeBytes: number;
  type: DataType;
}

/** Khoảng byte đọc đã gom (cùng area+db, các entry trong khoảng). */
export interface S7ReadRange {
  area: S7Area;
  db: number;
  start: number;
  end: number;
  entries: S7AdapterEntry[];
}

/**
 * Gom entry đọc thành khoảng byte liên tục: cùng area+db, sắp theo byte,
 * gộp khi khoảng trống ≤ gapMax. Thuần, tất định — test trực tiếp.
 * Bool chiếm 1 byte chứa (sizeBytes 1); tag nhiều byte chiếm đủ size.
 */
export function groupS7ReadRanges(
  entries: readonly S7AdapterEntry[],
  gapMax: number,
): S7ReadRange[] {
  if (entries.length === 0) return [];
  const sorted = [...entries].sort(
    (a, b) =>
      a.area.localeCompare(b.area) ||
      a.db - b.db ||
      a.byte - b.byte ||
      a.bit - b.bit,
  );
  const ranges: S7ReadRange[] = [];
  let cur: S7ReadRange = {
    area: sorted[0]?.area as S7Area,
    db: sorted[0]?.db as number,
    start: sorted[0]?.byte as number,
    end: (sorted[0]?.byte as number) + (sorted[0]?.sizeBytes as number),
    entries: [sorted[0] as S7AdapterEntry],
  };
  for (const e of sorted.slice(1)) {
    if (e.area === cur.area && e.db === cur.db && e.byte - cur.end <= gapMax) {
      cur.end = Math.max(cur.end, e.byte + e.sizeBytes);
      cur.entries.push(e);
    } else {
      ranges.push(cur);
      cur = { area: e.area, db: e.db, start: e.byte, end: e.byte + e.sizeBytes, entries: [e] };
    }
  }
  ranges.push(cur);
  return ranges;
}

/** Giải mã giá trị một entry từ byte của khoảng đọc (đã gom). */
export function decodeS7RangeEntry(
  entry: S7AdapterEntry,
  rangeStart: number,
  data: Uint8Array,
): TagValue {
  if (entry.type === 'Bool') {
    const b = data[entry.byte - rangeStart];
    if (b === undefined) throw new S7CodecError('FRAME', `khoảng đọc thiếu byte của tag '${entry.tag}'`);
    return (b & (1 << entry.bit)) !== 0;
  }
  const off = entry.byte - rangeStart;
  const slice = data.slice(off, off + entry.sizeBytes);
  if (slice.length !== entry.sizeBytes) {
    throw new S7CodecError('FRAME', `khoảng đọc thiếu byte của tag '${entry.tag}'`);
  }
  return decodeS7Value(entry.type, slice);
}

export interface S7AdapterOptions extends ExternalAdapterOptions {
  client: S7AdapterClient;
  /** Tag của controller này (từ catalog) — để build entry + phân loại I/Q/M/DB. */
  tags: readonly TagDef[];
  config: S7AdapterConfig;
  /** Ghi đè địa chỉ từ file mapping (key theo tên tag). */
  mappingOverrides?: ReadonlyMap<string, S7MappingOverride>;
  /** Tag `sym:` của controller này — adapter phát S7-E010 mỗi tag. */
  unsupportedTags?: readonly string[];
}

export class S7Adapter extends ExternalAdapterBase implements ControllerIntrospection {
  readonly #client: S7AdapterClient;
  readonly #config: S7AdapterConfig;
  readonly #cache: IntrospectionCache;
  readonly #entryByTag = new Map<string, S7AdapterEntry>();
  readonly #mTags: TagDef[] = [];
  readonly #tagTypes = new Map<string, DataType>();
  readonly #readRanges: S7ReadRange[] = [];
  /** Tag đã báo COM-W011 do mã hóa ghi lỗi (báo một lần). */
  readonly #encodeWarned = new Set<string>();
  /** S7-E011 đã phát trong lần nối hiện tại (reset khi nối thành công). */
  #e011Emitted = false;

  constructor(id: string, opts: S7AdapterOptions) {
    const { client, tags, config, mappingOverrides, unsupportedTags, ...baseOpts } = opts;
    const mappedInputs = new Set<string>();
    const mappedOutputs = new Set<string>();
    const entries: S7AdapterEntry[] = [];
    const mTags: TagDef[] = [];
    for (const t of tags) {
      if (t.address.startsWith('sym:')) continue; // S7-E010 phát riêng dưới.
      if (t.type === 'String') continue; // Không ánh xạ qua S7 (OQ-087).
      const parsed = parseS7Address(t.address);
      if (parsed === undefined) {
        throw new Error(`COM-E001: tag '${t.name}' có địa chỉ S7 không hợp lệ ('${t.address}')`);
      }
      const size = s7TypeSizeBytes(t.type);
      if (size === undefined) {
        throw new Error(`COM-E001: tag '${t.name}' kiểu '${t.type}' không có kích thước S7`);
      }
      const override = mappingOverrides?.get(t.name);
      let area = parsed.area;
      let db = parsed.db;
      let byte = parsed.byte;
      let bit = parsed.bit;
      if (override !== undefined) {
        if (t.type !== 'Bool' && override.bit !== 0) {
          throw new Error(
            `COM-E001: mapping của tag '${t.name}' (kiểu '${t.type}') đặt bit ${String(override.bit)} — chỉ tag Bool mới có bit`,
          );
        }
        area = override.area;
        db = override.db;
        byte = override.byte;
        bit = override.bit;
      }
      const entry: S7AdapterEntry = { tag: t.name, area, db, byte, bit, sizeBytes: size, type: t.type };
      entries.push(entry);
      if (t.area === 'I') mappedInputs.add(t.name);
      else if (t.area === 'Q') mappedOutputs.add(t.name);
      else mTags.push(t);
    }
    super(id, { ...baseOpts, mappedInputs, mappedOutputs });
    this.#client = client;
    this.#config = config;
    this.#cache = new IntrospectionCache({ watchMax: config.watchMax });
    this.#mTags = mTags;
    for (const t of tags) this.#tagTypes.set(t.name, t.type);
    for (const e of entries) this.#entryByTag.set(e.tag, e);
    // Chỉ đọc Q qua adapter (I ghi sang PLC, M/DB qua introspection).
    this.#readRanges = groupS7ReadRanges(
      entries.filter((e) => {
        const def = tags.find((t) => t.name === e.tag);
        return def?.area === 'Q';
      }),
      config.gapMax,
    );
    // Watch set ban đầu: mọi tag M/DB (như PlcsimAdapter).
    this.#cache.watch(mTags.map((t) => t.name));
    // S7-E010 mỗi tag sym: (pendingDiags flush khi nối sink — như COM-W010).
    for (const tag of unsupportedTags ?? []) {
      this.emitDiagnostic(
        s7Diag('S7-E010', `tag '${tag}' dùng địa chỉ symbolic (sym:) — S7 classic không hỗ trợ, tag không trao đổi qua adapter '${id}'`),
      );
    }
    client.setOnEvent((ev) => {
      if (ev.kind === 'refused') this.#onRefused(ev.message);
    });
  }

  #onRefused(message: string): void {
    if (this.#e011Emitted) return;
    this.#e011Emitted = true;
    this.emitDiagnostic(
      s7Diag(
        'S7-E011',
        `CPU từ chối kết nối S7 (0x81 0x04): ${message} — kiểm tra PUT/GET, rack/slot, optimized block access (xem hint S7-E011)`,
      ),
    );
  }

  protected async connectTransport(): Promise<void> {
    await this.#client.connect();
    this.#e011Emitted = false;
    if (this.#config.cpuKind === 'real' && this.#config.writeInputsTo === 'image') {
      this.emitDiagnostic(
        s7Diag(
          'S7-W020',
          `ghi input I trên CPU thật (adapter '${this.id}', writeInputsTo: image) — giá trị I sẽ bị quét đè ở chu kỳ kế; chuyển sang writeInputsTo: db:<n> nếu cần giữ giá trị`,
        ),
      );
    }
  }

  protected async disconnectTransport(): Promise<void> {
    await this.#client.disconnect();
  }

  protected async pollOnce(): Promise<void> {
    // 1. Đọc Q theo khoảng đã gom.
    for (const range of this.#readRanges) {
      const item = s7ReadItemBytes(range.area, range.db, range.start, range.end - range.start);
      const [res] = await this.#client.readVar([item]);
      if (res === undefined || res.returnCode !== 0xff) {
        for (const e of range.entries) this.updateQBad(e.tag, `đọc ${e.area} byte ${String(e.byte)} trả mã 0x${(res?.returnCode ?? 0).toString(16)}`);
        continue;
      }
      for (const e of range.entries) {
        try {
          this.updateQ(e.tag, decodeS7RangeEntry(e, range.start, res.data));
        } catch (err) {
          if (err instanceof S7CodecError) {
            this.updateQBad(e.tag, err.message);
            continue;
          }
          throw err;
        }
      }
    }
    // 2. Đọc watch set M/DB theo lô (mỗi ref 1 item; client tự chia PDU).
    const refs = this.#cache.watchedRefs();
    const watchItems: S7VarItem[] = [];
    const watchEntries: S7AdapterEntry[] = [];
    for (const ref of refs) {
      const entry = this.#entryByTag.get(ref);
      if (entry === undefined) continue; // ref lạ/sym: — không đọc được qua S7.
      watchEntries.push(entry);
      watchItems.push(
        entry.type === 'Bool'
          ? s7ReadItemBits(entry.area, entry.db, entry.byte, entry.bit, 1)
          : s7ReadItemBytes(entry.area, entry.db, entry.byte, entry.sizeBytes),
      );
    }
    if (watchItems.length > 0) {
      const results = await this.#client.readVar(watchItems);
      const values = new Map<string, TagValue>();
      results.forEach((res, i) => {
        const entry = watchEntries[i] as S7AdapterEntry;
        if (res.returnCode !== 0xff) return;
        try {
          // Kết quả đọc bit: giá trị nằm ở bit 0 của byte data (không phải entry.bit).
          values.set(entry.tag, decodeS7Value(entry.type, res.data));
        } catch {
          // Giải mã lỗi → giữ cache cũ (lần đọc sau thử lại).
        }
      });
      this.#cache.update(values);
    }
  }

  protected async flushOnce(): Promise<void> {
    const items: S7WriteItem[] = [];
    const sentInputs: { name: string; value: TagValue }[] = [];
    const queuedIntrospection: { ref: string; value: TagValue }[] = [];
    // 1. Ghi I đã đổi (write-when-changed).
    for (const d of this.takeDirtyInputs()) {
      const entry = this.#entryByTag.get(d.name);
      if (entry === undefined) {
        this.confirmSent([d]);
        continue;
      }
      const target = this.#resolveWriteTarget(entry, d.name);
      if (target === undefined) {
        // I tag không có DB mapping mà writeInputsTo=db:N → bỏ qua (đã cảnh báo).
        this.confirmSent([d]);
        continue;
      }
      try {
        items.push(this.#encodeWrite(entry, target, d.value));
        sentInputs.push(d);
      } catch (err) {
        if (err instanceof S7CodecError) {
          if (!this.#encodeWarned.has(d.name)) {
            this.#encodeWarned.add(d.name);
            this.emitWarning('COM-W011', `tag '${d.name}': ${err.message} — bỏ qua lần ghi này, quality 'bad'`);
          }
          continue;
        }
        throw err;
      }
    }
    // 2. Ghi M/DB xếp hàng qua introspection.
    for (const q of this.#cache.takeQueuedWrites()) {
      const entry = this.#entryByTag.get(q.ref);
      if (entry === undefined) continue; // ref lạ — đã chặn ở write(), phòng thủ.
      try {
        items.push(this.#encodeWrite(entry, entry, q.value));
        queuedIntrospection.push(q);
      } catch (err) {
        if (err instanceof S7CodecError) {
          if (!this.#encodeWarned.has(q.ref)) {
            this.#encodeWarned.add(q.ref);
            this.emitWarning('COM-W011', `tag '${q.ref}': ${err.message} — bỏ qua lần ghi này`);
          }
          // Ghi lỗi mã hóa → bỏ, không xếp lại hàng (giá trị không mã hóa được).
          continue;
        }
        throw err;
      }
    }
    if (items.length === 0) return;
    const codes = await this.#client.writeVar(items);
    // Mã từng item: 0xFF → xác nhận; lỗi → để dirty để thử lại + xếp lại
    // ghi introspection (I dirty đã nằm trong #dirtyValues nên tự thử lại).
    const nInputs = sentInputs.length;
    codes.forEach((code, i) => {
      if (code === 0xff) {
        if (i < nInputs) this.confirmSent([sentInputs[i] as { name: string; value: TagValue }]);
        return;
      }
      if (i >= nInputs) {
        const q = queuedIntrospection[i - nInputs] as { ref: string; value: TagValue };
        this.#cache.queueWrite(q.ref, q.value);
      }
      const name = i < nInputs ? (sentInputs[i] as { name: string }).name : (queuedIntrospection[i - nInputs] as { ref: string }).ref;
      if (!this.#encodeWarned.has(name)) {
        this.#encodeWarned.add(name);
        this.emitWarning('COM-W011', `ghi tag '${name}' sang CPU trả mã 0x${code.toString(16)} — thử lại ở vòng ghi kế`);
      }
    });
  }

  /** Đích ghi của một entry I (áp writeInputsTo=db:N); undefined = bỏ qua. */
  #resolveWriteTarget(
    entry: S7AdapterEntry,
    tagName: string,
  ): { area: S7Area; db: number; byte: number; bit: number } | undefined {
    if (entry.area !== 'I') return { area: entry.area, db: entry.db, byte: entry.byte, bit: entry.bit };
    if (this.#config.writeInputsTo === 'image') {
      return { area: entry.area, db: entry.db, byte: entry.byte, bit: entry.bit };
    }
    // writeInputsTo=db:N: tag I có override DB đã được xử lý ở nhánh đầu
    // (entry.area === 'DB' sau khi áp override) — tới đây entry là I thuần,
    // không có DB mapping → bỏ qua (đã validate ở extension).
    if (!this.#encodeWarned.has(tagName)) {
      this.#encodeWarned.add(tagName);
      this.emitWarning(
        'COM-W011',
        `tag I '${tagName}' không có DB mapping mà writeInputsTo=${this.#config.writeInputsTo} — bỏ qua lần ghi này (thêm map: cho tag trong file mapping)`,
      );
    }
    return undefined;
  }

  #encodeWrite(
    entry: S7AdapterEntry,
    target: { area: S7Area; db: number; byte: number; bit: number },
    value: TagValue,
  ): S7WriteItem {
    if (entry.type === 'Bool') {
      if (typeof value !== 'boolean') {
        throw new S7CodecError('PROTOCOL', `tag '${entry.tag}' kiểu Bool nhận giá trị không phải boolean`);
      }
      return {
        ...s7ReadItemBits(target.area, target.db, target.byte, target.bit, 1),
        data: new Uint8Array([value ? 1 : 0]),
      };
    }
    if (typeof value !== 'number') {
      throw new S7CodecError('PROTOCOL', `tag '${entry.tag}' kiểu '${entry.type}' nhận giá trị không phải số`);
    }
    return {
      ...s7ReadItemBytes(target.area, target.db, target.byte, entry.sizeBytes),
      data: encodeS7Value(entry.type, value),
    };
  }

  // ------------------------------------------------------------- introspection

  read(ref: string): TagValue {
    if (ref.startsWith('sym:')) {
      throw new Error(`S7Adapter '${this.id}': ref '${ref}' là symbolic — S7 classic không hỗ trợ (S7-E010)`);
    }
    const cached = this.#cache.read(ref);
    if (cached !== undefined) return cached.value;
    throw new Error(
      `S7Adapter '${this.id}': tag '${ref}' chưa có giá trị cache — chờ vòng đọc kế tiếp (watch set) rồi đọc lại`,
    );
  }

  write(ref: string, v: TagValue): void {
    const known = this.#mTags.find((t) => t.name === ref);
    if (known === undefined) {
      if (this.#tagTypes.has(ref)) {
        throw new Error(
          `S7Adapter '${this.id}': tag I/Q '${ref}' ghi qua TagDB, không qua introspection write()`,
        );
      }
      throw new Error(`S7Adapter '${this.id}': không biết tag M/DB '${ref}'`);
    }
    this.#cache.queueWrite(ref, v);
  }

  force(ref: string, v: TagValue): void {
    throw new Error(
      `S7Adapter '${this.id}': force '${ref}'=${String(v)} không hỗ trợ qua S7 classic — dùng bảng force của TIA`,
    );
  }

  unforce(ref: string): void {
    throw new Error(
      `S7Adapter '${this.id}': unforce '${ref}' không hỗ trợ qua S7 classic — dùng bảng force của TIA`,
    );
  }

  listForces(): { ref: string; value: TagValue }[] {
    return [];
  }

  watch(refs: readonly string[]): void {
    this.#cache.watch(refs);
  }

  override getDiagnostics(): ControllerDiagnostics {
    const base = super.getDiagnostics();
    return {
      ...base,
      info: {
        ...(base.info ?? {}),
        connected: this.#client.connected,
        pduSize: this.#config.pduSize,
        itemCount: this.#entryByTag.size,
        readRanges: this.#readRanges.length,
        watchSize: this.#cache.watchedRefs().length,
        queuedWrites: this.#cache.queuedCount,
      },
    };
  }

  /** Số khoảng đọc Q đã gom (cho test/diagnostic). */
  get readRangeCount(): number {
    return this.#readRanges.length;
  }
}
