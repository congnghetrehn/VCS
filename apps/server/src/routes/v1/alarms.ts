// REST /api/v1/alarms/* — @vcs/server (M6 §10.2/§14, P6.4.1 Q2/Q3=A).
// Quyền ép phía server từng route: xem/lịch sử/gợi ý viewAlarms (cả
// trainee), ack/shelve/unshelve ackAlarm (engineer/witness/
// instructor), commit gợi ý editDefinitions (chỉ engineer). Ngoại lệ
// hẹp P6.4.7 Q1=A: trainee ack (không shelve/unshelve) khi đang có
// phiên training running của mình — ack là thao tác HMI thô được
// chấm, hệ thống nối alarm history vào phiên; ngoài phiên vẫn 403
// như P6.4.1. Route ghi kiểm origin như intake/fat.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ALM_CATALOG, WA_CATALOG, alarmsFileSchema, diag } from '@vcs/schemas';
import {
  AuthError,
  authenticateRequest,
  requireAction,
  sendAuthError,
  type AuthContext,
  type AuthLite,
} from '../../auth.js';
import { can } from '@vcs/schemas';
import { isOriginAllowed } from '../../config.js';
import { AlarmServiceError, type AlarmService } from '../../alarm-service.js';

export interface AlarmRoutesOptions {
  alarms: AlarmService;
  auth: AuthLite;
  allowedOrigins?: readonly string[] | undefined;
  onChanged?: () => void;
  /** P6.4.7: trainee actor này đang có phiên training running không. */
  traineeInTraining?: ((actor: string) => boolean) | undefined;
}

