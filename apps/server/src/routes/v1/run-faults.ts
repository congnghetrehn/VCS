// REST /api/v1/run/faults — @vcs/server (M6 §8.2 RC-04, P6.2.4 Q3):
// xem viewData; tiêm/gỡ lỗi + preset injectFault (engineer/instructor);
// source/manual controlSim (engineer/instructor, cùng WS cũ); witness xem,
// trainee 403 (§3.4). Mọi thao tác qua SimulationService → journal
// (source=api) + audit append-only. Lịch lỗi là trạng thái phiên
// FaultManager; reset nêu số lịch mất qua GET counts + WS sim.command.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  RUN_CATALOG,
  WA_CATALOG,
  diag,
  faultRequestSchema,
  faultTimingSchema,
  sourceSpecSchema,
} from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import type { ServiceResult, SimulationService } from '../../sim-service.js';

export interface RunFaultsRoutesOptions {
  service: SimulationService;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  onChanged?: () => void;
}

function sendServiceError(reply: FastifyReply, r: ServiceResult): boolean {
  if (r.ok) return false;
  void reply.status(422).send({
    error: diag(r.code ?? 'PL-E001', 'error', r.message ?? 'thao tác lỗi thất bại'),
  });
  return true;
}

function sendBadRequest(reply: FastifyReply, err: unknown): void {
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'WA-E001', 'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined, WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return;
  }
  throw err;
}

export function registerRunFaultsRoutes(
  fastify: FastifyInstance,
  opts: RunFaultsRoutesOptions,
): void {
  const { service, auth } = opts;
  const checkOrigin = (req: FastifyRequest, reply: FastifyReply): boolean => {
    const origin = req.headers.origin;
    if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
      void reply.status(403).send({
        error: diag(
          'WA-E001', 'error', `Origin '${origin}' không được phép cho thao tác faults`,
          undefined, WA_CATALOG.get('WA-E001')?.hint,
        ),
      });
      return false;
    }
    return true;
  };

  fastify.get('/api/v1/run/faults', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    return service.runFaultsView();
  });

  fastify.post('/api/v1/run/faults/inject', (req, reply) => {
    const ctx = requireAction(auth, 'injectFault', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      const body = z.strictObject({ request: faultRequestSchema }).parse(req.body);
      const r = service.plantFaultInject(body.request, 'api');
      if (sendServiceError(reply, r)) return;
      opts.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'plant.fault.inject',
        entity: body.request.target.equipment,
        detail: { id: r.id ?? null, request: body.request, via: 'api' },
      });
      opts.onChanged?.();
      return { ok: true, id: r.id, faults: service.runFaultsView().faults };
    } catch (err) {
      sendBadRequest(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/faults/clear', (req, reply) => {
    const ctx = requireAction(auth, 'injectFault', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      const body = z.strictObject({ id: z.string().min(1) }).parse(req.body);
      const r = service.plantFaultClear(body.id, 'api');
      if (sendServiceError(reply, r)) return;
      opts.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'plant.fault.clear',
        entity: body.id, detail: { via: 'api' },
      });
      opts.onChanged?.();
      return { ok: true, id: body.id, faults: service.runFaultsView().faults };
    } catch (err) {
      sendBadRequest(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/faults/clear-all', (req, reply) => {
    const ctx = requireAction(auth, 'injectFault', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      z.strictObject({}).parse(req.body ?? {});
      const r = service.plantFaultClearAll('api');
      if (sendServiceError(reply, r)) return;
      opts.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'plant.fault.clearAll',
        entity: 'plant', detail: { cleared: r.cleared ?? 0, via: 'api' },
      });
      opts.onChanged?.();
      return { ok: true, cleared: r.cleared ?? 0, faults: service.runFaultsView().faults };
    } catch (err) {
      sendBadRequest(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/faults/preset', (req, reply) => {
    const ctx = requireAction(auth, 'injectFault', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      const body = z
        .strictObject({
          equipment: z.string().min(1),
          preset: z.string().min(1),
          when: faultTimingSchema.optional(),
        })
        .parse(req.body);
      const r = service.plantFaultPreset(body.equipment, body.preset, body.when, 'api');
      if (sendServiceError(reply, r)) return;
      opts.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'plant.fault.preset',
        entity: body.equipment,
        detail: { id: r.id ?? null, preset: body.preset, when: body.when ?? null, via: 'api' },
      });
      opts.onChanged?.();
      return { ok: true, id: r.id, faults: service.runFaultsView().faults };
    } catch (err) {
      sendBadRequest(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/faults/source', (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      // series-csv nhận diện tường minh để trả RUN-W001 thay vì WA-E001 mơ hồ.
      const raw = z
        .object({
          equipment: z.string().min(1),
          name: z.string().min(1).optional(),
          spec: z.looseObject({ kind: z.string().min(1) }),
        })
        .parse(req.body);
      if (raw.spec.kind === 'series-csv') {
        void reply.status(422).send({
          error: diag(
            'RUN-W001', 'warning',
            `source series CSV cho ${raw.equipment} chưa được engine hỗ trợ — dùng manual/const/ramp/sine/link`,
            undefined, RUN_CATALOG.get('RUN-W001')?.hint,
          ),
        });
        return;
      }
      const body = z
        .strictObject({
          equipment: z.string().min(1),
          name: z.string().min(1).optional(),
          spec: sourceSpecSchema,
        })
        .parse(req.body);
      const r = service.plantSourceSet(body.equipment, body.spec, body.name, 'api');
      if (sendServiceError(reply, r)) return;
      opts.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'plant.source.set',
        entity: body.equipment,
        detail: { name: body.name ?? null, spec: body.spec, via: 'api' },
      });
      opts.onChanged?.();
      return { ok: true, equipment: service.runFaultsView().equipment.find((e) => e.id === body.equipment) ?? null };
    } catch (err) {
      sendBadRequest(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/run/faults/manual', (req, reply) => {
    const ctx = requireAction(auth, 'controlSim', req, reply);
    if (ctx === undefined || !checkOrigin(req, reply)) return;
    try {
      const body = z
        .strictObject({
          equipment: z.string().min(1),
          name: z.string().min(1).optional(),
          value: z.union([z.number(), z.boolean()]),
        })
        .parse(req.body);
      const r = service.plantManualSet(body.equipment, body.value, body.name, 'api');
      if (sendServiceError(reply, r)) return;
      opts.audit?.({
        actor: ctx.actor, role: ctx.role, action: 'plant.manual.set',
        entity: body.equipment,
        detail: { name: body.name ?? null, value: body.value, via: 'api' },
      });
      opts.onChanged?.();
      return { ok: true, equipment: service.runFaultsView().equipment.find((e) => e.id === body.equipment) ?? null };
    } catch (err) {
      sendBadRequest(reply, err);
      return undefined;
    }
  });
}
