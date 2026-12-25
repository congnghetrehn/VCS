// REST TIA Import — @vcs/server (M5 §11.2, P5.9a).
// POST /api/v1/tia/import: dry-run Compatibility Report + diff tag (không ghi
// file nào — khác CLI `vcs tia import` luôn ghi report; UI chỉ xem).
// POST /api/v1/tia/import/commit: ghi như CLI --commit (tags.yaml +
// plc/import/** + plc/organization.yaml + plc/generated/*.scl + reports/).
// Cả hai POST qua guard Origin + Bearer như comms.* (đọc/ghi đường dẫn
// trên máy server). Lỗi validate thư mục/body → 400 {error:{code,message}}
// mã COM-E001 sẵn có, không thêm mã chẩn đoán mới (plan B5).
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { loadProject, nodeFS } from '@vcs/project';
import { hasErrors, type TagDef } from '@vcs/schemas';
import { serializeTags } from '@vcs/importers';
import {
  importSimaticML,
  reportToHtml,
  reportToJson,
  type SimaticFile,
  type SimaticManifest,
} from '@vcs/vendor-siemens';
import { isOriginAllowed } from './config.js';

export interface TiaRoutesOptions {
  projectDir: string;
  adminToken?: string;
  allowedOrigins?: readonly string[];
}

const tiaImportSchema = z.object({
  dir: z.string().min(1),
  mode: z.enum(['symbols', 'logic', 'all']).optional(),
  controller: z.string().min(1).optional(),
  onUnsupported: z.enum(['skip', 'stub', 'fail']).optional(),
});

export interface TiaTagDiff {
  added: string[];
  removed: string[];
  changed: string[];
  unchanged: number;
}

/** Diff tag theo tên (thuần): added/removed/changed (type/area/address/controller). */
export function computeTiaTagDiff(
  oldTags: readonly TagDef[],
  newTags: readonly TagDef[],
): TiaTagDiff {
  const oldByName = new Map(oldTags.map((t) => [t.name, t]));
  const newByName = new Map(newTags.map((t) => [t.name, t]));
  const added: string[] = [];
  const changed: string[] = [];
  let unchanged = 0;
  for (const t of newTags) {
    const old = oldByName.get(t.name);
    if (old === undefined) added.push(t.name);
    else if (
      old.type !== t.type ||
      old.area !== t.area ||
      old.address !== t.address ||
      old.controller !== t.controller
    ) {
      changed.push(t.name);
    } else unchanged += 1;
  }
  const removed = oldTags.filter((t) => !newByName.has(t.name)).map((t) => t.name);
  return {
    added: added.sort(),
    removed: removed.sort(),
    changed: changed.sort(),
    unchanged,
  };
}

function sendError(reply: FastifyReply, status: number, message: string): void {
  void reply.status(status).send({ error: { code: 'COM-E001', message } });
}

