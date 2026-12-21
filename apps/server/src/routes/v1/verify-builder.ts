// REST /api/v1/verify/builder/* — @vcs/server (M6 §9.3, P6.3.4):
// xem/validate viewData (engineer/witness/instructor; trainee 403),
// lưu/xóa/tham số hóa editDefinitions (chỉ engineer) + origin + audit
// verify.builder.saved/deleted/parameterized. Chạy draft ở
// verify-builder-draft (commit sau). Logic dùng chung CLI qua
// BuilderService.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  VF_CATALOG,
  builderParameterizeBodySchema,
  builderSaveBodySchema,
  builderValidateBodySchema,
  diag,
} from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { BuilderServiceError, type BuilderService } from '../../builder-service.js';
import { isOriginAllowed } from '../../config.js';

export interface VerifyBuilderRoutesOptions {
  builder: BuilderService;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  onChanged?: (path: string, etag: string | null) => void;
}

export function sendBuilderError(reply: FastifyReply, err: unknown): void {
  if (err instanceof BuilderServiceError) {
    void reply.status(err.status).send({
      error: err.diagnostic,
      diagnostics: err.diagnostics,
      ...(err.detail !== undefined ? { detail: err.detail } : {}),
    });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'VF-E012',
        'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        VF_CATALOG.get('VF-E012')?.hint,
      ),
    });
    return;
  }
  throw err;
}

export function builderOriginBlocked(
  req: FastifyRequest,
  reply: FastifyReply,
  allowedOrigins: readonly string[] | undefined,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag(
        'VF-E012',
        'error',
        `Origin '${origin}' không được phép cho thao tác builder`,
        undefined,
        VF_CATALOG.get('VF-E012')?.hint,
      ),
    });
    return true;
  }
  return false;
}

export function registerVerifyBuilderRoutes(
  fastify: FastifyInstance,
  opts: VerifyBuilderRoutesOptions,
): void {
  const { builder, auth } = opts;

  fastify.get('/api/v1/verify/builder/tests', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return builder.listTests();
    } catch (err) {
      sendBuilderError(reply, err);
      return undefined;
    }
  });

  fastify.get(
    '/api/v1/verify/builder/test',
    (req: FastifyRequest<{ Querystring: { path?: string; id?: string } }>, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return;
      try {
        const { path, id } = req.query;
        if (path === undefined || id === undefined) {
          void reply.status(400).send({
            error: diag('VF-E012', 'error', 'cần query path và id để mở test trong builder', undefined, VF_CATALOG.get('VF-E012')?.hint),
          });
          return undefined;
        }
        return builder.getTest(path, id);
      } catch (err) {
        sendBuilderError(reply, err);
        return undefined;
      }
    },
  );

  fastify.put('/api/v1/verify/builder/test', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (builderOriginBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const body = builderSaveBodySchema.parse(req.body);
      const result = builder.save(body);
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'verify.builder.saved',
        entity: `builder:${result.path}#${result.id}`,
        detail: { path: result.path, id: result.id, etag: result.etag },
      });
      opts.onChanged?.(result.path, result.etag);
      return result;
    } catch (err) {
      sendBuilderError(reply, err);
      return undefined;
    }
  });

  fastify.delete(
    '/api/v1/verify/builder/test',
    (
      req: FastifyRequest<{ Querystring: { path?: string; id?: string; etag?: string } }>,
      reply,
    ) => {
      const ctx = requireAction(auth, 'editDefinitions', req, reply);
      if (ctx === undefined) return;
      if (builderOriginBlocked(req, reply, opts.allowedOrigins)) return;
      try {
        const { path, id, etag } = req.query;
        if (path === undefined || id === undefined || etag === undefined) {
          void reply.status(400).send({
            error: diag('VF-E012', 'error', 'cần query path, id và etag để xóa test builder', undefined, VF_CATALOG.get('VF-E012')?.hint),
          });
          return undefined;
        }
        const result = builder.deleteTest(path, id, etag);
        opts.audit?.({
          actor: ctx.actor,
          role: ctx.role,
          action: 'verify.builder.deleted',
          entity: `builder:${result.path}#${result.id}`,
          detail: result,
        });
        opts.onChanged?.(result.path, null);
        return result;
      } catch (err) {
        sendBuilderError(reply, err);
        return undefined;
      }
    },
  );

  fastify.post('/api/v1/verify/builder/validate', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const body = builderValidateBodySchema.parse(req.body ?? {});
      return builder.validate(body);
    } catch (err) {
      sendBuilderError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/builder/parameterize/preview', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const body = builderParameterizeBodySchema.parse(req.body);
      return builder.parameterizePreview(body);
    } catch (err) {
      sendBuilderError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/builder/parameterize/apply', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (builderOriginBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const body = builderParameterizeBodySchema.parse(req.body);
      const result = builder.parameterizeApply(body);
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'verify.builder.parameterized',
        entity: `builder:${result.path}`,
        detail: {
          templateId: result.templateId,
          path: result.path,
          version: result.version,
          sourceHash: result.sourceHash,
          sourceFile: body.sourceFile,
        },
      });
      opts.onChanged?.(result.path, result.etag);
      return result;
    } catch (err) {
      sendBuilderError(reply, err);
      return undefined;
    }
  });
}
