// REST /api/v1/process/* — @vcs/server (M6 §11.1, P6.5.2 Q3=A;
// P6.5.3 Q1–Q3=A canvas lưu qua PUT cũ + shadow/historian).
// Quyền ép phía server từng route: xem viewProcess
// (engineer/witness/instructor), chạy step-test/golden/historian
// compare runProcess, ghi process.yaml + duyệt tay historian
// editDefinitions (chỉ engineer); trainee 403 mọi route (không thấy
// mô hình/golden/shadow). Route ghi/chạy kiểm origin như
// packs/training. Chưa modelApproved: mọi DTO mang
// modelApproved=false + PRC-W001, shadow chỉ đọc không ghi ngược,
// không dùng FAT/training official.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { WA_CATALOG, diag, processDiag } from '@vcs/schemas';
import { MAX_HISTORIAN_BYTES, MAX_PROCESS_YAML_BYTES } from '@vcs/process';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import {
  ProcessServiceError,
  type ProcessService,
} from '../../process-service.js';

export interface ProcessRoutesOptions {
  process: ProcessService;
  auth: AuthLite;
  allowedOrigins?: readonly string[] | undefined;
  onChanged?: () => void;
}

const yamlSchema = z.string().min(1).max(MAX_PROCESS_YAML_BYTES);
const putBodySchema = z.strictObject({
  yaml: yamlSchema,
  etag: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});
const validateBodySchema = z.strictObject({ yaml: yamlSchema });
const runBodySchema = z.strictObject({
  yaml: yamlSchema.optional(),
  durationMs: z.number().int().min(0).max(7 * 86_400_000),
  stepMs: z.number().int().min(1).max(60_000).optional(),
  seed: z.number().int().min(0).max(4_294_967_295).optional(),
  inputs: z
    .record(z.string().min(1).max(128), z.number())
    .refine((r) => Object.keys(r).length <= 512, 'tối đa 512 đầu vào')
    .optional(),
  series: z
    .record(
      z.string().min(1).max(128),
      z
        .array(
          z.strictObject({
            atMs: z.number().int().min(0).max(7 * 86_400_000),
            value: z.number(),
          }),
        )
        .max(10_000),
    )
    .refine((r) => Object.keys(r).length <= 512, 'tối đa 512 chuỗi đầu vào')
    .refine(
      (r) => Object.values(r).reduce((sum, points) => sum + points.length, 0) <= 200_000,
      'tổng điểm series tối đa 200000',
    )
    .optional(),
  probe: z.array(z.string().min(1).max(64)).max(512).optional(),
});

const historianMappingSchema = z.strictObject({
  timeColumn: z.string().min(1).max(256),
  timeUnit: z.enum(['s', 'ms', 'iso']),
  inputs: z
    .array(
      z.strictObject({
        column: z.string().min(1).max(256),
        name: z.string().min(1).max(128),
        unit: z.string().min(1).max(32),
      }),
    )
    .max(200),
  probes: z
    .array(
      z.strictObject({
        column: z.string().min(1).max(256),
        target: z.string().min(1).max(128),
        unit: z.string().min(1).max(32),
      }),
    )
    .min(1)
    .max(64),
});
const historianCompareBodySchema = z.strictObject({
  // Trần ký tự rộng hơn trần byte lõi (UTF-8 đa byte bị lõi chặn
  // PRC-E013 theo byte thật); bodyLimit route chặn payload thô.
  csv: z.string().min(1).max(MAX_HISTORIAN_BYTES),
  mapping: historianMappingSchema,
  stepMs: z.number().int().min(1).max(60_000).optional(),
  seed: z.number().int().min(0).max(4_294_967_295).optional(),
});
const historianReviewBodySchema = z.strictObject({
  csvSha256: z.string().regex(/^[0-9a-f]{64}$/),
  note: z.string().min(1).max(2000),
  summary: z
    .array(
      z.strictObject({
        target: z.string().min(1).max(128),
        rmse: z.number().min(0),
        maxAbsError: z.number().min(0),
        n: z.number().int().min(1).max(200_000),
      }),
    )
    .min(1)
    .max(64),
});

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof ProcessServiceError) {
    void reply
      .status(err.status)
      .send({ error: err.diagnostics[0], diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: processDiag(
        'PRC-E001',
        `tham số process không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      ),
    });
    return;
  }
  throw err;
}

function checkOrigin(
  allowedOrigins: readonly string[] | undefined,
  req: FastifyRequest,
  reply: FastifyReply,
): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && !isOriginAllowed(origin, allowedOrigins ?? [])) {
    void reply.status(403).send({
      error: diag(
        'WA-E001',
        'error',
        `Origin '${origin}' không được phép cho thao tác process`,
        undefined,
        WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return false;
  }
  return true;
}

export function registerProcessRoutes(
  fastify: FastifyInstance,
  opts: ProcessRoutesOptions,
): void {
  fastify.get('/api/v1/process', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewProcess', req, reply);
    if (ctx === undefined) return;
    try {
      return await opts.process.readGraph();
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.put('/api/v1/process', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = putBodySchema.parse(req.body);
      const dto = await opts.process.writeGraph(body.yaml, body.etag, ctx);
      opts.onChanged?.();
      return dto;
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/process/validate', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const ctx = requireAction(opts.auth, 'runProcess', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = validateBodySchema.parse(req.body);
      return opts.process.validateYaml(body.yaml);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/process/run', { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const ctx = requireAction(opts.auth, 'runProcess', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = runBodySchema.parse(req.body);
      return await opts.process.run(
        {
          durationMs: body.durationMs,
          ...(body.yaml !== undefined ? { yaml: body.yaml } : {}),
          ...(body.stepMs !== undefined ? { stepMs: body.stepMs } : {}),
          ...(body.seed !== undefined ? { seed: body.seed } : {}),
          ...(body.inputs !== undefined ? { inputs: body.inputs } : {}),
          ...(body.series !== undefined ? { series: body.series } : {}),
          ...(body.probe !== undefined ? { probe: body.probe } : {}),
        },
        ctx,
      );
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/process/shadow', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewProcess', req, reply);
    if (ctx === undefined) return;
    try {
      return opts.process.shadowDto();
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/process/historian/compare', { bodyLimit: 12 * 1024 * 1024 },
    async (req, reply) => {
      const ctx = requireAction(opts.auth, 'runProcess', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
      try {
        const body = historianCompareBodySchema.parse(req.body);
        return await opts.process.historianCompare(
          {
            csv: body.csv,
            mapping: body.mapping,
            ...(body.stepMs !== undefined ? { stepMs: body.stepMs } : {}),
            ...(body.seed !== undefined ? { seed: body.seed } : {}),
          },
          ctx,
        );
      } catch (err) {
        sendError(reply, err);
        return;
      }
    },
  );

  fastify.post('/api/v1/process/historian/review', { bodyLimit: 64 * 1024 },
    async (req, reply) => {
      const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
      try {
        const body = historianReviewBodySchema.parse(req.body);
        return opts.process.historianReview(body, ctx);
      } catch (err) {
        sendError(reply, err);
        return;
      }
    },
  );

  fastify.get('/api/v1/process/equipment-models', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewProcess', req, reply);
    if (ctx === undefined) return;
    try {
      return await opts.process.equipmentModels();
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/process/equipment-models/:id/golden', { bodyLimit: 64 * 1024 }, async (req, reply) => {
    const ctx = requireAction(opts.auth, 'runProcess', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      return await opts.process.runGolden(decodeURIComponent(id), ctx);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });
}
