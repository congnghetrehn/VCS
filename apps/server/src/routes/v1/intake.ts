// REST /api/v1/intake/rung/health — @vcs/server (M6.8, P6.8.1).
// Chỉ health ở phase này; upload/inspect HTTP + viewer là P6.8.2.
// Quyền viewData (trainee bị 403 theo ma trận roles-lite). Health trả
// 200 cả khi sidecar không khả dụng (available=false + diagnostic
// INTAKE-*): tính năng intake tắt rõ ràng, server còn lại chạy bình thường.

import type { FastifyInstance } from 'fastify';
import { getRungHealth, type RungHealth, type RungHealthOptions } from '@vcs/importers';
import { requireAction, type AuthLite } from '../../auth.js';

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
