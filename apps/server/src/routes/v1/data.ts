// REST /api/v1/data/* — @vcs/server (M6 §7.1/§7.4/§14, P6.1.1–P6.1.2):
// reference graph/impact/rename + sổ nguồn/importers. Xem: viewData
// (engineer/witness/instructor; trainee 403 — OQ-487). Ghi:
// editDefinitions (chỉ engineer) + origin check + audit.

import type { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { sourceKindSchema, WA_CATALOG, diag } from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthContext, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { DataServiceError, type DataService } from '../../data-service.js';
import type { JobService } from '../../jobs.js';
import {
  consistencyToCsv,
  consistencyToXlsx,
  type ConsistencyService,
} from '../../consistency-service.js';
import {
  SOURCE_JOB_THRESHOLD_BYTES,
  SourceServiceError,
  type SourcePreviewOptions,
  type SourceService,
} from '../../source-service.js';

export interface DataRoutesOptions {
  data: DataService;
  sources?: SourceService;
  consistency?: ConsistencyService;
  jobs?: JobService;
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
  'sequence',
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
  if (err instanceof SourceServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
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

  // --- Nhất quán A/B/C (P6.1.3, §7.3): xem viewData, xuất + audit -------
  const consistency = opts.consistency;
  if (consistency !== undefined) {
    fastify.get('/api/v1/data/consistency', (req, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return;
      try {
        return consistency.report();
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    });

    fastify.get('/api/v1/data/consistency/export', async (req, reply) => {
      const ctx = requireAction(auth, 'viewData', req, reply);
      if (ctx === undefined) return;
      try {
        const query = z.object({ format: z.enum(['csv', 'xlsx']).default('csv') }).parse(req.query);
        const report = consistency.report();
        opts.audit?.({
          actor: ctx.actor,
          role: ctx.role,
          action: 'consistency.exported',
          entity: 'consistency:A/B/C',
          detail: {
            format: query.format,
            entities: report.summary.entities,
            errors: report.summary.errors,
            warnings: report.summary.warnings,
            findings: report.findings.length,
          },
        });
        if (query.format === 'csv') {
          return await reply
            .header('content-type', 'text/csv; charset=utf-8')
            .header('content-disposition', 'attachment; filename="consistency.csv"')
            .send(consistencyToCsv(report));
        }
        return await reply
          .header(
            'content-type',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          )
          .header('content-disposition', 'attachment; filename="consistency.xlsx"')
          .send(await consistencyToXlsx(report));
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    });
  }

  // --- Sổ nguồn + importers (P6.1.2, §7.1) --------------------------------
  const sources = opts.sources;
  if (sources !== undefined) {
    const previewBodySchema = z.object({
      mapping: z.record(z.string().min(1), z.string().min(1)).optional(),
      overwriteManual: z.array(z.string().min(1)).optional(),
      expectedHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    }).optional();
    const toPreviewOpts = (body: z.infer<typeof previewBodySchema>): SourcePreviewOptions => ({
      ...(body?.mapping !== undefined ? { mapping: body.mapping } : {}),
      ...(body?.overwriteManual !== undefined ? { overwriteManual: body.overwriteManual } : {}),
      ...(body?.expectedHash !== undefined ? { expectedHash: body.expectedHash } : {}),
    });
    /** File lớn (>5MB) chạy job lane io; nhỏ chạy thẳng. */
    const runMaybeJob = async <T>(
      kind: string,
      id: string,
      ctx: AuthContext,
      fn: () => Promise<T>,
    ): Promise<{ result: T; jobId?: string }> => {
      if (opts.jobs === undefined || sources.fileSize(id) <= SOURCE_JOB_THRESHOLD_BYTES) {
        return { result: await fn() };
      }
      let captured: T | undefined;
      let failure: Error | undefined;
      const job = opts.jobs.submit({
        kind,
        lane: 'io',
        params: { sourceId: id },
        actor: ctx.actor,
        role: ctx.role,
        handler: async (jobCtx) => {
          jobCtx.progress(10, `${kind} ${id}`);
          try {
            captured = await fn();
          } catch (err) {
            failure = err instanceof Error ? err : new Error(String(err));
            throw err;
          }
          jobCtx.progress(100);
          return { result: { sourceId: id } };
        },
      });
      const done = await opts.jobs.waitFor(job.id);
      if (failure !== undefined) throw failure;
      if (done?.state !== 'done' || captured === undefined) {
        throw new Error(`job ${kind} '${job.id}' kết thúc ở trạng thái ${done?.state ?? 'không rõ'}`);
      }
      return { result: captured, jobId: job.id };
    };

    fastify.get('/api/v1/data/sources', (req, reply) => {
      if (requireAction(auth, 'viewData', req, reply) === undefined) return;
      try {
        return sources.list();
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    });

    // Upload raw ≤50MB: body application/octet-stream, metadata ở header
    // x-vcs-kind/x-vcs-name/x-vcs-filename (Q1=A chép vào dự án).
    fastify.addContentTypeParser('application/octet-stream', (_req, payload, done) => {
      done(null, payload);
    });
    fastify.post('/api/v1/data/sources', { bodyLimit: 51 * 1024 * 1024 }, async (req, reply) => {
      const ctx = requireAction(auth, 'editDefinitions', req, reply);
      const stream = req.body as Readable;
      if (ctx === undefined || !checkOrigin(opts, req, reply)) {
        stream.destroy();
        return undefined;
      }
      const kindParsed = sourceKindSchema.safeParse(req.headers['x-vcs-kind']);
      const filename = req.headers['x-vcs-filename'];
      const name = req.headers['x-vcs-name'];
      if (!kindParsed.success || typeof filename !== 'string' || filename === '') {
        stream.destroy();
        return reply.status(400).send({
          error: diag('SRC-E006', 'error',
            'thiếu/sai header x-vcs-kind hoặc x-vcs-filename khi thêm nguồn'),
        });
      }
      const chunks: Buffer[] = [];
      let received = 0;
      try {
        for await (const chunk of stream) {
          const buf = chunk as Buffer;
          received += buf.length;
          if (received > 50 * 1024 * 1024) {
            stream.destroy();
            return await reply.status(413).send({
              error: diag('SRC-E005', 'error', 'file nguồn vượt giới hạn 50MB'),
            });
          }
          chunks.push(buf);
        }
        const view = sources.add({
          kind: kindParsed.data,
          name: typeof name === 'string' ? decodeURIComponent(name) : '',
          filename: decodeURIComponent(filename),
          bytes: Buffer.concat(chunks),
        });
        opts.audit?.({
          actor: ctx.actor, role: ctx.role, action: 'source.added',
          entity: `source:${view.id}`,
          detail: { kind: view.kind, name: view.name, path: view.path, hash: view.hash },
        });
        opts.onChanged?.();
        return await reply.status(201).send(view);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    });

    fastify.post('/api/v1/data/sources/legacy', (req, reply) => {
      const ctx = requireAction(auth, 'editDefinitions', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts, req, reply)) return;
      try {
        const body = z.object({ kind: sourceKindSchema }).parse(req.body);
        const view = sources.registerLegacy(body.kind);
        opts.audit?.({
          actor: ctx.actor, role: ctx.role, action: 'source.added',
          entity: `source:${view.id}`,
          detail: { kind: view.kind, legacy: true, path: view.path },
        });
        opts.onChanged?.();
        return reply.status(201).send(view);
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    });

    fastify.post('/api/v1/data/sources/:id/preview', async (req, reply) => {
      const ctx = requireAction(auth, 'viewData', req, reply);
      if (ctx === undefined) return;
      try {
        const { id } = req.params as { id: string };
        const body = previewBodySchema.parse(req.body ?? undefined);
        const { result, jobId } = await runMaybeJob('source.preview', id, ctx, () =>
          sources.preview(id, toPreviewOpts(body)),
        );
        return { ...result, ...(jobId !== undefined ? { jobId } : {}) };
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    });

    fastify.post('/api/v1/data/sources/:id/commit', async (req, reply) => {
      const ctx = requireAction(auth, 'editDefinitions', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts, req, reply)) return;
      try {
        const { id } = req.params as { id: string };
        const body = previewBodySchema.parse(req.body ?? undefined);
        const { result, jobId } = await runMaybeJob('source.commit', id, ctx, () =>
          sources.commit(id, { ...toPreviewOpts(body), actor: ctx.actor }),
        );
        opts.audit?.({
          actor: ctx.actor, role: ctx.role,
          action: result.reimport ? 'source.reimported' : 'source.imported',
          entity: `source:${id}`,
          detail: {
            kind: result.source.kind, hash: result.source.hash,
            files: result.files, summary: result.summary,
            ...(jobId !== undefined ? { jobId } : {}),
          },
        });
        if (result.profileSaved) {
          opts.audit?.({
            actor: ctx.actor, role: ctx.role, action: 'source.profile.saved',
            entity: `source:${id}`,
            detail: { profile: result.source.profile },
          });
        }
        opts.onChanged?.();
        return { ok: true, ...result, ...(jobId !== undefined ? { jobId } : {}) };
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    });

    fastify.delete('/api/v1/data/sources/:id', (req, reply) => {
      const ctx = requireAction(auth, 'editDefinitions', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts, req, reply)) return;
      try {
        const { id } = req.params as { id: string };
        const removed = sources.remove(id);
        opts.audit?.({
          actor: ctx.actor, role: ctx.role, action: 'source.removed',
          entity: `source:${id}`,
          detail: { kind: removed.kind, path: removed.path, targets: removed.targets },
        });
        opts.onChanged?.();
        return { ok: true, id, note: 'chỉ xóa mục sổ; dữ liệu đã import và file nguồn giữ nguyên' };
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    });
  }
}
