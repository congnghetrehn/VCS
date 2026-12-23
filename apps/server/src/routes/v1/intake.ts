// REST /api/v1/intake/* — @vcs/server (M6.8, P6.8.1 health + P6.8.2
// intake/viewer/tag staging, docs/plans/P6.8.2.md Q3=A).
// Quyền ép phía server từng route: xem/xuất/preview viewData
// (engineer/witness/instructor), upload/commit/xóa editDefinitions
// (chỉ engineer), trainee 403 mọi route. Upload đăng ký cấp tiến trình
// (stream thẳng file tạm trong .vcs/ của dự án, trần riêng INTAKE-E015,
// không qua delegation/inject vốn buffer + trần 30MB); route JSON còn
// lại ở session dự án. File lớn inspect qua job lane io, hủy job truyền
// AbortSignal xuống sidecar (giết cây process ở @vcs/importers).

import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  DEFAULT_INTAKE_LIMITS,
  getRungHealth,
  type RungHealth,
  type RungHealthOptions,
} from '@vcs/importers';
import { INTAKE_CATALOG, WA_CATALOG, diag } from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { IntakeServiceError, type IntakeActor, type IntakeService } from '../../intake-service.js';
import type { JobService } from '../../jobs.js';

/** Ngưỡng file lớn inspect qua job lane io (như sổ nguồn P6.1.2). */
export const INTAKE_JOB_THRESHOLD_BYTES = 5 * 1024 * 1024;

export interface IntakeRoutesOptions {
  auth: AuthLite;
  /** Cấu hình sidecar nội bộ (Electron resources/kit/test tiêm). */
  healthOptions?: RungHealthOptions;
  /** Tiêm hàm health khi test route thuần. */
  healthFn?: () => Promise<RungHealth>;
}

export function registerIntakeRoutes(fastify: FastifyInstance, opts: IntakeRoutesOptions): void {
  fastify.get('/api/v1/intake/rung/health', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewData', req, reply);
    if (ctx === undefined) return;
    const health =
      opts.healthFn !== undefined
        ? await opts.healthFn()
        : await getRungHealth(opts.healthOptions ?? {});
    return health;
  });
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof IntakeServiceError) {
    void reply.status(err.status).send({ error: err.diagnostics[0], diagnostics: err.diagnostics });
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
  allowedOrigins: readonly string[] | undefined,
  req: FastifyRequest,
  reply: FastifyReply,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag(
        'WA-E001',
        'error',
        `Origin '${origin}' không được phép cho thao tác intake`,
        undefined,
        WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return false;
  }
  return true;
}

export interface IntakeProjectRoutesOptions {
  intake: IntakeService;
  auth: AuthLite;
  allowedOrigins?: readonly string[];
  onChanged?: () => void;
}

const commitBodySchema = z.object({
  selected: z.array(z.string().min(1)).max(100_000),
  expectedTagsHash: z.string().regex(/^[0-9a-f]{64}$/),
});

const baselineBodySchema = z.object({
  archiveId: z.string().min(1),
  name: z.string().min(1).max(200).optional(),
  note: z.string().max(1000).optional(),
});

const diffBodySchema = z.object({
  leftId: z.string().min(1).optional(),
  baselineId: z.string().min(1).optional(),
  rightId: z.string().min(1),
});

const diffExportBodySchema = diffBodySchema.extend({
  format: z.enum(['html', 'xlsx', 'json', 'zip']).default('zip'),
});

