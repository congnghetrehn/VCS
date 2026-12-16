// GatewayManager — @vcs/comms (M4 §5.3 + §10.1, P4.6).
// Quản lý vòng đời các gateway (Modbus server P4.2, OPC UA server P4.4):
// start/stop từng gateway, lỗi một gateway KHÔNG ảnh hưởng gateway khác
// hay mô phỏng (cô lập lỗi, Diagnostic có mã). Ghi log qua RingLog (§5.4),
// phát diagnostics qua ctx.emitDiagnostic (tới WS). Adapter ngoài (P4.3/P4.5)
// không thuộc manager điều khiển start/stop — chỉ liệt kê + reconnect
// (chúng là controller của mô phỏng, vòng nền tự chạy ở step() đầu).
// Đường dẫn project-relative dùng posix.join + toPosixPath (bài học P4.3).

import { promises as fs } from 'node:fs';
import { join } from 'node:path/posix';
import { parse as parseYaml, parseDocument, isMap, isSeq, stringify, type YAMLSeq } from 'yaml';
import { z } from 'zod';
import {
  diag,
  type CommsLogEntry,
  type Diagnostic,
  type GatewayStats,
  type TagDef,
} from '@vcs/schemas';
import type { ControllerDiagnostics, SimulationBundle, TagBroker } from '@vcs/kernel';
import { ExternalAdapterBase } from '../external/adapter.js';
import { OpcuaAdapter } from '../opcua/adapter.js';
import { PlcsimAdapter } from '../plcsim/adapter.js';
import { S7Adapter } from '../s7/adapter.js';
import { buildS7Mapping, s7EntryAddress, s7MappingToCsv, type S7Mapping } from '../s7/mapping.js';
import { S7TcpServer, type S7ServerEvent, type S7ServerRuntimeConfig } from '../s7/server.js';
import { buildModbusMapping, type ModbusMapping } from '../modbus/mapping.js';
import { modbusMappingToCsv } from '../modbus/csv.js';
import {
  TABLE_READ_FC,
  modbusServerConfigSchema,
  type ModbusServerConfig,
  type ModbusTable,
} from '../modbus/config.js';
import { ModbusTcpServer, type ModbusServerEvent } from '../modbus/server.js';
import { parseModbusLock } from '../modbus/lock.js';
import {
  opcuaServerConfigSchema,
  type OpcUaServerConfig,
} from '../opcua/config.js';
import { OpcUaServer, type MappingRow as OpcuaMappingRow, type SimStateSnapshot } from '../opcua/server.js';
import { opcuaMappingToCsv, type OpcuaCsvRow } from '../opcua/mapping.js';
import { isValidNodeIdString, buildNodeIdMap } from '../opcua/nodeid.js';
import { serverApplicationUri, type ListedCertificate, type PkiPaths } from '../opcua/pki.js';
import { toPosixPath } from '../posix-path.js';
import type { RingLog, RingLogQuery } from './log.js';

export type GatewayKind = 'opcua-server' | 'modbus-server' | 's7-server';
export type GatewayState = GatewayStats['state'];

export interface GatewayResult {
  ok: boolean;
  code?: string;
  message?: string;
}

export interface ProtocolGateway {
  readonly id: string;
  readonly kind: GatewayKind;
  start(): Promise<GatewayResult>;
  stop(): Promise<GatewayResult>;
  status(): GatewayStats;
  endpoints(): string[];
  mappingRows(): UnifiedMappingRow[];
}

/** Một hàng mapping thống nhất cho UI/CSV (Modbus và OPC UA khác cột). */
export type UnifiedMappingRow =
  | {
      kind: 'modbus';
      table: ModbusTable;
      address: number;
      addressDisplay: number;
      fc: number;
      tag: string;
      type: string;
      regs: number;
      access: 'read' | 'read/write';
      controller: string;
    }
  | {
      kind: 'opcua';
      nodeId: string;
      browsePath: string;
      tag: string;
      dataType: string;
      access: 'read' | 'readwrite';
      area: string;
      controller: string;
    }
  | {
      kind: 's7';
      address: string;
      area: string;
      db: number;
      byte: number;
      bit: number;
      tag: string;
      type: string;
      access: 'read' | 'read/write';
      controller: string;
    };

export interface GatewayListItem {
  id: string;
  kind: GatewayKind;
  state: GatewayState;
  stats: GatewayStats;
  endpoints: string[];
  /** Cảnh báo cấu hình gần nhất của gateway (COM-W*, tối đa 5). */
  warnings: Diagnostic[];
  /** Tóm tắt cấu hình cho UI (Security tab OPC UA, info Modbus). */
  configSummary:
    | {
        kind: 'opcua-server';
        policies: string[];
        modes: string[];
        allowAnonymous: boolean;
        applicationUri: string;
        controller: string;
      }
    | { kind: 'modbus-server'; unitIds: number[]; byteOrder: string; controller: string }
    | {
        kind: 's7-server';
        host: string;
        port: number;
        controller: string;
        rackSlot: readonly (readonly [number, number])[];
        unmapped: 'store' | 'ignore' | 'error';
      };
}

export interface AdapterListItem {
  id: string;
  kind: 'modbus-adapter' | 'opcua-adapter' | 'plcsim-adapter' | 's7-adapter';
  state: string;
  diagnostics: ControllerDiagnostics;
}

export interface GatewayContext {
  broker: TagBroker;
  bundle: SimulationBundle;
  log: RingLog;
  pki: PkiPaths;
  /** Thư mục gốc dự án (tuyệt đối) — gốc đọc comms.yaml/lock/overrides. */
  projectDir: string;
  /** Đường dẫn comms.yaml tương đối gốc dự án (vd 'comms/comms.yaml'). */
  commsPath: string;
  tagDefs: readonly TagDef[];
  projectHasErrorDiagnostics: boolean;
  emitDiagnostic(d: Diagnostic): void;
  /** Nguồn trạng thái mô phỏng cho node Objects/VCS/Simulation (mặc định stopped/0/0/1). */
  simState?: () => SimStateSnapshot;
  /** Gọi sau mỗi lần trạng thái gateway đổi (WS comms.status phát ngay). */
  onStatusChange?: () => void;
  /** Gọi khi có mục log mới (WS comms.log phát đi). */
  onLogEntries?: (entries: CommsLogEntry[]) => void;
  readFile?: (path: string) => Promise<string>;
  writeFile?: (path: string, content: string) => Promise<void>;
}

/**
 * Cấu hình S7 server (M5 §7.6, P5.5 — server thật ISO-on-TCP, cổng mặc định 102).
 * `controller: '*'` phục vụ mọi controller; `rackSlot` là TSAP chấp nhận
 * (mặc định [[0, 1]] PG); `unmapped: 'store'` lưu byte chưa map vào image thô.
 */
