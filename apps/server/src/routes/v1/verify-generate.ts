// REST /api/v1/verify/generate|coverage|config — @vcs/server
// (M6 §9.2/§9.5, P6.3.3): xem/preview/coverage viewData
// (engineer/witness/instructor; trainee 403), apply/config
// editDefinitions (chỉ engineer) + origin + audit
// verify.generate.applied/verify.config.saved. Logic dùng chung
// CLI qua VerifyService.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  VF_CATALOG,
  diag,
  generateApplyBodySchema,
  generateOptionsSchema,
  verifyConfigSaveBodySchema,
} from '@vcs/schemas';
import { coverageToCsv } from '@vcs/testing';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import {
  VerifyServiceError,
  coverageToXlsx,
  type VerifyService,
} from '../../verify-service.js';

export interface VerifyGenerateRoutesOptions {
  verify: VerifyService;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  onChanged?: (path: string, etag: string | null) => void;
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof VerifyServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'VF-E010',
        'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        VF_CATALOG.get('VF-E010')?.hint,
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
        'VF-E010',
        'error',
        `Origin '${origin}' không được phép cho thao tác sinh test`,
        undefined,
        VF_CATALOG.get('VF-E010')?.hint,
      ),
    });
    return true;
  }
  return false;
}

export function registerVerifyGenerateRoutes(
  fastify: FastifyInstance,
  opts: VerifyGenerateRoutesOptions,
): void {
  const { verify, auth } = opts;

  fastify.get('/api/v1/verify/generate/options', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return verify.options();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/generate/preview', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const options = generateOptionsSchema.parse(req.body ?? {});
      return verify.preview(options);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/generate/apply', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const body = generateApplyBodySchema.parse(req.body);
      const result = verify.apply(body.options, body.token, body.overwrite, body.delete);
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'verify.generate.applied',
        entity: 'verify:generate',
        detail: {
          written: result.written,
          deleted: result.deleted,
          skipped: result.skipped,
          manifestEtag: result.manifestEtag,
        },
      });
      opts.onChanged?.(result.manifestPath ?? '', result.manifestEtag);
      return result;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/coverage', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return verify.coverage();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get(
    '/api/v1/verify/coverage/export',
    async (req: FastifyRequest<{ Querystring: { format?: string } }>, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return;
      try {
        const format = req.query.format ?? 'csv';
        const report = verify.coverage();
        if (format === 'csv') {
          return await reply
            .header('Content-Type', 'text/csv; charset=utf-8')
            .header('Content-Disposition', 'attachment; filename="coverage.csv"')
            .send(coverageToCsv(report.kinds));
        }
        if (format === 'xlsx') {
          return await reply
            .header(
              'Content-Type',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            )
            .header('Content-Disposition', 'attachment; filename="coverage.xlsx"')
            .send(await coverageToXlsx(report));
        }
        return await reply.status(400).send({
          error: diag('VF-E010', 'error', `format xuất '${format}' không hỗ trợ — dùng csv|xlsx`, undefined, VF_CATALOG.get('VF-E010')?.hint),
        });
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    },
  );

  fastify.get('/api/v1/verify/config', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return verify.getConfig();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.put('/api/v1/verify/config', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const body = verifyConfigSaveBodySchema.parse(req.body);
      const result = verify.saveConfig(body.config, body.etag);
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'verify.config.saved',
        entity: 'verify:config',
        detail: { etag: result.etag },
      });
      opts.onChanged?.('verify/verify.yaml', result.etag);
      return result;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
