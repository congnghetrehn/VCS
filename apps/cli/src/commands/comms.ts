// Lệnh `vcs comms export|lock <dir>` — @vcs/cli (M4 §6.3, AMENDMENTS A14).
// export: xây mapping Modbus từ tags của dự án + comms/comms.yaml, ghi CSV
//   `comms/modbus-<id>.generated.csv` (mặc định: mọi server; --server chọn 1;
//   --out chỉ dùng với 1 server).
// lock: hợp nhất địa chỉ hiện tại vào `comms/modbus-<id>.lock.yaml`
//   (giữ lỗ cho tag đã xóa; chạy lại idempotent).
// Exit 0 ok, 2 lỗi (dự án/file comms/mapping/khóa), 3 sai tham số.
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { formatDiagnostic, hasErrors } from '@vcs/schemas';
import { loadProject, nodeFS } from '@vcs/project';
import {
  brokerTagsForExport,
  buildModbusMapping,
  mappingAssignments,
  modbusCommsFileSchema,
  modbusLockToYaml,
  modbusMappingToCsv,
  parseModbusLock,
  type ModbusCommsFile,
  type ModbusServerConfig,
} from '@vcs/comms';
import type { ProjectModel } from '@vcs/project';

export interface CommsExportOptions {
  server?: string;
  out?: string;
  json?: boolean;
}

