// REST /api/v1/files — @vcs/server (M6 §3.2/§14, P6.0.2).
// Đọc viewData, ghi/xóa/rename editDefinitions; If-Match etag bắt buộc
// khi file đã tồn tại (lệch 412 PJ-E002); audit mọi thao tác ghi.

import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  WA_CATALOG,
  diag,
  fileRenameBodySchema,
  fileWriteBodySchema,
} from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { FileServiceError, type FileService } from '../../files.js';

export interface FilesRoutesOptions {
  files: FileService;
  auth: AuthLite;
  audit?: AuditSink;
}

const listQuerySchema = z.object({ dir: z.string().optional() });
const pathQuerySchema = z.object({ path: z.string().min(1) });

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof FileServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic });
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

export function registerFilesRoutes(
  fastify: FastifyInstance,
  opts: FilesRoutesOptions,
): void {
  const { files, auth, audit } = opts;

  fastify.get('/api/v1/files', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const q = listQuerySchema.parse(req.query);
      return { items: files.list(q.dir ?? '') };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/files/content', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const q = pathQuerySchema.parse(req.query);
      return files.read(q.path);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.put('/api/v1/files/content', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    try {
      const q = pathQuerySchema.parse(req.query);
      const body = fileWriteBodySchema.parse(req.body);
      const data =
        body.content !== undefined
          ? Buffer.from(body.content, 'utf8')
          : Buffer.from(body.contentBase64 as string, 'base64');
      const entry = files.write(q.path, data, req.headers['if-match']);
      audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'file.write',
        entity: q.path,
        detail: { etag: entry.etag, size: entry.size },
      });
      return entry;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.delete('/api/v1/files/content', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    try {
      const q = pathQuerySchema.parse(req.query);
      files.delete(q.path, req.headers['if-match']);
      audit?.({ actor: ctx.actor, role: ctx.role, action: 'file.delete', entity: q.path });
      return { ok: true };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/files/rename', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    try {
      const body = fileRenameBodySchema.parse(req.body);
      const entry = files.rename(body.from, body.to, req.headers['if-match']);
      audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'file.rename',
        entity: body.from,
        detail: { to: body.to, etag: entry.etag },
      });
      return entry;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
