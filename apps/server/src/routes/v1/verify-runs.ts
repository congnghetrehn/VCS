// REST /api/v1/verify/{dashboard,runs,compare,trend,flaky,gate} —
// @vcs/server (M6 §9.6, P6.3.5): xem viewData (engineer/witness/
// instructor; trainee 403), chạy run/Run gate/rerun engineer +
// instructor (controlSim, tiền lệ builder draft), waiver/xóa run chỉ
// engineer (editDefinitions) + origin + audit trong RunStoreService.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  VF_CATALOG,
  diag,
  gateEvaluateBodySchema,
  gateWaiverCreateBodySchema,
  gateWaiverRevokeBodySchema,
  verifyCompareBodySchema,
  verifyRunCreateBodySchema,
} from '@vcs/schemas';
import { newRecordId } from '@vcs/store';
import {
  AuthError,
  authenticateRequest,
  requireAction,
  sendAuthError,
  type AuthContext,
  type AuthLite,
} from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import type { JobService } from '../../jobs.js';
import type { ExecuteRunInput, RunStoreService } from '../../run-store-service.js';
import { VerifyServiceError } from '../../verify-service.js';

export interface VerifyRunsRoutesOptions {
  runStore: RunStoreService;
  auth: AuthLite;
  jobs?: JobService;
  allowedOrigins?: readonly string[];
}

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof VerifyServiceError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: diag(
        'VF-E014',
        'error',
        `tham số không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        undefined,
        VF_CATALOG.get('VF-E014')?.hint,
      ),
    });
    return;
  }
  throw err;
}

function originBlocked(
  req: FastifyRequest,
  reply: FastifyReply,
  allowedOrigins: readonly string[] | undefined,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag(
        'VF-E014',
        'error',
        `Origin '${origin}' không được phép cho thao tác runs/gate`,
        undefined,
        VF_CATALOG.get('VF-E014')?.hint,
      ),
    });
    return true;
  }
  return false;
}

export function registerVerifyRunsRoutes(
  fastify: FastifyInstance,
  opts: VerifyRunsRoutesOptions,
): void {
  const { runStore, auth } = opts;

  const requireRunRole = (
    req: FastifyRequest,
    reply: FastifyReply,
  ): AuthContext | undefined => {
    try {
      const ctx = authenticateRequest(auth, req);
      auth.requireRole(ctx, ctx.role === 'instructor' ? 'controlSim' : 'runTests');
      return ctx;
    } catch (err) {
      if (err instanceof AuthError) {
        sendAuthError(reply, err);
        return undefined;
      }
      throw err;
    }
  };

  const submitRun = (
    reply: FastifyReply,
    ctx: AuthContext,
    input: ExecuteRunInput,
    kind: string,
  ): unknown => {
    if (opts.jobs === undefined) {
      void reply.status(503).send({
        error: diag('VF-E014', 'error', 'chạy run chưa khả dụng: server chưa nối JobService', undefined, VF_CATALOG.get('VF-E014')?.hint),
      });
      return undefined;
    }
    const runId = newRecordId('run');
    const summary = opts.jobs.submit({
      kind,
      lane: 'sim',
      params: { runId, setIds: input.setIds ?? [], gate: input.gate === true },
      actor: ctx.actor,
      role: ctx.role,
      handler: async (jobCtx) => {
        const { run, results, gate } = await runStore.executeRun(input, {
          signal: jobCtx.signal,
          runId,
          onProgress: (done, total, lastId, lastStatus) => {
            jobCtx.progress(total === 0 ? 100 : (done / total) * 100, lastId);
            jobCtx.log(`${String(done)}/${String(total)} ${lastId}: ${lastStatus}`);
          },
        });
        return {
          result: {
            runId: run.id,
            status: run.status,
            summary: results.summary,
            ...(gate !== undefined ? { gate } : {}),
          },
        };
      },
    });
    void reply.status(202);
    return { jobId: summary.id, runId, status: summary.state };
  };

  fastify.get('/api/v1/verify/dashboard', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return runStore.dashboard();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/runs', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const q = req.query as Record<string, string | undefined>;
      let cursor: { started: string; id: string } | undefined;
      if (q['cursor'] !== undefined) {
        try {
          const parsed: unknown = JSON.parse(
            Buffer.from(q['cursor'], 'base64url').toString('utf8'),
          );
          if (
            typeof parsed !== 'object' || parsed === null ||
            typeof (parsed as Record<string, unknown>)['started'] !== 'string' ||
            typeof (parsed as Record<string, unknown>)['id'] !== 'string'
          ) {
            throw new Error('cursor shape');
          }
          cursor = parsed as { started: string; id: string };
        } catch {
          throw new VerifyServiceError(400, [
            diag('VF-E014', 'error', 'cursor runs không hợp lệ', undefined, VF_CATALOG.get('VF-E014')?.hint),
          ]);
        }
      }
      return runStore.listRuns({
        kind: 'test',
        limit: Math.min(Math.max(Number(q['limit'] ?? 50) || 50, 1), 500),
        ...(q['status'] !== undefined ? { status: q['status'] } : {}),
        ...(q['setId'] !== undefined ? { setId: q['setId'] } : {}),
        ...(q['controllerMode'] !== undefined ? { controllerMode: q['controllerMode'] } : {}),
        ...(q['actor'] !== undefined ? { actor: q['actor'] } : {}),
        ...(q['from'] !== undefined ? { from: q['from'] } : {}),
        ...(q['to'] !== undefined ? { to: q['to'] } : {}),
        ...(cursor !== undefined
          ? { beforeStarted: cursor.started, beforeId: cursor.id }
          : {}),
      });
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/runs/:id', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const { id } = req.params as { id: string };
      return runStore.getRunDetail(id);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/runs/:id/tests/:testId', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const { id, testId } = req.params as { id: string; testId: string };
      const detail = runStore.getRunDetail(id);
      const test = detail.tests.find((t) => t.testId === testId);
      if (test === undefined) {
        throw new VerifyServiceError(404, [
          diag('VF-E017', 'error', `run ${id} không có test ${testId}`, undefined, VF_CATALOG.get('VF-E017')?.hint),
        ]);
      }
      return {
        test,
        expectations: detail.expectations.filter((e) => e.testId === testId),
        traces: detail.traces.filter((t) => t.testId === testId),
      };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/runs/:id/artifacts/:kind', async (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const { id, kind } = req.params as { id: string; kind: string };
      const q = req.query as { testId?: string };
      const detail = runStore.getRunDetail(id);
      let artifactId: string | undefined;
      let filename = `${id}-${kind}`;
      let contentType = 'application/octet-stream';
      if (kind === 'results') {
        artifactId = detail.run.resultsArtifact;
        filename = `${id}-results.json`;
        contentType = 'application/json';
      } else if (kind === 'report' || kind === 'junit') {
        artifactId = detail.traces.find((t) => t.kind === kind)?.artifactId;
        filename = kind === 'report' ? `${id}-report.html` : `${id}-junit.xml`;
        contentType = kind === 'report' ? 'text/html; charset=utf-8' : 'application/xml';
      } else if (kind === 'trace') {
        artifactId = detail.traces.find(
          (t) => t.kind === 'trace' && t.testId === q.testId,
        )?.artifactId;
        filename = `${id}-${q.testId ?? 'trace'}-trace.json`;
        contentType = 'application/json';
      }
      if (artifactId === undefined) {
        throw new VerifyServiceError(404, [
          diag('VF-E017', 'error', `run ${id} không có artifact ${kind}`, undefined, VF_CATALOG.get('VF-E017')?.hint),
        ]);
      }
      const bytes = await runStore.artifactBytes(artifactId);
      // id/testId từ URL không được chèn quote/CRLF vào header.
      const safeFilename = filename.replace(/[^A-Za-z0-9._-]/g, '_');
      return await reply
        .header('Content-Type', contentType)
        .header('Content-Disposition', `attachment; filename="${safeFilename}"`)
        .send(bytes);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/runs', (req, reply) => {
    const ctx = requireRunRole(req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const body = verifyRunCreateBodySchema.parse(req.body ?? {});
      return submitRun(
        reply,
        ctx,
        {
          ...(body.files !== undefined ? { files: body.files } : {}),
          ...(body.setIds !== undefined ? { setIds: body.setIds } : {}),
          ...(body.testIds !== undefined ? { testIds: body.testIds } : {}),
          ...(body.seed !== undefined ? { seed: body.seed } : {}),
          ...(body.grep !== undefined ? { grep: body.grep } : {}),
          ...(body.tag !== undefined ? { tag: body.tag } : {}),
          actor: ctx.actor,
          role: ctx.role,
        },
        'verify-run',
      );
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/runs/:id/rerun-failed', (req, reply) => {
    const ctx = requireRunRole(req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const { id } = req.params as { id: string };
      const detail = runStore.getRunDetail(id);
      const failed = detail.tests
        .filter((t) => t.status === 'FAIL' || t.status === 'ERROR')
        .map((t) => t.testId);
      if (failed.length === 0) {
        throw new VerifyServiceError(422, [
          diag('VF-E017', 'error', `run ${id} không có test FAIL/ERROR để rerun`, undefined, VF_CATALOG.get('VF-E017')?.hint),
        ]);
      }
      return submitRun(
        reply,
        ctx,
        {
          testIds: failed,
          ...(detail.run.setIds !== undefined ? { setIds: detail.run.setIds } : {}),
          actor: ctx.actor,
          role: ctx.role,
          rerunOf: id,
        },
        'verify-rerun-failed',
      );
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.delete('/api/v1/verify/runs/:id', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const { id } = req.params as { id: string };
      runStore.deleteRun(id, ctx);
      return { ok: true, id };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/compare', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const body = verifyCompareBodySchema.parse(req.body);
      return runStore.compare(body.a, body.b);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/trend', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const q = req.query as Record<string, string | undefined>;
      return runStore.trend({
        ...(q['setId'] !== undefined ? { setId: q['setId'] } : {}),
        ...(q['controllerMode'] !== undefined ? { controllerMode: q['controllerMode'] } : {}),
        ...(q['baselineId'] !== undefined ? { baselineId: q['baselineId'] } : {}),
        ...(q['from'] !== undefined ? { from: q['from'] } : {}),
        ...(q['to'] !== undefined ? { to: q['to'] } : {}),
        limit: Math.min(Math.max(Number(q['limit'] ?? 200) || 200, 1), 1000),
      });
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/tests-summary', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return runStore.testsSummary();
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/flaky', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const q = req.query as { window?: string };
      return { items: runStore.flaky(Math.min(Math.max(Number(q.window ?? 10) || 10, 1), 100)) };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/gate/run', (req, reply) => {
    const ctx = requireRunRole(req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const config = runStore.dashboardConfig();
      return submitRun(
        reply,
        ctx,
        {
          setIds: config.coverage.gate.requiredSets,
          actor: ctx.actor,
          role: ctx.role,
          gate: true,
        },
        'verify-gate',
      );
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/gate/evaluate', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      const body = gateEvaluateBodySchema.parse(req.body ?? {});
      // Evaluate là đọc (viewData, gồm witness): không ghi audit
      // waiver.applied mỗi lần gọi — audit đó chỉ ở Run gate/CLI gate,
      // tránh spam audit log (gate độc lập).
      return runStore.evaluateGate({
        ...(body.runId !== undefined ? { runId: body.runId } : {}),
      });
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.get('/api/v1/verify/gate/waivers', (req, reply) => {
    if (requireAction(auth, 'viewData', req, reply) === undefined) return;
    try {
      return { items: runStore.listWaivers() };
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.post('/api/v1/verify/gate/waivers', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const body = gateWaiverCreateBodySchema.parse(req.body);
      void reply.status(201);
      return runStore.createWaiver(
        {
          scopeKind: body.scopeKind,
          scopeKey: body.scopeKey,
          reason: body.reason,
          ...(body.expires !== undefined ? { expires: body.expires } : {}),
        },
        ctx,
      );
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });

  fastify.delete('/api/v1/verify/gate/waivers/:id', (req, reply) => {
    const ctx = requireAction(auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (originBlocked(req, reply, opts.allowedOrigins)) return;
    try {
      const { id } = req.params as { id: string };
      const body = gateWaiverRevokeBodySchema.parse(req.body ?? {});
      return runStore.revokeWaiver(id, body.reason, ctx);
    } catch (err) {
      sendError(reply, err);
      return undefined;
    }
  });
}
