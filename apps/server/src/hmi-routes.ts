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

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  mergedSymbols,
  parseHmiScreen,
  validateScreen,
  type HmiEquipmentMap,
  type HmiSymbol,
  type HmiTagInfo,
} from '@vcs/hmi';
import type { Diagnostic } from '@vcs/schemas';
import { isOriginAllowed } from './config.js';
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
}
