// REST /api/v1/packs/* — @vcs/server (M6 §11.4/§14, P6.5.1 Q3=A).
// Quyền ép phía server từng route: list/detail mọi vai đã xác thực
// nhưng trainee bị rút gọn/ẩn ở service (chỉ pack đã bật, pack chưa
// bật 404 như không tồn tại); content/project-files viewPacks
// (engineer/witness/instructor); install/enable/disable/remove/
// upgrade/create managePacks (chỉ engineer). Route ghi kiểm origin
// như training/fat. Zip upload base64 JSON trần 90MB body (zip ≤64MiB
// kiểm ở @vcs/packs) như package verify.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { PackError } from '@vcs/packs';
import { WA_CATALOG, diag, packDiag } from '@vcs/schemas';
import {
  AuthError,
  authenticateRequest,
  requireAction,
  sendAuthError,
  type AuthContext,
  type AuthLite,
} from '../../auth.js';
import { isOriginAllowed } from '../../config.js';
import type { PacksService } from '../../packs-service.js';

export interface PacksRoutesOptions {
  packs: PacksService;
  auth: AuthLite;
  allowedOrigins?: readonly string[] | undefined;
  onChanged?: () => void;
}

const installBodySchema = z.strictObject({
  target: z.enum(['workspace', 'project']),
  zipBase64: z.string().min(1).max(90 * 1024 * 1024).optional(),
  dir: z.string().min(1).max(1024).optional(),
});
const upgradePreviewBodySchema = z.strictObject({
  zipBase64: z.string().min(1).max(90 * 1024 * 1024).optional(),
  dir: z.string().min(1).max(1024).optional(),
});
const upgradeApplyBodySchema = z.strictObject({
  previewHash: z.string().regex(/^[0-9a-f]{64}$/),
});
const createBodySchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
  version: z.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/),
  title: z.strictObject({
    vi: z.string().min(1).max(500),
    en: z.string().min(1).max(500),
  }),
  description: z
    .strictObject({ vi: z.string().min(1).max(500), en: z.string().min(1).max(500) })
    .optional(),
  files: z.array(z.string().min(1).max(512)).min(1).max(2000),
});
const contentQuerySchema = z.object({ path: z.string().min(1).max(512) });

