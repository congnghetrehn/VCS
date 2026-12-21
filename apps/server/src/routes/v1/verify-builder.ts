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
  builderRunDraftBodySchema,
  builderSaveBodySchema,
  builderValidateBodySchema,
  diag,
} from '@vcs/schemas';
import {
  AuthError,
  authenticateRequest,
  requireAction,
  sendAuthError,
  type AuditSink,
  type AuthContext,
  type AuthLite,
} from '../../auth.js';
import { runBuilderDraft } from '../../builder-draft.js';
import { BuilderServiceError, type BuilderService } from '../../builder-service.js';
import { isOriginAllowed } from '../../config.js';
import type { JobService } from '../../jobs.js';

export interface VerifyBuilderRoutesOptions {
  builder: BuilderService;
  auth: AuthLite;
  /** Job lane sim cho chạy draft cô lập (Q2); vắng = draft bị từ chối rõ. */
  jobs?: JobService;
  projectDir?: string;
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

  // Chạy draft: engineer (runTests) + instructor (controlSim, tiền lệ
  // P6.2.5 OQ-536); witness/trainee 403. Draft không bằng chứng (Q2).
  const requireDraftRole = (
    req: FastifyRequest,
    reply: FastifyReply,
  ): AuthContext | undefined => {
    try {
      const ctx = authenticateRequest(auth, req);
      auth.requireRole(ctx, ctx.role === 'instructor' ? 'controlSim' : 'runTests');
      return ctx;
    } catch (err) {
      if (err instanceof AuthError) {
        sendAuthError(reply, err);
        return undefined;
      }
      throw err;
    }
  };

  fastify.post('/api/v1/verify/builder/run-draft', (req, reply) => {
    const ctx = requireDraftRole(req, reply);
    if (ctx === undefined) return;
    if (builderOriginBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const body = builderRunDraftBodySchema.parse(req.body);
      if (opts.jobs === undefined || opts.projectDir === undefined) {
        void reply.status(503).send({
          error: diag('VF-E012', 'error', 'chạy draft chưa khả dụng: server chưa nối JobService', undefined, VF_CATALOG.get('VF-E012')?.hint),
        });
        return undefined;
      }
      const projectDir = opts.projectDir;
      const summary = opts.jobs.submit({
        kind: 'builder-draft',
        lane: 'sim',
        params: { file: body.document.file, timeoutMs: body.timeoutMs },
        actor: ctx.actor,
        role: ctx.role,
        handler: async (jobCtx) => {
          const result = await runBuilderDraft({
            projectDir,
            document: body.document,
            timeoutMs: body.timeoutMs,
            ...(body.seed !== undefined ? { seed: body.seed } : {}),
            signal: jobCtx.signal,
            onProgress: (pct, message) => {
              jobCtx.progress(pct, message);
              jobCtx.log(message);
            },
          });
          return {
            result,
            resultArtifact: {
              data: `${JSON.stringify(result, null, 2)}\n`,
              kind: 'builder-draft-result',
              mime: 'application/json',
            },
          };
        },
      });
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'verify.builder.draft-run',
        entity: `builder:${body.document.file}`,
        detail: { jobId: summary.id, draft: true, evidence: false },
      });
      return { jobId: summary.id, draft: true, evidence: false };
    } catch (err) {
      sendBuilderError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/builder/run-draft/:jobId/cancel', (req, reply) => {
    const ctx = requireDraftRole(req, reply);
    if (ctx === undefined) return;
    if (builderOriginBlocked(req, reply, opts.allowedOrigins)) return;
    const { jobId } = req.params as { jobId: string };
    if (opts.jobs === undefined) {
      void reply.status(503).send({
        error: diag('VF-E012', 'error', 'chạy draft chưa khả dụng: server chưa nối JobService', undefined, VF_CATALOG.get('VF-E012')?.hint),
      });
      return undefined;
    }
    const job = opts.jobs.get(jobId);
    if (job === undefined || job.kind !== 'builder-draft') {
      void reply.status(404).send({
        error: diag('VF-E012', 'error', `job draft '${jobId}' không tồn tại`, undefined, VF_CATALOG.get('VF-E012')?.hint),
      });
      return undefined;
    }
    return opts.jobs.cancel(jobId, ctx);
  });
}
