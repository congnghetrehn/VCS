// REST /api/v1/twin — @vcs/server (M6 §12, P6.6.1 Q2=A).
// Read-only twin: GET scene/model mọi vai (viewTwin, DTO lọc
// internal phía server cho trainee/witness), PUT định nghĩa +
// POST validate chỉ engineer (editDefinitions + origin như
// process/packs). KHÔNG route ghi tag/lệnh/journal/operator-log
// từ twin cho bất kỳ vai nào.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { WA_CATALOG, diag, twinDiag } from '@vcs/schemas';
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

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof TwinServiceError) {
    void reply
      .status(err.status)
      .send({ error: err.diagnostics[0], diagnostics: err.diagnostics });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: twinDiag(
        'TWN-E001',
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

  fastify.get('/api/v1/twin/model', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewTwin', req, reply);
    if (ctx === undefined) return;
    try {
      const { bytes, etag } = await opts.twin.modelBytes(ctx.role);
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
