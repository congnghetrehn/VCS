// REST /api/v1/workspace — @vcs/server (M6 §6/§14, P6.0.3 Q1=A).
// Chỉ engineer tạo/mở/đóng/nạp lại/nhân bản/lưu trữ (manageWorkspace);
// witness/instructor xem danh sách (viewData), trainee không thấy.
// P6.0.5: pin/unpin/rename/dashboard + export/import zip + hard-delete
// có điều kiện (Q1/Q2=A). Lỗi luôn
// Diagnostic; thao tác ghi kiểm Origin + audit (server lifecycle).

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ProjectInvalidError } from '@vcs/kernel';
import {
  WA_CATALOG,
  createProjectBodySchema,
  diag,
  duplicateProjectBodySchema,
  renameProjectBodySchema,
} from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import type { RunningServer } from '../../server.js';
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
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    return server.workspaceInfo();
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
}