/** Route JSON per-project: list/get/remove/export/staging. */
export function registerIntakeProjectRoutes(
  fastify: FastifyInstance,
  opts: IntakeProjectRoutesOptions,
): void {
  const { intake, auth } = opts;

  fastify.get('/api/v1/intake/archives', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return { archives: await intake.list() };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/intake/archives/:id', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const { id } = req.params as { id: string };
      return await intake.get(id);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.delete('/api/v1/intake/archives/:id', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      const entry = intake.remove(id, ctx);
      opts.onChanged?.();
      return { removed: entry };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/intake/archives/:id/tags/export', async (req, reply) => {
    const ctx = requireAction(auth, 'viewData', req, reply);
    if (ctx === undefined) return;
    try {
      const { id } = req.params as { id: string };
      const query = z
        .object({ format: z.enum(['csv', 'xlsx']).default('csv') })
        .parse(req.query ?? {});
      const out = await intake.exportTags(id, query.format, ctx);
      return await reply
        .header('content-type', out.mime)
        .header(
          'content-disposition',
          `attachment; filename*=UTF-8''${encodeURIComponent(out.filename)}`,
        )
        .send(out.bytes);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/intake/archives/:id/staging/preview', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const { id } = req.params as { id: string };
      return await intake.previewStaging(id);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  // Baseline/diff tư vấn P6.8.3: engineer tạo/xóa baseline
  // (editDefinitions), witness/instructor xem diff/xuất (viewData),
  // trainee 403 mọi route; nhãn tư vấn, không kết luận FAT.
  fastify.get('/api/v1/intake/baselines', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return { baselines: intake.listBaselines() };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/intake/baselines', async (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = baselineBodySchema.parse(req.body ?? {});
      const baseline = await intake.createBaseline({
        archiveId: body.archiveId,
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
        actor: ctx,
      });
      opts.onChanged?.();
      return await reply.status(201).send({ baseline });
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.delete('/api/v1/intake/baselines/:id', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      const baseline = intake.removeBaseline(id, ctx);
      opts.onChanged?.();
      return { removed: baseline };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/intake/diff', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const body = diffBodySchema.parse(req.body ?? {});
      return await intake.diffArchives({
        ...(body.leftId !== undefined ? { leftId: body.leftId } : {}),
        ...(body.baselineId !== undefined ? { baselineId: body.baselineId } : {}),
        rightId: body.rightId,
      });
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/intake/diff/export', async (req, reply) => {
    const ctx = requireAction(auth, 'viewData', req, reply);
    if (ctx === undefined) return;
    // Export ghi audit append-only: route ghi, kiểm origin như baseline.
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = diffExportBodySchema.parse(req.body ?? {});
      const out = await intake.exportDiff(
        {
          ...(body.leftId !== undefined ? { leftId: body.leftId } : {}),
          ...(body.baselineId !== undefined ? { baselineId: body.baselineId } : {}),
          rightId: body.rightId,
        },
        body.format,
        ctx,
      );
      return await reply
        .header('content-type', out.mime)
        .header(
          'content-disposition',
          `attachment; filename*=UTF-8''${encodeURIComponent(out.filename)}`,
        )
        .send(out.bytes);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/intake/archives/:id/staging/commit', async (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      const body = commitBodySchema.parse(req.body ?? {});
      const result = await intake.commitStaging(id, { ...body, actor: ctx });
      opts.onChanged?.();
      return result;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}

export interface IntakeUploadSession {
  intake: IntakeService;
  dir: string;
  jobs?: JobService;
}

export interface IntakeUploadRouteOptions {
  auth: AuthLite;
  allowedOrigins?: readonly string[];
  /** Trần byte upload riêng (mặc định giới hạn intake 1 GiB). */
  maxUploadBytes?: number;
  /** Session dự án hiện hành; null → 409 chưa mở dự án. */
  session: () => IntakeUploadSession | null;
  onChanged?: () => void;
}

/**
 * Upload stream cấp tiến trình: POST /api/v1/intake/archives,
 * application/octet-stream, header x-vcs-filename (encodeURIComponent).
 * Stream xuống `.vcs/intake-tmp/` của dự án với trần riêng; vượt trần
 * INTAKE-E015 + xóa tạm. Inspect nhỏ chạy thẳng, lớn qua job io.
 */
export function registerIntakeUploadRoute(
  fastify: FastifyInstance,
  opts: IntakeUploadRouteOptions,
): void {
  const maxUploadBytes = opts.maxUploadBytes ?? DEFAULT_INTAKE_LIMITS.maxFileBytes;
  fastify.post('/api/v1/intake/archives', { bodyLimit: maxUploadBytes + 1024 * 1024 },
    async (req, reply) => {
      const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
      const stream = req.body as Readable | undefined;
      if (ctx === undefined || !checkOrigin(opts.allowedOrigins, req, reply)) {
        stream?.destroy();
        return undefined;
      }
      const session = opts.session();
      if (session === null) {
        stream?.destroy();
        return reply.status(409).send({
          error: diag(
            'PJ-E005',
            'error',
            'chưa mở dự án nào trong workspace — mở dự án rồi upload archive',
          ),
        });
      }
      const rawFilename = req.headers['x-vcs-filename'];
      if (typeof rawFilename !== 'string' || rawFilename === '' || stream === undefined) {
        stream?.destroy();
        return reply.status(400).send({
          error: diag(
            'INTAKE-E008',
            'error',
            'thiếu header x-vcs-filename hoặc body octet-stream khi upload archive',
            undefined,
            INTAKE_CATALOG.get('INTAKE-E008')?.hint,
          ),
        });
      }
      let filename: string;
      try {
        filename = decodeURIComponent(rawFilename);
      } catch {
        stream.destroy();
        return reply.status(400).send({
          error: diag('INTAKE-E008', 'error', 'header x-vcs-filename không decode được'),
        });
      }
      const ext = /\.([A-Za-z0-9]{1,10})$/.exec(filename)?.[1]?.toLowerCase() ?? 'bin';
      const tmpDir = join(session.dir, '.vcs', 'intake-tmp');
      mkdirSync(tmpDir, { recursive: true });
      const tempPath = join(tmpDir, `upload-${randomUUID()}.${ext}`);
      let received = 0;
      const uploadState = { tooLarge: false };
      try {
        // Vượt trần: nuốt bỏ phần còn lại (bodyLimit đã chặn ở
        // trần+1MB) thay vì hủy pipeline giữa chừng — hủy stream
        // request làm treo response (đo bằng inject P6.8.2).
        const counter = new Transform({
          transform(chunk: Buffer, _enc, cb) {
            received += chunk.length;
            if (received > maxUploadBytes) {
              uploadState.tooLarge = true;
              cb(null);
              return;
            }
            cb(null, chunk);
          },
        });
        await pipeline(stream, counter, createWriteStream(tempPath));
        if (uploadState.tooLarge) {
          return await reply.status(413).send({
            error: diag(
              'INTAKE-E015',
              'error',
              `upload archive '${filename}' vượt trần ${String(maxUploadBytes)} byte của route intake — file tạm đã xóa, chưa ghi sổ`,
              undefined,
              INTAKE_CATALOG.get('INTAKE-E015')?.hint,
            ),
          });
        }
        const actor: IntakeActor = ctx;
        const runUpload = async (signal?: AbortSignal, onProgress?: (message: string) => void) =>
          session.intake.upload({
            tempPath,
            filename,
            actor,
            ...(signal !== undefined ? { signal } : {}),
            ...(onProgress !== undefined ? { onProgress } : {}),
          });
        let jobId: string | undefined;
        let result: Awaited<ReturnType<typeof runUpload>>;
        if (session.jobs !== undefined && received > INTAKE_JOB_THRESHOLD_BYTES) {
          let captured: Awaited<ReturnType<typeof runUpload>> | undefined;
          let failure: Error | undefined;
          const job = session.jobs.submit({
            kind: 'intake.upload',
            lane: 'io',
            params: { filename, bytes: received },
            actor: ctx.actor,
            role: ctx.role,
            handler: async (jobCtx) => {
              jobCtx.progress(10, `inspect ${filename}`);
              try {
                captured = await runUpload(jobCtx.signal, (m) => { jobCtx.log(m); });
              } catch (err) {
                failure = err instanceof Error ? err : new Error(String(err));
                throw err;
              }
              jobCtx.progress(100);
              return { result: { archiveId: captured.entry.id } };
            },
          });
          jobId = job.id;
          let done = await session.jobs.waitFor(job.id);
          if (failure !== undefined) throw failure;
          if (done !== undefined && done.state !== 'done' && done.state !== 'error' && done.state !== 'cancelled') {
            // waitFor hết hạn mà job còn queued/running: hủy job và chờ
            // trạng thái cuối trước khi finally xóa file tạm, tránh job
            // chạy sau trên file đã xóa (gate P6.8.2).
            try {
              session.jobs.cancel(job.id, ctx);
            } catch {
              // Job vừa xong giữa hai lần chờ — waitFor dưới đọc trạng thái thật.
            }
            done = await session.jobs.waitFor(job.id, 30_000);
          }
          if (done?.state !== 'done' || captured === undefined) {
            throw new IntakeServiceError(409, [
              diag(
                'INTAKE-E009',
                'error',
                `job intake.upload '${job.id}' kết thúc ở trạng thái ${done?.state ?? 'không rõ'} (hủy/timeout) — chưa ghi sổ, upload lại archive`,
                undefined,
                INTAKE_CATALOG.get('INTAKE-E009')?.hint,
              ),
            ]);
          }
          result = captured;
        } else {
          result = await runUpload();
        }
        opts.onChanged?.();
        return await reply
          .status(201)
          .send({
            entry: result.entry,
            snapshot: result.snapshot,
            ...(jobId !== undefined ? { jobId } : {}),
          });
      } catch (err) {
        sendError(reply, err);
        return undefined;
      } finally {
        rmSync(tempPath, { force: true });
      }
    },
  );
}
