// REST /api/v1/history + /api/v1/hmi/trends — @vcs/server
// (M6 §10.3/§14, P6.4.4 Q3=A). Quyền ép phía server: xem
// observeHmi (mọi vai), xuất CSV exportTrend
// (engineer/witness/instructor), sửa pen/retention editDefinitions,
// xóa lịch sử deleteHistory (chỉ engineer). Route ghi kiểm origin +
// --hmi-readonly như HMI workspace.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { parseTrendsFile } from '@vcs/hmi';
import { HMI_CATALOG, diag } from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { HistoryServiceError, type HistoryService } from '../../history-service.js';

export interface HistoryRoutesOptions {
  history: HistoryService;
  auth: AuthLite;
  allowedOrigins?: readonly string[] | undefined;
  hmiReadonly?: boolean | undefined;
  onChanged?: () => void;
}

const tagsField = z
  .string()
  .min(1)
  .transform((s) => s.split(',').map((t) => t.trim()).filter((t) => t !== ''))
  .refine((tags) => tags.length >= 1 && tags.length <= 8, {
    message: 'tags cần 1–8 tên tag cách nhau dấu phẩy',
  })
  .refine((tags) => new Set(tags).size === tags.length, { message: 'tags không được trùng' });

const querySchema = z
  .object({
    tags: tagsField,
    fromMs: z.coerce.number().int().min(0).default(0),
    toMs: z.coerce.number().int().min(0),
    maxPoints: z.coerce.number().int().min(10).max(5000).default(1000),
    method: z.enum(['lttb', 'minmax']).default('lttb'),
    epoch: z.coerce.number().int().positive().optional(),
  })
  .refine((q) => q.fromMs <= q.toMs, { message: 'fromMs phải ≤ toMs' });

const exportQuerySchema = z
  .object({
    tags: tagsField,
    fromMs: z.coerce.number().int().min(0).default(0),
    toMs: z.coerce.number().int().min(0),
    epoch: z.coerce.number().int().positive().optional(),
  })
  .refine((q) => q.fromMs <= q.toMs, { message: 'fromMs phải ≤ toMs' });

const deleteBodySchema = z
  .object({
    confirm: z.boolean(),
    reason: z.string().trim().min(1).max(500),
    beforeEpoch: z.number().int().positive().optional(),
    beforeSimMs: z.number().int().min(0).optional(),
    epoch: z.number().int().positive().optional(),
    applyRetention: z.boolean().optional(),
  })
  .strict();

const putBodySchema = z
  .object({
    expectedEtag: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
    file: z.unknown(),
  })
  .strict();

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof HistoryServiceError) {
    void reply.status(err.status).send({ error: err.diagnostics[0], diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    const diagnostics = err.issues.map((i) =>
      diag(
        'HMI-E008',
        'error',
        `tham số trend/history không hợp lệ tại ${i.path.join('.') || '(gốc)'}: ${i.message}`,
        undefined,
        HMI_CATALOG.get('HMI-E008')?.hint,
      ),
    );
    void reply.status(400).send({ error: diagnostics[0], diagnostics });
    return;
  }
  throw err;
}

function checkWriteGuard(
  opts: HistoryRoutesOptions,
  req: FastifyRequest,
  reply: FastifyReply,
): boolean {
  if (opts.hmiReadonly === true) {
    void reply.status(403).send({
      error: diag(
        'HMI-E008',
        'error',
        'server đang chạy --hmi-readonly — không cho sửa trend/xóa lịch sử',
        undefined,
        HMI_CATALOG.get('HMI-E008')?.hint,
      ),
    });
    return false;
  }
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag(
        'HMI-E008',
        'error',
        `Origin '${origin}' không được phép cho thao tác trend/history`,
        undefined,
        HMI_CATALOG.get('HMI-E008')?.hint,
      ),
    });
    return false;
  }
  return true;
}

export function registerHistoryRoutes(
  fastify: FastifyInstance,
  opts: HistoryRoutesOptions,
): void {
  fastify.get('/api/v1/history', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'observeHmi', req, reply);
    if (ctx === undefined) return;
    try {
      const q = querySchema.parse(req.query);
      return opts.history.query(q);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/history/export', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'exportTrend', req, reply);
    if (ctx === undefined) return;
    try {
      const q = exportQuerySchema.parse(req.query);
      const out = opts.history.exportCsv(q);
      void reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${out.filename}"`)
        .header('x-vcs-total', String(out.rows))
        .header('x-vcs-truncated', String(out.truncated))
        .send(out.body);
      return;
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/history/delete', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'deleteHistory', req, reply);
    if (ctx === undefined) return;
    if (!checkWriteGuard(opts, req, reply)) return;
    try {
      const body = deleteBodySchema.parse(req.body);
      return { ok: true, ...opts.history.deleteHistory(body, ctx) };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/hmi/trends', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'observeHmi', req, reply);
    if (ctx === undefined) return;
    return opts.history.config();
  });

  fastify.put('/api/v1/hmi/trends', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkWriteGuard(opts, req, reply)) return;
    try {
      const body = putBodySchema.parse(req.body);
      const parsed = parseTrendsFile(body.file);
      if (!parsed.ok) {
        void reply.status(400).send({ error: parsed.diagnostics[0], diagnostics: parsed.diagnostics });
        return;
      }
      const r = await opts.history.updateTrends(parsed.file, body.expectedEtag, ctx);
      opts.onChanged?.();
      return { ok: true, ...r, config: opts.history.config() };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });
}
