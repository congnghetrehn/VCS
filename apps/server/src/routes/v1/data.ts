// REST /api/v1/data/* — @vcs/server (M6 §7.4/§14, P6.1.1): reference
// graph/impact/rename. Xem: viewData (engineer/witness/instructor;
// trainee 403). Rename apply/undo: editDefinitions (chỉ engineer) +
// origin check + audit data.renamed/data.rename.undone.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { WA_CATALOG, diag } from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { DataServiceError, type DataService } from '../../data-service.js';

export interface DataRoutesOptions {
  data: DataService;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  /** Sau apply/undo: publish problems/files để UI cập nhật. */
  onChanged?: () => void;
}

const entityKindSchema = z.enum([
  'tag',
  'equipment',
  'controller',
  'test',
  'hmiScreen',
  'hmiWidget',
  'ceCell',
  'gateway',
  'plcSymbol',
  'file',
]);
const renameKindSchema = z.enum(['tag', 'equipment', 'hmiScreen', 'test']);
const impactQuerySchema = z.object({ kind: entityKindSchema, id: z.string().min(1) });
const renameBodySchema = z.object({
  kind: renameKindSchema,
  oldId: z.string().min(1),
  newId: z.string().min(1),
  confirmIoSource: z.boolean().optional(),
});
const undoBodySchema = z.object({ undoId: z.string().min(1).optional() }).optional();

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof DataServiceError) {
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

function checkOrigin(opts: DataRoutesOptions, req: FastifyRequest, reply: FastifyReply): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag('WA-E001', 'error', `Origin '${origin}' không được phép cho thao tác data`,
        undefined, WA_CATALOG.get('WA-E001')?.hint),
    });
    return false;
  }
  return true;
}

export function registerDataRoutes(fastify: FastifyInstance, opts: DataRoutesOptions): void {
  const { data, auth } = opts;

  fastify.get('/api/v1/data/refs', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    const graph = data.graph();
    return {
      entities: graph.entities.filter((e) => e.kind !== 'file'),
      edges: graph.edges,
      diagnostics: graph.diagnostics,
    };
  });

  fastify.get('/api/v1/data/impact', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const q = impactQuerySchema.parse(req.query);
      const impact = data.impact(q.kind, q.id);
      if (impact.entity === undefined) {
        return reply.status(404).send({
          error: impact.diagnostics[0],
          diagnostics: impact.diagnostics,
        });
      }
      return impact;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/data/rename/preview', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const body = renameBodySchema.parse(req.body);
      const preview = data.preview(body.kind, body.oldId, body.newId, {
        ...(body.confirmIoSource !== undefined ? { confirmIoSource: body.confirmIoSource } : {}),
      });
      return {
        ...preview,
        files: preview.files.map((f) => ({ file: f.file, edits: f.edits, diff: f.diff })),
      };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/data/rename/apply', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts, req, reply)) return;
    try {
      const body = renameBodySchema.parse(req.body);
      const result = data.apply(body.kind, body.oldId, body.newId, {
        ...(body.confirmIoSource !== undefined ? { confirmIoSource: body.confirmIoSource } : {}),
      });
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'data.renamed',
        entity: `${body.kind}:${body.oldId}`,
        detail: {
          kind: body.kind,
          oldId: body.oldId,
          newId: body.newId,
          files: result.preview.files.map((f) => f.file),
          fileRenames: result.preview.fileRenames,
          referenceCount: result.preview.referenceCount,
          undoId: result.undoId,
        },
      });
      opts.onChanged?.();
      return {
        ok: true,
        undoId: result.undoId,
        kind: body.kind,
        oldId: body.oldId,
        newId: body.newId,
        files: result.preview.files.map((f) => f.file),
        fileRenames: result.preview.fileRenames,
        referenceCount: result.preview.referenceCount,
        diagnostics: result.preview.diagnostics,
      };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/data/rename/undo', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts, req, reply)) return;
    try {
      const body = undoBodySchema.parse(req.body ?? undefined);
      const entry = data.undo(body?.undoId);
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'data.rename.undone',
        entity: `${entry.kind}:${entry.newId}`,
        detail: { kind: entry.kind, oldId: entry.oldId, newId: entry.newId, undoId: entry.id },
      });
      opts.onChanged?.();
      return { ok: true, kind: entry.kind, oldId: entry.oldId, newId: entry.newId };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
