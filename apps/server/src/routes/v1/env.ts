// REST /api/v1/env/health — @vcs/server (M6 §14, P6.0.2; P6.0.3 thêm
// workspace/currentProject additive, store theo session hiện hành).
// Quyền viewData (trainee bị 403 theo ma trận §3.4).

import type { FastifyInstance } from 'fastify';
import type { EnvHealth } from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';

export interface EnvRoutesOptions {
  auth: AuthLite;
  version: string;
  /** Store của session hiện hành; chưa mở dự án → schema 0/journal none. */
  store:
    | { schemaVersion: number; journalMode: string }
    | (() => { schemaVersion: number; journalMode: string });
  workspace?: () => EnvHealth['workspace'];
  currentProject?: () => EnvHealth['currentProject'];
}

export function registerEnvRoutes(fastify: FastifyInstance, opts: EnvRoutesOptions): void {
  fastify.get('/api/v1/env/health', (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewData', req, reply);
    if (ctx === undefined) return;
    const workspace = opts.workspace?.();
    const currentProject = opts.currentProject?.();
    const health: EnvHealth = {
      ok: true,
      version: opts.version,
      protocol: { ws: [1, 2], rest: 'v1' },
      store: typeof opts.store === 'function' ? opts.store() : opts.store,
      ...(workspace !== undefined ? { workspace } : {}),
      ...(currentProject !== undefined ? { currentProject } : {}),
      role: ctx.role,
      actor: ctx.actor,
      authNote:
        'Roles-lite: actor là nhãn tự khai, vai xác thực bằng token workspace; ' +
        'không phải xác thực doanh nghiệp (không SSO/LDAP).' +
        (currentProject === null
          ? ' Chưa mở dự án: audit thao tác workspace/auth fail chỉ ghi log server (không có DB dự án).'
          : ''),
    };
    return health;
  });
}
