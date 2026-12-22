// Test GET /api/v1/intake/rung/health (P6.8.1): chỉ health, vai viewData.
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { RungHealth } from '@vcs/importers';
import { AuthLite, generateRoleToken } from '../../auth.js';
import { registerIntakeRoutes } from './intake.js';

function health(available: boolean): RungHealth {
  return {
    available,
    expectedVersion: '0.1.0',
    expectedModelVersion: 1,
    expectedCanonicalVersion: 1,
    platform: 'linux',
    arch: 'x64',
    ...(available
      ? { source: 'packaged' as const, doctorVersion: '0.1.0', formats: ['tia'] }
      : {}),
    diagnostics: available
      ? []
      : [
          {
            code: 'INTAKE-E001',
            severity: 'error' as const,
            message: 'thiếu binary rung',
            hint: 'đặt binary vào kit',
          },
        ],
  };
}

describe('GET /api/v1/intake/rung/health', () => {
  it('engineer localhost nhận health available; unavailable vẫn 200 + diagnostic', async () => {
    for (const available of [true, false]) {
      const fastify = Fastify();
      registerIntakeRoutes(fastify, {
        auth: new AuthLite({ bindHost: '127.0.0.1' }),
        healthFn: () => Promise.resolve(health(available)),
      });
      const res = await fastify.inject({ method: 'GET', url: '/api/v1/intake/rung/health' });
      expect(res.statusCode).toBe(200);
      const body = res.json<RungHealth>();
      expect(body.available).toBe(available);
      if (!available) expect(body.diagnostics[0]?.code).toBe('INTAKE-E001');
      await fastify.close();
    }
  });

  it('trainee bị 403 (viewData), witness xem được', async () => {
    const trainee = generateRoleToken('trainee');
    const witness = generateRoleToken('witness');
    const fastify = Fastify();
    registerIntakeRoutes(fastify, {
      auth: new AuthLite({
        bindHost: '127.0.0.1',
        tokenHashes: { trainee: trainee.hash, witness: witness.hash },
      }),
      healthFn: () => Promise.resolve(health(true)),
    });
    const denied = await fastify.inject({
      method: 'GET',
      url: '/api/v1/intake/rung/health',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(denied.statusCode).toBe(403);
    const allowed = await fastify.inject({
      method: 'GET',
      url: '/api/v1/intake/rung/health',
      headers: { authorization: `Bearer ${witness.token}` },
    });
    expect(allowed.statusCode).toBe(200);
    await fastify.close();
  });

  it('không có route upload/inspect HTTP ở P6.8.1', async () => {
    const fastify = Fastify();
    registerIntakeRoutes(fastify, {
      auth: new AuthLite({ bindHost: '127.0.0.1' }),
      healthFn: () => Promise.resolve(health(true)),
    });
    for (const url of ['/api/v1/intake/inspect', '/api/v1/intake/upload']) {
      const res = await fastify.inject({ method: 'POST', url });
      expect(res.statusCode, url).toBe(404);
    }
    await fastify.close();
  });
});