export const s7ServerConfigSchema = z.object({
  id: z.string().min(1),
  /** Controller phục vụ ('*' = mọi controller, như Modbus autoMap include '*'). */
  controller: z.string().min(1).default('*'),
  /** startAll bỏ qua server disabled (như Modbus/OPC UA). */
  enabled: z.boolean().default(true),
  host: z.string().default('127.0.0.1'),
  /** Cổng TCP; 0 = hệ điều hành cấp cổng (như Modbus/OPC UA). */
  port: z.number().int().min(0).max(65535).default(102),
  /** TSAP chấp nhận — cặp (rack, slot); ít nhất 1 mục. */
  rackSlot: z
    .array(z.tuple([z.number().int().min(0).max(7), z.number().int().min(0).max(31)]))
    .min(1)
    .default([[0, 1]]),
  /** Byte chưa map khi ghi: store (lưu image thô) | ignore | error (0x0A). */
  unmapped: z.enum(['store', 'ignore', 'error']).default('store'),
  limits: z
    .object({
      maxConnections: z.number().int().min(1).max(64).default(8),
      pduSize: z.number().int().min(240).max(960).default(480),
    })
    .default({ maxConnections: 8, pduSize: 480 }),
});

export type S7ServerConfig = z.output<typeof s7ServerConfigSchema>;

/** File comms.yaml đầy đủ (Modbus + OPC UA + S7 khung, §5.1). */
export const commsFileSchema = z.object({
  modbusServers: z.array(modbusServerConfigSchema).default([]),
  opcuaServers: z.array(opcuaServerConfigSchema).default([]),
  s7Servers: z.array(s7ServerConfigSchema).default([]),
});

export type CommsFile = z.output<typeof commsFileSchema>;

export type ParseCommsFileResult =
  | { ok: true; file: CommsFile }
  | { ok: false; diagnostics: Diagnostic[] };

/**
 * Parse + validate nội dung comms.yaml. Trùng id hoặc trùng (host, port)
 * → COM-E001 (cấu hình mâu thuẫn — không có gateway riêng để gán lỗi nên
 * server từ chối khởi động; cổng bị chiếm lúc chạy mới là COM-E002 theo
 * từng gateway, §5.2 — xem OQ-416).
 */
export function parseCommsFile(text: string, source: string): ParseCommsFileResult {
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (err) {
    return {
      ok: false,
      diagnostics: [
        diag(
          'COM-E001',
          'error',
          `File comms '${source}' không phải YAML hợp lệ: ${err instanceof Error ? err.message : String(err)}`,
          undefined,
          'Sửa file comms.yaml cho đúng YAML rồi chạy lại.',
        ),
      ],
    };
  }
  const parsed = commsFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      diagnostics: [
        diag(
          'COM-E001',
          'error',
          `File comms '${source}' sai schema: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
          undefined,
          'Sửa file comms.yaml theo M4 §5.1 rồi chạy lại.',
        ),
      ],
    };
  }
  const diagnostics: Diagnostic[] = [];
  const ids = new Set<string>();
  const endpoints = new Set<string>();
  for (const s of [...parsed.data.modbusServers, ...parsed.data.opcuaServers, ...parsed.data.s7Servers]) {
    if (ids.has(s.id)) {
      diagnostics.push(
        diag(
          'COM-E001',
          'error',
          `File comms '${source}' khai trùng id server '${s.id}'`,
          undefined,
          'Mỗi server cần id duy nhất trong comms.yaml (M4 §5.2).',
        ),
      );
    }
    ids.add(s.id);
    // Port 0 = cổng do OS cấp (chưa phải cổng thật) → không kiểm trùng.
    if (s.port !== 0) {
      const ep = `${s.host}:${String(s.port)}`;
      if (endpoints.has(ep)) {
        diagnostics.push(
          diag(
            'COM-E001',
            'error',
            `File comms '${source}' khai trùng cổng '${ep}' (server '${s.id}')`,
            undefined,
            'Mỗi server cần cổng riêng (M4 §5.2).',
          ),
        );
      }
      endpoints.add(ep);
    }
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return { ok: true, file: parsed.data };
}

/** Gateway lỗi cấu hình/khởi tạo — giữ chỗ trong list() để UI thấy lý do. */
class ErrorGateway implements ProtocolGateway {
  readonly id: string;
  readonly kind: GatewayKind;
  readonly #code: string;
  readonly #message: string;

  constructor(id: string, kind: GatewayKind, code: string, message: string) {
    this.id = id;
    this.kind = kind;
    this.#code = code;
    this.#message = message;
  }

  start(): Promise<GatewayResult> {
    return Promise.resolve({ ok: false, code: this.#code, message: this.#message });
  }

  stop(): Promise<GatewayResult> {
    return Promise.resolve({ ok: true });
  }

  status(): GatewayStats {
    return { state: 'error', lastError: this.#message, clients: 0, reads: 0, writes: 0, errors: 1 };
  }

  endpoints(): string[] {
    return [];
  }

  mappingRows(): UnifiedMappingRow[] {
    return [];
  }
}

/** Vỏ ProtocolGateway quanh ModbusTcpServer + mapping (§5.3). */
class ModbusGateway implements ProtocolGateway {
  readonly id: string;
  readonly kind = 'modbus-server' as const;
  readonly #server: ModbusTcpServer;
  readonly #mapping: ModbusMapping;
  readonly #config: ModbusServerConfig;
  readonly #log: RingLog;
  readonly #emitDiagnostic: (d: Diagnostic) => void;
  readonly #onStatusChange: (() => void) | undefined;
  #state: GatewayState = 'stopped';
  #startedAtWallMs: number | undefined;
  #lastError: string | undefined;

  constructor(opts: {
    server: ModbusTcpServer;
    mapping: ModbusMapping;
    config: ModbusServerConfig;
    log: RingLog;
    emitDiagnostic: (d: Diagnostic) => void;
    onStatusChange?: () => void;
  }) {
    this.id = opts.config.id;
    this.#server = opts.server;
    this.#mapping = opts.mapping;
    this.#config = opts.config;
    this.#log = opts.log;
    this.#emitDiagnostic = opts.emitDiagnostic;
    this.#onStatusChange = opts.onStatusChange;
  }

  get config(): ModbusServerConfig {
    return this.#config;
  }

  async start(): Promise<GatewayResult> {
    if (this.#state === 'running') return { ok: true };
    this.#state = 'starting';
    this.#onStatusChange?.();
    try {
      await this.#server.start();
    } catch (err) {
      const code = err instanceof Error && 'code' in err ? String((err as { code: unknown }).code) : 'COM-E002';
      const message = err instanceof Error ? err.message : String(err);
      this.#state = 'error';
      this.#lastError = message;
      const d = diag(
        code === 'COM-E001' || code === 'COM-E002' ? code : 'COM-E002',
        'error',
        message,
        undefined,
        'Đổi port trong comms.yaml (modbusServers[].port) hoặc dừng tiến trình đang chiếm cổng.',
      );
      this.#emitDiagnostic(d);
      this.#log.push({ gateway: this.id, level: 'error', kind: 'error', summary: message });
      this.#onStatusChange?.();
      return { ok: false, code: d.code, message };
    }
    this.#state = 'running';
    this.#startedAtWallMs = Date.now();
    this.#lastError = undefined;
    this.#log.push({
      gateway: this.id,
      level: 'info',
      kind: 'info',
      summary: `Modbus server '${this.id}' đang chạy (${this.endpoints()[0] ?? ''})`,
    });
    this.#onStatusChange?.();
    return { ok: true };
  }

  async stop(): Promise<GatewayResult> {
    if (this.#state === 'stopped') return { ok: true };
    await this.#server.stop();
    this.#state = 'stopped';
    this.#startedAtWallMs = undefined;
    this.#log.push({ gateway: this.id, level: 'info', kind: 'info', summary: `Modbus server '${this.id}' đã dừng` });
    this.#onStatusChange?.();
    return { ok: true };
  }

  status(): GatewayStats {
    const s = this.#server.getStats();
    const reads =
      (s.requestsByFc[1] ?? 0) + (s.requestsByFc[2] ?? 0) + (s.requestsByFc[3] ?? 0) + (s.requestsByFc[4] ?? 0);
    const writes =
      (s.requestsByFc[5] ?? 0) + (s.requestsByFc[6] ?? 0) + (s.requestsByFc[15] ?? 0) + (s.requestsByFc[16] ?? 0);
    const out: GatewayStats = {
      state: this.#state,
      clients: s.connections,
      reads,
      writes,
      errors: s.exceptions,
    };
    if (this.#startedAtWallMs !== undefined) out.startedAtWallMs = this.#startedAtWallMs;
    if (this.#lastError !== undefined) out.lastError = this.#lastError;
    return out;
  }

  endpoints(): string[] {
    const port = this.#server.port !== 0 ? this.#server.port : this.#config.port;
    return [`tcp://${this.#config.host}:${String(port)}`];
  }

  mappingRows(): UnifiedMappingRow[] {
    return this.#mapping.entries.map((e) => ({
      kind: 'modbus' as const,
      table: e.table,
      address: e.address,
      addressDisplay: e.address + this.#mapping.addressBase,
      fc: TABLE_READ_FC[e.table],
      tag: e.tag,
      type: e.type,
      regs: e.regs,
      access: e.access,
      controller: e.controller,
    }));
  }

  /** Mapping hiện tại (cho export CSV). */
  mappingForExport(): ModbusMapping {
    return this.#mapping;
  }
}

