// REST /api/v1/baselines — @vcs/server (M6 §9.9, P6.3.6 Q1–Q3=A):
// xem baseline/compare/dirty viewData (engineer/witness/instructor;
// trainee 403), tạo+khóa chỉ engineer (editDefinitions) + origin +
// audit baseline.created trong BaselineService. Preview không ghi.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  VF_CATALOG,
  baselineCreateBodySchema,
  baselinePreviewBodySchema,
  diag,
} from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import type { BaselineService } from '../../baseline-service.js';
import { VerifyServiceError } from '../../verify-service.js';

export interface BaselinesRoutesOptions {
  baseline: BaselineService;
  auth: AuthLite;
  allowedOrigins?: readonly string[];
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof VerifyServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'VF-E019',
        'error',
        `tham số baseline không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        VF_CATALOG.get('VF-E019')?.hint,
      ),
    });
    return;
  }
  throw err;
}

function originBlocked(
  req: FastifyRequest,
  reply: FastifyReply,
  allowedOrigins: readonly string[] | undefined,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag(
        'VF-E019',
        'error',
        `Origin '${origin}' không được phép cho thao tác baseline`,
        undefined,
        VF_CATALOG.get('VF-E019')?.hint,
      ),
    });
    return true;
  }
  return false;
}

export function registerBaselinesRoutes(
  fastify: FastifyInstance,
  opts: BaselinesRoutesOptions,
): void {
  const { baseline, auth } = opts;

  fastify.get('/api/v1/baselines', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return { items: baseline.list(), dirty: baseline.dirty() };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/baselines/current', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return { current: baseline.current(), dirty: baseline.dirty() };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/baselines/dirty', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return baseline.dirty();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/baselines/compare', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const q = req.query as { a?: string; b?: string };
      if (q.a === undefined || q.b === undefined) {
        throw new VerifyServiceError(400, [
          diag('VF-E020', 'error', 'compare cần ?a=<id|nhãn>&b=<id|nhãn>', undefined, VF_CATALOG.get('VF-E020')?.hint),
        ]);
      }
      return await baseline.compare(q.a, q.b);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/baselines/:id', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const { id } = req.params as { id: string };
      const detail = baseline.detail(id);
      if (detail === undefined) {
        throw new VerifyServiceError(404, [
          diag('VF-E020', 'error', `baseline '${id}' không tìm thấy`, undefined, VF_CATALOG.get('VF-E020')?.hint),
        ]);
      }
      return detail;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/baselines/preview', (req, reply) => {
    const ctx = requireAction(auth, 'viewData', req, reply);
    if (ctx === undefined) return;
    try {
      const body = baselinePreviewBodySchema.parse(req.body ?? {});
      return baseline.preview(body, ctx.actor);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/baselines', async (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const body = baselineCreateBodySchema.parse(req.body ?? {});
      const created = await baseline.create(body, { actor: ctx.actor, role: ctx.role });
      void reply.status(201);
      return created;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
