// REST /api/v1/reports/* + gói FAT — @vcs/server (M6 §9.11,
// P6.3.9 Q1–Q3=A): engineer sinh/đóng gói/verify, witness
// xem/tải/verify, instructor xem/tải, trainee 403 (server ép quyền,
// ReportService kiểm lại). Upload verify trần body 70MB base64.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  RPT_CATALOG,
  diag,
  fatPackageBuildBodySchema,
  packageVerifyBodySchema,
  reportBuildBodySchema,
  type Action,
} from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import {
  ReportServiceError,
  type ReportActor,
  type ReportService,
} from '../../report-service.js';

export interface ReportRoutesOptions {
  reports: ReportService;
  auth: AuthLite;
  allowedOrigins?: readonly string[];
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof ReportServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'RPT-E002',
        'error',
        `tham số báo cáo không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        RPT_CATALOG.get('RPT-E002')?.hint,
      ),
    });
    return;
  }
  throw err;
}

export function registerReportRoutes(fastify: FastifyInstance, opts: ReportRoutesOptions): void {
  const { reports, auth } = opts;

  const guard = (
    action: Action,
    req: FastifyRequest,
    reply: FastifyReply,
    write = false,
  ): ReportActor | undefined => {
    const ctx = requireAction(auth, action, req, reply);
    if (ctx === undefined) return undefined;
    if (write) {
      const origin = req.headers.origin;
      if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
        void reply.status(403).send({
          error: diag(
            'RPT-E005',
            'error',
            `Origin '${origin}' không được phép cho thao tác báo cáo/gói FAT`,
            undefined,
            RPT_CATALOG.get('RPT-E005')?.hint,
          ),
        });
        return undefined;
      }
    }
    return { actor: ctx.actor, role: ctx.role };
  };

  const handle = async (
    reply: FastifyReply,
    fn: () => unknown,
    status = 200,
  ): Promise<unknown> => {
    try {
      const result = await fn();
      if (status !== 200) void reply.status(status);
      return result;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  };

  const sendDownload = async (
    reply: FastifyReply,
    artifactId: string,
    actor: ReportActor,
  ): Promise<unknown> => {
    try {
      const download = await reports.download(artifactId, actor);
      void reply
        .header('content-type', download.mime)
        .header(
          'content-disposition',
          `attachment; filename="${download.filename.replace(/["\\]/g, '_')}"`,
        )
        .header('content-length', String(download.bytes.length));
      return await reply.send(download.bytes);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  };

  fastify.get('/api/v1/reports/templates', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    return handle(reply, () => reports.templates());
  });

  fastify.post('/api/v1/reports/build', (req, reply) => {
    // Preview là xem (viewData); sinh thật ghi artifact (editDefinitions).
    let preview = false;
    try {
      preview = reportBuildBodySchema.parse(req.body ?? {}).preview === true;
    } catch {
      // Body hỏng: guard engineer rồi handle báo 400 tường minh.
    }
    const actor = guard(preview ? 'viewData' : 'editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    return handle(
      reply,
      async () => {
        const body = reportBuildBodySchema.parse(req.body ?? {});
        const built = await reports.build(body, actor);
        return {
          kind: built.kind, format: built.format, filename: built.filename,
          mime: built.mime, size: built.size, sha256: built.sha256,
          contentHash: built.contentHash, draft: built.draft,
          ...(built.artifactId !== undefined ? { artifactId: built.artifactId } : {}),
          ...(built.html !== undefined ? { html: built.html } : {}),
          diagnostics: built.diagnostics,
        };
      },
      preview ? 200 : 201,
    );
  });

  fastify.get('/api/v1/reports/history', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    return handle(reply, () => ({ items: reports.history() }));
  });

  fastify.get('/api/v1/reports/download/:artifactId', (req, reply) => {
    const actor = guard('viewData', req, reply);
    if (actor === undefined) return undefined;
    const { artifactId } = req.params as { artifactId: string };
    return sendDownload(reply, artifactId, actor);
  });

  fastify.post('/api/v1/fat/sessions/:id/package', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(
      reply,
      async () => {
        const body = fatPackageBuildBodySchema.parse(req.body ?? {});
        const pkg = await reports.buildPackage(id, body, actor);
        return {
          sessionId: pkg.sessionId, state: pkg.state, artifactId: pkg.artifactId,
          filename: pkg.filename, mime: pkg.mime, size: pkg.size,
          sha256: pkg.sha256, draft: pkg.draft, fileCount: pkg.fileCount,
          ...(pkg.contentHash !== undefined ? { contentHash: pkg.contentHash } : {}),
          diagnostics: pkg.diagnostics,
        };
      },
      201,
    );
  });

  fastify.post('/api/v1/verify/equivalence/runs/:id/package', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(
      reply,
      async () => {
        const body = fatPackageBuildBodySchema.parse(req.body ?? {});
        const pkg = await reports.buildEquivalencePackage(id, body, actor);
        return {
          runId: pkg.runId, definitionId: pkg.definitionId, state: pkg.state,
          artifactId: pkg.artifactId, filename: pkg.filename, mime: pkg.mime,
          size: pkg.size, sha256: pkg.sha256, draft: pkg.draft,
          fileCount: pkg.fileCount,
          ...(pkg.contentHash !== undefined ? { contentHash: pkg.contentHash } : {}),
          diagnostics: pkg.diagnostics,
        };
      },
      201,
    );
  });

  fastify.post('/api/v1/verify/mutation/runs/:id/package', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(
      reply,
      async () => {
        const body = fatPackageBuildBodySchema.parse(req.body ?? {});
        const pkg = await reports.buildMutationPackage(id, body, actor);
        return {
          runId: pkg.runId, state: pkg.state,
          artifactId: pkg.artifactId, filename: pkg.filename, mime: pkg.mime,
          size: pkg.size, sha256: pkg.sha256, draft: pkg.draft,
          fileCount: pkg.fileCount,
          ...(pkg.contentHash !== undefined ? { contentHash: pkg.contentHash } : {}),
          diagnostics: pkg.diagnostics,
        };
      },
      201,
    );
  });

  fastify.get('/api/v1/fat/packages/:artifactId/download', (req, reply) => {
    const actor = guard('viewData', req, reply);
    if (actor === undefined) return undefined;
    const { artifactId } = req.params as { artifactId: string };
    return sendDownload(reply, artifactId, actor);
  });

  fastify.post('/api/v1/packages/verify', { bodyLimit: 70 * 1024 * 1024 }, (req, reply) => {
      // signFat = engineer + witness; instructor/trainee 403.
      const actor = guard('signFat', req, reply, true);
      if (actor === undefined) return undefined;
      return handle(reply, async () => {
        const body = packageVerifyBodySchema.parse(req.body ?? {});
        const bytes = Buffer.from(body.contentBase64, 'base64');
        return await reports.verifyPackage(bytes, body.filename, actor);
      });
  });
}