/** Vỏ ProtocolGateway quanh OpcUaServer — đổi throw thành GatewayResult. */
class OpcuaGateway implements ProtocolGateway {
  readonly id: string;
  readonly kind = 'opcua-server' as const;
  readonly #server: OpcUaServer;
  readonly #log: RingLog;
  readonly #emitDiagnostic: (d: Diagnostic) => void;
  readonly #onStatusChange: (() => void) | undefined;

  constructor(opts: {
    server: OpcUaServer;
    log: RingLog;
    emitDiagnostic: (d: Diagnostic) => void;
    onStatusChange?: () => void;
  }) {
    this.id = opts.server.id;
    this.#server = opts.server;
    this.#log = opts.log;
    this.#emitDiagnostic = opts.emitDiagnostic;
    this.#onStatusChange = opts.onStatusChange;
  }

  get server(): OpcUaServer {
    return this.#server;
  }

  async start(): Promise<GatewayResult> {
    if (this.#server.status().state === 'running') return { ok: true };
    this.#onStatusChange?.();
    try {
      await this.#server.start();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const code =
        err instanceof Error && 'code' in err && typeof (err as { code: unknown }).code === 'string'
          ? (err as { code: string }).code
          : 'COM-E001';
      const diags: Diagnostic[] =
        err instanceof Error && 'diagnostics' in err && Array.isArray((err as { diagnostics: unknown }).diagnostics)
          ? (err as { diagnostics: Diagnostic[] }).diagnostics
          : [diag(code === 'COM-E002' ? 'COM-E002' : 'COM-E001', 'error', message)];
      for (const d of diags) this.#emitDiagnostic(d);
      this.#log.push({ gateway: this.id, level: 'error', kind: 'error', summary: message });
      this.#onStatusChange?.();
      return { ok: false, code, message };
    }
    this.#log.push({
      gateway: this.id,
      level: 'info',
      kind: 'info',
      summary: `OPC UA server '${this.id}' đang chạy (${this.#server.endpoints()[0] ?? ''})`,
    });
    this.#onStatusChange?.();
    return { ok: true };
  }

  async stop(): Promise<GatewayResult> {
    if (this.#server.status().state === 'stopped') return { ok: true };
    await this.#server.stop();
    this.#log.push({ gateway: this.id, level: 'info', kind: 'info', summary: `OPC UA server '${this.id}' đã dừng` });
    this.#onStatusChange?.();
    return { ok: true };
  }

  status(): GatewayStats {
    const s = this.#server.status();
    const out: GatewayStats = {
      state: s.state,
      clients: s.clients,
      reads: s.reads,
      writes: s.writes,
      errors: s.errors,
    };
    if (s.startedAtWallMs !== undefined) out.startedAtWallMs = s.startedAtWallMs;
    if (s.lastError !== undefined) out.lastError = s.lastError;
    if (s.subscriptions !== undefined) out.subscriptions = s.subscriptions;
    return out;
  }

  endpoints(): string[] {
    return this.#server.endpoints();
  }

  mappingRows(): UnifiedMappingRow[] {
    return this.#server.mappingRows().map((r: OpcuaMappingRow) => ({
      kind: 'opcua' as const,
      nodeId: r.nodeId,
      browsePath: r.browsePath,
      tag: r.tag,
      dataType: r.dataType,
      access: r.accessLevel,
      area: r.area,
      controller: r.controller,
    }));
  }
}

/** Vỏ ProtocolGateway quanh S7TcpServer + mapping (M5 §7.6, P5.5). */
class S7Gateway implements ProtocolGateway {
  readonly id: string;
  readonly kind = 's7-server' as const;
  readonly #server: S7TcpServer;
  readonly #mapping: S7Mapping;
  readonly #config: S7ServerConfig;
  readonly #log: RingLog;
  readonly #emitDiagnostic: (d: Diagnostic) => void;
  readonly #onStatusChange: (() => void) | undefined;
  #state: GatewayState = 'stopped';
  #startedAtWallMs: number | undefined;
  #lastError: string | undefined;

  constructor(opts: {
    server: S7TcpServer;
    mapping: S7Mapping;
    config: S7ServerConfig;
    log: RingLog;
    emitDiagnostic: (d: Diagnostic) => void;
    onStatusChange?: () => void;
  }) {
    this.id = opts.config.id;
    this.#server = opts.server;
    this.#mapping = opts.mapping;
    this.#config = opts.config;
    this.#log = opts.log;
    this.#emitDiagnostic = opts.emitDiagnostic;
    this.#onStatusChange = opts.onStatusChange;
  }

  get config(): S7ServerConfig {
    return this.#config;
  }

