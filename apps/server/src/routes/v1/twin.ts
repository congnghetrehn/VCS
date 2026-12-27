// REST /api/v1/twin — @vcs/server (M6 §12, P6.6.1 + P6.6.2 Q1–Q3 +
// P6.6.3 bookmark trạng thái xem).
// Read-only twin: GET scene/model/bookmarks mọi vai (viewTwin, DTO
// lọc internal phía server cho trainee/witness), mapping catalog
// engineer/instructor/witness (viewData, trainee 403), PUT định
// nghĩa/mapping/bookmarks + POST validate chỉ engineer
// (editDefinitions + origin như process/packs). KHÔNG route ghi
// tag/lệnh/journal/operator-log từ twin/behavior/mapping/bookmark
// cho bất kỳ vai nào.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  MAX_TWIN_BOOKMARKS,
  WA_CATALOG,
  diag,
  twinBehaviorSchema,
  twinBookmarkSchema,
  twinDiag,
} from '@vcs/schemas';
import { MAX_TWIN_YAML_BYTES } from '@vcs/twin';
import { requireAction, type AuthLite } from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import { TwinServiceError, type TwinService } from '../../twin-service.js';

export interface TwinRoutesOptions {
  twin: TwinService;
  auth: AuthLite;
  allowedOrigins?: readonly string[] | undefined;
  onChanged?: () => void;
}

const yamlSchema = z.string().min(1).max(MAX_TWIN_YAML_BYTES);
const putBodySchema = z.strictObject({
  yaml: yamlSchema,
  etag: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});
const validateBodySchema = z.strictObject({ yaml: yamlSchema });
const assignmentSchema = z.strictObject({
  equipment: z.string().min(1).max(128).nullable().optional(),
  tag: z.string().min(1).max(256).nullable().optional(),
  alarmId: z.string().min(1).max(128).nullable().optional(),
  unit: z.string().min(1).max(64).nullable().optional(),
  stateRule: z
    .strictObject({
      op: z.enum(['gt', 'gte', 'lt', 'lte', 'eq', 'neq']),
      value: z.number().min(-1_000_000_000).max(1_000_000_000),
    })
    .nullable()
    .optional(),
  modelInstance: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/).nullable().optional(),
  modelNode: z.string().min(1).max(256).nullable().optional(),
});
const mappingValidateBodySchema = z.strictObject({
  nodeId: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
  assignment: assignmentSchema,
});
const mappingPutBodySchema = z.strictObject({
  etag: z.string().regex(/^[0-9a-f]{64}$/),
  nodeId: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
  assignment: assignmentSchema,
  confirmed: z.boolean(),
});
const behaviorPutBodySchema = z.strictObject({
  etag: z.string().regex(/^[0-9a-f]{64}$/),
  behavior: twinBehaviorSchema,
  confirmed: z.boolean(),
});
const modelQuerySchema = z.strictObject({
  instance: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/).optional(),
});
const bookmarksPutBodySchema = z.strictObject({
  etag: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  bookmarks: z.array(twinBookmarkSchema).max(MAX_TWIN_BOOKMARKS),
});

function sendError(reply: FastifyReply, err: unknown, zodCode = 'TWN-E001'): void {
  if (err instanceof TwinServiceError) {
    void reply
      .status(err.status)
      .send({ error: err.diagnostics[0], diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: twinDiag(
        zodCode,
        `tham số twin không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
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
        `Origin '${origin}' không được phép cho thao tác twin`,
        undefined,
        WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return false;
  }
  return true;
}

export function registerTwinRoutes(
  fastify: FastifyInstance,
  opts: TwinRoutesOptions,
): void {
  fastify.get('/api/v1/twin', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewTwin', req, reply);
    if (ctx === undefined) return;
    try {
      return await opts.twin.readScene(ctx.role);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.put('/api/v1/twin', { bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = putBodySchema.parse(req.body);
      const dto = await opts.twin.writeScene(body.yaml, body.etag, ctx);
      opts.onChanged?.();
      return dto;
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/twin/validate', { bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = validateBodySchema.parse(req.body);
      return await opts.twin.validateYaml(body.yaml);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/twin/mapping-catalog', async (req, reply) => {
    // viewData: engineer/instructor/witness; trainee 403 (không thấy
    // catalog/gợi ý mapping, DTO twin của trainee đã lọc internal).
    const ctx = requireAction(opts.auth, 'viewData', req, reply);
    if (ctx === undefined) return;
    try {
      return await opts.twin.mappingCatalog(ctx.role);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/twin/mapping/validate', { bodyLimit: 64 * 1024 }, async (req, reply) => {
    const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = mappingValidateBodySchema.parse(req.body);
      return await opts.twin.validateMapping(body.nodeId, body.assignment);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.put('/api/v1/twin/mapping', { bodyLimit: 64 * 1024 }, async (req, reply) => {
    const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = mappingPutBodySchema.parse(req.body);
      const dto = await opts.twin.writeMapping(
        body.etag,
        body.nodeId,
        body.assignment,
        body.confirmed,
        ctx,
      );
      opts.onChanged?.();
      return dto;
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.put('/api/v1/twin/behavior', { bodyLimit: 64 * 1024 }, async (req, reply) => {
    // Ghi behavior draft đã xác nhận (P6.6.4): chỉ engineer
    // (editDefinitions); gợi ý không tự ghi, confirmed bắt buộc ở service.
    const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = behaviorPutBodySchema.parse(req.body);
      const dto = await opts.twin.writeBehavior(
        body.etag,
        body.behavior,
        body.confirmed,
        ctx,
      );
      opts.onChanged?.();
      return dto;
    } catch (err) {
      sendError(reply, err, 'TWN-E008');
      return;
    }
  });

  fastify.get('/api/v1/twin/bookmarks', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewTwin', req, reply);
    if (ctx === undefined) return;
    try {
      return await opts.twin.readBookmarks(ctx.role);
    } catch (err) {
      sendError(reply, err, 'TWN-E009');
      return;
    }
  });

  fastify.put('/api/v1/twin/bookmarks', { bodyLimit: 512 * 1024 },
    async (req, reply) => {
      const ctx = requireAction(opts.auth, 'editDefinitions', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
      try {
        const body = bookmarksPutBodySchema.parse(req.body);
        const dto = await opts.twin.writeBookmarks(body.bookmarks, body.etag, ctx);
        opts.onChanged?.();
        return dto;
      } catch (err) {
        sendError(reply, err, 'TWN-E009');
        return;
      }
    },
  );

  fastify.get('/api/v1/twin/model', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewTwin', req, reply);
    if (ctx === undefined) return;
    try {
      const query = modelQuerySchema.parse(req.query ?? {});
      const { bytes, etag } = await opts.twin.modelBytes(ctx.role, query.instance);
      const ifNoneMatch = req.headers['if-none-match'];
      void reply.header('etag', `"${etag}"`);
      void reply.header('cache-control', 'private, no-cache');
      if (ifNoneMatch === `"${etag}"` || ifNoneMatch === etag) {
        await reply.status(304).send();
        return;
      }
      void reply.header('content-type', 'model/gltf-binary');
      void reply.header('content-length', String(bytes.length));
      await reply.send(bytes);
      return;
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });
}
