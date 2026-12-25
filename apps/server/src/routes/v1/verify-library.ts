// REST /api/v1/verify/library — @vcs/server (M6 §9.1, P6.3.1):
// xem/preview viewData (engineer/witness/instructor; trainee 403 —
// preview chỉ expand, không chạy sim nên không cần controlSim), sao chép
// vào scenarios/*.yaml editDefinitions (chỉ engineer) + origin + audit
// verify.scenario.copied. Logic dùng chung CLI qua ScenarioProjectLibrary.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  diag,
  scenarioCopyBodySchema,
  scenarioPreviewBodySchema,
  VF_CATALOG,
} from '@vcs/schemas';
import { ScenarioLibraryError, type ScenarioProjectLibrary } from '@vcs/testing';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';

export interface VerifyLibraryRoutesOptions {
  library: ScenarioProjectLibrary;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  onChanged?: (path: string, etag: string) => void;
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof ScenarioLibraryError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'VF-E001',
        'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        VF_CATALOG.get('VF-E001')?.hint,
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
        'VF-E001',
        'error',
        `Origin '${origin}' không được phép cho thao tác thư viện kịch bản`,
        undefined,
        VF_CATALOG.get('VF-E001')?.hint,
      ),
    });
    return true;
  }
  return false;
}

export function registerVerifyLibraryRoutes(
  fastify: FastifyInstance,
  opts: VerifyLibraryRoutesOptions,
): void {
  const { library, auth } = opts;

  fastify.get('/api/v1/verify/library', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return library.library();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/library/preview', (req: FastifyRequest, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const body = scenarioPreviewBodySchema.parse(req.body);
      return library.preview(body);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/library/copy', (req: FastifyRequest, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const body = scenarioCopyBodySchema.parse(req.body);
      const result = library.copy(body);
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'verify.scenario.copied',
        entity: `scenario:${result.id}`,
        detail: {
          path: result.path,
          etag: result.etag,
          derivedFrom: result.derivedFrom,
        },
      });
      opts.onChanged?.(result.path, result.etag);
      return result;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