  async start(): Promise<GatewayResult> {
    if (this.#state === 'running') return { ok: true };
    this.#state = 'starting';
    this.#onStatusChange?.();
    try {
      await this.#server.start();
    } catch (err) {
      const code = err instanceof Error && 'code' in err ? String((err as { code: unknown }).code) : 'COM-E002';
      const message = err instanceof Error ? err.message : String(err);
      this.#state = 'error';
      this.#lastError = message;
      const d = diag(
        code === 'COM-E001' || code === 'COM-E002' ? code : 'COM-E002',
        'error',
        message,
        undefined,
        'Đổi port trong comms.yaml (s7Servers[].port) hoặc dừng tiến trình đang chiếm cổng.',
      );
      this.#emitDiagnostic(d);
      this.#log.push({ gateway: this.id, level: 'error', kind: 'error', summary: message });
      this.#onStatusChange?.();
      return { ok: false, code: d.code, message };
    }
    this.#state = 'running';
    this.#startedAtWallMs = Date.now();
    this.#lastError = undefined;
    this.#log.push({
      gateway: this.id,
      level: 'info',
      kind: 'info',
      summary: `S7 server '${this.id}' đang chạy (${this.endpoints()[0] ?? ''})`,
    });
    this.#onStatusChange?.();
    return { ok: true };
  }

  async stop(): Promise<GatewayResult> {
    if (this.#state === 'stopped') return { ok: true };
    await this.#server.stop();
    this.#state = 'stopped';
    this.#startedAtWallMs = undefined;
    this.#log.push({ gateway: this.id, level: 'info', kind: 'info', summary: `S7 server '${this.id}' đã dừng` });
    this.#onStatusChange?.();
    return { ok: true };
  }

  status(): GatewayStats {
    const s = this.#server.getStats();
    const reads = s.requestsByFn[0x04] ?? 0; // READ_VAR.
    const writes = s.requestsByFn[0x05] ?? 0; // WRITE_VAR.
    const out: GatewayStats = {
      state: this.#state,
      clients: s.connections,
      reads,
      writes,
      errors: s.errors,
    };
    if (this.#startedAtWallMs !== undefined) out.startedAtWallMs = this.#startedAtWallMs;
    if (this.#lastError !== undefined) out.lastError = this.#lastError;
    return out;
  }

  endpoints(): string[] {
    const port = this.#server.port !== 0 ? this.#server.port : this.#config.port;
    return [`tcp://${this.#config.host}:${String(port)}`];
  }

  mappingRows(): UnifiedMappingRow[] {
    return this.#mapping.entries.map((e) => ({
      kind: 's7' as const,
      address: s7EntryAddress(e),
      area: e.area,
      db: e.db,
      byte: e.byte,
      bit: e.bit,
      tag: e.tag,
      type: e.type,
      access: e.writable ? ('read/write' as const) : ('read' as const),
      controller: e.controller,
    }));
  }

  /** Mapping hiện tại (cho export CSV). */
  mappingForExport(): S7Mapping {
    return this.#mapping;
  }
}

/** Chỉnh một dòng map Modbus: upsert hoặc xóa khỏi `map:` của server. */
export type ModbusMapEdit =
  | { tag: string; table: ModbusTable; address: number }
  | { tag: string; remove: true };

/** Chỉnh một dòng ghi đè NodeId OPC UA: upsert hoặc xóa. */
export type OpcuaOverrideEdit = { tag: string; nodeId: string } | { tag: string; remove: true };

export type UpdateMappingResult =
  | { ok: true; rows: UnifiedMappingRow[] }
  | { ok: false; code: string; message: string };

/**
 * Sửa `map:` của một Modbus server trong văn bản comms.yaml, giữ nguyên
 * comment/định dạng nhờ parseDocument (ghi đè toàn bộ file sẽ mất comment).
 * Trả chuỗi mới hoặc { error } khi không tìm thấy server.
 */
export function upsertModbusMapInYaml(
  text: string,
  serverId: string,
  edit: ModbusMapEdit,
): string | { error: string } {
  const doc = parseDocument(text);
  const servers = doc.getIn(['modbusServers']);
  if (!isSeq(servers)) return { error: `không tìm thấy danh sách modbusServers trong comms.yaml` };
  const serverNode = servers.items.find((s) => isMap(s) && s.get('id') === serverId);
  if (serverNode === undefined || !isMap(serverNode)) {
    return { error: `không tìm thấy Modbus server '${serverId}' trong comms.yaml` };
  }
  let map: YAMLSeq;
  const existing = serverNode.get('map');
  if (isSeq(existing)) {
    map = existing;
  } else {
    map = doc.createNode([]);
    serverNode.set('map', map);
  }
  const rows = map.items;
  const rowIdx = rows.findIndex((r) => isMap(r) && r.get('tag') === edit.tag);
  if ('remove' in edit) {
    if (rowIdx !== -1) rows.splice(rowIdx, 1);
    return doc.toString();
  }
  if (rowIdx !== -1) {
    const row = rows[rowIdx];
    if (isMap(row)) {
      row.set('table', edit.table);
      row.set('address', edit.address);
    }
  } else {
    rows.push(doc.createNode({ tag: edit.tag, table: edit.table, address: edit.address }));
  }
  return doc.toString();
}

/** Sửa mảng ghi đè NodeId trong comms/opcua-overrides.yaml (giữ comment). */
export function upsertOpcuaOverrideInYaml(text: string, edit: OpcuaOverrideEdit): string {
  const doc = parseDocument(text);
  const existing = doc.contents;
  let seq: YAMLSeq;
  if (isSeq(existing)) {
    seq = existing;
  } else {
    if ('remove' in edit) return text;
    // File rỗng/không phải mảng: tạo mảng mới từ đầu. stringify xử lý
    // quote đúng cho tag/nodeId; comment trong file rỗng bị mất — file
    // overrides do manager quản lý nên chấp nhận (ghi OQ-416).
    return stringify([{ tag: edit.tag, nodeId: edit.nodeId }]);
  }
  const rows = seq.items;
  const idx = rows.findIndex((r) => isMap(r) && r.get('tag') === edit.tag);
  if ('remove' in edit) {
    if (idx !== -1) rows.splice(idx, 1);
    return doc.toString();
  }
  if (idx !== -1) {
    const row = rows[idx];
    if (isMap(row)) row.set('nodeId', edit.nodeId);
  } else {
    rows.push(doc.createNode({ tag: edit.tag, nodeId: edit.nodeId }));
  }
  return doc.toString();
}

export class GatewayManager {
  readonly #ctx: GatewayContext;
  readonly #gateways = new Map<string, ProtocolGateway>();
  readonly #configs = new Map<string, ModbusServerConfig | OpcUaServerConfig | S7ServerConfig>();
  readonly #warnings = new Map<string, Diagnostic[]>();
  readonly #readFile: (path: string) => Promise<string>;
  readonly #writeFile: (path: string, content: string) => Promise<void>;

  private constructor(file: CommsFile, ctx: GatewayContext) {
    this.#ctx = ctx;
    this.#readFile = ctx.readFile ?? ((p: string) => fs.readFile(p, 'utf8'));
    this.#writeFile = ctx.writeFile ?? ((p: string, c: string) => fs.writeFile(p, c, 'utf8'));
    ctx.log.onEntry((entries) => {
      ctx.onLogEntries?.(entries);
    });
  }

