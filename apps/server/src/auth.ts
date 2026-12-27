// AuthLite roles-lite — @vcs/server (M6 §3.4, P6.0.2 Q3).
// 4 vai engineer/witness/instructor/trainee, ma trận quyền ở
// @vcs/schemas `can()`. Token `vcs_<role>_<32 byte hex>`, chỉ lưu băm
// scrypt trong workspace.yaml; verify timingSafeEqual. Localhost không
// token = engineer; bind ngoài loopback không token vai nào → từ chối
// khởi động AUTH-E003; VCS_ADMIN_TOKEN ánh xạ engineer deprecated
// (AUTH-W001). Actor là nhãn tự khai — KHÔNG phải xác thực doanh nghiệp.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { parse as parseYaml } from 'yaml';
import {
  AUTH_CATALOG,
  ROLES,
  can,
  decodeActorHeader,
  diag,
  roleOfToken,
  workspaceConfigSchema,
  type Action,
  type Diagnostic,
  type Role,
} from '@vcs/schemas';

export class AuthError extends Error {
  readonly diagnostic: Diagnostic;
  readonly status: number;

  constructor(code: string, message: string, status = 401) {
    super(`${code}: ${message}`);
    this.name = 'AuthError';
    this.status = status;
    this.diagnostic = diag(
      code,
      AUTH_CATALOG.get(code)?.severity ?? 'error',
      message,
      undefined,
      AUTH_CATALOG.get(code)?.hint,
    );
  }
}

export interface AuthContext {
  role: Role;
  /** Nhãn tự khai (hiển thị/audit), không phải danh tính đã xác thực. */
  actor: string;
  via: 'token' | 'admin-token' | 'localhost';
}

export interface AuditSink {
  (entry: {
    actor: string;
    role: Role;
    action: string;
    entity: string;
    detail?: unknown;
  }): void;
}

export interface AuthLiteOptions {
  /** Băm scrypt theo vai (từ workspace.yaml hoặc tiêm vào khi test). */
  tokenHashes?: { [K in Role]?: string | undefined };
  /** VCS_ADMIN_TOKEN cũ → engineer deprecated. */
  adminToken?: string;
  /** Host bind của server (quyết định implicit engineer + AUTH-E003). */
  bindHost: string;
  onAudit?: AuditSink;
  /** Cảnh báo một lần khi admin token được dùng (AUTH-W001). */
  onAdminTokenUsed?: (d: Diagnostic) => void;
}

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 } as const;

/** Tạo token vai trò mới + băm scrypt để lưu workspace.yaml. */
export function generateRoleToken(role: Role): { token: string; hash: string } {
  const token = `vcs_${role}_${randomBytes(32).toString('hex')}`;
  return { token, hash: hashToken(token) };
}

