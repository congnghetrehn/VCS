// REST /api/v1/data/design-review — @vcs/server (M6 §7.5, P6.1.5):
// xem/xuất viewData (engineer/witness/instructor; trainee 403 —
// OQ-487), chấp nhận/thu hồi rủi ro editDefinitions (chỉ engineer) +
// origin + audit append-only design-review.accepted/revoked. Xuất
// CSV/XLSX/JSON tất định + audit design-review.exported (Q3).

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  designReviewAcceptBodySchema,
  designReviewRevokeBodySchema,
  diag,
  WA_CATALOG,
} from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import {
  DesignReviewServiceError,
  designReviewToCsv,
  designReviewToJson,
  designReviewToXlsx,
  type DesignReviewService,
} from '../../design-review-service.js';

export interface DesignReviewRoutesOptions {
  designReview: DesignReviewService;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  onChanged?: () => void;
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof DesignReviewServiceError) {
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

function checkOrigin(
  opts: DesignReviewRoutesOptions,
  req: FastifyRequest,
  reply: FastifyReply,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag('WA-E001', 'error', `Origin '${origin}' không được phép cho thao tác design review`,
        undefined, WA_CATALOG.get('WA-E001')?.hint),
    });
    return false;
  }
  return true;
}

export function registerDesignReviewRoutes(
  fastify: FastifyInstance,
  opts: DesignReviewRoutesOptions,
): void {
  const { designReview, auth } = opts;

  fastify.get('/api/v1/data/design-review', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return designReview.report();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/data/design-review/export', async (req, reply) => {
    const ctx = requireAction(auth, 'viewData', req, reply);
    if (ctx === undefined) return;
    try {
      const query = z
        .object({ format: z.enum(['csv', 'xlsx', 'json']).default('csv') })
        .parse(req.query);
      const report = designReview.report();
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'design-review.exported',
        entity: 'design-review:DR-001..012',
        detail: {
          format: query.format,
          total: report.summary.total,
          open: report.summary.open,
          accepted: report.summary.accepted,
          errors: report.summary.errors,
          warnings: report.summary.warnings,
        },
      });
      if (query.format === 'csv') {
        return await reply
          .header('content-type', 'text/csv; charset=utf-8')
          .header('content-disposition', 'attachment; filename="design-review.csv"')
          .send(designReviewToCsv(report));
      }
      if (query.format === 'json') {
        return await reply
          .header('content-type', 'application/json; charset=utf-8')
          .header('content-disposition', 'attachment; filename="design-review.json"')
          .send(designReviewToJson(report));
      }
      return await reply
        .header(
          'content-type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        .header('content-disposition', 'attachment; filename="design-review.xlsx"')
        .send(await designReviewToXlsx(report));
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/data/design-review/accept', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts, req, reply)) return;
    try {
      const body = designReviewAcceptBodySchema.parse(req.body);
      const result = designReview.accept(
        body.key,
        body.note,
        ctx.actor,
        new Date().toISOString(),
      );
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'design-review.accepted',
        entity: `design-review:${body.key}`,
        detail: {
          key: body.key,
          rule: result.finding.rule,
          subject: result.finding.subject,
          note: body.note,
          path: designReview.report().acceptancePath,
          oldHash: result.oldHash,
          newHash: result.newHash,
        },
      });
      opts.onChanged?.();
      return { ok: true, finding: result.finding, acceptance: result.acceptance, etag: result.etag };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/data/design-review/revoke', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts, req, reply)) return;
    try {
      const body = designReviewRevokeBodySchema.parse(req.body);
      const result = designReview.revoke(body.key);
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'design-review.revoked',
        entity: `design-review:${body.key}`,
        detail: {
          key: body.key,
          removed: result.removed,
          path: designReview.report().acceptancePath,
          oldHash: result.oldHash,
          newHash: result.newHash,
        },
      });
      opts.onChanged?.();
      return { ok: true, key: result.key, removed: result.removed, etag: result.etag };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
