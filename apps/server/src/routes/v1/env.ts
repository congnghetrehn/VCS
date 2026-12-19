// REST /api/v1/env/health — @vcs/server (M6 §14, P6.0.2): phiên bản,
// giao thức WS [1,2]/REST v1, store schema/journal, vai hiện tại.
// Quyền viewData (trainee bị 403 theo ma trận §3.4).

import type { FastifyInstance } from 'fastify';
import type { EnvHealth } from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';

export interface EnvRoutesOptions {
  auth: AuthLite;
  version: string;
  store: { schemaVersion: number; journalMode: string };
}

export function registerEnvRoutes(fastify: FastifyInstance, opts: EnvRoutesOptions): void {
  fastify.get('/api/v1/env/health', (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewData', req, reply);
    if (ctx === undefined) return;
    const health: EnvHealth = {
      ok: true,
      version: opts.version,
      protocol: { ws: [1, 2], rest: 'v1' },
      store: opts.store,
      role: ctx.role,
      actor: ctx.actor,
      authNote:
        'Roles-lite: actor là nhãn tự khai, vai xác thực bằng token workspace; ' +
        'không phải xác thực doanh nghiệp (không SSO/LDAP).',
    };
    return health;
  });
}
