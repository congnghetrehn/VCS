// REST /api/v1/jobs — @vcs/server (M6 §14, P6.0.2): lịch sử phân trang
// từ bảng jobs, chi tiết, hủy (cancelJob + audit).

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { WA_CATALOG, diag, jobStateSchema, paginationQuerySchema } from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { JobError, type JobService } from '../../jobs.js';

const listQuerySchema = paginationQuerySchema.extend({
  state: jobStateSchema.optional(),
  kind: z.string().min(1).optional(),
});

export function registerJobsRoutes(
  fastify: FastifyInstance,
  opts: { jobs: JobService; auth: AuthLite },
): void {
  fastify.get('/api/v1/jobs', (req, reply) => {
    if (requireAction(opts.auth, 'viewData', req, reply) === undefined) return;
    const q = listQuerySchema.safeParse(req.query);
    if (!q.success) {
      return reply.status(400).send({
        error: diag('WA-E001', 'error', 'tham số phân trang/lọc không hợp lệ', undefined, WA_CATALOG.get('WA-E001')?.hint),
      });
    }
    return opts.jobs.list(q.data);
  });

  fastify.get('/api/v1/jobs/:id', (req, reply) => {
    if (requireAction(opts.auth, 'viewData', req, reply) === undefined) return;
    const { id } = req.params as { id: string };
    const job = opts.jobs.get(id);
    if (job === undefined) {
      return reply.status(404).send({
        error: diag('JOB-E001', 'error', `job '${id}' không tồn tại`),
      });
    }
    return job;
  });

  fastify.get('/api/v1/jobs/:id/result', async (req, reply) => {
    if (requireAction(opts.auth, 'viewData', req, reply) === undefined) return undefined;
    const { id } = req.params as { id: string };
    const out = await opts.jobs.result(id);
    if (out === undefined) {
      return reply.status(404).send({
        error: diag('JOB-E001', 'error', `job '${id}' không tồn tại`),
      });
    }
    return out;
  });

  fastify.post('/api/v1/jobs/:id/cancel', (req, reply) => {
    const ctx = requireAction(opts.auth, 'cancelJob', req, reply);
    if (ctx === undefined) return;
    const { id } = req.params as { id: string };
    try {
      return opts.jobs.cancel(id, ctx);
    } catch (err) {
      if (err instanceof JobError) {
        return reply.status(err.status).send({ error: err.diagnostic });
      }
      throw err;
    }
  });
}
