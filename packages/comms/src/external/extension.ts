// Extension đăng ký adapter external:modbus — @vcs/comms (M4 §6.6, §9, P4.3).
// Factory: endpoint (def.endpoint) + config (zod) + file mapping (YAML, tương
// đối projectDir) → ModbusTcpClient + ModbusAdapter. Lỗi cấu hình → ném Error
// mang COM-E001 (builder bọc thành SIM-E001, controller bị bỏ qua — OQ-025).

import { readFile } from 'node:fs/promises';
import { join as posixJoin } from 'node:path/posix';
import { z } from 'zod';
import { parse as parseYaml } from 'yaml';
import type { DataType } from 'node-opcua';
import type { SimulationExtension } from '@vcs/kernel';
import type { DataType as TagDataType } from '@vcs/schemas';
import { toPosixPath } from '../posix-path.js';
import { ModbusAdapter, modbusAdapterConfigSchema, parseTcpEndpoint } from '../modbus/adapter.js';
import { ModbusTcpClient } from '../modbus/client.js';
import { S7Adapter, s7AdapterConfigSchema, type S7MappingOverride } from '../s7/adapter.js';
import { S7TcpClient } from '../s7/client.js';
import { BridgeClient } from '../plcsim/bridge-client.js';
import {
  PlcsimAdapter,
  plcsimAdapterConfigSchema,
} from '../plcsim/adapter.js';
import { defaultModbusServerConfig, modbusMapOverrideSchema, type ModbusMapOverride } from '../modbus/config.js';
import { adapterTableForTag, brokerTagsForExport, buildModbusMapping } from '../modbus/mapping.js';
import { DEFAULT_NAMESPACE_INDEX } from '../opcua/config.js';
import { opcuaDataTypeFromName } from '../opcua/compat.js';
import { buildNodeIdMap, isValidNodeIdString, type NodeIdEntry } from '../opcua/nodeid.js';
import { opcuaDataType } from '../opcua/mapping.js';
import {
  OpcuaAdapter,
  opcuaAdapterConfigSchema,
  opcuaMappingFileSchema,
  parseOpcuaEndpoint,
  type OpcuaMappingFile,
} from '../opcua/adapter.js';

/**
 * Định dạng file mapping YAML (tier B, OQ-413 — spec §6.6 chỉ nói `mapping:`
 * file, không định nghĩa nội dung): `{ map: [{tag, table, address}],
 * autoMap: {enabled} }`. `autoMap.enabled` trong file thắng config.
 */
export const modbusMappingFileSchema = z.object({
  map: z.array(modbusMapOverrideSchema).default([]),
  autoMap: z.object({ enabled: z.boolean().default(true) }).default({ enabled: true }),
});

export type ModbusMappingFile = z.output<typeof modbusMappingFileSchema>;

export interface ModbusAdapterExtensionOptions {
  /** Thư mục gốc project — bắt buộc khi config dùng `mapping:` file. */
  projectDir?: string;
  /** Đọc file (mặc định fs). Test tiêm trực tiếp. */
  readFile?: (path: string) => Promise<string>;
  /** Timer wall cho adapter — mặc định setInterval/clearInterval toàn cục. */
  setIntervalFn?: (cb: () => void, ms: number) => unknown;
  clearIntervalFn?: (id: unknown) => void;
}