const shelveBodySchema = z.object({
  durationMs: z.number().int().positive().max(7 * 24 * 3600 * 1000),
});
const commitBodySchema = z.object({
  selected: z.array(z.string().min(1)).min(1).max(100_000),
  expectedEtag: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
});
const bulkBodySchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(10_000),
});
const bulkShelveBodySchema = bulkBodySchema.extend({
  durationMs: z.number().int().positive().max(7 * 24 * 3600 * 1000),
});
const configBodySchema = z.object({
  expectedEtag: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  config: z.unknown(),
});
const exportQuerySchema = z.object({
  format: z.enum(['csv', 'json']).default('csv'),
  alarmId: z.string().min(1).optional(),
  kind: z
    .enum(['activated', 'cleared', 'acknowledged', 'returned', 'shelved', 'unshelved', 'suppressed', 'unsuppressed'])
    .optional(),
  simFromMs: z.coerce.number().int().min(0).optional(),
  simToMs: z.coerce.number().int().min(0).optional(),
});
const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(5000).default(500),
  offset: z.coerce.number().int().min(0).default(0),
  alarmId: z.string().min(1).optional(),
  kind: z
    .enum(['activated', 'cleared', 'acknowledged', 'returned', 'shelved', 'unshelved', 'suppressed', 'unsuppressed'])
    .optional(),
  simFromMs: z.coerce.number().int().min(0).optional(),
  simToMs: z.coerce.number().int().min(0).optional(),
});

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof AlarmServiceError) {
    void reply.status(err.status).send({ error: err.diagnostics[0], diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'WA-E001',
        'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return;
  }
  throw err;
}

function checkOrigin(
  allowedOrigins: readonly string[] | undefined,
  req: FastifyRequest,
  reply: FastifyReply,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag(
        'WA-E001',
        'error',
        `Origin '${origin}' không được phép cho thao tác alarm`,
        undefined,
        WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return false;
  }
  return true;
}


/**
 * Guard ack: ackAlarm như cũ, hoặc trainee đang trong phiên training
 * running của mình (P6.4.7 Q1). Shelve/unshelve không dùng guard này.
 */
function requireAck(
  opts: AlarmRoutesOptions,
  req: FastifyRequest,
  reply: FastifyReply,
  allowTrainee = true,
): AuthContext | undefined {
  try {
    const ctx = authenticateRequest(opts.auth, req);
    if (can(ctx.role, 'ackAlarm')) return ctx;
    // Ngoại lệ trainee chỉ ack ĐƠN alarm cụ thể trong phiên: bulk
    // ack-all lấy credit ackAlarm mà không nhận diện alarm và ack
    // cả alarm ngoài kịch bản (probe gate P6.4.7).
    if (
      allowTrainee &&
      ctx.role === 'trainee' &&
      opts.traineeInTraining?.(ctx.actor) === true
    ) {
      return ctx;
    }
    opts.auth.requireRole(ctx, 'ackAlarm'); // ném AuthError 403 chuẩn
    return ctx;
  } catch (err) {
    if (err instanceof AuthError) {
      sendAuthError(reply, err);
      return undefined;
    }
    throw err;
  }
}

export function registerAlarmRoutes(fastify: FastifyInstance, opts: AlarmRoutesOptions): void {
  fastify.get('/api/v1/alarms', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewAlarms', req, reply);
    if (ctx === undefined) return;
    return opts.alarms.snapshot();
  });

  fastify.get('/api/v1/alarms/history', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewAlarms', req, reply);
    if (ctx === undefined) return;
    try {
      const q = historyQuerySchema.parse(req.query);
      const page = opts.alarms.history(q);
      return { ...page, truncated: page.total > page.offset + page.items.length };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/alarms/suggest', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewAlarms', req, reply);
    if (ctx === undefined) return;
    return opts.alarms.suggest();
  });

  fastify.post('/api/v1/alarms/suggest/commit', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = commitBodySchema.parse(req.body);
      const r = await opts.alarms.commitSuggest(body.selected, body.expectedEtag, ctx);
      opts.onChanged?.();
      return { ok: true, ...r };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/alarms/stats', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewAlarms', req, reply);
    if (ctx === undefined) return;
    return opts.alarms.stats();
  });

  fastify.get('/api/v1/alarms/config', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewAlarms', req, reply);
    if (ctx === undefined) return;
    return opts.alarms.config();
  });

  fastify.put('/api/v1/alarms/config', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = configBodySchema.parse(req.body);
      const parsed = alarmsFileSchema.safeParse(body.config);
      if (!parsed.success) {
        const diagnostics = parsed.error.issues.map((i) =>
          diag(
            'ALM-E001',
            'error',
            `cấu hình alarm không hợp lệ tại ${i.path.join('.') || '(gốc)'}: ${i.message}`,
            undefined,
            ALM_CATALOG.get('ALM-E001')?.hint,
          ),
        );
        void reply.status(400).send({ error: diagnostics[0], diagnostics });
        return;
      }
      const r = await opts.alarms.updateConfig(parsed.data, body.expectedEtag, ctx);
      opts.onChanged?.();
      return { ok: true, ...r };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/alarms/history/export', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewAlarms', req, reply);
    if (ctx === undefined) return;
    try {
      const q = exportQuerySchema.parse(req.query);
      const out = opts.alarms.historyExport(q.format, q);
      void reply
        .header('content-type', out.contentType)
        .header('content-disposition', `attachment; filename="${out.filename}"`)
        .header('x-vcs-total', String(out.total))
        .header('x-vcs-truncated', String(out.truncated))
        .send(out.body);
      return;
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  const bulkHandler = (op: 'ack' | 'shelve' | 'unshelve') => async (req: FastifyRequest, reply: FastifyReply) => {
      const ctx =
        op === 'ack' ? requireAck(opts, req, reply, false) : requireAction(opts.auth, 'ackAlarm', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
      try {
        if (op === 'shelve') {
          const body = bulkShelveBodySchema.parse(req.body);
          return { ok: true, ...opts.alarms.bulkShelve(body.ids, body.durationMs, ctx) };
        }
        const body = bulkBodySchema.parse(req.body);
        return {
          ok: true,
          ...(op === 'ack' ? opts.alarms.bulkAck(body.ids, ctx) : opts.alarms.bulkUnshelve(body.ids, ctx)),
        };
      } catch (err) {
        sendError(reply, err);
        return;
      }
  };
  fastify.post('/api/v1/alarms/bulk/ack', bulkHandler('ack'));
  fastify.post('/api/v1/alarms/bulk/shelve', bulkHandler('shelve'));
  fastify.post('/api/v1/alarms/bulk/unshelve', bulkHandler('unshelve'));

  fastify.post('/api/v1/alarms/:id/ack', async (req, reply) => {
    const ctx = requireAck(opts, req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      const r = opts.alarms.ack(id, ctx);
      return { ok: true, diagnostics: r.diagnostics, snapshot: opts.alarms.snapshot() };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/alarms/:id/shelve', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'ackAlarm', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      const body = shelveBodySchema.parse(req.body);
      opts.alarms.shelve(id, body.durationMs, ctx);
      return { ok: true, snapshot: opts.alarms.snapshot() };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/alarms/:id/unshelve', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'ackAlarm', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      opts.alarms.unshelve(id, ctx);
      return { ok: true, snapshot: opts.alarms.snapshot() };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });
}
