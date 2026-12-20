// REST /api/v1/run/recordings — @vcs/server (M6 §8.3, P6.2.1):
// list viewData; start/stop controlSim (engineer/instructor);
// delete editDefinitions (engineer). Replay ở commit P6.2.1/4,
// history ở commit P6.2.1/5 — cùng file route này.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  WA_CATALOG,
  diag,
  historyQuerySchema,
  recordingDeriveBodySchema,
  recordingEventsQuerySchema,
  recordingExportQuerySchema,
  recordingStartBodySchema,
  recordingSeekBodySchema,
  recordingStateQuerySchema,
  recordingToTestBodySchema,
  recordingToTestSaveBodySchema,
  recordingTraceQuerySchema,
} from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { RecordingServiceError, type RecordingService } from '../../recording-service.js';

export interface RecordingsRoutesOptions {
  recordings: RecordingService;
  history?: (q: {
    tag: string; from?: number | undefined; to?: number | undefined; maxPoints: number; method: 'lttb' | 'minmax';
  }) => unknown;
  auth: AuthLite;
  allowedOrigins?: readonly string[];
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof RecordingServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic });
    return;
  }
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

function checkOrigin(
  opts: RecordingsRoutesOptions,
  req: FastifyRequest,
  reply: FastifyReply,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag(
        'WA-E001', 'error', `Origin '${origin}' không được phép cho thao tác recording`,
        undefined, WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return false;
  }
  return true;
}

export function registerRecordingsRoutes(
  fastify: FastifyInstance,
  opts: RecordingsRoutesOptions,
): void {
  const { recordings, auth } = opts;

  fastify.get('/api/v1/run/recordings', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const query = z
        .object({
          limit: z.coerce.number().int().min(1).max(200).default(50),
          offset: z.coerce.number().int().min(0).default(0),
        })
        .parse(req.query);
      return recordings.list(query.limit, query.offset);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/run/history', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const query = historyQuerySchema.parse(req.query);
      if (opts.history === undefined) {
        void reply.status(409).send({
          error: diag('REC-E001', 'error', 'history không khả dụng trong phiên này'),
        });
        return undefined;
      }
      return opts.history(query);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/recordings/start', (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts, req, reply)) return;
    try {
      const body = recordingStartBodySchema.parse(req.body ?? {});
      return recordings.start(ctx, body.label);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/recordings/stop', async (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts, req, reply)) return;
    try {
      return await recordings.stop(ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/run/recordings/:id/replay-result', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      return { result: recordings.lastReplay(id) };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/recordings/:id/replay', (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts, req, reply)) return;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const job = recordings.submitReplay(ctx, id);
      void reply.status(202);
      return { job };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.delete('/api/v1/run/recordings/:id', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts, req, reply)) return;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      recordings.delete(ctx, id);
      return { ok: true, id };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  // --- P6.2.5 chi tiết/scrub/derive/export ------------------------------------
  // witness xem/xuất (viewData), engineer/instructor derive (controlSim),
  // trainee 403 (không viewData). Seek/to-test ở commit sau cùng file.

  fastify.get('/api/v1/run/recordings/:id', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      return await recordings.detail(id);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/run/recordings/:id/events', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const query = recordingEventsQuerySchema.parse(req.query);
      return await recordings.events(id, query);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/run/recordings/:id/trace', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const query = recordingTraceQuerySchema.parse(req.query);
      return await recordings.traceSeries(id, query.tags, query.maxPoints);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/run/recordings/:id/state', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const query = recordingStateQuerySchema.parse(req.query);
      return await recordings.stateAt(id, query.offset, query.tags);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/recordings/:id/derive-trace', (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined) return undefined;
    if (!checkOrigin(opts, req, reply)) return undefined;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const body = recordingDeriveBodySchema.parse(req.body ?? {});
      const job = recordings.submitDeriveTrace(ctx, id, body.confirmExternal);
      void reply.status(202);
      return { job };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/run/recordings/:id/export', async (req, reply) => {
    const ctx = requireAction(auth, 'viewData', req, reply);
    if (ctx === undefined) return undefined;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const query = recordingExportQuerySchema.parse(req.query);
      const out = await recordings.exportRecording(ctx, id, query.format, query.tags);
      return await reply
        .header('content-type', out.contentType)
        .header('content-disposition', `attachment; filename="${out.filename}"`)
        .send(out.body);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/recordings/:id/seek', (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined) return undefined;
    if (!checkOrigin(opts, req, reply)) return undefined;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const body = recordingSeekBodySchema.parse(req.body ?? {});
      const job = recordings.submitSeek(ctx, id, body.offset, body.confirmExternal);
      void reply.status(202);
      return { job };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/recordings/:id/to-test/preview', (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined) return undefined;
    if (!checkOrigin(opts, req, reply)) return undefined;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const body = recordingToTestBodySchema.parse(req.body ?? {});
      const job = recordings.submitPreviewToTest(ctx, id, body);
      void reply.status(202);
      return { job };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/recordings/:id/to-test', async (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return undefined;
    if (!checkOrigin(opts, req, reply)) return undefined;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const body = recordingToTestSaveBodySchema.parse(req.body ?? {});
      return await recordings.saveToTest(ctx, id, body);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
