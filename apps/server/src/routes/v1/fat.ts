// REST /api/v1/fat/* — @vcs/server (M6 §9.8/§9.10, P6.3.7 Q1–Q3=A):
// xem viewData (engineer/witness/instructor; trainee 403), procedure/
// session/deviation duyệt chỉ engineer (editDefinitions), ghi kết quả
// engineer, witness tạo punch/bình luận/evidence (createPunch/signFat)
// không sửa kết quả/procedure, instructor chỉ xem. WS topic
// fat:<sessionId> phát từ FatService qua EventBus.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  FAT_CATALOG,
  diag,
  fatDeviationCreateBodySchema,
  fatDeviationDecideBodySchema,
  fatEvidenceInputSchema,
  fatImportCommitBodySchema,
  fatImportPreviewBodySchema,
  fatProcedureSaveBodySchema,
  fatProcedureValidateBodySchema,
  fatPunchCommentBodySchema,
  fatPunchCreateBodySchema,
  fatPunchTransitionBodySchema,
  fatResultWriteBodySchema,
  fatSessionCreateBodySchema,
  fatSessionReadyBodySchema,
  type Action,
} from '@vcs/schemas';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { FatServiceError, type FatActor, type FatService } from '../../fat-service.js';

export interface FatRoutesOptions {
  fat: FatService;
  auth: AuthLite;
  allowedOrigins?: readonly string[];
  onChanged?: () => void;
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof FatServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'FAT-E019', 'error',
        `tham số FAT không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined, FAT_CATALOG.get('FAT-E019')?.hint,
      ),
    });
    return;
  }
  throw err;
}

export function registerFatRoutes(fastify: FastifyInstance, opts: FatRoutesOptions): void {
  const { fat, auth } = opts;

  const guard = (
    action: Action,
    req: FastifyRequest,
    reply: FastifyReply,
    write = false,
  ): FatActor | undefined => {
    const ctx = requireAction(auth, action, req, reply);
    if (ctx === undefined) return undefined;
    if (write) {
      const origin = req.headers.origin;
      if (origin !== undefined && !isOriginAllowed(origin, opts.allowedOrigins ?? [])) {
        void reply.status(403).send({
          error: diag(
            'FAT-E019', 'error',
            `Origin '${origin}' không được phép cho thao tác FAT`,
            undefined, FAT_CATALOG.get('FAT-E019')?.hint,
          ),
        });
        return undefined;
      }
    }
    return { actor: ctx.actor, role: ctx.role };
  };

  const handle = async (
    reply: FastifyReply,
    fn: () => unknown,
    status = 200,
  ): Promise<unknown> => {
    try {
      const result = await fn();
      if (status !== 200) void reply.status(status);
      return result;
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  };

  // --- Procedures F1 ---
  fastify.get('/api/v1/fat/procedures', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    return handle(reply, () => ({ items: fat.listProcedures() }));
  });
  fastify.get('/api/v1/fat/procedures/:id', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, () => fat.getProcedure(id));
  });
  fastify.post('/api/v1/fat/procedures/validate', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    return handle(reply, () => {
      const body = fatProcedureValidateBodySchema.parse(req.body ?? {});
      const result = fat.validateProcedureInput(body.procedure);
      return { diagnostics: result.diagnostics, valid: !result.diagnostics.some((d) => d.severity === 'error') };
    });
  });
  fastify.post('/api/v1/fat/procedures', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    return handle(reply, () => {
      const body = fatProcedureSaveBodySchema.parse(req.body ?? {});
      const saved = fat.saveProcedure(body.procedure, body.etag, actor);
      opts.onChanged?.();
      return saved;
    }, 201);
  });
  fastify.put('/api/v1/fat/procedures/:id', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, () => {
      const body = fatProcedureSaveBodySchema.parse(req.body ?? {});
      const procId = (body.procedure as { id?: unknown } | null)?.id;
      if (procId !== id) {
        throw new FatServiceError(400, [diag(
          'FAT-E007', 'error',
          `id trên URL '${id}' khác id procedure '${String(procId)}' — không ghi chéo procedure`,
          undefined, FAT_CATALOG.get('FAT-E007')?.hint,
        )]);
      }
      const saved = fat.saveProcedure(body.procedure, body.etag, actor);
      opts.onChanged?.();
      return saved;
    });
  });
  fastify.delete('/api/v1/fat/procedures/:id', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    const q = req.query as { etag?: string };
    return handle(reply, () => {
      fat.deleteProcedure(id, q.etag ?? (req.headers['if-match']), actor);
      opts.onChanged?.();
      return { deleted: id };
    });
  });
  fastify.post('/api/v1/fat/import/preview', { bodyLimit: 70 * 1024 * 1024 }, (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    return handle(reply, async () => {
      const body = fatImportPreviewBodySchema.parse(req.body ?? {});
      return fat.importPreview(body, actor);
    });
  });
  fastify.post('/api/v1/fat/import/commit', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    return handle(reply, () => {
      const body = fatImportCommitBodySchema.parse(req.body ?? {});
      const saved = fat.importCommit(body.token, body.etag, actor);
      opts.onChanged?.();
      return saved;
    }, 201);
  });
  fastify.get('/api/v1/fat/punch-config', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    return handle(reply, () => fat.punchConfig());
  });
  fastify.get('/api/v1/fat/dashboard', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    return handle(reply, () => fat.dashboard());
  });

  // --- Sessions ---
  fastify.get('/api/v1/fat/sessions', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    const q = req.query as { state?: string };
    return handle(reply, async () => ({ items: await fat.listSessions(q.state) }));
  });
  fastify.post('/api/v1/fat/sessions', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    return handle(reply, async () => {
      const body = fatSessionCreateBodySchema.parse(req.body ?? {});
      return fat.createSession(body, actor);
    }, 201);
  });
  fastify.get('/api/v1/fat/sessions/:id', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, () => fat.sessionDetail(id));
  });
  fastify.get('/api/v1/fat/sessions/:id/export', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, () => fat.exportSession(id));
  });
  for (const to of ['ready', 'running', 'completed', 'signed', 'closed'] as const) {
    fastify.post(`/api/v1/fat/sessions/:id/${to}`, (req, reply) => {
      const actor = guard('editDefinitions', req, reply, true);
      if (actor === undefined) return undefined;
      const { id } = req.params as { id: string };
      return handle(reply, async () => {
        if (to === 'ready') {
          const body = fatSessionReadyBodySchema.parse(req.body ?? {});
          return fat.readySession(id, body.baselineId, actor);
        }
        return fat.transitionSession(id, to, actor);
      });
    });
  }
  fastify.post('/api/v1/fat/sessions/:id/results', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, async () => {
      const body = fatResultWriteBodySchema.parse(req.body ?? {});
      return fat.writeResult(id, body, actor);
    }, 201);
  });
  fastify.post('/api/v1/fat/sessions/:id/evidence', (req, reply) => {
    const actor = guard('signFat', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, async () => {
      fat.assertSessionExists(id);
      const body = fatEvidenceInputSchema.parse(req.body ?? {});
      return fat.uploadEvidence(body, actor);
    }, 201);
  });
  fastify.post('/api/v1/fat/sessions/:id/deviations', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, () => {
      const body = fatDeviationCreateBodySchema.parse(req.body ?? {});
      return fat.createDeviation(id, body.stepId, body.reason, actor);
    }, 201);
  });
  fastify.post('/api/v1/fat/deviations/:id/decide', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, () => {
      const body = fatDeviationDecideBodySchema.parse(req.body ?? {});
      return fat.decideDeviation(id, body.decision, body.reason, actor);
    });
  });

  // --- Punch F4 ---
  fastify.get('/api/v1/fat/punch', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    const q = req.query as { status?: string; severity?: string };
    return handle(reply, () => ({
      items: fat.listPunch({
        ...(q.status !== undefined ? { status: q.status } : {}),
        ...(q.severity !== undefined ? { severity: q.severity } : {}),
      }),
    }));
  });
  fastify.post('/api/v1/fat/punch', (req, reply) => {
    const actor = guard('createPunch', req, reply, true);
    if (actor === undefined) return undefined;
    return handle(reply, () => {
      const body = fatPunchCreateBodySchema.parse(req.body ?? {});
      return fat.createPunch(body, actor);
    }, 201);
  });
  fastify.get('/api/v1/fat/punch/:id', (req, reply) => {
    if (guard('viewData', req, reply) === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, () => fat.getPunch(id));
  });
  fastify.post('/api/v1/fat/punch/:id/transition', (req, reply) => {
    const actor = guard('editDefinitions', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, () => {
      const body = fatPunchTransitionBodySchema.parse(req.body ?? {});
      return fat.transitionPunch(id, body, actor);
    });
  });
  fastify.post('/api/v1/fat/punch/:id/comment', (req, reply) => {
    const actor = guard('createPunch', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, () => {
      const body = fatPunchCommentBodySchema.parse(req.body ?? {});
      return fat.commentPunch(id, body.comment, actor);
    });
  });
  fastify.post('/api/v1/fat/punch/:id/evidence', (req, reply) => {
    const actor = guard('createPunch', req, reply, true);
    if (actor === undefined) return undefined;
    const { id } = req.params as { id: string };
    return handle(reply, async () => {
      const body = fatEvidenceInputSchema.parse(req.body ?? {});
      return fat.addPunchEvidence(id, body, actor);
    });
  });
}
