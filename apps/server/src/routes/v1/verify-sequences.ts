// REST /api/v1/verify/sequences — @vcs/server (M6 §9.4, P6.3.2):
// xem/preview viewData (engineer/witness/instructor; trainee 403),
// lưu/xóa editDefinitions (chỉ engineer) + origin + audit
// verify.sequence.saved/deleted. Logic dùng chung CLI qua SequenceService.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { SEQ_CATALOG, diag, sequencePreviewBodySchema, sequenceSaveBodySchema } from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { SequenceServiceError, type SequenceService } from '../../sequence-service.js';

export interface VerifySequencesRoutesOptions {
  sequences: SequenceService;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  onChanged?: (path: string, etag: string | null) => void;
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof SequenceServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'SEQ-E001',
        'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        SEQ_CATALOG.get('SEQ-E001')?.hint,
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
        'SEQ-E001',
        'error',
        `Origin '${origin}' không được phép cho thao tác sequence`,
        undefined,
        SEQ_CATALOG.get('SEQ-E001')?.hint,
      ),
    });
    return true;
  }
  return false;
}

interface IdParams {
  id: string;
}

export function registerVerifySequencesRoutes(
  fastify: FastifyInstance,
  opts: VerifySequencesRoutesOptions,
): void {
  const { sequences, auth } = opts;

  fastify.get('/api/v1/verify/sequences', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return sequences.list();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get(
    '/api/v1/verify/sequences/:id',
    (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return;
      try {
        return sequences.get(req.params.id);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.put(
    '/api/v1/verify/sequences/:id',
    (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      const ctx = requireAction(auth, 'editDefinitions', req, reply);
      if (ctx === undefined) return;
      if (originBlocked(req, reply, opts.allowedOrigins)) return;
      try {
        const body = sequenceSaveBodySchema.parse(req.body);
        const result = sequences.save(req.params.id, body.sequence, body.etag);
        opts.audit?.({
          actor: ctx.actor,
          role: ctx.role,
          action: 'verify.sequence.saved',
          entity: `sequence:${result.id}`,
          detail: { path: result.path, etag: result.etag, hash: result.hash },
        });
        opts.onChanged?.(result.path, result.etag);
        return result;
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.delete(
    '/api/v1/verify/sequences/:id',
    (req: FastifyRequest<{ Params: IdParams; Querystring: { etag?: string } }>, reply) => {
      const ctx = requireAction(auth, 'editDefinitions', req, reply);
      if (ctx === undefined) return;
      if (originBlocked(req, reply, opts.allowedOrigins)) return;
      try {
        const result = sequences.delete(req.params.id, req.query.etag ?? null);
        opts.audit?.({
          actor: ctx.actor,
          role: ctx.role,
          action: 'verify.sequence.deleted',
          entity: `sequence:${result.id}`,
          detail: { path: result.path },
        });
        opts.onChanged?.(result.path, null);
        return result;
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.post(
    '/api/v1/verify/sequences/:id/preview',
    (req: FastifyRequest<{ Params: IdParams }>, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return;
      try {
        const body = sequencePreviewBodySchema.parse(req.body ?? {});
        return sequences.preview(req.params.id, body.case);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );
}