  /** Dựng manager + gateway từ file comms đã parse (đọc file khóa Modbus). */
  static async create(file: CommsFile, ctx: GatewayContext): Promise<GatewayManager> {
    const m = new GatewayManager(file, ctx);
    const controllerIds = new Set(ctx.bundle.project.config.controllers.map((c) => c.id));
    for (const cfg of file.modbusServers) {
      m.#configs.set(cfg.id, cfg);
      if (cfg.controller !== '*' && !controllerIds.has(cfg.controller)) {
        const message = `Modbus server '${cfg.id}': controller '${cfg.controller}' không tồn tại trong project`;
        m.#addErrorGateway(cfg.id, 'modbus-server', 'COM-E001', message);
        continue;
      }
      const gw = await m.#buildModbusGateway(cfg);
      m.#gateways.set(cfg.id, gw);
    }
    for (const cfg of file.opcuaServers) {
      m.#configs.set(cfg.id, cfg);
      if (cfg.controller !== '*' && !controllerIds.has(cfg.controller)) {
        const message = `OPC UA server '${cfg.id}': controller '${cfg.controller}' không tồn tại trong project`;
        m.#addErrorGateway(cfg.id, 'opcua-server', 'COM-E001', message);
        continue;
      }
      m.#gateways.set(cfg.id, m.#buildOpcuaGateway(cfg));
    }
    // S7 server thật (M5 §7.6, P5.5): dựng mapping từ catalog + S7TcpServer;
    // controller không tồn tại → ErrorGateway (như Modbus/OPC UA).
    for (const cfg of file.s7Servers) {
      m.#configs.set(cfg.id, cfg);
      if (cfg.controller !== '*' && !controllerIds.has(cfg.controller)) {
        const message = `S7 server '${cfg.id}': controller '${cfg.controller}' không tồn tại trong project`;
        m.#addErrorGateway(cfg.id, 's7-server', 'COM-E001', message);
        continue;
      }
      const gw = m.#buildS7Gateway(cfg);
      m.#gateways.set(cfg.id, gw);
    }
    return m;
  }

  get log(): RingLog {
    return this.#ctx.log;
  }

  /** Danh sách gateway + adapter ngoài (cho REST/WS). */
  list(): { gateways: GatewayListItem[]; adapters: AdapterListItem[] } {
    const gateways: GatewayListItem[] = [];
    for (const gw of this.#gateways.values()) {
      const cfg = this.#configs.get(gw.id);
      const base = {
        id: gw.id,
        kind: gw.kind,
        state: gw.status().state,
        stats: gw.status(),
        endpoints: gw.endpoints(),
        warnings: [...(this.#warnings.get(gw.id) ?? [])],
      };
      if (gw.kind === 'opcua-server' && cfg !== undefined && 'security' in cfg) {
        gateways.push({
          ...base,
          configSummary: {
            kind: 'opcua-server',
            policies: [...cfg.security.policies],
            modes: [...cfg.security.modes],
            allowAnonymous: cfg.security.allowAnonymous,
            applicationUri: serverApplicationUri(gw.id),
            controller: cfg.controller,
          },
        });
      } else if (gw.kind === 'modbus-server' && cfg !== undefined && 'unitIds' in cfg) {
        gateways.push({
          ...base,
          configSummary: {
            kind: 'modbus-server',
            unitIds: [...cfg.unitIds],
            byteOrder: cfg.byteOrder,
            controller: cfg.controller,
          },
        });
      } else if (gw.kind === 's7-server' && cfg !== undefined && 'rackSlot' in cfg) {
        gateways.push({
          ...base,
          configSummary: {
            kind: 's7-server',
            host: cfg.host,
            port: cfg.port,
            controller: cfg.controller,
            rackSlot: [...cfg.rackSlot.map(([r, s]) => [r, s] as const)],
            unmapped: cfg.unmapped,
          },
        });
      }
    }
    const adapters: AdapterListItem[] = [];
    for (const c of this.#ctx.bundle.controllers) {
      if (!(c instanceof ExternalAdapterBase)) continue;
      adapters.push({
        id: c.id,
        kind:
          c instanceof PlcsimAdapter
            ? 'plcsim-adapter'
            : c instanceof OpcuaAdapter
              ? 'opcua-adapter'
              : c instanceof S7Adapter
                ? 's7-adapter'
                : 'modbus-adapter',
        state: c.getDiagnostics().state,
        diagnostics: c.getDiagnostics(),
      });
    }
    return { gateways, adapters };
  }

  /** Snapshot cho WS `comms.status` (chỉ gateway, theo schema P0.8). */
  statusSnapshot(): { gateways: Array<{ id: string; kind: GatewayKind; stats: GatewayStats; endpoints: string[] }> } {
    return {
      gateways: [...this.#gateways.values()].map((gw) => ({
        id: gw.id,
        kind: gw.kind,
        stats: gw.status(),
        endpoints: gw.endpoints(),
      })),
    };
  }

  /** Khởi động mọi gateway đang enabled; lỗi từng cái không chặn cái khác. */
  async startAll(): Promise<Array<{ id: string } & GatewayResult>> {
    const out: Array<{ id: string } & GatewayResult> = [];
    for (const gw of this.#gateways.values()) {
      const cfg = this.#configs.get(gw.id);
      if (cfg !== undefined && !cfg.enabled) continue;
      out.push({ id: gw.id, ...(await gw.start()) });
    }
    return out;
  }

