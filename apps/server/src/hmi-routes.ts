// REST HMI — @vcs/server (M4 §11.9, P4.8).
// GET /api/v1/hmi (danh sách màn hình) — công khai.
// GET /api/v1/hmi/config (hmi.yaml: startScreen/theme/standard) — công khai.
// GET /api/v1/hmi/screens/:id — công khai; 404 khi chưa có.
// PUT /api/v1/hmi/screens/:id {screen, ifMatch?} — Origin + Bearer như comms
// (§10.1); màn hình phải validate đầy đủ (schema → autobind → compile →
// validate với tag/equipment thật của project); ifMatch sai → 412; vượt
// 2 MB → 413; --hmi-readonly → 403.
// DELETE /api/v1/hmi/screens/:id — như PUT; 404 khi chưa có.
// GET /api/v1/hmi/symbols — chuẩn (Phụ lục B) + dự án (ghi đè theo id); công khai.
// POST /api/v1/hmi/validate {screen} — kiểm không ghi (không cần guard);
// trả 200 {ok, diagnostics} (validate lỗi không phải lỗi request).
// Lỗi guard dùng HMI-E001 (theo ví dụ COM-E001 của comms).
// P6.4.3 (HM-01/HM-05): workspace/symbol manager/operator log — route
// mới ép vai AuthLite từng route + origin khi ghi + --hmi-readonly:
// GET workspace/symbols/:id observeHmi; POST symbols/import +
// PUT/DELETE symbols/:id editDefinitions; GET operator-log(+export)
// viewOperatorLog (trainee 403); POST operator-log/delete
// deleteOperatorLog (chỉ engineer, confirm + lý do + mốc).

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  STANDARD_SYMBOL_MAP,
  importSvgSymbol,
  mergedSymbols,
  parseHmiScreen,
  summarizeHmiWorkspace,
  validateScreen,
  validateSymbol,
  type HmiEquipmentMap,
  type HmiSymbol,
  type HmiTagInfo,
} from '@vcs/hmi';
import { HMI_CATALOG, diag, roleSchema, type Action, type Diagnostic } from '@vcs/schemas';
import type { StoreRepo } from '@vcs/store';
import { requireAction, type AuditSink, type AuthContext, type AuthLite } from './auth.js';
import { isOriginAllowed } from './config.js';
import type { FaceplateService } from './faceplate-service.js';
import type { HmiStore } from './hmi-store.js';

export interface HmiRoutesOptions {
  store: HmiStore;
  /** Tag cho validate (type/area/writable/scaling) — server lấy từ broker. */
  tags: Readonly<Record<string, HmiTagInfo>>;
  /** Equipment id → role → tag (từ plant/equipment.yaml). */
  equipment: HmiEquipmentMap;
  adminToken?: string;
  allowedOrigins?: readonly string[];
  /** --hmi-readonly: chặn mọi ghi (PUT/DELETE → 403). */
  hmiReadonly?: boolean;
  /** Id alarm hiện hành cho `@ALM` trong biểu thức HMI (P6.4.2). */
  alarmIds?: () => readonly string[];
  /** AuthLite cho route workspace/symbol/operator-log (P6.4.3). */
  auth?: AuthLite;
  /** Repo operator log + audit (P6.4.3). */
  repo?: StoreRepo;
  audit?: AuditSink;
  /** Faceplate resolve theo vai (P6.4.5 HM-04). */
  faceplates?: FaceplateService;
  /** Báo file HMI đổi (Problems/files.changed) sau ghi symbol. */
  onChanged?: (path: string, etag: string | null) => void;
}

function sendError(reply: FastifyReply, status: number, code: string, message: string): void {
  void reply.status(status).send({ error: { code, message } });
}

function sendDiagnostics(
  reply: FastifyReply,
  status: number,
  diagnostics: readonly Diagnostic[],
): void {
  void reply.status(status).send({ error: { code: 'HMI-E001', message: diagnostics[0]?.message ?? 'màn hình HMI không hợp lệ' }, diagnostics });
}

