// REST /api/v1/verify/mutation — @vcs/server (M6 §9.12 V11,
// P6.3.12 Q1/Q2=A): xem viewData (engineer/witness/instructor;
// trainee 403), chạy/hủy/phân loại runTests (chỉ engineer, service
// ép thêm MUT-E007) + origin. Logic dùng chung CLI qua
// MutationService. Gói ZIP ở routes reports (P6.3.12 commit 7).

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  MUT_CATALOG,
  diag,
  mutationClassifyBodySchema,
  mutationRunBodySchema,
} from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import {
  MutationServiceError,
  type MutationService,
} from '../../mutation-service.js';

export interface VerifyMutationRoutesOptions {
  mutation: MutationService;
  auth: AuthLite;
  allowedOrigins?: readonly string[];
  onChanged?: () => void;
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof MutationServiceError) {
    void reply
      .status(err.status)
      .send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'MUT-E001',
        'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        MUT_CATALOG.get('MUT-E001')?.hint,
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
        'MUT-E007',
        'error',
        `Origin '${origin}' không được phép cho thao tác mutation`,
        undefined,
        MUT_CATALOG.get('MUT-E007')?.hint,
      ),
    });
    return true;
  }
  return false;
}

interface IdParams {
  id: string;
}

export function registerVerifyMutationRoutes(
  fastify: FastifyInstance,
  opts: VerifyMutationRoutesOptions,
): void {
  const { mutation, auth } = opts;

  fastify.get('/api/v1/verify/mutation/mutants', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
    try {
      return await mutation.listMutants();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/mutation/run', (req, reply) => {
    const ctx = requireAction(auth, 'runTests', req, reply);
    if (ctx === undefined) return undefined;
    if (originBlocked(req, reply, opts.allowedOrigins)) return undefined;
    try {
      const body = mutationRunBodySchema.parse(req.body ?? {});
      const job = mutation.submitRun(ctx, body);
      opts.onChanged?.();
      return job;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post(
    '/api/v1/verify/mutation/runs/:id/cancel',
    (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      const ctx = requireAction(auth, 'runTests', req, reply);
      if (ctx === undefined) return undefined;
      if (originBlocked(req, reply, opts.allowedOrigins)) return undefined;
      try {
        return mutation.cancelRun(ctx, req.params.id);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.get('/api/v1/verify/mutation/runs', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
    try {
      const query = req.query as { limit?: string };
      const limit =
        query.limit !== undefined ? Number.parseInt(query.limit, 10) : 50;
      return mutation.listRuns(
        Number.isFinite(limit) && limit > 0 ? Math.min(limit, 200) : 50,
      );
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get(
    '/api/v1/verify/mutation/runs/:id',
    (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
      try {
        return mutation.getRun(req.params.id);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.post(
    '/api/v1/verify/mutation/runs/:id/classify',
    (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      const ctx = requireAction(auth, 'runTests', req, reply);
      if (ctx === undefined) return undefined;
      if (originBlocked(req, reply, opts.allowedOrigins)) return undefined;
      try {
        const body = mutationClassifyBodySchema.parse(req.body ?? {});
        const detail = mutation.classify(ctx, req.params.id, body);
        opts.onChanged?.();
        return detail;
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.get('/api/v1/verify/mutation/trend', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
    try {
      const query = req.query as { limit?: string };
      const limit =
        query.limit !== undefined ? Number.parseInt(query.limit, 10) : 100;
      return mutation.trend(
        Number.isFinite(limit) && limit > 0 ? Math.min(limit, 500) : 100,
      );
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