  async stopAll(): Promise<void> {
    for (const gw of this.#gateways.values()) {
      try {
        await gw.stop();
      } catch (err) {
        this.#ctx.log.push({
          gateway: gw.id,
          level: 'error',
          kind: 'error',
          summary: `Dừng gateway '${gw.id}' lỗi: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
  }

  async start(id: string): Promise<GatewayResult> {
    const gw = this.#gateways.get(id);
    if (gw === undefined) return { ok: false, code: 'COM-E001', message: `không có gateway id '${id}'` };
    return gw.start();
  }

  async stop(id: string): Promise<GatewayResult> {
    const gw = this.#gateways.get(id);
    if (gw === undefined) return { ok: false, code: 'COM-E001', message: `không có gateway id '${id}'` };
    return gw.stop();
  }

  mapping(id: string): { id: string; kind: GatewayKind; rows: UnifiedMappingRow[] } | undefined {
    const gw = this.#gateways.get(id);
    if (gw === undefined) return undefined;
    return { id: gw.id, kind: gw.kind, rows: gw.mappingRows() };
  }

  /** CSV export (§10.1): Modbus map / OPC UA nodes. */
  exportCsv(id: string): { filename: string; csv: string } | undefined {
    const gw = this.#gateways.get(id);
    if (gw === undefined) return undefined;
    if (gw.kind === 'modbus-server') {
      const modbus = gw as ModbusGateway;
      return { filename: `modbus-${id}.generated.csv`, csv: modbusMappingToCsv(modbus.mappingForExport()) };
    }
    if (gw.kind === 's7-server') {
      const s7 = gw as S7Gateway;
      return { filename: `s7-${id}.generated.csv`, csv: s7MappingToCsv(s7.mappingForExport()) };
    }
    const rows = gw.mappingRows().filter((r): r is Extract<UnifiedMappingRow, { kind: 'opcua' }> => r.kind === 'opcua');
    const csvRows: OpcuaCsvRow[] = rows.map((r) => ({
      nodeId: r.nodeId,
      browsePath: r.browsePath,
      tag: r.tag,
      dataType: r.dataType,
      access: r.access,
      controller: r.controller,
    }));
    return { filename: `opcua-${id}.generated.csv`, csv: opcuaMappingToCsv(csvRows) };
  }

  /** Chứng chỉ PKI của một OPC UA server (cho tab Security). */
  async pki(
    id: string,
  ): Promise<
    { id: string; applicationUri: string; trusted: ListedCertificate[]; rejected: ListedCertificate[] } | undefined
  > {
    const gw = this.#gateways.get(id);
    if (gw === undefined || gw.kind !== 'opcua-server') return undefined;
    const server = (gw as OpcuaGateway).server;
    return {
      id,
      applicationUri: serverApplicationUri(id),
      trusted: await server.listTrustedCertificates(),
      rejected: await server.listRejectedCertificates(),
    };
  }

  async trustCertificate(id: string, file: string): Promise<GatewayResult> {
    return this.#pkiAction(id, 'trust', file);
  }

  async rejectCertificate(id: string, file: string): Promise<GatewayResult> {
    return this.#pkiAction(id, 'reject', file);
  }

  async deleteCertificate(id: string, folder: 'trusted' | 'rejected', file: string): Promise<GatewayResult> {
    const gw = this.#gateways.get(id);
    if (gw === undefined || gw.kind !== 'opcua-server') {
      return { ok: false, code: 'COM-E001', message: `không có OPC UA server id '${id}'` };
    }
    try {
      await (gw as OpcuaGateway).server.deleteCertificate(folder, file);
      return { ok: true };
    } catch (err) {
      return { ok: false, code: 'COM-E003', message: err instanceof Error ? err.message : String(err) };
    }
  }

  setVerbose(gateway: string, on: boolean): boolean {
    if (!this.#gateways.has(gateway)) return false;
    this.#ctx.log.setVerbose(gateway, on);
    return true;
  }

  isVerbose(gateway: string): boolean {
    return this.#ctx.log.isVerbose(gateway);
  }

  logEntries(query: RingLogQuery = {}): { entries: CommsLogEntry[]; dropped: number } {
    return { entries: this.#ctx.log.entries(query), dropped: this.#ctx.log.dropped };
  }

  clearLog(): void {
    this.#ctx.log.clear();
  }

  /** Kết nối lại ngay một adapter ngoài (stop rồi start vòng nền). */
  async reconnectAdapter(id: string): Promise<GatewayResult> {
    const adapter = this.#findAdapter(id);
    if (adapter === undefined) {
      return { ok: false, code: 'COM-E001', message: `không có adapter ngoài id '${id}'` };
    }
    try {
      await adapter.stop();
      adapter.start();
      return { ok: true };
    } catch (err) {
      return { ok: false, code: 'COM-E001', message: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Lệnh CPU PLCSIM từ UI (P5.9a): chỉ adapter plcsim; khác → lỗi rõ. */
  async cpuCommand(id: string, action: 'run' | 'stop' | 'reset'): Promise<GatewayResult> {
    const adapter = this.#findAdapter(id);
    if (adapter === undefined) {
      return { ok: false, code: 'COM-E001', message: `không có adapter ngoài id '${id}'` };
    }
    if (!(adapter instanceof PlcsimAdapter)) {
      return {
        ok: false,
        code: 'COM-E001',
        message: `adapter '${id}' không phải PLCSIM Advanced — lệnh CPU run/stop/reset chỉ áp dụng cho PLCSIM`,
      };
    }
    try {
      await adapter.cpuCommand(action);
      return { ok: true };
    } catch (err) {
      return { ok: false, code: 'COM-E001', message: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Cập nhật tag list PLCSIM từ UI (P5.9a): chỉ plcsim + đang nối. */
  async refreshAdapterTags(
    id: string,
  ): Promise<GatewayResult & { missingTags?: string[] }> {
    const adapter = this.#findAdapter(id);
    if (adapter === undefined) {
      return { ok: false, code: 'COM-E001', message: `không có adapter ngoài id '${id}'` };
    }
    if (!(adapter instanceof PlcsimAdapter)) {
      return {
        ok: false,
        code: 'COM-E001',
        message: `adapter '${id}' không phải PLCSIM Advanced — cập nhật tag list chỉ áp dụng cho PLCSIM`,
      };
    }
    try {
      const r = await adapter.refreshTagList();
      return { ok: true, missingTags: r.missingTags };
    } catch (err) {
      return { ok: false, code: 'COM-E001', message: err instanceof Error ? err.message : String(err) };
    }
  }

  /**
   * Sửa mapping tại chỗ (§10.2): ghi lại comms.yaml (Modbus `map:`) hoặc
   * comms/opcua-overrides.yaml (OPC UA nodeId), kiểm trùng trước khi ghi,
   * rồi khởi động lại gateway nếu đang chạy.
   */
  async updateMapping(id: string, edit: ModbusMapEdit | OpcuaOverrideEdit): Promise<UpdateMappingResult> {
    const gw = this.#gateways.get(id);
    if (gw === undefined) return { ok: false, code: 'COM-E001', message: `không có gateway id '${id}'` };
    if (gw.kind === 's7-server') {
      // Mapping S7 suy ra từ catalog (M5 §7.6) — không sửa tại chỗ như
      // Modbus/OPC UA; muốn đổi địa chỉ thì sửa tags.yaml rồi restart.
      return { ok: false, code: 'COM-E001', message: `S7 server '${id}': mapping suy ra từ catalog, không sửa tại chỗ` };
    }
    if (gw.kind === 'modbus-server') {
      return this.#updateModbusMapping(id, edit as ModbusMapEdit);
    }
    return this.#updateOpcuaMapping(id, edit as OpcuaOverrideEdit);
  }

  // --- nội bộ ---

  #addErrorGateway(id: string, kind: GatewayKind, code: string, message: string): void {
    const d = diag(code === 'COM-E001' ? 'COM-E001' : 'COM-E002', 'error', message);
    this.#ctx.emitDiagnostic(d);
    this.#recordWarning(id, d);
    this.#ctx.log.push({ gateway: id, level: 'error', kind: 'error', summary: message });
    this.#gateways.set(id, new ErrorGateway(id, kind, d.code, message));
  }

  #recordWarning(id: string, d: Diagnostic): void {
    if (d.severity !== 'warning') return;
    const list = this.#warnings.get(id) ?? [];
    list.push(d);
    if (list.length > 5) list.shift();
    this.#warnings.set(id, list);
  }

  #handleGatewayDiagnostic(id: string): (d: Diagnostic) => void {
    return (d) => {
      this.#ctx.emitDiagnostic(d);
      this.#recordWarning(id, d);
      this.#ctx.log.push({
        gateway: id,
        level: d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warn' : 'info',
        kind: d.severity === 'error' ? 'error' : 'info',
        summary: d.message,
      });
    };
  }

  async #buildModbusGateway(cfg: ModbusServerConfig): Promise<ProtocolGateway> {
    const lockPath = join(toPosixPath(this.#ctx.projectDir), 'comms', `modbus-${cfg.id}.lock.yaml`);
    let lock;
    try {
      const text = await this.#readFile(lockPath);
      const parsed = parseModbusLock(text, cfg.id, lockPath);
      if (!parsed.ok) {
        const message = parsed.diagnostics.map((d) => d.message).join('; ');
        this.#addErrorGateway(cfg.id, 'modbus-server', 'COM-E001', message);
        return this.#gateways.get(cfg.id) as ProtocolGateway;
      }
      lock = parsed.lock;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        const message = `Không đọc được file khóa '${lockPath}': ${err instanceof Error ? err.message : String(err)}`;
        this.#addErrorGateway(cfg.id, 'modbus-server', 'COM-E001', message);
        return this.#gateways.get(cfg.id) as ProtocolGateway;
      }
    }
    const built = buildModbusMapping(this.#ctx.broker.list(), cfg, lock);
    if (!built.ok) {
      const message = built.diagnostics.map((d) => d.message).join('; ');
      this.#addErrorGateway(cfg.id, 'modbus-server', 'COM-E001', message);
      return this.#gateways.get(cfg.id) as ProtocolGateway;
    }
    const log = this.#ctx.log;
    const onEvent = (e: ModbusServerEvent): void => {
      switch (e.kind) {
        case 'connect':
          log.push({ gateway: cfg.id, level: 'info', kind: 'session', summary: `Modbus client kết nối (${e.remote})` });
          break;
        case 'disconnect':
          log.push({
            gateway: cfg.id,
            level: 'info',
            kind: 'session',
            summary: `Modbus client ngắt (${e.remote}${e.reason !== undefined ? ` — ${e.reason}` : ''})`,
          });
          break;
        case 'unknown-unit':
          log.push({
            gateway: cfg.id,
            level: 'warn',
            kind: 'info',
            summary: `Modbus unitId lạ ${String(e.unitId)} (txId ${String(e.txId)}) — không trả lời`,
          });
          break;
        case 'frame-error':
          log.push({ gateway: cfg.id, level: 'error', kind: 'error', summary: `Modbus khung lỗi (${e.remote}): ${e.reason}` });
          break;
        case 'connection-limit':
          log.push({ gateway: cfg.id, level: 'warn', kind: 'info', summary: `Modbus vượt giới hạn kết nối (${e.remote})` });
          break;
        case 'warning':
          this.#handleGatewayDiagnostic(cfg.id)(e.diagnostic);
          break;
        case 'request':
          log.push({
            gateway: cfg.id,
            level: 'debug',
            kind: 'request',
            summary: `FC${String(e.fc)} txId=${String(e.txId)} unit=${String(e.unitId)}`,
          });
          break;
      }
    };
    const server = new ModbusTcpServer({ broker: this.#ctx.broker, mapping: built.mapping, config: cfg, onEvent });
    return new ModbusGateway({
      server,
      mapping: built.mapping,
      config: cfg,
      log,
      emitDiagnostic: this.#handleGatewayDiagnostic(cfg.id),
      ...(this.#ctx.onStatusChange !== undefined ? { onStatusChange: this.#ctx.onStatusChange } : {}),
    });
  }

  #buildS7Gateway(cfg: S7ServerConfig): ProtocolGateway {
    const built = buildS7Mapping(this.#ctx.broker.list(), cfg.id, cfg.controller);
    if (!built.ok) {
      const message = built.diagnostics.map((d) => d.message).join('; ');
      this.#addErrorGateway(cfg.id, 's7-server', 'COM-E001', message);
      return this.#gateways.get(cfg.id) as ProtocolGateway;
    }
    const runtime: S7ServerRuntimeConfig = {
      id: cfg.id,
      controller: cfg.controller,
      host: cfg.host,
      port: cfg.port,
      rackSlot: cfg.rackSlot,
      unmapped: cfg.unmapped,
      limits: cfg.limits,
    };
    const log = this.#ctx.log;
    const onEvent = (e: S7ServerEvent): void => {
      switch (e.kind) {
        case 'connect':
          log.push({ gateway: cfg.id, level: 'info', kind: 'session', summary: `S7 client kết nối (${e.remote})` });
          break;
        case 'disconnect':
          log.push({
            gateway: cfg.id,
            level: 'info',
            kind: 'session',
            summary: `S7 client ngắt (${e.remote}${e.reason !== undefined ? ` — ${e.reason}` : ''})`,
          });
          break;
        case 'rejected-tsap':
          log.push({
            gateway: cfg.id,
            level: 'warn',
            kind: 'info',
            summary: `S7 TSAP lạ rack ${String(e.rack)} slot ${String(e.slot)} (${e.remote}) — không trả lời`,
          });
          break;
        case 'frame-error':
          log.push({ gateway: cfg.id, level: 'error', kind: 'error', summary: `S7 khung lỗi (${e.remote}): ${e.reason}` });
          break;
        case 'connection-limit':
          log.push({ gateway: cfg.id, level: 'warn', kind: 'info', summary: `S7 vượt giới hạn kết nối (${e.remote})` });
          break;
        case 'warning':
          this.#handleGatewayDiagnostic(cfg.id)(e.diagnostic);
          break;
        case 'request':
          log.push({
            gateway: cfg.id,
            level: 'debug',
            kind: 'request',
            summary: `S7 fn=0x${e.fn.toString(16)} pduRef=${String(e.pduRef)}`,
          });
          break;
      }
    };
    const server = new S7TcpServer({ broker: this.#ctx.broker, mapping: built.mapping, config: runtime, onEvent });
    // Tag String / sym: bị loại khỏi mapping — báo COM-W010 để UI thấy.
    for (const name of [...built.mapping.skippedStrings, ...built.mapping.skippedSymbolic]) {
      this.#handleGatewayDiagnostic(cfg.id)(
        diag(
          'COM-W010',
          'warning',
          `S7 server '${cfg.id}': tag '${name}' không phục vụ qua S7 (String/sym: chưa hỗ trợ)`,
          undefined,
          'Bỏ tag khỏi controller hoặc đổi địa chỉ/kiểu nếu cần phục vụ qua S7.',
        ),
      );
    }
    return new S7Gateway({
      server,
      mapping: built.mapping,
      config: cfg,
      log,
      emitDiagnostic: this.#handleGatewayDiagnostic(cfg.id),
      ...(this.#ctx.onStatusChange !== undefined ? { onStatusChange: this.#ctx.onStatusChange } : {}),
    });
  }

  #buildOpcuaGateway(cfg: OpcUaServerConfig): ProtocolGateway {
    const log = this.#ctx.log;
    const server = new OpcUaServer({
      broker: this.#ctx.broker,
      config: cfg,
      projectDir: this.#ctx.projectDir,
      pkiRoot: this.#ctx.pki.root,
      tagDefs: this.#ctx.tagDefs,
      projectHasErrorDiagnostics: this.#ctx.projectHasErrorDiagnostics,
      ...(this.#ctx.simState !== undefined ? { simState: this.#ctx.simState } : {}),
      readFile: this.#readFile,
      onRequest: (e) => {
        log.push({
          gateway: cfg.id,
          level: 'debug',
          kind: 'request',
          summary: `OPC UA ${e.kind} tag '${e.tag}'`,
        });
      },
      onDiagnostic: this.#handleGatewayDiagnostic(cfg.id),
      onEvent: (e) => {
        switch (e.kind) {
          case 'started':
            log.push({ gateway: cfg.id, level: 'info', kind: 'info', summary: `OPC UA server '${cfg.id}' đang chạy (${e.endpoint})` });
            break;
          case 'stopped':
            log.push({ gateway: cfg.id, level: 'info', kind: 'info', summary: `OPC UA server '${cfg.id}' đã dừng` });
            break;
          case 'client-connected':
            log.push({ gateway: cfg.id, level: 'info', kind: 'session', summary: `OPC UA client kết nối (${String(e.clients)} session)` });
            break;
          case 'client-disconnected':
            log.push({ gateway: cfg.id, level: 'info', kind: 'session', summary: `OPC UA client ngắt (${String(e.clients)} session)` });
            break;
          case 'pki-regenerated':
            log.push({ gateway: cfg.id, level: 'warn', kind: 'info', summary: `OPC UA chứng chỉ tạo lại: ${e.reason}` });
            break;
        }
      },
    });
    return new OpcuaGateway({
      server,
      log,
      emitDiagnostic: this.#handleGatewayDiagnostic(cfg.id),
      ...(this.#ctx.onStatusChange !== undefined ? { onStatusChange: this.#ctx.onStatusChange } : {}),
    });
  }

  #findAdapter(id: string): ExternalAdapterBase | undefined {
    for (const c of this.#ctx.bundle.controllers) {
      if (c instanceof ExternalAdapterBase && c.id === id) return c;
    }
    return undefined;
  }

  async #pkiAction(id: string, action: 'trust' | 'reject', file: string): Promise<GatewayResult> {
    const gw = this.#gateways.get(id);
    if (gw === undefined || gw.kind !== 'opcua-server') {
      return { ok: false, code: 'COM-E001', message: `không có OPC UA server id '${id}'` };
    }
    try {
      const server = (gw as OpcuaGateway).server;
      if (action === 'trust') await server.trustCertificate(file);
      else await server.rejectCertificate(file);
      return { ok: true };
    } catch (err) {
      return { ok: false, code: 'COM-E003', message: err instanceof Error ? err.message : String(err) };
    }
  }

  async #updateModbusMapping(id: string, edit: ModbusMapEdit): Promise<UpdateMappingResult> {
    const cfg = this.#configs.get(id) as ModbusServerConfig | undefined;
    if (cfg === undefined || !('unitIds' in cfg)) {
      return { ok: false, code: 'COM-E001', message: `không có Modbus server id '${id}'` };
    }
    if (!('remove' in edit)) {
      const tag = this.#ctx.broker.get(edit.tag);
      if (tag === undefined) {
        return { ok: false, code: 'COM-E001', message: `tag '${edit.tag}' không tồn tại trong project` };
      }
    }
    const commsPath = join(toPosixPath(this.#ctx.projectDir), toPosixPath(this.#ctx.commsPath));
    let text: string;
    try {
      text = await this.#readFile(commsPath);
    } catch (err) {
      return { ok: false, code: 'COM-E001', message: `không đọc được '${commsPath}': ${err instanceof Error ? err.message : String(err)}` };
    }
    const updated = upsertModbusMapInYaml(text, id, edit);
    if (typeof updated !== 'string') {
      return { ok: false, code: 'COM-E001', message: updated.error };
    }
    // Kiểm trùng trước khi ghi: parse lại + dựng mapping thử.
    const reparsed = parseCommsFile(updated, this.#ctx.commsPath);
    if (!reparsed.ok) {
      return { ok: false, code: 'COM-E001', message: reparsed.diagnostics.map((d) => d.message).join('; ') };
    }
    const newCfg = reparsed.file.modbusServers.find((s) => s.id === id);
    if (newCfg === undefined) {
      return { ok: false, code: 'COM-E001', message: `không tìm thấy Modbus server '${id}' sau khi sửa` };
    }
    const built = buildModbusMapping(this.#ctx.broker.list(), newCfg);
    if (!built.ok) {
      return { ok: false, code: 'COM-E011', message: built.diagnostics.map((d) => d.message).join('; ') };
    }
    await this.#writeFile(commsPath, updated);
    this.#configs.set(id, newCfg);
    const wasRunning = this.#gateways.get(id)?.status().state === 'running';
    await this.#gateways.get(id)?.stop();
    this.#gateways.set(id, await this.#buildModbusGateway(newCfg));
    if (wasRunning) {
      const r = await this.#gateways.get(id)?.start();
      if (r !== undefined && !r.ok) return { ok: false, code: r.code ?? 'COM-E002', message: r.message ?? 'khởi động lại gateway lỗi' };
    }
    const rows = this.#gateways.get(id)?.mappingRows() ?? [];
    return { ok: true, rows };
  }

  async #updateOpcuaMapping(id: string, edit: OpcuaOverrideEdit): Promise<UpdateMappingResult> {
    const cfg = this.#configs.get(id) as OpcUaServerConfig | undefined;
    if (cfg === undefined || !('security' in cfg)) {
      return { ok: false, code: 'COM-E001', message: `không có OPC UA server id '${id}'` };
    }
    const tag = this.#ctx.broker.get(edit.tag);
    if (tag === undefined) {
      return { ok: false, code: 'COM-E001', message: `tag '${edit.tag}' không tồn tại trong project` };
    }
    if (!('remove' in edit) && !isValidNodeIdString(edit.nodeId)) {
      return {
        ok: false,
        code: 'COM-E001',
        message: `NodeId '${edit.nodeId}' không hợp lệ — cần dạng ns=<n>;s=... hoặc ns=<n>;i=<số>`,
      };
    }
    const overridesPath = join(toPosixPath(this.#ctx.projectDir), 'comms/opcua-overrides.yaml');
    let text = '';
    try {
      text = await this.#readFile(overridesPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        return { ok: false, code: 'COM-E001', message: `không đọc được '${overridesPath}': ${err instanceof Error ? err.message : String(err)}` };
      }
    }
    const updated = upsertOpcuaOverrideInYaml(text, edit);
    // Kiểm trùng NodeId trước khi ghi: dựng map thử với overrides mới.
    const parsedOverrides = parseYaml(updated) as Array<{ tag: string; nodeId: string }> | null;
    const overrideMap = new Map<string, string>();
    for (const o of parsedOverrides ?? []) overrideMap.set(o.tag, o.nodeId);
    const entries = this.#ctx.broker.list().map((t) => ({
      tagName: t.name,
      controller: t.controller,
      ...(overrideMap.get(t.name) !== undefined ? { override: overrideMap.get(t.name) as string } : {}),
    }));
    const { diagnostics } = buildNodeIdMap(entries, {
      scheme: cfg.nodeIdScheme,
      namespaceIndex: cfg.namespaceIndex ?? (cfg.nodeIdScheme === 's7-1500' ? 3 : 2),
    });
    if (diagnostics.length > 0) {
      return { ok: false, code: 'COM-E010', message: diagnostics.map((d) => d.message).join('; ') };
    }
    await this.#writeFile(overridesPath, updated);
    const wasRunning = this.#gateways.get(id)?.status().state === 'running';
    await this.#gateways.get(id)?.stop();
    this.#gateways.set(id, this.#buildOpcuaGateway(cfg));
    if (wasRunning) {
      const r = await this.#gateways.get(id)?.start();
      if (r !== undefined && !r.ok) return { ok: false, code: r.code ?? 'COM-E002', message: r.message ?? 'khởi động lại gateway lỗi' };
    }
    const rows = this.#gateways.get(id)?.mappingRows() ?? [];
    return { ok: true, rows };
  }
}