const symbolInputSchema = z.object({
  name: z.string().min(1),
  type: z.enum(['bool', 'number', 'string']),
  default: z.union([z.boolean(), z.number(), z.string()]),
});
const symbolStateSchema = z.object({ name: z.string().min(1), when: z.string().min(1) });
const importSymbolBodySchema = z.object({
  id: z.string().min(1).max(200),
  title: z.string().min(1).max(200),
  category: z.string().min(1).max(64),
  svg: z.string().min(1),
  inputs: z.array(symbolInputSchema).max(128).optional(),
  states: z.array(symbolStateSchema).max(128).optional(),
  overwrite: z.boolean().optional(),
  expectedEtag: z.string().regex(/^[0-9a-f]{64}$/).nullable().optional(),
});
const updateSymbolBodySchema = z.object({
  title: z.string().min(1).max(200),
  category: z.string().min(1).max(64),
  inputs: z.array(symbolInputSchema).max(128),
  states: z.array(symbolStateSchema).min(1).max(128),
  expectedEtag: z.string().regex(/^[0-9a-f]{64}$/),
});
const operatorKindSchema = z.enum([
  'tag.write', 'tag.momentary.press', 'tag.momentary.release',
  'tag.pulse', 'tag.release.disconnect', 'tag.release.pulse-expired',
]);
const operatorQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(5000).default(500),
  offset: z.coerce.number().int().min(0).default(0),
  actor: z.string().min(1).optional(),
  role: roleSchema.optional(),
  kind: operatorKindSchema.optional(),
  tag: z.string().min(1).optional(),
  simFromMs: z.coerce.number().int().min(0).optional(),
  simToMs: z.coerce.number().int().min(0).optional(),
});
const operatorExportQuerySchema = operatorQuerySchema.omit({ limit: true, offset: true }).extend({
  format: z.enum(['csv', 'json']).default('csv'),
});
const operatorDeleteBodySchema = z.object({
  confirm: z.literal(true),
  reason: z.string().trim().min(1).max(500),
  beforeId: z.number().int().positive().optional(),
  beforeWallAt: z.iso.datetime().optional(),
});

function hmiDiag(code: string, message: string): Diagnostic {
  return diag(code, 'error', message, undefined, HMI_CATALOG.get(code)?.hint);
}

