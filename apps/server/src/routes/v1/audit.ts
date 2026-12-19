// REST /api/v1/audit — @vcs/server (M6 §3.4/§14, P6.0.2): đọc audit
// append-only, quyền viewAudit (engineer/witness), phân trang + lọc.

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { WA_CATALOG, diag, paginationQuerySchema } from '@vcs/schemas';
import type { StoreRepo } from '@vcs/store';
import { requireAction, type AuthLite } from '../../auth.js';

const listQuerySchema = paginationQuerySchema.extend({
  action: z.string().min(1).optional(),
  entity: z.string().min(1).optional(),
});

export function registerAuditRoutes(
  fastify: FastifyInstance,
  opts: { repo: StoreRepo; auth: AuthLite },
): void {
  fastify.get('/api/v1/audit', (req, reply) => {
    if (requireAction(opts.auth, 'viewAudit', req, reply) === undefined) return;
    const q = listQuerySchema.safeParse(req.query);
    if (!q.success) {
      return reply.status(400).send({
        error: diag('WA-E001', 'error', 'tham số phân trang/lọc không hợp lệ', undefined, WA_CATALOG.get('WA-E001')?.hint),
      });
    }
    const page = opts.repo.listAudit(q.data);
    return {
      items: page.items.map((r) => ({
        id: r.id,
        at: r.at,
        actor: r.actor,
        role: r.role,
        action: r.action,
        entity: r.entity,
        ...(r.detail !== undefined && typeof r.detail === 'object' && r.detail !== null
          ? { detail: r.detail as Record<string, unknown> }
          : {}),
      })),
      total: page.total,
      limit: q.data.limit,
      offset: q.data.offset,
    };
  });
}
