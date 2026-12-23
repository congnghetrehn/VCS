// REST /api/v1/alarms/* — @vcs/server (M6 §10.2/§14, P6.4.1 Q2/Q3=A).
// Quyền ép phía server từng route: xem/lịch sử/gợi ý viewAlarms (cả
// trainee), ack/shelve/unshelve ackAlarm (engineer/witness/
// instructor), commit gợi ý editDefinitions (chỉ engineer). Route ghi
// kiểm origin như intake/fat.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { WA_CATALOG, diag } from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { AlarmServiceError, type AlarmService } from '../../alarm-service.js';

export interface AlarmRoutesOptions {
  alarms: AlarmService;
  auth: AuthLite;
  allowedOrigins?: readonly string[] | undefined;
  onChanged?: () => void;
}

const shelveBodySchema = z.object({
  durationMs: z.number().int().positive().max(7 * 24 * 3600 * 1000),
});
const commitBodySchema = z.object({
  selected: z.array(z.string().min(1)).min(1).max(100_000),
  expectedEtag: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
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

  fastify.post('/api/v1/alarms/:id/ack', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'ackAlarm', req, reply);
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
