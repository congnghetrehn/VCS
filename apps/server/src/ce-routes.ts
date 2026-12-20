// REST C&E: import matrix, bindings, generate, thử khởi động, validate
// (P3.8, M3 §11.2, B71–B75). Import có endpoint riêng (B74) vì parse
// theo ce-profile.yaml, không dò header/mapping như import IO list.
// Hết hạn session → 410 như import IO (OQ-382).

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { defaultRegistry } from '@vcs/plant';
import { loadProject, nodeFS } from '@vcs/project';
import { formatDiagnostic, hasErrors, sortDiagnostics, type Bindings, type Diagnostic } from '@vcs/schemas';
import {
  ImportReadError,
  readCsvText,
  readXlsxBuffer,
  type RawGrid,
} from '@vcs/importers';
import {
  applyAcceptedSuggestions,
  ceMatrixSchema,
  emptyBindings,
  generateCeTests,
  loadBindings,
  loadCeProfile,
  loadTestFile,
  parseCeMatrix,
  parseUnboundYaml,
  serializeBindings,
  serializeCeMatrix,
  suggestBindings,
  TestExecutor,
  validateCeMatrix,
  type CeMatrix,
  type ResolverContext,
  type TestHost,
} from '@vcs/testing';
import { CeSessionStore } from './ce-session.js';
import { SourceService } from './source-service.js';
import { createServerSimulationFactory } from './test-factory.js';

/** Cap dung lượng file upload (mirror import IO, OQ-383). */
export const MAX_CE_UPLOAD_BYTES = 20 * 1024 * 1024;

const importBodySchema = z.object({
  filename: z.string().min(1).max(200),
  contentBase64: z.string().min(1),
  /** Profile YAML (vắng → đọc `io/ce-profile.yaml` của project). */
  profileYaml: z.string().min(1).optional(),
});

const bindingsBodySchema = z.object({
  yaml: z.string().min(1).max(1_000_000),
});

const tryBodySchema = z.object({
  equipment: z.string().min(1).max(100),
});

const validateBodySchema = z.object({
  kind: z.enum(['test', 'bindings']),
  yaml: z.string().min(1).max(1_000_000),
});

/** Bối cảnh tra cứu tag/equipment cho parse/suggest/bindings. */
async function loadCeContext(projectDir: string): Promise<ResolverContext> {
  const model = await loadProject(nodeFS(projectDir));
  return { tags: model.tags, equipment: model.plant ?? [] };
}

function matrixCounts(matrix: CeMatrix): { causes: number; effects: number; cells: number } {
  return {
    causes: matrix.causes.length,
    effects: matrix.effects.length,
    cells: matrix.cells.length,
  };
}

/** Đọc `tests/ce-matrix.normalized.yaml` (mirror CLI `loadNormalizedMatrix`). */
async function loadNormalizedMatrix(
  projectDir: string,
): Promise<{ matrix: CeMatrix; text: string } | { error: string }> {
  const rel = 'tests/ce-matrix.normalized.yaml';
  let text: string;
  try {
    text = await readFile(join(projectDir, rel), 'utf8');
  } catch {
    return { error: `chưa có ${rel} — import C&E và commit trước` };
  }
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { error: `file ${rel} không parse được: ${detail}` };
  }
  const parsed = ceMatrixSchema.safeParse(data);
  if (!parsed.success) {
    return { error: `file ${rel} không hợp lệ — import lại C&E` };
  }
  return { matrix: parsed.data as CeMatrix, text };
}

/** Đọc `tests/bindings.yaml` (mirror CLI `loadBindingsFile`). */
async function loadBindingsFile(
  projectDir: string,
  ctx: ResolverContext,
): Promise<{ bindings: Bindings; text: string } | { missing: true } | { error: string }> {
  const rel = 'tests/bindings.yaml';
  let text: string;
  try {
    text = await readFile(join(projectDir, rel), 'utf8');
  } catch {
    return { missing: true };
  }
  const loaded = loadBindings(text, ctx, rel);
  if (loaded.bindings === undefined) {
    return {
      error: `file ${rel} không hợp lệ: ${loaded.diagnostics.map((d) => formatDiagnostic(d)).join('; ')}`,
    };
  }
  return { bindings: loaded.bindings, text };
}

export interface CeRoutesOptions {
  store?: CeSessionStore;
}

