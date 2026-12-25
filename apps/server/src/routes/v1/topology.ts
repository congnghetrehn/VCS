// REST /api/v1/data/topology — @vcs/server (M6 §7.2, P6.1.4):
// xem/gợi ý viewData (engineer/witness/instructor; trainee 403 —
// OQ-487), lưu editDefinitions (chỉ engineer) + origin + etag + audit
// topology.saved. Params hàng loạt ở cùng file (commit 3).

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  diag,
  equipmentParamsBodySchema,
  topologySaveBodySchema,
  topologySuggestBodySchema,
  WA_CATALOG,
} from '@vcs/schemas';
import { requireAction, type AuditSink, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { TopologyServiceError, type TopologyService } from '../../topology-service.js';
import {
  EquipmentParamsError,
  type EquipmentParamsService,
} from '../../equipment-params-service.js';

export interface TopologyRoutesOptions {
  topology: TopologyService;
  equipmentParams?: EquipmentParamsService;
  auth: AuthLite;
  audit?: AuditSink;
  allowedOrigins?: readonly string[];
  onChanged?: () => void;
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof EquipmentParamsError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof TopologyServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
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
  opts: TopologyRoutesOptions,
  req: FastifyRequest,
  reply: FastifyReply,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag('WA-E001', 'error', `Origin '${origin}' không được phép cho thao tác topology`,
        undefined, WA_CATALOG.get('WA-E001')?.hint),
    });
    return false;
  }
  return true;
}

export function registerTopologyRoutes(fastify: FastifyInstance, opts: TopologyRoutesOptions): void {
  const { topology, auth } = opts;

  fastify.get('/api/v1/data/topology', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return topology.get();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.put('/api/v1/data/topology', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts, req, reply)) return;
    try {
      const body = topologySaveBodySchema.parse(req.body);
      const result = topology.save(body.topology, body.etag);
      opts.audit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'topology.saved',
        entity: `topology:${topology.topologyPath}`,
        detail: {
          path: topology.topologyPath,
          nodes: result.topology.nodes.length,
          edges: result.topology.edges.length,
          nodesAdded: result.nodesAdded,
          nodesRemoved: result.nodesRemoved,
          edgesAdded: result.edgesAdded,
          edgesRemoved: result.edgesRemoved,
          oldHash: result.oldHash,
          newHash: result.newHash,
        },
      });
      opts.onChanged?.();
      return {
        ok: true,
        topology: result.topology,
        etag: result.etag,
        diagnostics: result.diagnostics,
        nodesAdded: result.nodesAdded,
        nodesRemoved: result.nodesRemoved,
        edgesAdded: result.edgesAdded,
        edgesRemoved: result.edgesRemoved,
      };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  // Params hàng loạt (P6.1.4): engineer + origin + audit khi có ghi.
  const equipmentParams = opts.equipmentParams;
  if (equipmentParams !== undefined) {
    fastify.post('/api/v1/plant/equipment/params', (req, reply) => {
      const ctx = requireAction(auth, 'editDefinitions', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts, req, reply)) return;
      try {
        const body = equipmentParamsBodySchema.parse(req.body);
        const result = equipmentParams.apply(body.edits, body.etag);
        if (result.written) {
          opts.audit?.({
            actor: ctx.actor,
            role: ctx.role,
            action: 'equipment.params.updated',
            entity: 'equipment:params',
            detail: {
              changes: result.changes.map((c) => ({
                equipment: c.equipment,
                param: c.param,
                oldValue: c.oldValue ?? null,
                newValue: c.newValue ?? null,
                defaultValue: c.defaultValue ?? null,
                reset: c.reset,
              })),
              oldHash: result.oldHash,
              newHash: result.newHash,
            },
          });
          opts.onChanged?.();
        }
        return {
          ok: true,
          equipment: result.equipment,
          changes: result.changes,
          diagnostics: result.diagnostics,
          etag: result.etag,
          written: result.written,
        };
      } catch (err) {
        sendError(reply, err);
        return undefined;
      }
    });
  }

  fastify.post('/api/v1/data/topology/suggest', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const body = topologySuggestBodySchema.parse(req.body ?? undefined);
      return topology.suggest(body?.topology);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
