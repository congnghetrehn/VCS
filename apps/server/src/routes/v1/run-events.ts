// REST /api/v1/run/events + /api/v1/run/snapshots — @vcs/server
// (M6 §8.2 RC-05/RC-06, P6.2.4 Q1/Q2). Events viewData, xuất CSV/JSON
// cùng bộ lọc; snapshot xem viewData, tạo/khôi phục controlSim, xóa
// editDefinitions (§3.4). Lỗi Diagnostic nguyên mã RUN-E00x.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  WA_CATALOG,
  diag,
  runEventsQuerySchema,
  runEventsToCsv,
  runEventsToJson,
  snapshotCreateBodySchema,
} from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import type { RunEventsService } from '../../run-events-service.js';
import { SnapshotError, type SnapshotService } from '../../snapshot-service.js';

export interface RunEventsRoutesOptions {
  events: RunEventsService;
  snapshots: SnapshotService;
  auth: AuthLite;
  allowedOrigins?: readonly string[];
}

function sendBadRequest(reply: FastifyReply, err: unknown): void {
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'WA-E001', 'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined, WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return;
  }
  throw err;
}

function sendSnapshotError(reply: FastifyReply, err: unknown): void {
  if (err instanceof SnapshotError) {
    void reply.status(err.status).send({ error: err.diagnostic });
    return;
  }
  throw err;
}

export function registerRunEventsRoutes(
  fastify: FastifyInstance,
  opts: RunEventsRoutesOptions,
): void {
  const { auth } = opts;
  const checkOrigin = (req: FastifyRequest, reply: FastifyReply): boolean => {
    const origin = req.headers.origin;
    if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
      void reply.status(403).send({
        error: diag(
          'WA-E001', 'error', `Origin '${origin}' không được phép cho thao tác events/snapshots`,
          undefined, WA_CATALOG.get('WA-E001')?.hint,
        ),
      });
      return false;
    }
    return true;
  };

  fastify.get('/api/v1/run/events', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const q = runEventsQuerySchema.parse(req.query);
      const result = opts.events.query(q);
      if (q.format === 'csv') {
        return reply
          .header('content-type', 'text/csv; charset=utf-8')
          .header('content-disposition', 'attachment; filename="vcs-run-events.csv"')
          .send(runEventsToCsv(result.items));
      }
      if (q.format === 'json-export') {
        return reply
          .header('content-type', 'application/json; charset=utf-8')
          .header('content-disposition', 'attachment; filename="vcs-run-events.json"')
          .send(runEventsToJson(result.items));
      }
      return result;
    } catch (err) {
      sendBadRequest(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/run/snapshots', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return await opts.snapshots.list();
    } catch (err) {
      sendSnapshotError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/snapshots', async (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      const body = snapshotCreateBodySchema.parse(req.body);
      const entry = await opts.snapshots.create(body, ctx);
      return { ok: true, entry, ...(await opts.snapshots.list()) };
    } catch (err) {
      if (err instanceof SnapshotError) {
        sendSnapshotError(reply, err);
        return undefined;
      }
      sendBadRequest(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/snapshots/:id/restore', async (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      z.strictObject({}).parse(req.body ?? {});
      const result = await opts.snapshots.restore(id, ctx);
      return { ok: true, ...result, ...(await opts.snapshots.list()) };
    } catch (err) {
      if (err instanceof SnapshotError) {
        sendSnapshotError(reply, err);
        return undefined;
      }
      sendBadRequest(reply, err);
      return undefined;
    }
  });

  fastify.delete('/api/v1/run/snapshots/:id', async (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const entry = await opts.snapshots.remove(id, ctx);
      return { ok: true, entry, artifactRetained: true, ...(await opts.snapshots.list()) };
    } catch (err) {
      if (err instanceof SnapshotError) {
        sendSnapshotError(reply, err);
        return undefined;
      }
      sendBadRequest(reply, err);
      return undefined;
    }
  });
}