/** Băm scrypt, tham số nằm trong chuỗi: scrypt$N$r$p$salt$hash (base64). */
export function hashToken(token: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(token, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  });
  return `scrypt$${String(SCRYPT.N)}$${String(SCRYPT.r)}$${String(SCRYPT.p)}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

/** Verify token với băm scrypt đã lưu, so sánh hằng thời gian. */
export function verifyTokenHash(token: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  // Chặn tham số độc hại trong config (DoS qua N khổng lồ).
  if (
    !Number.isInteger(N) || N < 1024 || N > 2 ** 20 || (N & (N - 1)) !== 0 ||
    !Number.isInteger(r) || r < 1 || r > 32 ||
    !Number.isInteger(p) || p < 1 || p > 16
  ) {
    return false;
  }
  const salt = Buffer.from(parts[4] as string, 'base64');
  const expected = Buffer.from(parts[5] as string, 'base64');
  if (salt.length === 0 || expected.length === 0 || expected.length > 128) return false;
  let derived: Buffer;
  try {
    derived = scryptSync(token, salt, expected.length, { N, r, p, maxmem: 256 * 1024 * 1024 });
  } catch {
    return false;
  }
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) {
    // Vẫn so sánh một lần để không lộ độ dài qua thời gian.
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

export function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '::1' || h.startsWith('127.');
}

export function isLoopbackAddress(address: string | undefined): boolean {
  if (address === undefined) return false;
  const a = address.toLowerCase().replace(/^::ffff:/, '');
  return a === '::1' || a.startsWith('127.');
}

export class AuthLite {
  readonly #tokenHashes: { [K in Role]?: string | undefined };
  readonly #adminToken: string | undefined;
  readonly #bindHost: string;
  #onAudit: AuditSink | undefined;
  readonly #onAdminTokenUsed: ((d: Diagnostic) => void) | undefined;
  #adminWarned = false;

  constructor(opts: AuthLiteOptions) {
    this.#tokenHashes = opts.tokenHashes ?? {};
    this.#adminToken = opts.adminToken;
    this.#bindHost = opts.bindHost;
    this.#onAudit = opts.onAudit;
    this.#onAdminTokenUsed = opts.onAdminTokenUsed;
  }

  /** Nối audit sink sau khi store mở (server mở DB sau assertCanBind). */
  setAuditSink(sink: AuditSink): void {
    this.#onAudit = sink;
  }

  get bindHost(): string {
    return this.#bindHost;
  }

  get hasAnyToken(): boolean {
    return (
      this.#adminToken !== undefined ||
      ROLES.some((role) => this.#tokenHashes[role] !== undefined)
    );
  }

  /** Bind ngoài loopback mà không token vai nào → AUTH-E003, không khởi động. */
  assertCanBind(): void {
    if (!isLoopbackHost(this.#bindHost) && !this.hasAnyToken) {
      throw new AuthError(
        'AUTH-E003',
        `bind '${this.#bindHost}' ngoài loopback nhưng chưa cấu hình token vai trò nào trong workspace.yaml`,
        500,
      );
    }
  }

  #auditAuthFail(actor: string, claimedRole: Role | undefined, reason: string): void {
    this.#onAudit?.({
      actor,
      // Vai ghi audit là vai khai trong token (chưa xác thực — detail nói rõ);
      // không khai được thì ghi vai thấp nhất làm placeholder.
      role: claimedRole ?? 'trainee',
      action: 'auth.fail',
      entity: 'auth',
      detail: { authenticated: false, claimedRole: claimedRole ?? null, reason },
    });
  }

  /**
   * Xác thực một kết nối/yêu cầu. Token sai → AUTH-E001 + audit auth.fail.
   * Không token: localhost (bind loopback hoặc địa chỉ nguồn loopback)
   * = engineer ngầm; ngoài loopback → AUTH-E001.
   */
  authenticate(input: {
    token?: string;
    actor?: string;
    remoteAddress?: string;
  }): AuthContext {
    const trimmed = input.actor?.trim();
    const actor = trimmed === undefined || trimmed === '' ? undefined : trimmed.slice(0, 100);
    if (input.token !== undefined && input.token !== '') {
      if (
        this.#adminToken !== undefined &&
        timingSafeStringEqual(input.token, this.#adminToken)
      ) {
        if (!this.#adminWarned) {
          this.#adminWarned = true;
          this.#onAdminTokenUsed?.(
            diag(
              'AUTH-W001',
              'warning',
              'VCS_ADMIN_TOKEN đã deprecated — đang ánh xạ sang vai engineer',
              undefined,
              AUTH_CATALOG.get('AUTH-W001')?.hint,
            ),
          );
        }
        return { role: 'engineer', actor: actor ?? 'admin-token', via: 'admin-token' };
      }
      const role = roleOfToken(input.token);
      const hash = role === undefined ? undefined : this.#tokenHashes[role];
      if (role !== undefined && hash !== undefined && verifyTokenHash(input.token, hash)) {
        return { role, actor: actor ?? role, via: 'token' };
      }
      this.#auditAuthFail(actor ?? 'unknown', role, 'token không hợp lệ');
      throw new AuthError('AUTH-E001', 'token vai trò không hợp lệ hoặc vai chưa cấu hình token');
    }
    if (isLoopbackHost(this.#bindHost) || isLoopbackAddress(input.remoteAddress)) {
      return { role: 'engineer', actor: actor ?? 'localhost', via: 'localhost' };
    }
    this.#auditAuthFail(actor ?? 'unknown', undefined, 'ngoài loopback không có token');
    throw new AuthError(
      'AUTH-E001',
      'kết nối ngoài loopback phải gửi token vai trò (Bearer / hello token)',
    );
  }

  /** Kiểm quyền theo ma trận §3.4; thiếu quyền → AUTH-E002 + audit. */
  requireRole(ctx: AuthContext, action: Action): void {
    if (!can(ctx.role, action)) {
      this.#onAudit?.({
        actor: ctx.actor,
        role: ctx.role,
        action: 'auth.forbidden',
        entity: action,
        detail: { authenticated: true, via: ctx.via },
      });
      throw new AuthError(
        'AUTH-E002',
        `vai '${ctx.role}' không có quyền '${action}' (ma trận docs/specs/M6-webapp-spec.md/§3.4)`,
        403,
      );
    }
  }
}

/**
 * Nạp workspace.yaml cạnh project (hoặc thư mục cha = workspace) nếu có.
 * Không có file → không token. File sai schema/YAML → AUTH-E004 dừng
 * khởi động (không âm thầm chạy không auth).
 */
export async function loadWorkspaceTokenHashes(
  projectDir: string,
): Promise<{ [K in Role]?: string | undefined }> {
  for (const dir of [projectDir, dirname(projectDir)]) {
    const path = join(dir, 'workspace.yaml');
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw new AuthError('AUTH-E004', `không đọc được '${path}': ${err instanceof Error ? err.message : String(err)}`, 500);
    }
    let parsed: unknown;
    try {
      parsed = parseYaml(text) as unknown;
    } catch (err) {
      throw new AuthError(
        'AUTH-E004',
        `'${path}' sai cú pháp YAML: ${err instanceof Error ? err.message : String(err)}`,
        500,
      );
    }
    const checked = workspaceConfigSchema.safeParse(parsed ?? {});
    if (!checked.success) {
      throw new AuthError(
        'AUTH-E004',
        `'${path}' sai schema workspace: ${checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        500,
      );
    }
    return checked.data.auth?.tokens ?? {};
  }
  return {};
}

