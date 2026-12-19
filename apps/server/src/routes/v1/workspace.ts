// REST /api/v1/workspace — @vcs/server (M6 §6/§14, P6.0.3 Q1=A).
// Chỉ engineer tạo/mở/đóng/nạp lại/nhân bản/lưu trữ (manageWorkspace);
// witness/instructor xem danh sách (viewData), trainee không thấy.
// P6.0.5: pin/unpin/rename/dashboard + export/import zip + hard-delete
// có điều kiện (Q1/Q2=A). Lỗi luôn
// Diagnostic; thao tác ghi kiểm Origin + audit (server lifecycle).

import { createReadStream, createWriteStream, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ProjectInvalidError } from '@vcs/kernel';
import {
  WA_CATALOG,
  createProjectBodySchema,
  diag,
  deleteProjectBodySchema,
  duplicateProjectBodySchema,
  exportProjectBodySchema,
  projectIdSchema,
  renameProjectBodySchema,
} from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import type { RunningServer } from '../../server.js';
import { PACKAGE_LIMITS } from '../../project-package.js';
import { WorkspaceError } from '../../workspace.js';

export interface WorkspaceRoutesOptions {
  server: RunningServer;
  auth: AuthLite;
  allowedOrigins: readonly string[];
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof WorkspaceError) {
    void reply.status(err.status).send({ error: err.diagnostic });
    return;
  }
  if (err instanceof ProjectInvalidError) {
    const first = err.diagnostics.find((d) => d.severity === 'error') ?? err.diagnostics[0];
    void reply.status(422).send({
      error: first,
      diagnostics: err.diagnostics,
    });
    return;
  }
  throw err;
}