export function modbusAdapterExtension(opts: ModbusAdapterExtensionOptions = {}): SimulationExtension {
  const read = opts.readFile ?? ((p: string) => readFile(p, 'utf8'));
  return {
    id: 'modbus-adapter',
    apply(ctx) {
      ctx.registerController('external:modbus', async (def, c) => {
        if (def.mode !== 'external') {
          throw new Error(`COM-E001: factory external:modbus nhận controller mode '${def.mode}'`);
        }
        const { host, port } = parseTcpEndpoint(def.endpoint);
        const parsed = modbusAdapterConfigSchema.safeParse(def.config);
        if (!parsed.success) {
          throw new Error(
            `COM-E001: cấu hình adapter modbus '${def.id}' không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
          );
        }
        const cfg = parsed.data;
        let fileMap: ModbusMapOverride[] = [];
        let fileAutoMap: boolean | undefined;
        if (cfg.mapping !== undefined) {
          if (opts.projectDir === undefined) {
            throw new Error(
              `COM-E001: adapter '${def.id}' khai mapping '${cfg.mapping}' nhưng extension không có projectDir`,
            );
          }
          // Đường dẫn project-relative luôn dùng `/` (AGENTS.md §12). KHÔNG dùng
          // `resolve` của `node:path`: trên Windows thật nó resolve theo ổ đĩa
          // của CWD (`/proj` → `D:\proj\...` khi CWD ở ổ D:, CI #476) nên
          // `readFile` tiêm trong test (so literal `/proj/...`) trượt, factory
          // ném COM-E001, controller bị bỏ (SIM-E001, OQ-025) — lỗi
          // chỉ-Windows PR #75 vòng 2. `posix.join` nối chuỗi tất định, không
          // resolve theo CWD/ổ đĩa; `posix.resolve` cũng không dùng được (coi
          // `C:/...` là tương đối). `toPosixPath` chuẩn hóa dấu `\` nếu
          // projectDir thật trên Windows chứa `\`. Node fs chấp nhận `/`
          // trên Windows nên đọc file thật vẫn đúng.
          const path = toPosixPath(posixJoin(opts.projectDir, cfg.mapping));
          let text: string;
          try {
            text = await read(path);
          } catch (err) {
            throw new Error(
              `COM-E001: không đọc được file mapping '${cfg.mapping}' của adapter '${def.id}': ${err instanceof Error ? err.message : String(err)}`,
            );
          }
          let data: unknown;
          try {
            data = parseYaml(text);
          } catch (err) {
            throw new Error(
              `COM-E001: file mapping '${cfg.mapping}' sai cú pháp YAML: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
          const fileParsed = modbusMappingFileSchema.safeParse(data);
          if (!fileParsed.success) {
            throw new Error(
              `COM-E001: file mapping '${cfg.mapping}' không đúng schema: ${fileParsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
            );
          }
          fileMap = fileParsed.data.map;
          fileAutoMap = fileParsed.data.autoMap.enabled;
        }
        const autoMapEnabled = fileAutoMap ?? cfg.autoMap.enabled;
        const tags = brokerTagsForExport(c.project.catalog.all(), c.project.config.controllers);
        const serverCfg = {
          ...defaultModbusServerConfig(`adapter-${def.id}`, def.id),
          port: 0,
          unitIds: [cfg.unitId],
          byteOrder: cfg.byteOrder,
          autoMap: { include: autoMapEnabled ? '*' : '', memory: false },
          map: fileMap,
        };
        const built = buildModbusMapping(tags, serverCfg, undefined, { tableFor: adapterTableForTag });
        if (!built.ok) {
          throw new Error(
            `COM-E001: mapping adapter '${def.id}' lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`,
          );
        }
        const tagAreas = new Map(c.project.catalog.all().map((t) => [t.name, t.area]));
        const client = new ModbusTcpClient({
          host,
          port,
          unitId: cfg.unitId,
          timeoutMs: cfg.timeoutMs,
          retries: cfg.retries,
        });
        return new ModbusAdapter(def.id, {
          client,
          mapping: built.mapping,
          tagAreas,
          gapMax: cfg.gapMax,
          pollMs: cfg.pollMs,
          writeMs: cfg.writeMs,
          onDisconnect: cfg.onDisconnect,
          ...(opts.setIntervalFn !== undefined ? { setIntervalFn: opts.setIntervalFn } : {}),
          ...(opts.clearIntervalFn !== undefined ? { clearIntervalFn: opts.clearIntervalFn } : {}),
        });
      });
    },
  };
}

export interface OpcuaAdapterExtensionOptions {
  /** Thư mục gốc project — bắt buộc khi config dùng `mapping:` file; gốc cho thư mục chứng chỉ client. */
  projectDir?: string;
  /** Đọc file (mặc định fs). Test tiêm trực tiếp. */
  readFile?: (path: string) => Promise<string>;
  /** Timer wall cho adapter — mặc định setInterval/clearInterval toàn cục. */
  setIntervalFn?: (cb: () => void, ms: number) => unknown;
  clearIntervalFn?: (id: unknown) => void;
}

/**
 * Extension đăng ký adapter external:opcua — @vcs/comms (M4 §8, §9, P4.5).
 * Factory: endpoint (def.endpoint) + config (zod) + file mapping (YAML, tương
 * đối projectDir) → OpcuaAdapter. NodeId mặc định theo scheme (§7.1, đối xứng
 * với server P4.4); file mapping ghi đè/bổ sung. Lỗi cấu hình → ném Error
 * mang COM-E001 (builder bọc thành SIM-E001, controller bị bỏ qua — OQ-025).
 * Mật khẩu username đọc từ biến môi trường lúc dựng (thiếu → COM-E001,
 * fail-loud như server P4.4); mật khẩu không vào file cấu hình.
 */
export function opcuaAdapterExtension(opts: OpcuaAdapterExtensionOptions = {}): SimulationExtension {
  const read = opts.readFile ?? ((p: string) => readFile(p, 'utf8'));
  return {
    id: 'opcua-adapter',
    apply(ctx) {
      ctx.registerController('external:opcua', async (def, c) => {
        if (def.mode !== 'external') {
          throw new Error(`COM-E001: factory external:opcua nhận controller mode '${def.mode}'`);
        }
        parseOpcuaEndpoint(def.endpoint);
        const parsed = opcuaAdapterConfigSchema.safeParse(def.config);
        if (!parsed.success) {
          throw new Error(
            `COM-E001: cấu hình adapter opcua '${def.id}' không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
          );
        }
        const cfg = parsed.data;
        // File mapping YAML (xem OQ-415): `{map: [{tag, nodeId, dataType?}]}`.
        // Đường dẫn project-relative luôn dùng `posix.join` + `toPosixPath`
        // (bài học Windows P4.3, CI #476 — KHÔNG dùng `node:path` resolve).
        let fileEntries: OpcuaMappingFile['map'] = [];
        if (cfg.mapping !== undefined) {
          if (opts.projectDir === undefined) {
            throw new Error(
              `COM-E001: adapter '${def.id}' khai mapping '${cfg.mapping}' nhưng extension không có projectDir`,
            );
          }
          const path = toPosixPath(posixJoin(opts.projectDir, cfg.mapping));
          let text: string;
          try {
            text = await read(path);
          } catch (err) {
            throw new Error(
              `COM-E001: không đọc được file mapping '${cfg.mapping}' của adapter '${def.id}': ${err instanceof Error ? err.message : String(err)}`,
            );
          }
          let data: unknown;
          try {
            data = parseYaml(text);
          } catch (err) {
            throw new Error(
              `COM-E001: file mapping '${cfg.mapping}' sai cú pháp YAML: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
          const fileParsed = opcuaMappingFileSchema.safeParse(data);
          if (!fileParsed.success) {
            throw new Error(
              `COM-E001: file mapping '${cfg.mapping}' không đúng schema: ${fileParsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
            );
          }
          fileEntries = fileParsed.data.map;
        }
        const allTags = c.project.catalog.all();
        const tagAreas = new Map(allTags.map((t) => [t.name, t.area]));
        const tagTypes = new Map(allTags.map((t) => [t.name, t.type]));
        const fileByTag = new Map<string, { nodeId: string; dataType?: string }>();
        for (const e of fileEntries) {
          if (!tagAreas.has(e.tag)) {
            throw new Error(
              `COM-E001: mapping OPC UA của adapter '${def.id}' nhắc tag '${e.tag}' không có trong catalog`,
            );
          }
          if (!isValidNodeIdString(e.nodeId)) {
            throw new Error(
              `COM-E001: nodeId '${e.nodeId}' của tag '${e.tag}' không hợp lệ (cần ns=<n>;s=... hoặc ns=<n>;i=<số>)`,
            );
          }
          if (e.dataType !== undefined && opcuaDataTypeFromName(e.dataType) === undefined) {
            throw new Error(
              `COM-E001: dataType '${e.dataType}' của tag '${e.tag}' không phải tên DataType OPC UA`,
            );
          }
          if (fileByTag.has(e.tag)) {
            throw new Error(`COM-E001: tag '${e.tag}' xuất hiện 2 lần trong file mapping của adapter '${def.id}'`);
          }
          fileByTag.set(e.tag, { nodeId: e.nodeId, ...(e.dataType !== undefined ? { dataType: e.dataType } : {}) });
        }
        const namespaceIndex =
          cfg.namespaceIndex ?? (cfg.nodeIdScheme === 'vcs' ? DEFAULT_NAMESPACE_INDEX.vcs : DEFAULT_NAMESPACE_INDEX['s7-1500']);
        const expectedOf = (tag: string): DataType => {
          const override = fileByTag.get(tag)?.dataType;
          if (override !== undefined) return opcuaDataTypeFromName(override) as DataType;
          return opcuaDataType(tagTypes.get(tag) as TagDataType);
        };
        const nodeIds = new Map<string, string>();
        const expectedTypes = new Map<string, DataType>();
        if (cfg.nodeIdScheme === 'explicit') {
          // explicit: chỉ dùng mapping file.
          for (const [tag, e] of fileByTag) {
            nodeIds.set(tag, e.nodeId);
            expectedTypes.set(tag, expectedOf(tag));
          }
        } else {
          const ctrlTags = allTags.filter(
            (t) => t.controller === def.id && (t.area === 'I' || t.area === 'Q'),
          );
          const entries: NodeIdEntry[] = [];
          for (const t of ctrlTags) {
            const override = fileByTag.get(t.name)?.nodeId;
            entries.push(
              override !== undefined
                ? { tagName: t.name, controller: def.id, override }
                : { tagName: t.name, controller: def.id },
            );
          }
          const built = buildNodeIdMap(entries, { scheme: cfg.nodeIdScheme, namespaceIndex });
          if (built.diagnostics.length > 0) {
            throw new Error(
              `COM-E001: mapping OPC UA của adapter '${def.id}' lỗi: ${built.diagnostics.map((d) => d.message).join('; ')}`,
            );
          }
          for (const [tag, nodeId] of built.nodeIds) {
            nodeIds.set(tag, nodeId);
            expectedTypes.set(tag, expectedOf(tag));
          }
          // File entries cho tag M/DB (không qua buildNodeIdMap) — adapter
          // cảnh báo COM-W010 + bỏ qua (khung chỉ trao đổi I/Q, §9).
          for (const [tag, e] of fileByTag) {
            if (!nodeIds.has(tag)) {
              nodeIds.set(tag, e.nodeId);
              expectedTypes.set(tag, expectedOf(tag));
            }
          }
        }
        let auth: { type: 'anonymous' } | { type: 'username'; user: string; password: string } = {
          type: 'anonymous',
        };
        if (cfg.auth.type === 'username') {
          const password = process.env[cfg.auth.passwordEnv];
          if (password === undefined || password === '') {
            throw new Error(
              `COM-E001: adapter '${def.id}' cần biến môi trường '${cfg.auth.passwordEnv}' cho mật khẩu OPC UA (chưa đặt)`,
            );
          }
          auth = { type: 'username', user: cfg.auth.user, password };
        }
        return new OpcuaAdapter(def.id, {
          endpoint: def.endpoint,
          securityMode: cfg.securityMode,
          securityPolicy: cfg.securityPolicy,
          auth,
          nodeIdScheme: cfg.nodeIdScheme,
          namespaceIndex,
          nodeIds,
          expectedTypes,
          tagAreas,
          tagTypes,
          publishingIntervalMs: cfg.publishingIntervalMs,
          writeBatchMs: cfg.writeBatchMs,
          connectTimeoutMs: cfg.connectTimeoutMs,
          reconnect: cfg.reconnect,
          onDisconnect: cfg.onDisconnect,
          pollMs: cfg.pollMs,
          autoTrustServer: cfg.autoTrustServer,
          ...(opts.projectDir !== undefined
            ? { certificateFolder: toPosixPath(posixJoin(opts.projectDir, '.vcs', 'pki-client', def.id)) }
            : {}),
          ...(opts.setIntervalFn !== undefined ? { setIntervalFn: opts.setIntervalFn } : {}),
          ...(opts.clearIntervalFn !== undefined ? { clearIntervalFn: opts.clearIntervalFn } : {}),
        });
      });
    },
  };
}

export interface PlcsimAdapterExtensionOptions {
  /** Timer wall cho adapter — mặc định setInterval/clearInterval toàn cục. */
  setIntervalFn?: (cb: () => void, ms: number) => unknown;
  clearIntervalFn?: (id: unknown) => void;
  /** Đọc biến môi trường (mặc định process.env). Test tiêm trực tiếp. */
  readEnv?: (name: string) => string | undefined;
}

/**
 * Extension đăng ký adapter external:plcsim-advanced — @vcs/comms (M5 §6, P5.2).
 * Factory: endpoint (def.endpoint) + config (zod) → BridgeClient + PlcsimAdapter.
 * Token HMAC đọc từ biến môi trường lúc dựng (tokenEnv; thiếu → COM-E001
 * fail-loud như mật khẩu OPC UA P4.5). Không có tokenEnv → hello không auth
 * (loopback cho phép theo §5.3; fake agent bắt buộc auth nên test luôn đặt token).
 * Lỗi cấu hình → ném Error mang COM-E001 (builder bọc thành SIM-E001 — OQ-025).
 */
export function plcsimAdapterExtension(opts: PlcsimAdapterExtensionOptions = {}): SimulationExtension {
  const readEnv = opts.readEnv ?? ((name: string) => process.env[name]);
  return {
    id: 'plcsim-adapter',
    apply(ctx) {
      ctx.registerController('external:plcsim-advanced', (def, c) => {
        if (def.mode !== 'external') {
          throw new Error(`COM-E001: factory external:plcsim-advanced nhận controller mode '${def.mode}'`);
        }
        const { host, port } = parseTcpEndpoint(def.endpoint);
        const parsed = plcsimAdapterConfigSchema.safeParse(def.config);
        if (!parsed.success) {
          throw new Error(
            `COM-E001: cấu hình adapter plcsim '${def.id}' không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
          );
        }
        const cfg = parsed.data;
        let token: string | undefined;
        if (cfg.tokenEnv !== undefined) {
          const value = readEnv(cfg.tokenEnv);
          if (value === undefined || value === '') {
            throw new Error(
              `COM-E001: adapter '${def.id}' cần biến môi trường '${cfg.tokenEnv}' cho token Bridge Agent (chưa đặt)`,
            );
          }
          token = value;
        }
        const tags = c.project.catalog.all().filter((t) => t.controller === def.id);
        const client = new BridgeClient({
          host,
          port,
          connectTimeoutMs: cfg.timeouts.connectMs,
          commandTimeoutMs: cfg.timeouts.commandMs,
          ...(token !== undefined ? { token } : {}),
        });
        const adapter = new PlcsimAdapter(def.id, {
          client,
          config: cfg,
          endpoint: def.endpoint,
          tags,
          ...(opts.setIntervalFn !== undefined ? { setIntervalFn: opts.setIntervalFn } : {}),
          ...(opts.clearIntervalFn !== undefined ? { clearIntervalFn: opts.clearIntervalFn } : {}),
        });
        client.setOnEvent((ev) => {
          void adapter.handleBridgeEvent(ev);
        });
        return adapter;
      });
    },
  };
}

export interface S7AdapterExtensionOptions {
  /** Thư mục gốc project — bắt buộc khi config dùng `mapping:` file. */
  projectDir?: string;
  /** Đọc file (mặc định fs). Test tiêm trực tiếp. */
  readFile?: (path: string) => Promise<string>;
  /** Timer wall cho adapter — mặc định setInterval/clearInterval toàn cục. */
  setIntervalFn?: (cb: () => void, ms: number) => unknown;
  clearIntervalFn?: (id: unknown) => void;
}

/**
 * Định dạng file mapping YAML (M5 §7.3): `{map: [{tag, area, db, byte, bit}]}`
 * — ghi đè địa chỉ PLC của tag (mặc định dùng địa chỉ tuyệt đối trong tags.yaml).
 * Tag I có map: DB sẽ ghi vào DB đó khi `writeInputsTo: db:<n>` (db phải khớp N).
 */
export const s7MappingFileSchema = z.object({
  map: z
    .array(
      z.object({
        tag: z.string().min(1),
        area: z.enum(['I', 'Q', 'M', 'DB']),
        db: z.number().int().min(0).max(65535).default(0),
        byte: z.number().int().min(0).max(65535),
        bit: z.number().int().min(0).max(7).default(0),
      }),
    )
    .default([]),
});

export type S7MappingFile = z.output<typeof s7MappingFileSchema>;

/**
 * Extension đăng ký adapter external:s7 — @vcs/comms (M5 §7.3, P5.5).
 * Factory: endpoint (def.endpoint) + config (zod) + file mapping (YAML, tương
 * đối projectDir) → S7TcpClient + S7Adapter. Lỗi cấu hình → ném Error mang
 * COM-E001 (builder bọc thành SIM-E001, controller bị bỏ qua — OQ-025).
 */
export function s7AdapterExtension(opts: S7AdapterExtensionOptions = {}): SimulationExtension {
  const read = opts.readFile ?? ((p: string) => readFile(p, 'utf8'));
  return {
    id: 's7-adapter',
    apply(ctx) {
      ctx.registerController('external:s7', async (def, c) => {
        if (def.mode !== 'external') {
          throw new Error(`COM-E001: factory external:s7 nhận controller mode '${def.mode}'`);
        }
        const { host, port } = parseTcpEndpoint(def.endpoint);
        const parsed = s7AdapterConfigSchema.safeParse(def.config);
        if (!parsed.success) {
          throw new Error(
            `COM-E001: cấu hình adapter s7 '${def.id}' không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
          );
        }
        const cfg = parsed.data;
        const allTags = c.project.catalog.all();
        const overrides = new Map<string, S7MappingOverride>();
        if (cfg.mapping !== undefined) {
          if (opts.projectDir === undefined) {
            throw new Error(
              `COM-E001: adapter '${def.id}' khai mapping '${cfg.mapping}' nhưng extension không có projectDir`,
            );
          }
          // Đường dẫn project-relative luôn dùng `posix.join` + `toPosixPath`
          // (bài học Windows P4.3, CI #476 — KHÔNG dùng `node:path` resolve).
          const path = toPosixPath(posixJoin(opts.projectDir, cfg.mapping));
          let text: string;
          try {
            text = await read(path);
          } catch (err) {
            throw new Error(
              `COM-E001: không đọc được file mapping '${cfg.mapping}' của adapter '${def.id}': ${err instanceof Error ? err.message : String(err)}`,
            );
          }
          let data: unknown;
          try {
            data = parseYaml(text);
          } catch (err) {
            throw new Error(
              `COM-E001: file mapping '${cfg.mapping}' sai cú pháp YAML: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
          const fileParsed = s7MappingFileSchema.safeParse(data);
          if (!fileParsed.success) {
            throw new Error(
              `COM-E001: file mapping '${cfg.mapping}' không đúng schema: ${fileParsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
            );
          }
          for (const m of fileParsed.data.map) {
            const tag = allTags.find((t) => t.name === m.tag);
            if (tag === undefined) {
              throw new Error(
                `COM-E001: mapping S7 của adapter '${def.id}' nhắc tag '${m.tag}' không có trong catalog`,
              );
            }
            if (tag.controller !== def.id) {
              throw new Error(
                `COM-E001: mapping S7 của adapter '${def.id}' nhắc tag '${m.tag}' không thuộc controller '${def.id}'`,
              );
            }
            if (overrides.has(m.tag)) {
              throw new Error(
                `COM-E001: tag '${m.tag}' xuất hiện 2 lần trong file mapping của adapter '${def.id}'`,
              );
            }
            // Tag I chuyển ghi sang DB: override phải là DB với db khớp N.
            if (tag.area === 'I' && cfg.writeInputsTo !== 'image') {
              const wantDb = Number(cfg.writeInputsTo.slice(3));
              if (m.area !== 'DB' || m.db !== wantDb) {
                throw new Error(
                  `COM-E001: mapping của tag I '${m.tag}' phải là DB${String(wantDb)} vì writeInputsTo=${cfg.writeInputsTo}`,
                );
              }
            }
            overrides.set(m.tag, { area: m.area, db: m.db, byte: m.byte, bit: m.bit });
          }
        }
        const tags = allTags.filter((t) => t.controller === def.id);
        const unsupportedTags = tags.filter((t) => t.address.startsWith('sym:')).map((t) => t.name);
        const client = new S7TcpClient({
          host,
          port,
          rack: cfg.rack,
          slot: cfg.slot,
          requestedPdu: cfg.pduSize,
          timeoutMs: cfg.timeoutMs,
          retries: cfg.retries,
        });
        return new S7Adapter(def.id, {
          client,
          tags,
          config: cfg,
          mappingOverrides: overrides,
          unsupportedTags,
          pollMs: cfg.pollMs,
          writeMs: cfg.writeMs,
          onDisconnect: cfg.onDisconnect,
          ...(opts.setIntervalFn !== undefined ? { setIntervalFn: opts.setIntervalFn } : {}),
          ...(opts.clearIntervalFn !== undefined ? { clearIntervalFn: opts.clearIntervalFn } : {}),
        });
      });
    },
  };
}