/** SHA-256 chuẩn hóa như exporter/CLI (strip BOM, CRLF→LF). */
function normalizedSha256(text: string): string {
  const stripped = text.startsWith('\uFEFF') ? text.slice(1) : text;
  return createHash('sha256').update(stripped.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

function formatTimestamp(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

interface PreparedImport {
  dir: string;
  mode: 'symbols' | 'logic' | 'all';
  controller: string;
  files: SimaticFile[];
  manifest: SimaticManifest | undefined;
  tagsRel: string;
  result: ReturnType<typeof importSimaticML>;
  tagDiff: TiaTagDiff;
}

export function registerTiaRoutes(fastify: FastifyInstance, opts: TiaRoutesOptions): void {
  const allowedOrigins = opts.allowedOrigins ?? [];
  const requireAdmin = (req: FastifyRequest, reply: FastifyReply): boolean => {
    const origin = req.headers.origin;
    if (!isOriginAllowed(origin, allowedOrigins)) {
      sendError(reply, 403, `Origin '${origin ?? ''}' không được phép`);
      return false;
    }
    if (
      opts.adminToken !== undefined &&
      req.headers.authorization !== `Bearer ${opts.adminToken}`
    ) {
      sendError(reply, 401, 'thiếu hoặc sai Bearer token quản trị (VCS_ADMIN_TOKEN)');
      return false;
    }
    return true;
  };

  /** Validate + đọc thư mục export + chạy importer. Lỗi → đã gửi reply, trả null. */
  async function prepare(req: FastifyRequest, reply: FastifyReply): Promise<PreparedImport | null> {
    const parsed = tiaImportSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        reply,
        400,
        `body TIA import sai: cần {dir, mode?: symbols|logic|all} (${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')})`,
      );
      return null;
    }
    const mode = parsed.data.mode ?? 'symbols';
    // Đường dẫn tương đối tính từ thư mục project đang mở.
    const dir = isAbsolute(parsed.data.dir)
      ? resolve(parsed.data.dir)
      : resolve(opts.projectDir, parsed.data.dir);
    let entries: string[];
    try {
      const st = await stat(dir);
      if (!st.isDirectory()) {
        sendError(reply, 400, `đường dẫn export '${parsed.data.dir}' không phải thư mục`);
        return null;
      }
      entries = await readdir(dir);
    } catch {
      sendError(
        reply,
        400,
        `không đọc được thư mục export '${parsed.data.dir}' — kiểm tra đường dẫn trên máy chạy server`,
      );
      return null;
    }
    let manifest: SimaticManifest | undefined;
    if (entries.includes('manifest.json')) {
      try {
        const raw = JSON.parse(
          await readFile(join(dir, 'manifest.json'), 'utf8'),
        ) as SimaticManifest;
        if (!Array.isArray(raw.files)) throw new Error('manifest thiếu mảng files');
        manifest = raw;
      } catch (err) {
        sendError(
          reply,
          400,
          `manifest.json trong '${parsed.data.dir}' không đọc được: ${err instanceof Error ? err.message : String(err)}`,
        );
        return null;
      }
    }
    // OQ-468: đọc theo manifest (bố cục lồng plc/<PLC>/{blocks,types,tags}/);
    // không manifest thì giữ tương thích thư mục phẳng.
    const xmlPaths =
      manifest !== undefined
        ? manifest.files.map((f) => f.path.replace(/\\/g, '/')).filter((n) => n.toLowerCase().endsWith('.xml'))
        : entries.filter((n) => n.toLowerCase().endsWith('.xml')).sort();
    if (xmlPaths.length === 0) {
      sendError(reply, 400, `thư mục export '${parsed.data.dir}' không có file .xml nào`);
      return null;
    }
    const files: SimaticFile[] = [];
    const hashes = new Map<string, string>();
    for (const name of xmlPaths) {
      const abs = resolve(dir, name);
      if (abs !== dir && !abs.startsWith(dir + sep)) {
        sendError(reply, 400, `manifest liệt kê đường dẫn ngoài thư mục export: '${name}'`);
        return null;
      }
      let content: string;
      try {
        content = await readFile(abs, 'utf8');
      } catch {
        sendError(reply, 400, `manifest liệt kê '${name}' nhưng không đọc được trong thư mục export`);
        return null;
      }
      files.push({ path: name, content });
      hashes.set(name, normalizedSha256(content));
    }
    const model = await loadProject(nodeFS(opts.projectDir));
    if (!model.valid) {
      void reply.status(400).send({
        error: {
          code: 'COM-E001',
          message: 'dự án đang mở không hợp lệ — sửa lỗi project trước khi import TIA',
        },
        diagnostics: model.diagnostics,
      });
      return null;
    }
    const controllerIds = model.config.controllers.map((c) => c.id);
    const controller = parsed.data.controller ?? controllerIds[0];
    if (controller === undefined || !controllerIds.includes(controller)) {
      sendError(
        reply,
        400,
        `controller '${parsed.data.controller ?? ''}' không có trong project (có: ${controllerIds.join(', ')})`,
      );
      return null;
    }
    let result: ReturnType<typeof importSimaticML>;
    try {
      result = importSimaticML(files, {
        controller,
        mode,
        onUnsupported: parsed.data.onUnsupported ?? 'skip',
        existingTags: model.tags,
        ...(manifest !== undefined ? { manifest } : {}),
        hashes,
        verifyHashes: manifest !== undefined,
        generatedAt: manifest?.exportedAtUtc ?? new Date().toISOString(),
      });
    } catch (err) {
      sendError(reply, 400, err instanceof Error ? err.message : String(err));
      return null;
    }
    return {
      dir,
      mode,
      controller,
      files,
      manifest,
      tagsRel: model.config.files.tags,
      result,
      tagDiff: computeTiaTagDiff(model.tags, result.tags),
    };
  }

  function summary(p: PreparedImport): Record<string, unknown> {
    return {
      dir: p.dir,
      mode: p.mode,
      controller: p.controller,
      report: p.result.report,
      diagnostics: p.result.diagnostics,
      organization: p.result.organization,
      tagDiff: p.tagDiff,
      tagCount: p.result.tags.length,
    };
  }

  fastify.post('/api/v1/tia/import', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const p = await prepare(req, reply);
    if (p === null) return;
    return { ...summary(p), commit: { applied: false, refused: hasErrors(p.result.diagnostics) } };
  });

  fastify.post('/api/v1/tia/import/commit', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const p = await prepare(req, reply);
    if (p === null) return;
    const refused = hasErrors(p.result.diagnostics);
    // Report luôn ghi (như CLI --commit, kể cả khi bị từ chối).
    const reportTs =
      p.manifest?.exportedAtUtc !== undefined
        ? formatTimestamp(new Date(p.manifest.exportedAtUtc))
        : formatTimestamp(new Date());
    const reportJsonRel = `reports/tia-import-${reportTs}.json`;
    const reportHtmlRel = `reports/tia-import-${reportTs}.html`;
    const toWrite: Array<{ rel: string; content: string }> = [];
    if (!refused) {
      toWrite.push({ rel: p.tagsRel, content: serializeTags(p.result.tags) });
      const byBasename = new Map(p.files.map((f) => [basename(f.path).toLowerCase(), f]));
      const copied = new Set<string>();
      for (const entry of p.manifest?.files ?? []) {
        const dest = `plc/import/${entry.path.replace(/^plc\//i, '')}`;
        const disk =
          p.files.find((f) => f.path === entry.path) ??
          byBasename.get(basename(entry.path).toLowerCase());
        if (disk === undefined) {
          sendError(
            reply,
            400,
            `manifest liệt kê '${entry.path}' nhưng không có trong thư mục export`,
          );
          return;
        }
        toWrite.push({ rel: dest, content: disk.content });
        copied.add(disk.path.toLowerCase());
      }
      for (const f of p.files) {
        if (!copied.has(f.path.toLowerCase())) {
          toWrite.push({ rel: `plc/import/${basename(f.path)}`, content: f.content });
        }
      }
      const orgLines =
        p.result.organization.length === 0
          ? '[]\n'
          : p.result.organization
              .map((ob) => `- ob: ${String(ob.ob)}\n  block: ${ob.block}\n`)
              .join('');
      toWrite.push({ rel: 'plc/organization.yaml', content: orgLines });
      for (const g of p.result.logic?.generatedScl ?? []) {
        toWrite.push({ rel: `plc/generated/${g.block}.scl`, content: `${g.scl}\n` });
      }
    }
    // Chặn ghi ra ngoài project (manifest/block name chứa ../).
    const root = resolve(opts.projectDir);
    for (const w of [...toWrite, { rel: reportJsonRel }, { rel: reportHtmlRel }]) {
      const abs = resolve(root, w.rel);
      if (abs !== root && !abs.startsWith(root + sep)) {
        sendError(
          reply,
          400,
          `đường dẫn ghi '${w.rel}' nằm ngoài thư mục project — từ chối commit`,
        );
        return;
      }
    }
    await mkdir(join(root, 'reports'), { recursive: true });
    await writeFile(join(root, reportJsonRel), reportToJson(p.result.report), 'utf8');
    await writeFile(join(root, reportHtmlRel), reportToHtml(p.result.report), 'utf8');
    for (const w of toWrite) {
      const abs = join(root, w.rel);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, w.content, 'utf8');
    }
    const filesWritten = [...toWrite.map((w) => w.rel), reportJsonRel, reportHtmlRel];
    if (refused) {
      void reply.status(400).send({
        error: {
          code: 'COM-E001',
          message: 'commit bị từ chối: import có lỗi (xem diagnostics trong Compatibility Report)',
        },
        ...summary(p),
        commit: { applied: false, refused: true },
        filesWritten,
      });
      return;
    }
    return {
      ...summary(p),
      commit: { applied: true, refused: false },
      filesWritten,
      restartRequired: true,
    };
  });
}