function sendError(reply: FastifyReply, err: unknown): void {
  if (err instanceof PackError) {
    void reply.status(err.status).send({ error: err.diagnostic, diagnostics: [err.diagnostic] });
    return;
  }
  if (err instanceof z.ZodError) {
    void reply.status(400).send({
      error: packDiag(
        'PCK-E010',
        `tham số packs không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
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
        `Origin '${origin}' không được phép cho thao tác packs`,
        undefined,
        WA_CATALOG.get('WA-E001')?.hint,
      ),
    });
    return false;
  }
  return true;
}

/** Xác thực mọi vai (trainee list/detail rút gọn ở service). */
function authenticate(
  auth: AuthLite,
  req: FastifyRequest,
  reply: FastifyReply,
): AuthContext | undefined {
  try {
    return authenticateRequest(auth, req);
  } catch (err) {
    if (err instanceof AuthError) {
      sendAuthError(reply, err);
      return undefined;
    }
    throw err;
  }
}

function zipFromBase64(zipBase64: string): Buffer {
  // Base64 sai ký tự bị Buffer.from bỏ qua lặng — kiểm charset trước.
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(zipBase64.replace(/\s/g, ''))) {
    throw new PackError('PCK-E010', 'zipBase64 không phải base64 hợp lệ', 400);
  }
  return Buffer.from(zipBase64, 'base64');
}

export function registerPacksRoutes(fastify: FastifyInstance, opts: PacksRoutesOptions): void {
  fastify.get('/api/v1/packs', async (req, reply) => {
    const ctx = authenticate(opts.auth, req, reply);
    if (ctx === undefined) return;
    try {
      return await opts.packs.list(ctx.role);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/packs/project-files', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'managePacks', req, reply);
    if (ctx === undefined) return;
    try {
      return { files: await opts.packs.projectFiles() };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/packs/:id', async (req, reply) => {
    const ctx = authenticate(opts.auth, req, reply);
    if (ctx === undefined) return;
    try {
      const { id } = req.params as { id: string };
      return await opts.packs.detail(decodeURIComponent(id), ctx.role);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.get('/api/v1/packs/:id/content', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'viewPacks', req, reply);
    if (ctx === undefined) return;
    try {
      const { id } = req.params as { id: string };
      const query = contentQuerySchema.parse(req.query);
      return await opts.packs.content(decodeURIComponent(id), query.path);
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/packs/install', { bodyLimit: 92 * 1024 * 1024 },
    async (req, reply) => {
      const ctx = requireAction(opts.auth, 'managePacks', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
      try {
        const body = installBodySchema.parse(req.body);
        const detail = await opts.packs.install(
          {
            target: body.target,
            ...(body.zipBase64 !== undefined ? { zip: zipFromBase64(body.zipBase64) } : {}),
            ...(body.dir !== undefined ? { dir: body.dir } : {}),
          },
          ctx,
        );
        opts.onChanged?.();
        void reply.status(201);
        return detail;
      } catch (err) {
        sendError(reply, err);
        return;
      }
    },
  );

  const lockAction =
    (action: 'enable' | 'disable' | 'remove') =>
    async (req: FastifyRequest, reply: FastifyReply) => {
      const ctx = requireAction(opts.auth, 'managePacks', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
      try {
        const { id } = req.params as { id: string };
        const packId = decodeURIComponent(id);
        const detail =
          action === 'enable'
            ? await opts.packs.enable(packId, ctx)
            : action === 'disable'
              ? await opts.packs.disable(packId, ctx)
              : await opts.packs.removeFromLock(packId, ctx);
        opts.onChanged?.();
        return detail;
      } catch (err) {
        sendError(reply, err);
        return;
      }
    };
  fastify.post('/api/v1/packs/:id/enable', lockAction('enable'));
  fastify.post('/api/v1/packs/:id/disable', lockAction('disable'));
  fastify.post('/api/v1/packs/:id/remove', lockAction('remove'));

  fastify.post('/api/v1/packs/:id/upgrade/preview', { bodyLimit: 92 * 1024 * 1024 },
    async (req, reply) => {
      const ctx = requireAction(opts.auth, 'managePacks', req, reply);
      if (ctx === undefined) return;
      if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
      try {
        const { id } = req.params as { id: string };
        const body = upgradePreviewBodySchema.parse(req.body);
        return await opts.packs.upgradePreview(decodeURIComponent(id), {
          ...(body.zipBase64 !== undefined ? { zip: zipFromBase64(body.zipBase64) } : {}),
          ...(body.dir !== undefined ? { dir: body.dir } : {}),
        });
      } catch (err) {
        sendError(reply, err);
        return;
      }
    },
  );

  fastify.post('/api/v1/packs/:id/upgrade', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'managePacks', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const { id } = req.params as { id: string };
      const body = upgradeApplyBodySchema.parse(req.body);
      const detail = await opts.packs.upgradeApply(
        decodeURIComponent(id),
        body.previewHash,
        ctx,
      );
      opts.onChanged?.();
      return detail;
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });

  fastify.post('/api/v1/packs/create', async (req, reply) => {
    const ctx = requireAction(opts.auth, 'managePacks', req, reply);
    if (ctx === undefined) return;
    if (!checkOrigin(opts.allowedOrigins, req, reply)) return;
    try {
      const body = createBodySchema.parse(req.body);
      const created = await opts.packs.create(
        {
          id: body.id,
          version: body.version,
          title: body.title,
          ...(body.description !== undefined ? { description: body.description } : {}),
          files: body.files,
        },
        ctx,
      );
      opts.onChanged?.();
      return {
        filename: created.filename,
        zipBase64: created.zip.toString('base64'),
        size: created.zip.length,
      };
    } catch (err) {
      sendError(reply, err);
      return;
    }
  });
}