export interface CommsLockOptions {
  server?: string;
  json?: boolean;
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function loadCommsFile(
  dir: string,
  model: ProjectModel,
): Promise<{ file: ModbusCommsFile; commsPath: string } | { error: string }> {
  const fs = nodeFS(dir);
  const commsPath = model.config.files.comms;
  if (!(await fs.exists(commsPath))) {
    return {
      error:
        `vcs comms: không tìm thấy file comms '${commsPath}' trong dự án '${dir}' — ` +
        `tạo comms/comms.yaml với danh sách modbusServers (xem docs/specs/M4-comms-and-hmi-spec.md/§5.2).`,
    };
  }
  let text: string;
  try {
    text = await fs.readText(commsPath);
  } catch (e) {
    return { error: `vcs comms: không đọc được '${commsPath}': ${e instanceof Error ? e.message : String(e)}` };
  }
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (e) {
    return {
      error: `vcs comms: file '${commsPath}' không phải YAML hợp lệ: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
  const parsed = modbusCommsFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      error:
        `vcs comms: file '${commsPath}' sai schema: ` +
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    };
  }
  return { file: parsed.data, commsPath };
}

function pickServers(
  file: ModbusCommsFile,
  serverId: string | undefined,
): { servers: ModbusServerConfig[] } | { error: string } {
  if (file.modbusServers.length === 0) {
    return { error: 'vcs comms: file comms không khai server nào (modbusServers: []) — thêm ít nhất 1 server Modbus.' };
  }
  const ids = file.modbusServers.map((s) => s.id);
  const dup = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dup !== undefined) {
    return { error: `vcs comms: file comms khai trùng id server '${dup}' — mỗi server cần id duy nhất.` };
  }
  if (serverId === undefined) return { servers: file.modbusServers };
  const found = file.modbusServers.find((s) => s.id === serverId);
  if (found === undefined) {
    return {
      error: `vcs comms: không có server id '${serverId}' (có: ${ids.join(', ')}).`,
    };
  }
  return { servers: [found] };
}

async function loadModel(dir: string | undefined): Promise<ProjectModel | { error: string }> {
  if (dir === undefined || dir === '') {
    return { error: 'vcs comms: thiếu <dir> — dùng: vcs comms export|lock <dir> [--server <id>]' };
  }
  if (!(await isDirectory(dir))) {
    return { error: `vcs comms: không tìm thấy thư mục '${dir}'` };
  }
  const model = await loadProject(nodeFS(dir));
  if (hasErrors(model.diagnostics)) {
    for (const d of model.diagnostics) console.log(formatDiagnostic(d));
    return { error: `vcs comms: dự án '${dir}' có lỗi — sửa trước khi export/lock (xem vcs validate).` };
  }
  return model;
}

function isError(x: unknown): x is { error: string } {
  return typeof x === 'object' && x !== null && 'error' in x;
}

export async function commsExportCommand(dir: string | undefined, opts: CommsExportOptions = {}): Promise<number> {
  const model = await loadModel(dir);
  if (isError(model)) {
    console.error(model.error);
    return 3;
  }
  // loadModel trả lỗi khi dir thiếu/không phải thư mục nên tới đây dir có giá trị.
  const projectDir = dir as string;
  const loaded = await loadCommsFile(projectDir, model);
  if (isError(loaded)) {
    console.error(loaded.error);
    return 2;
  }
  const picked = pickServers(loaded.file, opts.server);
  if (isError(picked)) {
    console.error(picked.error);
    return 2;
  }
  if (opts.out !== undefined && picked.servers.length > 1) {
    console.error('vcs comms export: --out chỉ dùng khi xuất 1 server (thêm --server <id>).');
    return 3;
  }
  const tags = brokerTagsForExport(model.tags, model.config.controllers);
  const commsDir = dirname(join(projectDir, loaded.commsPath));
  await mkdir(commsDir, { recursive: true });
  const results: Array<{ id: string; file: string; entries: number }> = [];
  for (const server of picked.servers) {
    const built = buildModbusMapping(tags, server);
    if (!built.ok) {
      for (const d of built.diagnostics) console.error(formatDiagnostic(d));
      console.error(`vcs comms export: server '${server.id}': mapping lỗi (xem diagnostics trên).`);
      return 2;
    }
    const outPath = opts.out ?? join(commsDir, `modbus-${server.id}.generated.csv`);
    await writeFile(outPath, modbusMappingToCsv(built.mapping), 'utf8');
    results.push({ id: server.id, file: outPath, entries: built.mapping.entries.length });
  }
  if (opts.json === true) {
    console.log(JSON.stringify({ ok: true, results }, null, 2));
  } else {
    for (const r of results) {
      console.log(`OK: ${r.id} → ${r.file} (${String(r.entries)} entries)`);
    }
  }
  return 0;
}

export async function commsLockCommand(dir: string | undefined, opts: CommsLockOptions = {}): Promise<number> {
  const model = await loadModel(dir);
  if (isError(model)) {
    console.error(model.error);
    return 3;
  }
  const projectDir = dir as string;
  const loaded = await loadCommsFile(projectDir, model);
  if (isError(loaded)) {
    console.error(loaded.error);
    return 2;
  }
  const picked = pickServers(loaded.file, opts.server);
  if (isError(picked)) {
    console.error(picked.error);
    return 2;
  }
  const tags = brokerTagsForExport(model.tags, model.config.controllers);
  const commsDir = dirname(join(projectDir, loaded.commsPath));
  await mkdir(commsDir, { recursive: true });
  const fs = nodeFS(projectDir);
  const results: Array<{ id: string; file: string; assignments: number }> = [];
  for (const server of picked.servers) {
    const lockRel = join(dirname(loaded.commsPath), `modbus-${server.id}.lock.yaml`);
    const lockPath = join(commsDir, `modbus-${server.id}.lock.yaml`);
    let existing;
    if (await fs.exists(lockRel)) {
      const parsed = parseModbusLock(await fs.readText(lockRel), server.id, lockRel);
      if (!parsed.ok) {
        for (const d of parsed.diagnostics) console.error(formatDiagnostic(d));
        console.error(`vcs comms lock: server '${server.id}': file khóa hiện tại lỗi (xem diagnostics trên).`);
        return 2;
      }
      existing = parsed.lock;
    }
    const built = buildModbusMapping(tags, server, existing);
    if (!built.ok) {
      for (const d of built.diagnostics) console.error(formatDiagnostic(d));
      console.error(`vcs comms lock: server '${server.id}': mapping lỗi (xem diagnostics trên).`);
      return 2;
    }
    const yaml = modbusLockToYaml({
      schemaVersion: 1,
      serverId: server.id,
      assignments: mappingAssignments(built.mapping),
    });
    await writeFile(lockPath, yaml, 'utf8');
    results.push({ id: server.id, file: lockPath, assignments: built.mapping.entries.length });
  }
  if (opts.json === true) {
    console.log(JSON.stringify({ ok: true, results }, null, 2));
  } else {
    for (const r of results) {
      console.log(`OK: ${r.id} → ${r.file} (${String(r.assignments)} assignments)`);
    }
  }
  return 0;
}
