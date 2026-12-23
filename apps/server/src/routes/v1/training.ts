// REST /api/v1/training/* — @vcs/server (M6 §10.5/§14, P6.4.6
// Q1–Q3=A). Quyền ép phía server từng route: xem viewTraining (mọi
// vai, trainee chỉ phiên mình ở service), ghi kịch bản/actions
// manageTraining (engineer/instructor), duyệt model
// approveTrainingModel (chỉ engineer), tạo/ghi sự kiện/kết thúc
// runTraining (trainee chỉ phiên mình), xóa deleteTraining (chỉ
// engineer + lý do). Route ghi kiểm origin như alarm/fat.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { TRN_CATALOG, WA_CATALOG, diag } from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import {
  TrainingServiceError,
  type TrainingEventInput,
  type TrainingService,
} from '../../training-service.js';

export interface TrainingRoutesOptions {
  training: TrainingService;
  auth: AuthLite;
  allowedOrigins?: readonly string[] | undefined;
  onChanged?: () => void;
}

const putFileBodySchema = z.object({
  expectedEtag: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  content: z.string().min(1).max(1_000_000),
});
const createSessionBodySchema = z.object({
  scenarioId: z.string().min(1).max(128),
  trainee: z.string().min(1).max(200).optional(),
  official: z.boolean().default(false),
});
const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
  scenarioId: z.string().min(1).optional(),
  state: z.enum(['running', 'finished', 'aborted']).optional(),
});
const detailQuerySchema = z.object({
  upToMs: z.coerce.number().int().min(0).optional(),
});
const deleteBodySchema = z.object({ reason: z.string().min(1).max(1000) });

const eventInputSchema: z.ZodType<TrainingEventInput> = z.union([
  z.strictObject({
    kind: z.literal('action'),
    name: z.string().min(1).max(256),
    simMs: z.number().int().min(0),
    eventId: z.string().min(1).max(200).optional(),
    actor: z.string().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal('alarm'),
    id: z.string().min(1).max(128),
    state: z.enum(['active', 'cleared', 'ack']),
    simMs: z.number().int().min(0),
    eventId: z.string().min(1).max(200).optional(),
    actor: z.string().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal('tag'),
    tag: z.string().min(1).max(256),
    value: z.union([z.boolean(), z.number(), z.string().max(1000)]),
    simMs: z.number().int().min(0),
    eventId: z.string().min(1).max(200).optional(),
    actor: z.string().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal('tagWrite'),
    tag: z.string().min(1).max(256),
    value: z.union([z.boolean(), z.number(), z.string().max(1000)]),
    simMs: z.number().int().min(0),
    eventId: z.string().min(1).max(200).optional(),
    actor: z.string().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal('ackAlarm'),
    alarmId: z.string().min(1).max(128),
    simMs: z.number().int().min(0),
    eventId: z.string().min(1).max(200).optional(),
    actor: z.string().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal('faceplate'),
    equipment: z.string().min(1).max(128),
    command: z.string().min(1).max(64),
    simMs: z.number().int().min(0),
    eventId: z.string().min(1).max(200).optional(),
    actor: z.string().min(1).max(200).optional(),
  }),
]);
const eventsBodySchema = z.object({
  events: z.array(eventInputSchema).min(1).max(1000),
});

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof TrainingServiceError) {
    void reply.status(err.status).send({ error: err.diagnostics[0], diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'TRN-E004',
        'error',
        `tham số training không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        TRN_CATALOG.get('TRN-E004')?.hint,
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
        `Origin '${origin}' không được phép cho thao tác training`,
        undefined,
        WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return false;
  }
  return true;
}

export function registerTrainingRoutes(fastify: FastifyInstance, opts: TrainingRoutesOptions): void {
  fastify.get('/api/v1/training', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewTraining', req, reply);
    if (ctx === undefined) return;
    return opts.training.snapshot();
  });

  fastify.put('/api/v1/training/scenarios/:id', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'manageTraining', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      const body = putFileBodySchema.parse(req.body);
      const r = await opts.training.putScenario(decodeURIComponent(id), body.content, body.expectedEtag, ctx);
      opts.onChanged?.();
      return { ok: true, ...r };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.put('/api/v1/training/actions', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'manageTraining', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = putFileBodySchema.parse(req.body);
      const r = await opts.training.putActions(body.content, body.expectedEtag, ctx);
      opts.onChanged?.();
      return { ok: true, ...r };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.put('/api/v1/training/model', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'approveTrainingModel', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = putFileBodySchema.parse(req.body);
      const r = await opts.training.putModel(body.content, body.expectedEtag, ctx);
      opts.onChanged?.();
      return { ok: true, ...r };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/training/sessions', (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewTraining', req, reply);
    if (ctx === undefined) return;
    try {
      const q = listQuerySchema.parse(req.query);
      const page = opts.training.listSessions(q, ctx);
      return { ...page, truncated: page.total > page.offset + page.items.length };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/training/sessions', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'runTraining', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = createSessionBodySchema.parse(req.body);
      const session = await opts.training.createSession(body, ctx);
      void reply.status(201);
      return { session };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/training/sessions/:id', (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewTraining', req, reply);
    if (ctx === undefined) return;
    try {
      const { id } = req.params as { id: string };
      const q = detailQuerySchema.parse(req.query);
      return opts.training.sessionDetail(decodeURIComponent(id), ctx, q.upToMs);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/training/sessions/:id/events', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'runTraining', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      const body = eventsBodySchema.parse(req.body);
      return await opts.training.appendEvents(decodeURIComponent(id), body.events, ctx);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/training/sessions/:id/finish', (req, reply) => {
    const ctx = requireAction(opts.auth, 'runTraining', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      return opts.training.finishSession(decodeURIComponent(id), ctx);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/training/sessions/:id/abort', (req, reply) => {
    const ctx = requireAction(opts.auth, 'runTraining', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      return { session: opts.training.abortSession(decodeURIComponent(id), ctx) };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/training/sessions/:id/replay', (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewTraining', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      return opts.training.replaySession(decodeURIComponent(id), ctx);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/training/sessions/:id/delete', (req, reply) => {
    const ctx = requireAction(opts.auth, 'deleteTraining', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      const body = deleteBodySchema.parse(req.body);
      return opts.training.deleteSession(decodeURIComponent(id), body.reason, ctx);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });
}
