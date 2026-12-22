// REST /api/v1/verify/equivalence — @vcs/server (M6 §9.7,
// P6.3.11 Q1=A): xem viewData (engineer/witness/instructor;
// trainee 403), chạy/chấp nhận runTests (chỉ engineer) + origin.
// Logic dùng chung CLI qua EquivalenceService.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  EQ_CATALOG,
  diag,
  equivalenceAcceptBodySchema,
  equivalenceRunBodySchema,
  equivalenceValidateBodySchema,
} from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import {
  EquivalenceServiceError,
  type EquivalenceService,
} from '../../equivalence-service.js';

export interface VerifyEquivalenceRoutesOptions {
  equivalence: EquivalenceService;
  auth: AuthLite;
  allowedOrigins?: readonly string[];
  onChanged?: () => void;
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof EquivalenceServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'EQ-E001',
        'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        EQ_CATALOG.get('EQ-E001')?.hint,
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
        'EQ-E010',
        'error',
        `Origin '${origin}' không được phép cho thao tác equivalence`,
        undefined,
        EQ_CATALOG.get('EQ-E010')?.hint,
      ),
    });
    return true;
  }
  return false;
}

interface IdParams {
  id: string;
}

export function registerVerifyEquivalenceRoutes(
  fastify: FastifyInstance,
  opts: VerifyEquivalenceRoutesOptions,
): void {
  const { equivalence, auth } = opts;

  fastify.get('/api/v1/verify/equivalence/definitions', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
    try {
      return await equivalence.listDefinitions();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get(
    '/api/v1/verify/equivalence/definitions/:id',
    async (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
      try {
        return await equivalence.getDefinition(req.params.id);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.post('/api/v1/verify/equivalence/definitions/validate', async (req, reply) => {
    const ctx = requireAction(auth, 'viewData', req, reply);
    if (ctx === undefined) return undefined;
    if (originBlocked(req, reply, opts.allowedOrigins)) return undefined;
    try {
      const body = equivalenceValidateBodySchema.parse(req.body ?? {});
      const result = await equivalence.validate(ctx, body);
      if (body.save === true && result.ok) opts.onChanged?.();
      return result;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/equivalence/run', (req, reply) => {
    const ctx = requireAction(auth, 'runTests', req, reply);
    if (ctx === undefined) return undefined;
    if (originBlocked(req, reply, opts.allowedOrigins)) return undefined;
    try {
      const body = equivalenceRunBodySchema.parse(req.body ?? {});
      return equivalence.submitRun(ctx, body.definitionId);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/equivalence/runs', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
    try {
      return await equivalence.listRuns();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get(
    '/api/v1/verify/equivalence/runs/:id',
    async (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
      try {
        return await equivalence.getRun(req.params.id);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.get(
    '/api/v1/verify/equivalence/runs/:id/tags/:tag/series',
    async (req: FastifyRequest<{ Params: { id: string; tag: string } }>, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
      try {
        return await equivalence.series(req.params.id, req.params.tag);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.post(
    '/api/v1/verify/equivalence/runs/:id/accept',
    async (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      const ctx = requireAction(auth, 'runTests', req, reply);
      if (ctx === undefined) return undefined;
      if (originBlocked(req, reply, opts.allowedOrigins)) return undefined;
      try {
        const body = equivalenceAcceptBodySchema.parse(req.body ?? {});
        return await equivalence.accept(ctx, req.params.id, body);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.get(
    '/api/v1/verify/equivalence/runs/:id/accepted',
    async (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return undefined;
      try {
        return await equivalence.accepted(req.params.id);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );
}
