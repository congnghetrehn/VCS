// REST /api/v1/run/layouts — @vcs/server (M6 §8.2, P6.2.3 Q2/Q3):
// xem viewData (engineer/witness/instructor; trainee 403), lưu
// editDefinitions (chỉ engineer — bố cục là file định nghĩa §3.4)
// + origin + etag 409 + audit run.layouts.saved.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { diag, runLayoutsSaveBodySchema, WA_CATALOG } from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import {
  RunLayoutsServiceError,
  type RunLayoutsService,
} from '../../run-layouts-service.js';

export interface RunLayoutsRoutesOptions {
  layouts: RunLayoutsService;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  onChanged?: () => void;
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof RunLayoutsServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'WA-E001',
        'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return;
  }
  throw err;
}

export function registerRunLayoutsRoutes(
  fastify: FastifyInstance,
  opts: RunLayoutsRoutesOptions,
): void {
  const { layouts, auth } = opts;

  fastify.get('/api/v1/run/layouts', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return layouts.get();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.put('/api/v1/run/layouts', (req: FastifyRequest, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    const origin = req.headers.origin;
    if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
      void reply.status(403).send({
        error: diag(
          'WA-E001',
          'error',
          `Origin '${origin}' không được phép cho thao tác run layouts`,
          undefined,
          WA_CATALOG.get('WA-E001')?.hint,
        ),
      });
      return;
    }
    try {
      const body = runLayoutsSaveBodySchema.parse(req.body);
      const result = layouts.save(body.layouts, body.etag);
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'run.layouts.saved',
        entity: `run-layouts:${layouts.layoutsPath}`,
        detail: {
          path: layouts.layoutsPath,
          layouts: result.layoutCount,
          activeLayoutId: result.layouts.activeLayoutId ?? null,
          oldHash: result.oldHash,
          newHash: result.newHash,
        },
      });
      opts.onChanged?.();
      return {
        ok: true,
        layouts: result.layouts,
        etag: result.etag,
        diagnostics: result.diagnostics,
      };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