export function registerHmiRoutes(fastify: FastifyInstance, opts: HmiRoutesOptions): void {
  const { store } = opts;
  const adminToken = opts.adminToken;
  const allowedOrigins = opts.allowedOrigins ?? [];
  const readonly = opts.hmiReadonly === true;

  /** Guard cho PUT/DELETE: readonly → 403; Origin lạ → 403; thiếu/sai Bearer → 401. */
  const requireAdmin = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (readonly) {
      sendError(reply, 403, 'HMI-E001', 'server đang chạy --hmi-readonly — không cho ghi màn hình HMI');
      return false;
    }
    const origin = req.headers.origin;
    if (!isOriginAllowed(origin, allowedOrigins)) {
      sendError(reply, 403, 'HMI-E001', `Origin '${origin ?? ''}' không được phép`);
      return false;
    }
    if (adminToken !== undefined) {
      const auth = req.headers.authorization;
      if (auth !== `Bearer ${adminToken}`) {
        sendError(reply, 401, 'HMI-E001', 'thiếu hoặc sai Bearer <redacted> quản trị (VCS_ADMIN_TOKEN)');
        return false;
      }
    }
    return true;
  };

  /** Symbol hợp nhất (chuẩn + dự án) + lỗi file symbol dự án. */
  const loadSymbols = async (): Promise<{
    symbols: Readonly<Record<string, HmiSymbol>>;
    errors: Diagnostic[];
  }> => {
    const { symbols: projectSymbols, errors } = await store.listSymbols();
    const byId: Record<string, HmiSymbol> = {};
    for (const s of projectSymbols) byId[s.id] = s;
    return { symbols: mergedSymbols(byId), errors };
  };

  fastify.get('/api/v1/hmi', async () => {
    const { screens, errors } = await store.listScreens();
    return { screens, errors };
  });

  fastify.get('/api/v1/hmi/config', async () => {
    return store.readConfig();
  });

  fastify.get('/api/v1/hmi/screens/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const read = await store.readScreen(id);
    if (!read.ok) {
      if (read.code === 'not-found') {
        sendError(reply, 404, 'HMI-E001', `không có màn hình id '${id}'`);
        return;
      }
      sendDiagnostics(reply, 500, read.diagnostics);
      return;
    }
    return { screen: read.screen, etag: read.etag };
  });

  fastify.put('/api/v1/hmi/screens/:id', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    const body = req.body as { screen?: unknown; ifMatch?: unknown } | undefined;
    if (body === undefined || typeof body !== 'object' || body.screen === undefined) {
      sendError(reply, 400, 'HMI-E001', 'PUT /api/v1/hmi/screens/:id cần body {screen, ifMatch?}');
      return;
    }
    if (body.ifMatch !== undefined && typeof body.ifMatch !== 'string') {
      sendError(reply, 400, 'HMI-E001', 'ifMatch phải là chuỗi etag');
      return;
    }
    const parsed = parseHmiScreen(body.screen);
    if (!parsed.ok) {
      sendDiagnostics(reply, 400, parsed.diagnostics);
      return;
    }
    const screen = parsed.screen;
    if (screen.id !== id) {
      sendError(reply, 400, 'HMI-E001', `id màn hình '${screen.id}' khác id trên URL '${id}'`);
      return;
    }
    const { symbols, errors } = await loadSymbols();
    const validation = validateScreen(screen, { tags: opts.tags, equipment: opts.equipment, symbols, alarms: opts.alarmIds?.() ?? [] });
    if (validation.diagnostics.some((d) => d.severity === 'error')) {
      sendDiagnostics(reply, 400, validation.diagnostics);
      return;
    }
    if (errors.length > 0) {
      // Symbol dự án lỗi không chặn publish màn hình, nhưng phải lộ ra.
      fastify.log.warn({ errors }, 'hmi: symbol dự án lỗi khi publish');
    }
    const written = await store.writeScreen(id, screen, body.ifMatch);
    if (!written.ok) {
      if (written.code === 'conflict') {
        void reply.status(412).send({
          error: { code: 'HMI-E001', message: written.message },
          ...(written.etag !== undefined ? { etag: written.etag } : {}),
        });
        return;
      }
      if (written.code === 'too-big') {
        sendError(reply, 413, 'HMI-E001', written.message);
        return;
      }
      sendError(reply, 400, 'HMI-E001', written.message);
      return;
    }
    return { id, etag: written.etag, created: written.created };
  });

  fastify.delete('/api/v1/hmi/screens/:id', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    if (!(await store.deleteScreen(id))) {
      sendError(reply, 404, 'HMI-E001', `không có màn hình id '${id}'`);
      return;
    }
    return { ok: true, id };
  });

  fastify.get('/api/v1/hmi/symbols', async () => {
    const { symbols, errors } = await loadSymbols();
    return {
      symbols: Object.values(symbols).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      errors,
    };
  });

  fastify.post('/api/v1/hmi/validate', async (req, reply) => {
    const body = req.body as { screen?: unknown } | undefined;
    if (body === undefined || typeof body !== 'object' || body.screen === undefined) {
      sendError(reply, 400, 'HMI-E001', 'POST /api/v1/hmi/validate cần body {screen}');
      return;
    }
    const { symbols } = await loadSymbols();
    const validation = validateScreen(body.screen, { tags: opts.tags, equipment: opts.equipment, symbols, alarms: opts.alarmIds?.() ?? [] });
    return { ok: !validation.diagnostics.some((d) => d.severity === 'error'), diagnostics: validation.diagnostics };
  });

  // --- P6.4.3 workspace / symbol manager / operator log -------------------
  const requireHmiAction = (
    action: Action,
    req: FastifyRequest,
    reply: FastifyReply,
  ): AuthContext | undefined => {
    if (opts.auth === undefined) {
      void reply.status(500).send({
        error: hmiDiag('HMI-E007', 'server chưa nối AuthLite cho route HMI workspace (P6.4.3)'),
      });
      return undefined;
    }
    return requireAction(opts.auth, action, req, reply);
  };
  const checkWriteOrigin = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (readonly) {
      void reply.status(403).send({
        error: hmiDiag('HMI-E007', 'server đang chạy --hmi-readonly — không cho ghi symbol/operator log'),
      });
      return false;
    }
    const origin = req.headers.origin;
    if (origin !== undefined && !isOriginAllowed(origin, allowedOrigins)) {
      void reply.status(403).send({
        error: hmiDiag('HMI-E007', `Origin '${origin}' không được phép cho thao tác HMI`),
      });
      return false;
    }
    return true;
  };
  const sendDiagError = (reply: FastifyReply, status: number, diagnostics: Diagnostic[]): void => {
    void reply.status(status).send({ error: diagnostics[0], diagnostics });
  };
  const zodError = (reply: FastifyReply, err: z.ZodError): void => {
    sendDiagError(reply, 400, [
      hmiDiag('HMI-E007', `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`),
    ]);
  };

  fastify.get('/api/v1/hmi/faceplates', async (req, reply) => {
    const ctx = requireHmiAction('observeHmi', req, reply);
    if (ctx === undefined) return;
    if (opts.faceplates === undefined) {
      sendDiagError(reply, 500, [hmiDiag('HMI-E009', 'server chưa nối FaceplateService (P6.4.5)')]);
      return;
    }
    return opts.faceplates.list(ctx.role);
  });

  fastify.get('/api/v1/hmi/faceplates/:equipment', async (req, reply) => {
    const ctx = requireHmiAction('observeHmi', req, reply);
    if (ctx === undefined) return;
    if (opts.faceplates === undefined) {
      sendDiagError(reply, 500, [hmiDiag('HMI-E009', 'server chưa nối FaceplateService (P6.4.5)')]);
      return;
    }
    const equipment = (req.params as { equipment: string }).equipment;
    const got = opts.faceplates.get(equipment, ctx.role);
    if (!('faceplate' in got)) {
      sendDiagError(reply, 404, got.diagnostics);
      return;
    }
    return got;
  });

  fastify.get('/api/v1/hmi/workspace', async (req, reply) => {
    const ctx = requireHmiAction('observeHmi', req, reply);
    if (ctx === undefined) return;
    const [{ screens, errors }, configRes, symbolEntries] = await Promise.all([
      store.readAllScreens(),
      store.readConfig(),
      store.listSymbolEntries(),
    ]);
    const summary = summarizeHmiWorkspace(screens, configRes.config?.startScreen);
    const projectIds = new Set(symbolEntries.symbols.map((x) => x.id));
    const etagById = new Map(symbolEntries.entries.map((e) => [e.id, e.etag]));
    const allSymbols = Object.values(mergedSymbols(
      Object.fromEntries(symbolEntries.symbols.map((x) => [x.id, x])),
    )).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return {
      config: configRes.config,
      screens: summary.screens,
      unreachableScreens: summary.unreachableScreens,
      symbols: allSymbols.map((symbol) => ({
        ...symbol,
        source: projectIds.has(symbol.id) ? 'project' : 'standard',
        overridesStandard: projectIds.has(symbol.id) && STANDARD_SYMBOL_MAP[symbol.id] !== undefined,
        etag: etagById.get(symbol.id) ?? null,
        usedIn: summary.symbolUsedIn[symbol.id] ?? [],
      })),
      errors: [...errors, ...configRes.errors, ...symbolEntries.errors],
    };
  });

  fastify.get('/api/v1/hmi/symbols/:id', async (req, reply) => {
    const ctx = requireHmiAction('observeHmi', req, reply);
    if (ctx === undefined) return;
    const id = (req.params as { id: string }).id;
    const [{ screens }, read] = await Promise.all([store.readAllScreens(), store.readSymbol(id)]);
    const summary = summarizeHmiWorkspace(screens);
    const usedIn = summary.symbolUsedIn[id] ?? [];
    if (read.ok) {
      return {
        symbol: read.symbol, source: 'project', etag: read.etag,
        overridesStandard: STANDARD_SYMBOL_MAP[id] !== undefined, usedIn,
      };
    }
    const standard = STANDARD_SYMBOL_MAP[id];
    if (standard !== undefined && read.code === 'not-found') {
      return { symbol: standard, source: 'standard', etag: null, overridesStandard: false, usedIn };
    }
    if (read.code === 'invalid') {
      sendDiagError(reply, 400, read.diagnostics);
      return;
    }
    sendDiagError(reply, 404, [hmiDiag('HMI-E003', `không có symbol id '${id}'`)]);
    return;
  });

  fastify.post('/api/v1/hmi/symbols/import', async (req, reply) => {
    const ctx = requireHmiAction('editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkWriteOrigin(req, reply)) return;
    let body: z.infer<typeof importSymbolBodySchema>;
    try {
      body = importSymbolBodySchema.parse(req.body);
    } catch (err) {
      if (err instanceof z.ZodError) { zodError(reply, err); return; }
      throw err;
    }
    const imported = importSvgSymbol({
      id: body.id, title: body.title, category: body.category, svg: body.svg,
      ...(body.inputs !== undefined ? { inputs: body.inputs } : {}),
      ...(body.states !== undefined ? { states: body.states } : {}),
    });
    if (!imported.ok) {
      sendDiagError(reply, 400, imported.diagnostics);
      return;
    }
    const written = await store.writeSymbol(imported.symbol, {
      overwrite: body.overwrite === true,
      expectedEtag: body.expectedEtag ?? null,
    });
    if (!written.ok) {
      const status = written.code === 'too-big' ? 413 : written.code === 'symlink' ? 400 : 409;
      void reply.status(status).send({
        error: hmiDiag('HMI-E007', written.message),
        diagnostics: [hmiDiag('HMI-E007', written.message)],
        ...(written.etag !== undefined ? { etag: written.etag } : {}),
      });
      return;
    }
    opts.audit?.({
      actor: ctx.actor, role: ctx.role, action: 'hmi.symbol.imported',
      entity: imported.symbol.id,
      detail: {
        created: written.created, etag: written.etag,
        overridesStandard: STANDARD_SYMBOL_MAP[imported.symbol.id] !== undefined,
        elementCount: imported.report.elementCount,
      },
    });
    opts.onChanged?.(`hmi/symbols/${imported.symbol.id}.json`, written.etag);
    return {
      ok: true, symbol: imported.symbol, etag: written.etag, created: written.created,
      overridesStandard: STANDARD_SYMBOL_MAP[imported.symbol.id] !== undefined,
      report: imported.report,
    };
  });

  fastify.put('/api/v1/hmi/symbols/:id', async (req, reply) => {
    const ctx = requireHmiAction('editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkWriteOrigin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    let body: z.infer<typeof updateSymbolBodySchema>;
    try {
      body = updateSymbolBodySchema.parse(req.body);
    } catch (err) {
      if (err instanceof z.ZodError) { zodError(reply, err); return; }
      throw err;
    }
    const current = await store.readSymbol(id);
    if (!current.ok) {
      if (current.code === 'invalid') { sendDiagError(reply, 400, current.diagnostics); return; }
      sendDiagError(reply, 404, [
        hmiDiag('HMI-E007', STANDARD_SYMBOL_MAP[id] !== undefined
          ? `symbol '${id}' là symbol chuẩn — import SVG ghi đè dự án trước khi sửa metadata`
          : `không có symbol dự án id '${id}'`),
      ]);
      return;
    }
    const candidate: HmiSymbol = {
      ...current.symbol, title: body.title, category: body.category,
      inputs: body.inputs, states: body.states,
    };
    const validated = validateSymbol(candidate);
    if (!validated.ok || validated.symbol === undefined) {
      sendDiagError(reply, 400, validated.diagnostics);
      return;
    }
    const written = await store.writeSymbol(validated.symbol, {
      overwrite: true, expectedEtag: body.expectedEtag,
    });
    if (!written.ok) {
      void reply.status(written.code === 'too-big' ? 413 : 409).send({
        error: hmiDiag('HMI-E007', written.message),
        diagnostics: [hmiDiag('HMI-E007', written.message)],
        ...(written.etag !== undefined ? { etag: written.etag } : {}),
      });
      return;
    }
    opts.audit?.({
      actor: ctx.actor, role: ctx.role, action: 'hmi.symbol.updated',
      entity: id, detail: { etag: written.etag },
    });
    opts.onChanged?.(`hmi/symbols/${id}.json`, written.etag);
    return { ok: true, symbol: validated.symbol, etag: written.etag };
  });

  fastify.delete('/api/v1/hmi/symbols/:id', async (req, reply) => {
    const ctx = requireHmiAction('editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkWriteOrigin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    const deleted = await store.deleteSymbol(id);
    if (!deleted.ok) {
      const status = deleted.code === 'not-found' ? 404 : 400;
      const message = deleted.code === 'not-found' && STANDARD_SYMBOL_MAP[id] !== undefined
        ? `symbol '${id}' là symbol chuẩn, không xóa được (chỉ xóa bản ghi đè dự án)`
        : deleted.message;
      sendDiagError(reply, status, [hmiDiag('HMI-E007', message)]);
      return;
    }
    opts.audit?.({
      actor: ctx.actor, role: ctx.role, action: 'hmi.symbol.deleted', entity: id,
    });
    opts.onChanged?.(`hmi/symbols/${id}.json`, null);
    return { ok: true, id };
  });

  const operatorFilters = (q: z.infer<typeof operatorQuerySchema>) => ({
    ...(q.actor !== undefined ? { actor: q.actor } : {}),
    ...(q.role !== undefined ? { role: q.role } : {}),
    ...(q.kind !== undefined ? { kind: q.kind } : {}),
    ...(q.tag !== undefined ? { tag: q.tag } : {}),
    ...(q.simFromMs !== undefined ? { simFromMs: q.simFromMs } : {}),
    ...(q.simToMs !== undefined ? { simToMs: q.simToMs } : {}),
  });

  fastify.get('/api/v1/hmi/operator-log', async (req, reply) => {
    const ctx = requireHmiAction('viewOperatorLog', req, reply);
    if (ctx === undefined) return;
    if (opts.repo === undefined) {
      sendDiagError(reply, 500, [hmiDiag('HMI-E007', 'server chưa nối repo operator log (P6.4.3)')]);
      return;
    }
    try {
      const q = operatorQuerySchema.parse(req.query);
      const page = opts.repo.listOperatorActions({
        limit: q.limit, offset: q.offset, ...operatorFilters(q),
      });
      return { ...page, truncated: page.total > page.offset + page.items.length };
    } catch (err) {
      if (err instanceof z.ZodError) { zodError(reply, err); return; }
      throw err;
    }
  });

  fastify.get('/api/v1/hmi/operator-log/export', async (req, reply) => {
    const ctx = requireHmiAction('viewOperatorLog', req, reply);
    if (ctx === undefined) return;
    if (opts.repo === undefined) {
      sendDiagError(reply, 500, [hmiDiag('HMI-E007', 'server chưa nối repo operator log (P6.4.3)')]);
      return;
    }
    try {
      const q = operatorExportQuerySchema.parse(req.query);
      const page = opts.repo.listOperatorActions({
        limit: 5000, offset: 0, ...operatorFilters({ ...q, limit: 5000, offset: 0 }),
      });
      const truncated = page.total > page.items.length;
      if (q.format === 'json') {
        void reply
          .header('content-type', 'application/json')
          .header('content-disposition', 'attachment; filename="operator-log.json"')
          .header('x-vcs-total', String(page.total))
          .header('x-vcs-truncated', String(truncated))
          .send(JSON.stringify({ total: page.total, truncated, items: page.items }, null, 2));
        return;
      }
      const esc = (v: string | number | boolean | undefined | null): string => {
        const raw = v === undefined || v === null ? '' : String(v);
        // Chống CSV formula injection như alarm history (gate P6.4.2).
        const text = typeof v === 'string' && /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw;
        return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
      };
      const lines = [
        'id,actor,role,kind,tag,value,screenId,simMs,wallAt',
        ...page.items.map((r) =>
          [r.id, r.actor, r.role, r.kind, r.tag, r.value, r.screenId, r.simMs, r.wallAt].map(esc).join(','),
        ),
      ];
      void reply
        .header('content-type', 'text/csv')
        .header('content-disposition', 'attachment; filename="operator-log.csv"')
        .header('x-vcs-total', String(page.total))
        .header('x-vcs-truncated', String(truncated))
        .send(`${lines.join('\n')}\n`);
      return;
    } catch (err) {
      if (err instanceof z.ZodError) { zodError(reply, err); return; }
      throw err;
    }
  });

  fastify.post('/api/v1/hmi/operator-log/delete', async (req, reply) => {
    const ctx = requireHmiAction('deleteOperatorLog', req, reply);
    if (ctx === undefined) return;
    if (!checkWriteOrigin(req, reply)) return;
    if (opts.repo === undefined) {
      sendDiagError(reply, 500, [hmiDiag('HMI-E007', 'server chưa nối repo operator log (P6.4.3)')]);
      return;
    }
    let body: z.infer<typeof operatorDeleteBodySchema>;
    try {
      body = operatorDeleteBodySchema.parse(req.body);
    } catch (err) {
      if (err instanceof z.ZodError) { zodError(reply, err); return; }
      throw err;
    }
    if (body.beforeId === undefined && body.beforeWallAt === undefined) {
      sendDiagError(reply, 400, [
        hmiDiag('HMI-E007', 'xóa operator log cần mốc beforeId hoặc beforeWallAt tường minh — không xóa toàn bộ ngầm'),
      ]);
      return;
    }
    const deleted = opts.repo.deleteOperatorActions({
      actor: ctx.actor, role: ctx.role, reason: body.reason,
      ...(body.beforeId !== undefined ? { beforeId: body.beforeId } : {}),
      ...(body.beforeWallAt !== undefined ? { beforeWallAt: body.beforeWallAt } : {}),
    });
    return { ok: true, deleted };
  });
}
