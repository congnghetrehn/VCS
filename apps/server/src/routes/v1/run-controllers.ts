// REST /api/v1/run/controllers — @vcs/server (M6 §8.2 RC-09, P6.2.4).
// Xem viewData; lệnh run/stop/reset controlSim (§3.4). Builtin qua
// SimulationService.controllerCommand; external PLCSIM qua
// GatewayManager.cpuCommand; external khác lỗi rõ RUN-E005/COM-E001.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { RUN_CATALOG, WA_CATALOG, diag } from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { controllersView } from '../../run-controllers-service.js';
import type { SimulationService } from '../../sim-service.js';

export interface RunControllersRoutesOptions {
  service: SimulationService;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  cpuCommand: (
    id: string,
    action: 'run' | 'stop' | 'reset',
  ) => Promise<{ ok: boolean; code?: string; message?: string }>;
}

export function registerRunControllersRoutes(
  fastify: FastifyInstance,
  opts: RunControllersRoutesOptions,
): void {
  const { service, auth } = opts;
  const checkOrigin = (req: FastifyRequest, reply: FastifyReply): boolean => {
    const origin = req.headers.origin;
    if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
      void reply.status(403).send({
        error: diag(
          'WA-E001', 'error', `Origin '${origin}' không được phép cho lệnh controller`,
          undefined, WA_CATALOG.get('WA-E001')?.hint,
        ),
      });
      return false;
    }
    return true;
  };

  fastify.get('/api/v1/run/controllers', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    return controllersView(service);
  });

  fastify.post('/api/v1/run/controllers/:id/command', async (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
      const body = z
        .strictObject({ action: z.enum(['run', 'stop', 'reset']) })
        .parse(req.body);
      const view = controllersView(service);
      const item = view.items.find((c) => c.id === id);
      if (item === undefined) {
        return await reply.status(404).send({
          error: diag(
            'RUN-E005', 'error', `không có controller '${id}'`,
            undefined, RUN_CATALOG.get('RUN-E005')?.hint,
          ),
        });
      }
      const availability = item.actions.find((a) => a.action === body.action);
      if (availability?.available !== true) {
        return await reply.status(409).send({
          error: diag(
            'RUN-E005', 'error',
            `lệnh ${body.action} không khả dụng cho controller '${id}': ${availability?.reason ?? 'không rõ lý do'}`,
            undefined, RUN_CATALOG.get('RUN-E005')?.hint,
          ),
        });
      }
      if (item.kind === 'external') {
        const r = await opts.cpuCommand(id, body.action);
        if (!r.ok) {
          return await reply.status(422).send({
            error: diag(r.code ?? 'COM-E001', 'error', r.message ?? `lệnh CPU '${id}' lỗi`),
          });
        }
        service.recordExternal({
          kind: 'controller.runstop', source: 'api', applied: 'immediate',
          controller: id, action: body.action,
        });
      } else {
        const r = service.controllerCommand(id, body.action);
        if (!r.ok) {
          return await reply.status(409).send({
            error: diag(
              r.code ?? 'RUN-E005', 'error', r.message ?? `lệnh controller '${id}' lỗi`,
              undefined, RUN_CATALOG.get('RUN-E005')?.hint,
            ),
          });
        }
      }
      opts.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'controller.command', entity: id,
        detail: { command: body.action, kind: item.kind, via: 'api' },
      });
      return { ok: true, id, action: body.action, ...controllersView(service) };
    } catch (err) {
      if (err instanceof z.ZodError) {
        return await reply.status(400).send({
          error: diag(
            'WA-E001', 'error',
            `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
            undefined, WA_CATALOG.get('WA-E001')?.hint,
          ),
        });
      }
      throw err;
    }
  });
}
