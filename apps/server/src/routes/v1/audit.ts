// REST /api/v1/audit — @vcs/server (M6 §3.4/§14, P6.0.2; lọc/xuất
// P6.3.6 Q3): đọc audit append-only, quyền viewAudit (engineer/
// witness; instructor/trainee 403), lọc action/entity/actor/from/to,
// xuất CSV/JSON ghi audit hành động xuất (audit.exported).

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { WA_CATALOG, diag, paginationQuerySchema } from '@vcs/schemas';
import type { StoreRepo } from '@vcs/store';
import { requireAction, type AuthLite } from '../../auth.js';

const listQuerySchema = paginationQuerySchema.extend({
  action: z.string().min(1).optional(),
  entity: z.string().min(1).optional(),
  actor: z.string().min(1).optional(),
  from: z.string().min(1).optional(),
  to: z.string().min(1).optional(),
});

const exportQuerySchema = z.object({
  format: z.enum(['csv', 'json']).default('json'),
  action: z.string().min(1).optional(),
  entity: z.string().min(1).optional(),
  actor: z.string().min(1).optional(),
  from: z.string().min(1).optional(),
  to: z.string().min(1).optional(),
});

const EXPORT_CAP = 10_000;

function csvCell(value: string): string {
  // Chống formula injection (gate P6.3.6): actor do header người dùng
  // đặt, ô bắt đầu =/+/-/@ mở bằng Excel/Sheets sẽ chạy công thức.
  const safe = /^[ \t]*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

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

  fastify.get('/api/v1/audit/export', (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewAudit', req, reply);
    if (ctx === undefined) return;
    const q = exportQuerySchema.safeParse(req.query);
    if (!q.success) {
      return reply.status(400).send({
        error: diag('WA-E001', 'error', 'tham số xuất audit không hợp lệ (format=csv|json)', undefined, WA_CATALOG.get('WA-E001')?.hint),
      });
    }
    const { format, ...filters } = q.data;
    const page = opts.repo.listAudit({ limit: EXPORT_CAP, offset: 0, ...filters });
    const items = page.items.map((r) => ({
      id: r.id,
      at: r.at,
      actor: r.actor,
      role: r.role,
      action: r.action,
      entity: r.entity,
      detail:
        r.detail !== undefined && typeof r.detail === 'object' && r.detail !== null
          ? (r.detail as Record<string, unknown>)
          : null,
    }));
    // Xuất cũng là hành động audit (Q3): ghi sau khi chụp dữ liệu để
    // bản xuất không tự chứa chính nó, lần xuất sau sẽ thấy vết này.
    opts.repo.appendAudit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'audit.exported',
      entity: 'audit',
      detail: { format, filters, exported: items.length, total: page.total },
    });
    if (format === 'csv') {
      const lines = [
        'id,at,actor,role,action,entity,detail',
        ...items.map((r) =>
          [
            String(r.id), r.at, r.actor, r.role, r.action, r.entity,
            r.detail === null ? '' : JSON.stringify(r.detail),
          ].map(csvCell).join(','),
        ),
      ];
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="audit.csv"')
        .send(`\uFEFF${lines.join('\n')}\n`);
    }
    return reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', 'attachment; filename="audit.json"')
      .send({ items, total: page.total, exported: items.length });
  });
}