function checkOrigin(
  opts: WorkspaceRoutesOptions,
  req: FastifyRequest,
  reply: FastifyReply,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins)) {
    void reply.status(403).send({
      error: diag(
        'WA-E001',
        'error',
        `Origin '${origin}' không được phép cho thao tác workspace`,
        undefined,
        WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return false;
  }
  return true;
}

export function registerWorkspaceRoutes(
  fastify: FastifyInstance,
  opts: WorkspaceRoutesOptions,
): void {
  const { server, auth } = opts;

  fastify.get('/api/v1/workspace', (req, reply) => {
    const ctx = requireAction(auth, 'viewData', req, reply);
    if (ctx === undefined) return;
    return { ...server.workspaceInfo(), auth: ctx };
  });

  fastify.get('/api/v1/workspace/projects', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    const query = req.query as { includeArchived?: string };
    const includeArchived = query.includeArchived === '1' || query.includeArchived === 'true';
    return { items: server.listProjects({ includeArchived }) };
  });

  fastify.post('/api/v1/workspace/projects', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const parsed = createProjectBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: diag(
          'WA-E001',
          'error',
          `body tạo dự án không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
          undefined,
          WA_CATALOG.get('WA-E001')?.hint,
        ),
      });
    }
    try {
      const summary = server.createProject(parsed.data, ctx);
      return reply.status(201).send(summary);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/open', async (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    try {
      return await server.openProject(id, ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/close', async (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    if (server.currentProjectId !== id) {
      return reply.status(409).send({
        error: diag(
          'PJ-E005',
          'error',
          server.currentProjectId === null
            ? 'chưa mở dự án nào để đóng'
            : `dự án đang mở là '${server.currentProjectId}', không phải '${id}'`,
        ),
      });
    }
    try {
      const result = await server.closeProject(ctx);
      return {
        ok: true,
        projectId: result.projectId,
        closeDiagnostics: result.closeDiagnostics,
        note: 'session import dở (in-memory) đã bỏ theo dự án đóng',
      };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/reload', async (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    if (server.currentProjectId !== id) {
      return reply.status(409).send({
        error: diag(
          'PJ-E005',
          'error',
          server.currentProjectId === null
            ? 'chưa mở dự án nào để nạp lại'
            : `dự án đang mở là '${server.currentProjectId}', không phải '${id}' — dùng open để chuyển`,
        ),
      });
    }
    try {
      return await server.reloadProject(ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/duplicate', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    const parsed = duplicateProjectBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: diag(
          'WA-E001',
          'error',
          `body nhân bản không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
          undefined,
          WA_CATALOG.get('WA-E001')?.hint,
        ),
      });
    }
    try {
      const summary = server.duplicateProject(id, parsed.data.newId, ctx);
      return reply.status(201).send(summary);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/archive', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    try {
      return server.archiveProject(id, ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/unarchive', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    try {
      return server.unarchiveProject(id, ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/pin', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    try {
      return server.pinProject(id, ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/unpin', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    try {
      return server.unpinProject(id, ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/rename', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    const parsed = renameProjectBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: diag(
          'WA-E001',
          'error',
          `body đổi tên không hợp lệ: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
          undefined,
          WA_CATALOG.get('WA-E001')?.hint,
        ),
      });
    }
    try {
      return server.renameProject(id, parsed.data.name, ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/workspace/projects/:id/dashboard', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    const { id } = req.params as { id: string };
    try {
      return server.dashboardSummary(id);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/workspace/projects/:id/export', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    const parsed = exportProjectBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({
        error: diag('WA-E001', 'error', 'body xuất gói không hợp lệ (includeResults boolean)'),
      });
    }
    try {
      return reply.status(202).send(server.exportProject(id, parsed.data.includeResults, ctx));
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/workspace/jobs/:jobId', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    const { jobId } = req.params as { jobId: string };
    const job = server.packageJob(jobId);
    if (job === undefined) {
      return reply
        .status(404)
        .send({ error: diag('JOB-E001', 'error', `job xuất gói '${jobId}' không tồn tại`) });
    }
    return job;
  });

  fastify.post('/api/v1/workspace/jobs/:jobId/cancel', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { jobId } = req.params as { jobId: string };
    try {
      return server.cancelPackageJob(jobId, ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/workspace/jobs/:jobId/artifact', (req, reply) => {
    if (requireAction(auth, 'manageWorkspace', req, reply) === undefined) return;
    const { jobId } = req.params as { jobId: string };
    const artifact = server.packageArtifact(jobId);
    if (artifact === undefined) {
      return reply.status(404).send({
        error: diag(
          'JOB-E001',
          'error',
          `artifact của job '${jobId}' chưa sẵn sàng (job chưa done hoặc đã hết hạn)`,
        ),
      });
    }
    return reply
      .header('content-type', 'application/zip')
      .header('content-disposition', `attachment; filename="${artifact.filename}"`)
      .header('content-length', String(statSync(artifact.path).size))
      .send(createReadStream(artifact.path));
  });

  // Nhập gói: body zip thô (application/octet-stream) + ?id=<id mới>.
  // Stream xuống file tạm trong workspace (cùng ổ với đích) với trần
  // nén 512 MB, rồi lõi gói verify manifest/hash trước khi rename.
  fastify.addContentTypeParser(
    'application/octet-stream',
    (_req, payload, done) => {
      done(null, payload);
    },
  );
  fastify.post('/api/v1/workspace/import', { bodyLimit: PACKAGE_LIMITS.maxCompressedBytes + 1024 * 1024 },
    async (req, reply) => {
      const ctx = requireAction(auth, 'manageWorkspace', req, reply);
      const stream = req.body as Readable;
      if (ctx === undefined || !checkOrigin(opts, req, reply)) {
        stream.destroy();
        return;
      }
      const query = req.query as { id?: string };
      const id = query.id ?? '';
      if (!projectIdSchema.safeParse(id).success) {
        stream.destroy();
        return reply.status(400).send({
          error: diag('PJ-E006', 'error', `id dự án nhập '${id}' không hợp lệ (?id=<id>)`),
        });
      }
      const tmpZip = join(
        server.workspace.root,
        `.vcs-upload-${String(process.pid)}-${Date.now().toString(36)}.zip`,
      );
      let received = 0;
      try {
        const counter = new Transform({
          transform(chunk: Buffer, _enc, cb) {
            received += chunk.length;
            if (received > PACKAGE_LIMITS.maxCompressedBytes) {
              cb(
                new WorkspaceError(
                  'PJ-E015',
                  413,
                  `gói tải lên vượt trần nén ${String(PACKAGE_LIMITS.maxCompressedBytes)} byte`,
                ),
              );
              return;
            }
            cb(null, chunk);
          },
        });
        await pipeline(stream, counter, createWriteStream(tmpZip));
        const summary = await server.importProject(tmpZip, id, ctx);
        void reply.status(201).send(summary);
        return undefined;
      } catch (err) {
        sendError(reply, err);
        return undefined;
      } finally {
        rmSync(tmpZip, { force: true });
      }
    },
  );

  fastify.delete('/api/v1/workspace/projects/:id', (req, reply) => {
    const ctx = requireAction(auth, 'manageWorkspace', req, reply);
    if (ctx === undefined || !checkOrigin(opts, req, reply)) return;
    const { id } = req.params as { id: string };
    const parsed = deleteProjectBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: diag('PJ-E017', 'error', 'xóa cứng phải gửi { confirmId } gõ đúng id dự án'),
      });
    }
    try {
      return server.deleteProject(id, parsed.data.confirmId, ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