export function registerCeRoutes(
  fastify: FastifyInstance,
  projectDir: string,
  opts: CeRoutesOptions = {},
): CeSessionStore {
  const store = opts.store ?? new CeSessionStore();

  // --- Import (B74) -------------------------------------------------------
  fastify.post('/api/v1/ce/import', async (request, reply) => {
    const parsed = importBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'body không hợp lệ', issues: parsed.error.issues });
    }
    const { filename, contentBase64, profileYaml } = parsed.data;
    const lower = filename.toLowerCase();
    const isCsv = lower.endsWith('.csv');
    const isXlsx = lower.endsWith('.xlsx');
    if (!isCsv && !isXlsx) {
      return reply.status(400).send({ error: 'chỉ hỗ trợ file .xlsx/.csv' });
    }
    let bytes: Buffer;
    try {
      bytes = Buffer.from(contentBase64, 'base64');
    } catch {
      return reply.status(400).send({ error: 'contentBase64 không phải base64 hợp lệ' });
    }
    if (bytes.length > MAX_CE_UPLOAD_BYTES) {
      return reply.status(413).send({ error: 'file vượt 20 MB' });
    }
    let profile;
    try {
      profile =
        profileYaml !== undefined
          ? loadCeProfile(profileYaml)
          : loadCeProfile(await readFile(join(projectDir, 'io', 'ce-profile.yaml'), 'utf8'));
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return reply.status(400).send({ error: `không đọc được ce-profile: ${detail}` });
    }
    let grid: RawGrid;
    try {
      grid = isCsv ? readCsvText(bytes.toString('utf8')) : await readXlsxBuffer(bytes);
    } catch (err) {
      if (err instanceof ImportReadError) {
        return reply.status(422).send({ error: err.message });
      }
      throw err;
    }
    const ctx = await loadCeContext(projectDir);
    const parsedMatrix = parseCeMatrix(grid, profile, {
      tags: ctx.tags,
      equipment: ctx.equipment,
    });
    const diagnostics: Diagnostic[] =
      parsedMatrix.matrix === null
        ? sortDiagnostics(parsedMatrix.diagnostics)
        : sortDiagnostics([
            ...parsedMatrix.diagnostics,
            ...validateCeMatrix(parsedMatrix.matrix).diagnostics,
          ]);
    if (parsedMatrix.matrix === null || hasErrors(diagnostics)) {
      return reply.status(422).send({ error: 'ma trận C&E có lỗi', diagnostics });
    }
    const matrix = parsedMatrix.matrix;
    const created = store.create(
      filename,
      isCsv ? 'csv' : 'xlsx',
      bytes,
      matrix,
      diagnostics,
      serializeCeMatrix(matrix),
    );
    if (!created.ok) {
      return reply
        .status(429)
        .send({ error: 'quá nhiều session C&E — hủy session cũ hoặc chờ hết hạn' });
    }
    return reply.status(201).send({
      sessionId: created.session.id,
      filename,
      ...matrixCounts(matrix),
      diagnostics,
    });
  });

  // P6.1.1: GET ce/import/:id không client — đã xóa (POST tạo trả đủ counts).

  fastify.post('/api/v1/ce/import/:id/commit', async (request, reply) => {
    const { id } = request.params as { id: string };
    const session = store.get(id);
    if (session === undefined) {
      return reply.status(410).send({ error: 'session C&E hết hạn hoặc không có — tải lại file' });
    }
    const rel = 'tests/ce-matrix.normalized.yaml';
    await mkdir(join(projectDir, 'tests'), { recursive: true });
    await writeFile(join(projectDir, rel), session.normalizedYaml, 'utf8');
    // P6.1.2: gắn luồng C&E sẵn có vào sổ nguồn (lỗi sổ lộ ra, không
    // làm hỏng commit đã ghi).
    let sourceLedger: unknown;
    try {
      const view = new SourceService(projectDir).registerImported({
        kind: 'ce-matrix',
        filename: session.filename,
        bytes: Buffer.from(session.bytes),
        targets: [rel],
        actor: 'ce-import',
      });
      sourceLedger = { id: view.id, path: view.path, status: view.computedStatus };
    } catch (err) {
      sourceLedger = { error: err instanceof Error ? err.message : String(err) };
    }
    return reply.send({ file: rel, ...matrixCounts(session.matrix), sourceLedger });
  });

  // --- Matrix + bindings (B71/B72) -----------------------------------------
  fastify.get('/api/v1/ce/matrix', async (_request, reply) => {
    const loaded = await loadNormalizedMatrix(projectDir);
    if ('error' in loaded) return reply.status(404).send({ error: loaded.error });
    return reply.send({ matrix: loaded.matrix, ...matrixCounts(loaded.matrix) });
  });

  // P3.8 — danh sách UNBOUND cho C&E view (Bảng 2: ô xám + lý do + link
  // Bindings editor). Không có file = 0 unbound (trạng thái bình thường).
  fastify.get('/api/v1/ce/unbound', async (_request, reply) => {
    let text: string;
    try {
      text = await readFile(join(projectDir, 'tests', 'generated', 'ce.unbound.yaml'), 'utf8');
    } catch {
      return reply.send({ unbound: [] });
    }
    return reply.send({ unbound: parseUnboundYaml(text) });
  });

  fastify.get('/api/v1/ce/bindings', async (_request, reply) => {
    const ctx = await loadCeContext(projectDir);
    const loaded = await loadBindingsFile(projectDir, ctx);
    if ('missing' in loaded) return reply.status(404).send({ error: 'chưa có tests/bindings.yaml' });
    if ('error' in loaded) return reply.status(422).send({ error: loaded.error });
    return reply.send({ yaml: loaded.text, bindings: loaded.bindings });
  });

  fastify.post('/api/v1/ce/bindings', async (request, reply) => {
    const parsed = bindingsBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'body không hợp lệ', issues: parsed.error.issues });
    }
    const ctx = await loadCeContext(projectDir);
    const loaded = loadBindings(parsed.data.yaml, ctx, 'tests/bindings.yaml');
    if (loaded.bindings === undefined) {
      return reply.status(400).send({ error: 'bindings.yaml không hợp lệ', diagnostics: loaded.diagnostics });
    }
    await mkdir(join(projectDir, 'tests'), { recursive: true });
    await writeFile(join(projectDir, 'tests', 'bindings.yaml'), parsed.data.yaml, 'utf8');
    return reply.send({ ok: true });
  });

  fastify.get('/api/v1/ce/suggest', async (_request, reply) => {
    const loaded = await loadNormalizedMatrix(projectDir);
    if ('error' in loaded) return reply.status(404).send({ error: loaded.error });
    const ctx = await loadCeContext(projectDir);
    const ctxWithMatrix: ResolverContext = { ...ctx, matrix: loaded.matrix };
    const bindingsFile = await loadBindingsFile(projectDir, ctxWithMatrix);
    const bindings =
      'bindings' in bindingsFile ? bindingsFile.bindings : emptyBindings();
    const suggestions = suggestBindings(loaded.matrix, { ...ctxWithMatrix, bindings });
    return reply.send({ suggestions });
  });

  fastify.post('/api/v1/ce/bindings/apply', async (_request, reply) => {
    const loaded = await loadNormalizedMatrix(projectDir);
    if ('error' in loaded) return reply.status(404).send({ error: loaded.error });
    const ctx = await loadCeContext(projectDir);
    const ctxWithMatrix: ResolverContext = { ...ctx, matrix: loaded.matrix };
    const bindingsFile = await loadBindingsFile(projectDir, ctxWithMatrix);
    const current =
      'bindings' in bindingsFile ? bindingsFile.bindings : emptyBindings();
    const suggestions = suggestBindings(loaded.matrix, { ...ctxWithMatrix, bindings: current });
    const applied = applyAcceptedSuggestions(current, suggestions);
    const yaml = serializeBindings(applied.bindings);
    await mkdir(join(projectDir, 'tests'), { recursive: true });
    await writeFile(join(projectDir, 'tests', 'bindings.yaml'), yaml, 'utf8');
    return reply.send({ accepted: applied.accepted, yaml });
  });

  // --- Generate ------------------------------------------------------------
  fastify.post('/api/v1/ce/generate', async (_request, reply) => {
    const loaded = await loadNormalizedMatrix(projectDir);
    if ('error' in loaded) return reply.status(404).send({ error: loaded.error });
    const ctx = await loadCeContext(projectDir);
    const bindingsFile = await loadBindingsFile(projectDir, { ...ctx, matrix: loaded.matrix });
    if ('missing' in bindingsFile) {
      return reply.status(404).send({ error: 'chưa có tests/bindings.yaml — suggest/apply trước' });
    }
    if ('error' in bindingsFile) return reply.status(422).send({ error: bindingsFile.error });
    const sourceRef = `tests/ce-matrix.normalized.yaml#${createHash('sha256').update(loaded.text, 'utf8').digest('hex')}`;
    // Mirror CLI `ce generate`: matrixName 'ce', registry mặc định,
    // chỉ ghi ce.unbound.yaml khi có unbound.
    const result = generateCeTests(loaded.matrix, bindingsFile.bindings, {
      matrixName: 'ce',
      sourceRef,
      tags: ctx.tags,
      equipment: ctx.equipment,
      registry: defaultRegistry,
      bindings: bindingsFile.bindings,
    });
    await mkdir(join(projectDir, 'tests', 'generated'), { recursive: true });
    await writeFile(join(projectDir, 'tests', 'generated', 'ce.test.yaml'), result.yaml, 'utf8');
    if (result.unbound.length > 0) {
      await writeFile(
        join(projectDir, 'tests', 'generated', 'ce.unbound.yaml'),
        result.unboundYaml,
        'utf8',
      );
    }
    return reply.send({
      tests: result.testFile.tests.length,
      unbound: result.unbound.length,
      hash: result.hash,
    });
  });

  // --- Thử khởi động (B73) --------------------------------------------------
  fastify.post('/api/v1/ce/try', async (request, reply) => {
    const parsed = tryBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'body không hợp lệ', issues: parsed.error.issues });
    }
    const eq = parsed.data.equipment;
    const ctx = await loadCeContext(projectDir);
    if (ctx.equipment.find((e) => e.id === eq) === undefined) {
      return reply.status(400).send({ error: `equipment '${eq}' không có trong project` });
    }
    const factory = createServerSimulationFactory(projectDir);
    const wallStart = Date.now();
    let host: TestHost;
    try {
      host = await withTimeout(factory.createHost({ seed: 1 }), 15000, 'tạo host mô phỏng');
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return reply.status(500).send({ ok: false, error: detail });
    }
    // Host thử là throwaway: sim đồng bộ, không có timer/luồng nền —
    // hết request thì bỏ tham chiếu là hủy (không còn gì chạy sau đó).
    // Setup permissive lấy từ bindings.global.setup (B45: chỉ bước set)
    // — không có setup thì motor không khởi động được (OQ-407).
    const bindingsFile = await loadBindingsFile(projectDir, ctx);
    const setup = 'bindings' in bindingsFile ? bindingsFile.bindings.global.setup : [];
    const setupYaml =
      setup.length > 0
        ? `    setup:\n${setup
            .map(
              (s) =>
                `      - set: { ${Object.entries(s.set)
                  .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
                  .join(', ')} }`,
            )
            .join('\n')}\n`
        : '';
    const yaml = `suite: ce-try\ntests:\n  - id: try-start\n${setupYaml}    steps:\n      - run: { macro: std.startEquipment, args: { eq: ${eq} } }\n`;
    const loaded = loadTestFile(yaml, 'ce-try.yaml');
    if (loaded.program === undefined) {
      return reply.status(500).send({
        ok: false,
        error: `không dựng được test thử: ${loaded.diagnostics.map((d) => d.message).join('; ')}`,
      });
    }
    const program = loaded.program;
    const test = program.tests[0];
    if (test === undefined) {
      return reply.status(500).send({ ok: false, error: 'không có test thử' });
    }
    const executor = new TestExecutor({ host, config: program.config });
    // C1 (M5): host cần async (adapter lockstep) → lái bằng runTestAsync.
    const result = host.requiresAsync()
      ? await executor.runTestAsync(test, program.suite)
      : executor.runTest(test, program.suite);
    return reply.send({
      ok: result.status === 'PASS',
      status: result.status,
      wallMs: Date.now() - wallStart,
      ...(result.status !== 'PASS'
        ? { detail: result.error?.message ?? 'khởi động không thành công' }
        : {}),
    });
  });

  // --- Validate (B75) -------------------------------------------------------
  fastify.post('/api/v1/ce/validate', async (request, reply) => {
    const parsed = validateBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'body không hợp lệ', issues: parsed.error.issues });
    }
    const { kind, yaml } = parsed.data;
    if (kind === 'test') {
      const loaded = loadTestFile(yaml, 'editor.yaml');
      return reply.send({ ok: loaded.program !== undefined, diagnostics: loaded.diagnostics });
    }
    const ctx = await loadCeContext(projectDir);
    const loaded = loadBindings(yaml, ctx, 'tests/bindings.yaml');
    return reply.send({ ok: loaded.bindings !== undefined, diagnostics: loaded.diagnostics });
  });

  return store;
}

/** Chờ promise với timeout wall (B73: 15 s) — hết giờ → throw. */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => { reject(new Error(`${what} quá ${String(ms / 1000)} s`)); }, ms);
  });
  return Promise.race([p, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
