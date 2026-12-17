// Lệnh `vcs tia import` — @vcs/cli (M5 §9, P5.7/P5.8).
// Import SimaticML (mode symbols/logic/all) từ thư mục export TIA (XML + manifest.json).
// Mặc định dry-run + ghi Compatibility Report; --commit ghi tags.yaml +
// plc/import/** + organization.yaml (cần vcs.project.yaml).
// Exit: 0 ok, 1 commit bị từ chối (có error), 2 lỗi, 3 sai tham số (mirror import-io).

import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { loadProject, nodeFS } from '@vcs/project';
import { formatDiagnostic, hasErrors, tagSchema, type TagDef } from '@vcs/schemas';
import { readCsvFile, serializeTags } from '@vcs/importers';
import {
  importSimaticML,
  reportToHtml,
  reportToJson,
  type SimaticFile,
  type SimaticManifest,
} from '@vcs/vendor-siemens';

export interface TiaImportOptions {
  from?: string;
  mode?: string;
  controller?: string;
  mergeIo?: string;
  onUnsupported?: string;
  commit?: boolean;
  report?: boolean;
  json?: boolean;
}

/** Đi lên từ thư mục export để tìm `vcs.project.yaml` (như import-io). */
async function findProjectRoot(startDir: string): Promise<string | null> {
  let dir = resolve(startDir);
  for (;;) {
    try {
      await access(join(dir, 'vcs.project.yaml'));
      return dir;
    } catch {
      // Không có ở đây — đi lên thư mục cha.
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Timestamp local `YYYYMMDD-HHmmss` cho tên file report (wall time, cho phép ở apps/*). */
function formatTimestamp(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** SHA-256 chuẩn hóa như exporter (strip BOM, CRLF→LF). */
function normalizedSha256(text: string): string {
  const stripped = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const normalized = stripped.replace(/\r\n/g, '\n');
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function areaOf(address: string): 'I' | 'Q' | 'M' | 'DB' | undefined {
  const t = address.trim();
  if (/^sym:/i.test(t)) return 'DB';
  const m = /^%?([IQM])/.exec(t);
  if (m !== null) return m[1] as 'I' | 'Q' | 'M';
  if (/^DB\d+\./i.test(t)) return 'DB';
  return undefined;
}

/**
 * Đọc CSV chuẩn hóa (cột `tag,address,kind,type,controller,description,
 * engMin,engMax,equipment,originRow`) → TagDef[]; dòng sai schema → throw
 * nêu số dòng. engMin/engMax không map sang scaling (cần cả rawMin/rawMax).
 */
export async function readNormalizedIoCsv(file: string, defaultController: string): Promise<TagDef[]> {
  const grid = await readCsvFile(file);
  const header = (grid.rows[0] ?? []).map((c) => String(c ?? '').trim());
  const col = (name: string): number => header.indexOf(name);
  const required = ['tag', 'address', 'kind', 'type'];
  for (const name of required) {
    if (col(name) < 0) {
      throw new Error(`CSV I/O list thiếu cột '${name}' (cần header: tag,address,kind,type,controller,description,engMin,engMax,equipment,originRow)`);
    }
  }
  const tags: TagDef[] = [];
  for (let i = 1; i < grid.rows.length; i += 1) {
    const row = grid.rows[i] ?? [];
    const cell = (name: string): string => {
      const idx = col(name);
      if (idx < 0) return '';
      const v = row[idx];
      return v === null || v === undefined ? '' : String(v).trim();
    };
    if (row.every((c) => c === null || String(c).trim() === '')) continue;
    const address = cell('address');
    const area = areaOf(address);
    const kind = cell('kind');
    const tag: TagDef = {
      name: cell('tag'),
      type: cell('type') as TagDef['type'],
      area: area ?? 'DB',
      address,
      controller: cell('controller') !== '' ? cell('controller') : defaultController,
      ...(cell('description') !== '' ? { description: cell('description') } : {}),
      ...(kind !== '' ? { signal: { kind: kind as 'DI' | 'DO' | 'AI' | 'AO' } } : {}),
      ...(cell('equipment') !== '' ? { equipment: cell('equipment') } : {}),
      origin: {
        file,
        ...(cell('originRow') !== '' && Number.isInteger(Number(cell('originRow')))
          ? { row: Number(cell('originRow')) }
          : {}),
      },
      provenance: 'import',
    };
    const parsed = tagSchema.safeParse(tag);
    if (!parsed.success) {
      const detail = parsed.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`).join('; ');
      throw new Error(`CSV I/O list dòng ${String(i + 1)} không hợp lệ: ${detail}`);
    }
    tags.push(parsed.data);
  }
  return tags;
}

export async function tiaImportCommand(opts?: TiaImportOptions): Promise<number> {
  const o: TiaImportOptions = opts ?? {};
  if (o.from === undefined || o.from === '') {
    console.error('vcs tia import: thiếu --from <dir> — dùng: vcs tia import --from <thư mục export TIA>');
    return 3;
  }
  const mode = o.mode ?? 'symbols';
  if (mode !== 'symbols' && mode !== 'logic' && mode !== 'all') {
    console.error(`vcs tia import: --mode phải là symbols|logic|all (nhận '${mode}')`);
    return 3;
  }
  const onUnsupported = o.onUnsupported ?? 'skip';
  if (onUnsupported !== 'skip' && onUnsupported !== 'stub' && onUnsupported !== 'fail') {
    console.error(`vcs tia import: --on-unsupported phải là skip|stub|fail (nhận '${onUnsupported}')`);
    return 3;
  }
  const fromDir = resolve(o.from);

  // 1. Đọc thư mục export: *.xml + manifest.json.
  let entries: string[];
  try {
    entries = await readdir(fromDir);
  } catch {
    console.error(`vcs tia import: không đọc được thư mục --from '${o.from}'`);
    return 2;
  }
  let manifest: SimaticManifest | undefined;
  if (entries.includes('manifest.json')) {
    try {
      const parsed = JSON.parse(await readFile(join(fromDir, 'manifest.json'), 'utf8')) as SimaticManifest;
      if (!Array.isArray(parsed.files)) throw new Error('manifest thiếu mảng files');
      manifest = parsed;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error(`vcs tia import: manifest.json không đọc được: ${detail}`);
      return 2;
    }
  } else {
    console.error('vcs tia import: cảnh báo: không có manifest.json — bỏ qua kiểm tra hash');
  }
  // OQ-468: exporter ghi bố cục lồng `plc/<PLC>/{blocks,types,tags}/` và
  // manifest liệt kê đường dẫn tương đối — đọc theo manifest khi có;
  // không manifest thì giữ tương thích thư mục phẳng (*.xml tầng trên).
  const xmlPaths =
    manifest !== undefined
      ? manifest.files.map((f) => f.path.replace(/\\/g, '/')).filter((n) => n.toLowerCase().endsWith('.xml'))
      : entries.filter((n) => n.toLowerCase().endsWith('.xml')).sort();
  if (xmlPaths.length === 0) {
    console.error(`vcs tia import: thư mục '${o.from}' không có file .xml nào`);
    return 2;
  }
  const files: SimaticFile[] = [];
  const hashes = new Map<string, string>();
  for (const name of xmlPaths) {
    const abs = resolve(fromDir, name);
    if (abs !== fromDir && !abs.startsWith(fromDir + sep)) {
      console.error(`vcs tia import: manifest liệt kê đường dẫn ngoài thư mục export: '${name}'`);
      return 2;
    }
    let content: string;
    try {
      content = await readFile(abs, 'utf8');
    } catch {
      console.error(`vcs tia import: manifest liệt kê '${name}' nhưng không đọc được trong thư mục export`);
      return 2;
    }
    files.push({ path: name, content });
    hashes.set(name, normalizedSha256(content));
  }

  // 2. Tìm project (đi lên từ --from) — --commit cần project.
  const projectRoot = await findProjectRoot(fromDir);
  const doCommit = o.commit === true;
  if (projectRoot === null && doCommit) {
    console.error(`vcs tia import: --commit cần vcs.project.yaml — không tìm thấy khi đi lên từ ${fromDir}`);
    return 2;
  }
  if (projectRoot === null) {
    console.error('vcs tia import: cảnh báo: không có vcs.project.yaml — chạy dry-run (không --commit) với baseline rỗng');
  }
  const outRoot = projectRoot ?? process.cwd();
  let oldTags: TagDef[] = [];
  let tagsRel = 'tags/tags.yaml';
  let defaultController: string | undefined;
  if (projectRoot !== null) {
    const model = await loadProject(nodeFS(projectRoot));
    if (!model.valid) {
      console.error('vcs tia import: dự án baseline không hợp lệ — không commit/report:');
      for (const d of model.diagnostics) console.error(`  ${formatDiagnostic(d)}`);
      return 1;
    }
    oldTags = model.tags;
    tagsRel = model.config.files.tags;
    const controllerIds = model.config.controllers.map((c) => c.id);
    if (controllerIds.length > 0) defaultController = controllerIds[0];
  }
  const controller = o.controller ?? defaultController;
  if (controller === undefined || controller === '') {
    console.error('vcs tia import: thiếu controller — dùng --controller <id> hoặc chạy trong project có controller');
    return 3;
  }

  // 3. I/O list (nếu có).
  let ioListTags: TagDef[] | undefined;
  if (o.mergeIo !== undefined) {
    const lower = o.mergeIo.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      console.error('vcs tia import: --merge-io chỉ nhận CSV chuẩn hóa (.csv) — xuất I/O list ra CSV chuẩn hóa rồi chạy lại');
      return 3;
    }
    try {
      ioListTags = await readNormalizedIoCsv(o.mergeIo, controller);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error(`vcs tia import: ${detail}`);
      return 2;
    }
  }

  // 4. Import (hash verify khi có manifest; lỗi file → W001 + tiếp tục).
  let result: Awaited<ReturnType<typeof importSimaticML>>;
  try {
    result = importSimaticML(files, {
      controller,
      mode,
      onUnsupported,
      ...(projectRoot !== null ? { existingTags: oldTags } : {}),
      ...(ioListTags !== undefined ? { ioListTags } : {}),
      ...(manifest !== undefined ? { manifest } : {}),
      hashes,
      verifyHashes: manifest !== undefined,
      generatedAt: manifest?.exportedAtUtc ?? new Date().toISOString(),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`vcs tia import: ${detail}`);
    return 2;
  }

  // 5. Ghi report (luôn ghi, cả dry-run) + file commit (nếu --commit và không lỗi).
  const reportTs =
    manifest?.exportedAtUtc !== undefined
      ? formatTimestamp(new Date(manifest.exportedAtUtc))
      : formatTimestamp(new Date());
  const reportJsonRel = `reports/tia-import-${reportTs}.json`;
  const reportHtmlRel = `reports/tia-import-${reportTs}.html`;
  const refused = hasErrors(result.diagnostics);
  const toWrite: { rel: string; content: string }[] = [];
  if (doCommit && !refused) {
    toWrite.push({ rel: tagsRel, content: serializeTags(result.tags) });
    // Copy XML verbatim: đường dẫn manifest-relative bỏ tiền tố `plc/`;
    // file ngoài manifest → plc/import/<basename>.
    const byBasename = new Map(files.map((f) => [basename(f.path).toLowerCase(), f]));
    const copied = new Set<string>();
    for (const entry of manifest?.files ?? []) {
      const dest = `plc/import/${entry.path.replace(/^plc\//i, '')}`;
      const disk = files.find((f) => f.path === entry.path) ?? byBasename.get(basename(entry.path).toLowerCase());
      if (disk === undefined) {
        console.error(`vcs tia import: manifest liệt kê '${entry.path}' nhưng không có trong thư mục export`);
        return 2;
      }
      toWrite.push({ rel: dest, content: disk.content });
      copied.add(disk.path.toLowerCase());
    }
    for (const f of files) {
      if (!copied.has(f.path.toLowerCase())) {
        toWrite.push({ rel: `plc/import/${basename(f.path)}`, content: f.content });
      }
    }
    const orgLines =
      result.organization.length === 0
        ? '[]\n'
        : result.organization.map((ob) => `- ob: ${String(ob.ob)}\n  block: ${ob.block}\n`).join('');
    toWrite.push({ rel: 'plc/organization.yaml', content: orgLines });
    // P5.8 (C3): generated SCL cho block logic (SCL dựng lại + render đơn
    // giản cho LAD/FBD) — file sinh, không sửa tay.
    for (const g of result.logic?.generatedScl ?? []) {
      toWrite.push({ rel: `plc/generated/${g.block}.scl`, content: `${g.scl}\n` });
    }
  }
  await mkdir(join(outRoot, 'reports'), { recursive: true });
  await writeFile(join(outRoot, reportJsonRel), reportToJson(result.report), 'utf8');
  await writeFile(join(outRoot, reportHtmlRel), reportToHtml(result.report), 'utf8');
  for (const w of toWrite) {
    const abs = join(outRoot, w.rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, w.content, 'utf8');
  }

  // 6. In kết quả + exit code.
  const m = result.report.metrics;
  if (o.json === true) {
    console.log(
      JSON.stringify(
        {
          from: o.from,
          controller,
          mode,
          onUnsupported,
          metrics: m,
          diagnostics: result.diagnostics,
          organization: result.organization,
          commit: { applied: doCommit && !refused, refused },
          filesWritten: [...toWrite.map((w) => w.rel), reportJsonRel, reportHtmlRel],
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`Import: ${String(m.files)} file · ${String(m.blocks)} block · ${String(m.tags)} tag · ${String(m.skipped)} bỏ qua · ${String(m.partial)} một phần · ${String(m.warnings)} cảnh báo · ${String(m.errors)} lỗi`);
    if (m.logicBlocks !== undefined) {
      console.log(`Logic: ${String(m.logicBlocks)} block · ${String(m.logicConverted ?? 0)} converted · ${String(m.logicNetworks ?? 0)} networks · ${String(m.logicNetworksEmpty ?? 0)} mạng rỗng · ${String(m.logicSclLines ?? 0)} dòng SCL · tỉ lệ ${m.logicRate !== undefined ? String(m.logicRate) : '—'}`);
    }
    for (const d of result.diagnostics) console.log(`  ${formatDiagnostic(d)}`);
    if (result.organization.length > 0) {
      console.log(`Organization: ${result.organization.map((ob) => `OB${String(ob.ob)}=${ob.block}`).join(', ')}`);
    }
    if (refused) {
      console.error('Commit bị từ chối: import có lỗi (xem diagnostics trong report)');
    } else if (doCommit) {
      console.log(`Đã commit: ${toWrite.map((w) => w.rel).join(', ')}`);
    } else {
      console.log('Dry-run: chưa ghi tags.yaml (dùng --commit để ghi)');
    }
    console.log(`Báo cáo: ${reportJsonRel} · ${reportHtmlRel}`);
  }
  return refused ? 1 : 0;
}
