// Extension đăng ký adapter external:modbus — @vcs/comms (M4 §6.6, §9, P4.3).
// Factory: endpoint (def.endpoint) + config (zod) + file mapping (YAML, tương
// đối projectDir) → ModbusTcpClient + ModbusAdapter. Lỗi cấu hình → ném Error
// mang COM-E001 (builder bọc thành SIM-E001, controller bị bỏ qua — OQ-025).

import { readFile } from 'node:fs/promises';
import { join as posixJoin } from 'node:path/posix';
import { z } from 'zod';
import { parse as parseYaml } from 'yaml';
import type { SimulationExtension } from '@vcs/kernel';
import { toPosixPath } from '../posix-path.js';
import { ModbusAdapter, modbusAdapterConfigSchema, parseTcpEndpoint } from '../modbus/adapter.js';
import { ModbusTcpClient } from '../modbus/client.js';
import { defaultModbusServerConfig, modbusMapOverrideSchema, type ModbusMapOverride } from '../modbus/config.js';
import { adapterTableForTag, brokerTagsForExport, buildModbusMapping } from '../modbus/mapping.js';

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