// --- Fastify helpers ------------------------------------------------------------

/** Bearer token + actor header + địa chỉ nguồn từ một request Fastify. */
export function authenticateRequest(auth: AuthLite, req: FastifyRequest): AuthContext {
  const header = req.headers.authorization;
  const token =
    header !== undefined && header.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined;
  const actorHeader = req.headers['x-vcs-actor'];
  return auth.authenticate({
    ...(token !== undefined ? { token } : {}),
    ...(typeof actorHeader === 'string' ? { actor: decodeActorHeader(actorHeader) } : {}),
    remoteAddress: req.ip,
  });
}

export function sendAuthError(reply: FastifyReply, err: AuthError): void {
  void reply.status(err.status).send({ error: err.diagnostic });
}

/**
 * Guard route v1: xác thực + requireRole(action). Trả AuthContext khi
 * qua; khi lỗi đã gửi reply và trả undefined.
 */
export function requireAction(
  auth: AuthLite,
  action: Action,
  req: FastifyRequest,
  reply: FastifyReply,
): AuthContext | undefined {
  try {
    const ctx = authenticateRequest(auth, req);
    auth.requireRole(ctx, action);
    return ctx;
  } catch (err) {
    if (err instanceof AuthError) {
      sendAuthError(reply, err);
      return undefined;
    }
    throw err;
  }
}
