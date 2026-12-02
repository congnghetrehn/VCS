// OPC UA server — @vcs/comms (M4 §7).
// Đọc pull qua TagBroker + subscription do node-opcua sampling (§7.4), ghi
// qua broker.write(..., 'gateway') — KHÔNG ghi TagDB trực tiếp. Bảo mật +
// PKI theo §7.3 (Basic256Sha256, username, tự sinh chứng chỉ, Trust).
// Vòng đời §7.5: start() dựng address space từ broker.list() (lọc expose),
// stop() đóng sạch ≤ 3 s. Project có error diagnostics → không start.

import { createHash, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path/posix';
import { parse as parseYaml } from 'yaml';
import {
  DataType,
  DataValue,
  LocalizedText,
  makeAccessLevelFlag,
  MessageSecurityMode,
  OPCUAServer,
  RegisterServerMethod,
  SecurityPolicy,
  StatusCodes,
  UserTokenType,
  Variant,
  type INamespace,
  type StatusCode,
  type OPCUACertificateManager,
  type UAObject,
  type UAVariable,
} from 'node-opcua';
import { diag, type Diagnostic, type MemArea, type TagDef } from '@vcs/schemas';
import type { BrokerTag, TagBroker } from '@vcs/kernel';
import { matchGlob } from '../modbus/mapping.js';
import { toPosixPath } from '../posix-path.js';
import { AREA_FOLDER_NAMES, buildNodeIdMap, opcuaBrowsePath, simulationNodeId, splitTagSegments } from './nodeid.js';
import { coerceWriteValue, opcuaDataType, qualityToStatusCode, writeFailureToStatusCode } from './mapping.js';
import {
  effectiveNamespaceIndex,
  effectiveNamespaceUri,
  opcuaOverridesFileSchema,
  type OpcUaMappingOverride,
  type OpcUaServerConfig,
} from './config.js';
import {
  createCertificateManager,
  deleteCertificateFile,
  ensureServerCertificate,
  listCertificates,
  pkiPaths,
  rejectCertificateFile,
  serverApplicationUri,
  trustCertificateFile,
  type ListedCertificate,
} from './pki.js';

export type { ListedCertificate };

export type OpcUaGatewayState = 'stopped' | 'starting' | 'running' | 'error';

export interface OpcUaServerStats {
  state: OpcUaGatewayState;
  startedAtWallMs?: number;
  lastError?: string;
  /** Số session OPC UA đang mở. */
  clients: number;
  reads: number;
  writes: number;
  errors: number;
  subscriptions?: number;
  endpoint?: string;
  /** true khi chứng chỉ vừa được tạo/tạo lại ở lần start này. */
  pkiRegenerated?: boolean;
}

/** Ảnh chụp trạng thái mô phỏng cho 4 node Objects/VCS/Simulation (§7.1). */
export interface SimStateSnapshot {
  state: string;
  simTimeMs: number;
  stepCount: number;
  timeScale: number;
}

export const DEFAULT_SIM_STATE: SimStateSnapshot = {
  state: 'stopped',
  simTimeMs: 0,
  stepCount: 0,
  timeScale: 1,
};

export type OpcUaServerEvent =
  | { kind: 'started'; endpoint: string }
  | { kind: 'stopped' }
  | { kind: 'client-connected'; clients: number }
  | { kind: 'client-disconnected'; clients: number }
  | { kind: 'pki-regenerated'; reason: string };

export interface OpcUaServerOptions {
  broker: TagBroker;
  config: OpcUaServerConfig;
  /** Thư mục gốc dự án (tuyệt đối) — gốc cho .vcs/pki/<id>/ và comms/opcua-overrides.yaml. */
  projectDir: string;
  /** Gốc PKI (tuyệt đối, dạng posix) — mặc định <projectDir>/.vcs/pki; GatewayManager truyền ctx.pki.root. */
  pkiRoot?: string;
  /** TagDefs của project (chỉ cần opcua.nodeId từng tag); bỏ trống → không có ghi đè tags.yaml. */
  tagDefs?: readonly TagDef[];
  /** Ghi đè NodeId đã resolve (P4.6 đọc file); bỏ trống → server tự đọc comms/opcua-overrides.yaml. */
  overrides?: OpcUaMappingOverride[];
  readFile?: (path: string) => Promise<string>;
  /** §7.5: project có error diagnostics → từ chối start. */
  projectHasErrorDiagnostics?: boolean;
  /** Nguồn trạng thái mô phỏng cho Objects/VCS/Simulation (P4.6 nối SimulationService; mặc định stopped/0/0/1). */
  simState?: () => SimStateSnapshot;
  /** Móc ghi log verbose (P4.6 RingLog): gọi mỗi lần đọc/ghi một tag qua subscription/pull. */
  onRequest?: (e: { kind: 'read' | 'write'; tag: string }) => void;
  onDiagnostic?: (d: Diagnostic) => void;
  onEvent?: (e: OpcUaServerEvent) => void;
}

export type OpcUaServerErrorCode = 'COM-E001' | 'COM-E002' | 'COM-E003' | 'COM-E004' | 'COM-E010';

export class OpcUaServerError extends Error {
  readonly code: OpcUaServerErrorCode;
  readonly diagnostics: Diagnostic[];
  constructor(code: OpcUaServerErrorCode, message: string, diagnostics: Diagnostic[] = []) {
    super(message);
    this.name = 'OpcUaServerError';
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

export interface MappingRow {
  tag: string;
  nodeId: string;
  /** Đường dẫn browse trong cây Objects (P4.6, cho UI/CSV). */
  browsePath: string;
  dataType: string;
  accessLevel: 'read' | 'readwrite';
  area: MemArea;
  controller: string;
}

const POLICY_MAP: Record<string, SecurityPolicy> = {
  None: SecurityPolicy.None,
  Basic256Sha256: SecurityPolicy.Basic256Sha256,
  Aes128_Sha256_RsaOaep: SecurityPolicy.Aes128_Sha256_RsaOaep,
  Aes256_Sha256_RsaPss: SecurityPolicy.Aes256_Sha256_RsaPss,
};

const MODE_MAP: Record<string, MessageSecurityMode> = {
  None: MessageSecurityMode.None,
  Sign: MessageSecurityMode.Sign,
  SignAndEncrypt: MessageSecurityMode.SignAndEncrypt,
};

export class OpcUaServer {
  readonly id: string;
  readonly kind = 'opcua-server' as const;

  readonly #broker: TagBroker;
  readonly #config: OpcUaServerConfig;
  readonly #projectDir: string;
  readonly #pkiRoot: string;
  readonly #tagDefs: readonly TagDef[];
  readonly #overridesOpt: OpcUaMappingOverride[] | undefined;
  readonly #readFile: (path: string) => Promise<string>;
  readonly #projectHasErrorDiagnostics: boolean;
  readonly #simState: () => SimStateSnapshot;
  readonly #onRequest: ((e: { kind: 'read' | 'write'; tag: string }) => void) | undefined;
  readonly #onDiagnostic: ((d: Diagnostic) => void) | undefined;
  readonly #onEvent: ((e: OpcUaServerEvent) => void) | undefined;

  #server: OPCUAServer | undefined = undefined;
  #cm: OPCUACertificateManager | undefined = undefined;
  #state: OpcUaGatewayState = 'stopped';
  #startedAtWallMs: number | undefined = undefined;
  #lastError: string | undefined = undefined;
  #reads = 0;
  #writes = 0;
  #errors = 0;
  #port = 0;
  #endpoint: string | undefined = undefined;
  #pkiRegenerated = false;
  #nodeIds = new Map<string, string>();
  #variables = new Map<string, UAVariable>();
  #passwords = new Map<string, string>();

  constructor(opts: OpcUaServerOptions) {
    this.id = opts.config.id;
    this.#broker = opts.broker;
    this.#config = opts.config;
    this.#projectDir = toPosixPath(opts.projectDir);
    this.#pkiRoot = toPosixPath(opts.pkiRoot ?? join(this.#projectDir, '.vcs/pki'));
    this.#tagDefs = opts.tagDefs ?? [];
    this.#overridesOpt = opts.overrides;
    this.#readFile = opts.readFile ?? ((p: string) => fs.readFile(p, 'utf8'));
    this.#projectHasErrorDiagnostics = opts.projectHasErrorDiagnostics ?? false;
    this.#simState = opts.simState ?? (() => DEFAULT_SIM_STATE);
    this.#onRequest = opts.onRequest;
    this.#onDiagnostic = opts.onDiagnostic;
    this.#onEvent = opts.onEvent;
  }

  /** Cổng thực tế sau bind (config.port = 0 → OS cấp). */
  get port(): number {
    return this.#port;
  }

  get endpointUrl(): string | undefined {
    return this.#endpoint;
  }

  getNodeId(tagName: string): string | undefined {
    return this.#nodeIds.get(tagName);
  }

  nodeIds(): ReadonlyMap<string, string> {
    return this.#nodeIds;
  }

  status(): OpcUaServerStats {
    const s: OpcUaServerStats = {
      state: this.#state,
      clients: this.#server?.currentSessionCount ?? 0,
      reads: this.#reads,
      writes: this.#writes,
      errors: this.#errors,
    };
    if (this.#startedAtWallMs !== undefined) s.startedAtWallMs = this.#startedAtWallMs;
    if (this.#lastError !== undefined) s.lastError = this.#lastError;
    if (this.#server !== undefined) s.subscriptions = this.#server.currentSubscriptionCount;
    if (this.#endpoint !== undefined) s.endpoint = this.#endpoint;
    if (this.#pkiRegenerated) s.pkiRegenerated = true;
    return s;
  }

  endpoints(): string[] {
    return this.#endpoint === undefined ? [] : [this.#endpoint];
  }

  mappingRows(): MappingRow[] {
    const rows: MappingRow[] = [];
    for (const tag of this.#exposedTags()) {
      const nodeId = this.#nodeIds.get(tag.name);
      if (nodeId === undefined) continue;
      rows.push({
        tag: tag.name,
        nodeId,
        browsePath: opcuaBrowsePath(this.#config.nodeIdScheme, tag.controller, tag.area, tag.name),
        dataType: tag.type,
        accessLevel: tag.writable ? 'readwrite' : 'read',
        area: tag.area,
        controller: tag.controller,
      });
    }
    return rows;
  }

  async start(): Promise<void> {
    if (this.#state === 'running' || this.#state === 'starting') {
      throw new OpcUaServerError('COM-E001', `OPC UA server '${this.id}' đã chạy`);
    }
    this.#state = 'starting';
    this.#lastError = undefined;
    try {
      await this.#startInner();
      this.#state = 'running';
      this.#startedAtWallMs = Date.now();
      this.#onEvent?.({ kind: 'started', endpoint: this.#endpoint ?? '' });
    } catch (err) {
      this.#state = 'error';
      this.#lastError = err instanceof Error ? err.message : String(err);
      // Dọn server đã dựng dở (best-effort) để không rò socket/manager.
      const srv = this.#server;
      this.#server = undefined;
      if (srv !== undefined) await srv.shutdown(1000).catch(() => undefined);
      await this.#disposeServer().catch(() => undefined);
      throw err;
    }
  }

  async stop(): Promise<void> {
    if (this.#server === undefined) {
      this.#state = 'stopped';
      return;
    }
    const server = this.#server;
    this.#server = undefined;
    try {
      // node-opcua shutdown(timeout) CHỜ HẾT timeout trước khi ép đóng
      // (đo được: shutdown(3000) tốn 3011 ms) — grace 1000 ms là đủ cho
      // server rỗi; spec §7.5 yêu cầu stop ≤ 3 s.
      await server.shutdown(1000);
    } finally {
      await this.#disposeServer().catch(() => undefined);
      this.#state = 'stopped';
      this.#endpoint = undefined;
      this.#port = 0;
      this.#nodeIds = new Map();
      this.#variables = new Map();
      this.#onEvent?.({ kind: 'stopped' });
    }
  }

  // --- Trust API (§7.3, P4.6 Communications UI dùng) ---

  async listTrustedCertificates(): Promise<ListedCertificate[]> {
    if (this.#cm === undefined) return [];
    return listCertificates(this.#cm, 'trusted');
  }

  async listRejectedCertificates(): Promise<ListedCertificate[]> {
    if (this.#cm === undefined) return [];
    return listCertificates(this.#cm, 'rejected');
  }

  async trustCertificate(file: string): Promise<void> {
    if (this.#cm === undefined) throw new OpcUaServerError('COM-E003', 'PKI chưa khởi tạo (server chưa start)');
    await trustCertificateFile(this.#cm, file);
  }

  async rejectCertificate(file: string): Promise<void> {
    if (this.#cm === undefined) throw new OpcUaServerError('COM-E003', 'PKI chưa khởi tạo (server chưa start)');
    await rejectCertificateFile(this.#cm, file);
  }

  async deleteCertificate(folder: 'trusted' | 'rejected', file: string): Promise<void> {
    if (this.#cm === undefined) throw new OpcUaServerError('COM-E003', 'PKI chưa khởi tạo (server chưa start)');
    await deleteCertificateFile(this.#cm, folder, file);
  }

  // --- Nội bộ ---

  #emitDiagnostic(code: string, severity: Diagnostic['severity'], message: string, hint?: string): void {
    this.#onDiagnostic?.(diag(code, severity, message, undefined, hint));
  }

  async #startInner(): Promise<void> {
    const cfg = this.#config;
    if (this.#projectHasErrorDiagnostics) {
      throw new OpcUaServerError(
        'COM-E001',
        `OPC UA server '${cfg.id}' từ chối khởi động: project có error diagnostics`,
        [diag('COM-E001', 'error', `OPC UA server '${cfg.id}' từ chối khởi động: project có error diagnostics`)],
      );
    }
    // 1. Mật khẩu user từ env (§7.3) — thiếu biến → COM-E004, fail-loud.
    this.#passwords = new Map();
    for (const u of cfg.security.users) {
      const pwd = process.env[u.passwordEnv];
      if (pwd === undefined) {
        throw new OpcUaServerError(
          'COM-E004',
          `Thiếu biến môi trường mật khẩu OPC UA '${u.passwordEnv}' cho user '${u.name}'`,
          [
            diag(
              'COM-E004',
              'error',
              `Thiếu biến môi trường mật khẩu OPC UA '${u.passwordEnv}' cho user '${u.name}'`,
              undefined,
              'Đặt biến môi trường trước khi khởi động server (M4 §7.3).',
            ),
          ],
        );
      }
      this.#passwords.set(u.name, pwd);
    }
    // 2. Controller phải có tag (§5.2: controller không tồn tại → COM-E001).
    const all = this.#broker.list();
    if (cfg.controller !== '*' && !all.some((t) => t.controller === cfg.controller)) {
      throw new OpcUaServerError(
        'COM-E001',
        `OPC UA server '${cfg.id}': controller '${cfg.controller}' không có tag nào trong project`,
        [
          diag(
            'COM-E001',
            'error',
            `OPC UA server '${cfg.id}': controller '${cfg.controller}' không có tag nào trong project`,
            undefined,
            'Kiểm tra controllers[] trong vcs.project.yaml và tags.yaml (M4 §5.2).',
          ),
        ],
      );
    }
    // 3. Ghi đè NodeId: file overrides thắng tags.yaml (xem OQ-414).
    const overrides = await this.#loadOverrides();
    const tagDefsByName = new Map(this.#tagDefs.map((d) => [d.name, d]));
    const exposed = this.#exposedTags();
    const entries = exposed.map((t) => {
      const fromFile = overrides.get(t.name);
      const fromYaml = tagDefsByName.get(t.name)?.opcua?.nodeId;
      const override = fromFile ?? fromYaml;
      return override === undefined
        ? { tagName: t.name, controller: t.controller }
        : { tagName: t.name, controller: t.controller, override };
    });
    const nsIndex = effectiveNamespaceIndex(cfg);
    const { nodeIds, diagnostics } = buildNodeIdMap(entries, { scheme: cfg.nodeIdScheme, namespaceIndex: nsIndex });
    if (diagnostics.length > 0) {
      const code = diagnostics.some((d) => d.code === 'COM-E010') ? 'COM-E010' : 'COM-E001';
      throw new OpcUaServerError(
        code,
        `OPC UA server '${cfg.id}': ${diagnostics.map((d) => d.message).join('; ')}`,
        diagnostics,
      );
    }
    // Node chẩn đoán Simulation không được trùng nodeId của tag.
    const simIds = new Set(['State', 'SimTimeMs', 'StepCount', 'TimeScale'].map((n) => simulationNodeId(nsIndex, n)));
    for (const [tag, nodeId] of nodeIds) {
      if (simIds.has(nodeId)) {
        const d = diag(
          'COM-E010',
          'error',
          `NodeId '${nodeId}' của tag '${tag}' trùng node chẩn đoán Objects/VCS/Simulation`,
          undefined,
          'Đổi nodeId ghi đè của tag (M4 §7.1).',
        );
        throw new OpcUaServerError('COM-E010', d.message, [d]);
      }
    }
    this.#nodeIds = nodeIds;
    // 4. PKI (§7.3).
    const pkiRoot = join(this.#pkiRoot, cfg.id);
    const cm = createCertificateManager(pkiRoot, {
      autoTrustClients: cfg.security.autoTrustClients,
    });
    this.#cm = cm;
    let cert: { certificateFile: string; privateKeyFile: string; regenerated: boolean; reason?: string };
    try {
      cert = await ensureServerCertificate(cm, {
        serverId: cfg.id,
        applicationName: cfg.applicationName,
      });
    } catch (err) {
      throw new OpcUaServerError(
        'COM-E003',
        `Lỗi chứng chỉ/PKI OPC UA server '${cfg.id}': ${err instanceof Error ? err.message : String(err)}`,
        [
          diag(
            'COM-E003',
            'error',
            `Lỗi chứng chỉ/PKI OPC UA server '${cfg.id}': ${err instanceof Error ? err.message : String(err)}`,
            undefined,
            'Kiểm tra thư mục PKI .vcs/pki/<serverId>/ (M4 §7.3).',
          ),
        ],
      );
    }
    this.#pkiRegenerated = cert.regenerated;
    if (cert.regenerated && cert.reason !== undefined) {
      this.#onEvent?.({ kind: 'pki-regenerated', reason: cert.reason });
    }
    // 5. Cảnh báo cấu hình (§5.2, §7.3).
    if (cfg.host !== '127.0.0.1' && cfg.host !== 'localhost' && cfg.host !== '::1') {
      this.#emitDiagnostic(
        'COM-W002',
        'warning',
        `OPC UA server '${cfg.id}' bind ngoài localhost (${cfg.host})`,
        'Chỉ bind ngoài localhost khi SCADA ở máy khác thực sự cần; kiểm tra firewall (M4 §5.2).',
      );
    }
    if (cfg.security.autoTrustClients) {
      this.#emitDiagnostic(
        'COM-W003',
        'warning',
        `OPC UA server '${cfg.id}' bật autoTrustClients (chỉ cho dev)`,
        'Server tự tin mọi chứng chỉ client lạ — tắt khi dùng với SCADA thật (M4 §7.3).',
      );
    }
    // 6. Dựng OPCUAServer.
    const policies = cfg.security.policies.map((p) => POLICY_MAP[p] as SecurityPolicy);
    const modes = cfg.security.modes.map((m) => MODE_MAP[m] as MessageSecurityMode);
    const userTokenTypes: UserTokenType[] = [];
    if (cfg.security.allowAnonymous) {
      userTokenTypes.push(UserTokenType.Anonymous);
    }
    if (cfg.security.users.length > 0) {
      userTokenTypes.push(UserTokenType.UserName);
    }
    // Username chỉ có policy None → mật khẩu đi dạng cleartext trên kênh
    // không mã hóa; node-opcua mặc định KHÔNG quảng cáo token đó
    // (allowUnsecurePassword=false). Chỉ bật khi không còn policy nào khác.
    const allowUnsecurePassword =
      cfg.security.users.length > 0 &&
      cfg.security.policies.length === 1 &&
      cfg.security.policies[0] === 'None';
    const paths = pkiPaths(pkiRoot);
    // Endpoint URL quảng cáo dùng `hostname` (mặc định FQDN của máy — client
    // ở máy khác/SCADA có thể không phân giải được khi bind localhost).
    // Host là IPv4 cụ thể hoặc localhost → quảng cáo chính nó; 0.0.0.0/IPv6
    // → để mặc định (FQDN) vì địa chỉ bind không nối được trực tiếp.
    const advertiseHost =
      cfg.host === 'localhost' || (/^\d+\.\d+\.\d+\.\d+$/.test(cfg.host) && cfg.host !== '0.0.0.0')
        ? cfg.host
        : undefined;
    const server = new OPCUAServer({
      port: cfg.port,
      host: cfg.host,
      ...(advertiseHost !== undefined ? { hostname: advertiseHost } : {}),
      ...(cfg.path === '' ? {} : { resourcePath: cfg.path }),
      serverInfo: {
        applicationUri: serverApplicationUri(cfg.id),
        applicationName: new LocalizedText({ text: cfg.applicationName }),
      },
      securityPolicies: policies,
      securityModes: modes,
      allowAnonymous: cfg.security.allowAnonymous,
      allowUnsecurePassword,
      userTokenTypes,
      ...(cfg.security.users.length > 0
        ? { userManager: { isValidUser: (username: string, password: string) => this.#isValidUser(username, password) } }
        : {}),
      serverCertificateManager: cm,
      certificateFile: paths.certificateFile,
      privateKeyFile: paths.privateKeyFile,
      serverCapabilities: {
        maxSessions: cfg.limits.maxSessions,
        maxSubscriptionsPerSession: cfg.limits.maxSubscriptionsPerSession,
        maxMonitoredItems: cfg.limits.maxMonitoredItems,
        maxMonitoredItemsPerSubscription: cfg.limits.maxMonitoredItems,
        minSupportedSampleRate: cfg.limits.minSamplingIntervalMs,
      },
      maxConnectionsPerEndpoint: cfg.limits.maxSessions,
      registerServerMethod: RegisterServerMethod.HIDDEN, // không đăng ký với LDS ngoài
    });
    this.#server = server;
    server.on('session_activated', () => {
      const clients = server.currentSessionCount;
      this.#emitDiagnostic('COM-I001', 'info', `OPC UA client kết nối tới server '${cfg.id}' (${String(clients)} session)`);
      this.#onEvent?.({ kind: 'client-connected', clients });
    });
    server.on('session_closed', () => {
      const clients = server.currentSessionCount;
      this.#emitDiagnostic('COM-I001', 'info', `OPC UA client ngắt khỏi server '${cfg.id}' (${String(clients)} session)`);
      this.#onEvent?.({ kind: 'client-disconnected', clients });
    });
    try {
      await server.initialize();
    } catch (err) {
      throw this.#wrapStartError(err);
    }
    this.#buildAddressSpace(server);
    try {
      await server.start();
    } catch (err) {
      throw this.#wrapStartError(err);
    }
    const url = server.endpoints[0]?.endpointDescriptions()[0]?.endpointUrl;
    if (url === undefined || url === null) {
      throw new OpcUaServerError('COM-E002', `OPC UA server '${cfg.id}' khởi động nhưng không có endpoint`);
    }
    this.#endpoint = url;
    const portMatch = /:(\d+)(?:\/|$)/.exec(url);
    const portStr = portMatch?.[1];
    this.#port = portStr !== undefined ? Number.parseInt(portStr, 10) : cfg.port;
  }

  #wrapStartError(err: unknown): OpcUaServerError {
    const e = err instanceof Error ? err : new Error(String(err));
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'EADDRINUSE' || code === 'EACCES') {
      return new OpcUaServerError(
        'COM-E002',
        `OPC UA server '${this.#config.id}' không mở được cổng ${String(this.#config.port)}: ${e.message}`,
        [
          diag(
            'COM-E002',
            'error',
            `OPC UA server '${this.#config.id}' không mở được cổng ${String(this.#config.port)}: ${e.message}`,
            undefined,
            'Đổi port trong comms.yaml (opcuaServers[].port) hoặc dừng tiến trình đang chiếm cổng.',
          ),
        ],
      );
    }
    return new OpcUaServerError(
      'COM-E001',
      `OPC UA server '${this.#config.id}' khởi động lỗi: ${e.message}`,
      [diag('COM-E001', 'error', `OPC UA server '${this.#config.id}' khởi động lỗi: ${e.message}`)],
    );
  }

  async #disposeServer(): Promise<void> {
    if (this.#cm !== undefined) {
      const cm = this.#cm;
      this.#cm = undefined;
      await cm.dispose().catch(() => undefined);
    }
  }

  #exposedTags(): BrokerTag[] {
    const cfg = this.#config;
    const areas = new Set(cfg.expose.areas);
    const sorted = [...this.#broker.list()].sort((a, b) => {
      if (a.controller !== b.controller) return a.controller < b.controller ? -1 : 1;
      if (a.area !== b.area) return a.area < b.area ? -1 : 1;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
    return sorted.filter((t) => {
      if (cfg.controller !== '*' && t.controller !== cfg.controller) return false;
      if (!areas.has(t.area)) return false;
      if (!matchGlob(cfg.expose.include, t.name)) return false;
      if (cfg.expose.exclude.some((p) => matchGlob(p, t.name))) return false;
      return true;
    });
  }

  async #loadOverrides(): Promise<Map<string, string>> {
    if (this.#overridesOpt !== undefined) {
      return new Map(this.#overridesOpt.map((o) => [o.tag, o.nodeId]));
    }
    const file = join(this.#projectDir, 'comms/opcua-overrides.yaml');
    let text: string;
    try {
      text = await this.#readFile(file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return new Map();
      throw new OpcUaServerError(
        'COM-E001',
        `Không đọc được file ghi đè NodeId '${file}': ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    let data: unknown;
    try {
      data = parseYaml(text);
    } catch (err) {
      throw new OpcUaServerError(
        'COM-E001',
        `File ghi đè NodeId '${file}' sai YAML: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (data === null || data === undefined) return new Map();
    const parsed = opcuaOverridesFileSchema.safeParse(data);
    if (!parsed.success) {
      throw new OpcUaServerError(
        'COM-E001',
        `File ghi đè NodeId '${file}' sai schema: ${parsed.error.message}`,
      );
    }
    return new Map(parsed.data.map((o) => [o.tag, o.nodeId]));
  }

  #isValidUser(username: string, password: string): boolean {
    const expected = this.#passwords.get(username);
    if (expected === undefined) return false;
    const a = createHash('sha256').update(password).digest();
    const b = createHash('sha256').update(expected).digest();
    return timingSafeEqual(a, b);
  }

  #buildAddressSpace(server: OPCUAServer): void {
    const cfg = this.#config;
    // addressSpace tồn tại sau initialize() — nhưng kiểu node-opcua là
    // AddressSpace | null nên vẫn giữ guard null (chỉ null, không undefined).
    const addressSpace = server.engine.addressSpace;
    if (addressSpace === null) {
      throw new OpcUaServerError('COM-E001', `OPC UA server '${cfg.id}': không có address space sau initialize`);
    }
    const nsIndex = effectiveNamespaceIndex(cfg);
    // Đăng ký namespace giữ chỗ để namespace thật rơi đúng chỉ số N (§7.1).
    for (let i = 2; i < nsIndex; i++) {
      addressSpace.registerNamespace(`urn:vcs:placeholder:${String(i)}`);
    }
    const ns: INamespace = addressSpace.registerNamespace(effectiveNamespaceUri(cfg));
    const objects = addressSpace.rootFolder.objects;
    const folders = new Map<string, UAObject>();
    const getFolder = (key: string, parent: UAObject, browseName: string): UAObject => {
      const existing = folders.get(key);
      if (existing !== undefined) return existing;
      const folder = ns.addFolder(parent, { browseName });
      folders.set(key, folder);
      return folder;
    };
    const vcsRoot = getFolder('vcs', objects, 'VCS');
    const simSub = ns.addFolder(vcsRoot, { browseName: 'Simulation' });
    this.#buildSimulationNodes(ns, simSub, nsIndex, cfg.limits.minSamplingIntervalMs);
    const exposed = this.#exposedTags();
    for (const tag of exposed) {
      const nodeId = this.#nodeIds.get(tag.name);
      if (nodeId === undefined) continue;
      let parent: UAObject;
      if (cfg.nodeIdScheme === 's7-1500') {
        const ctrlFolder = getFolder(`ctrl:${tag.controller}`, objects, tag.controller);
        const areaFolder = getFolder(`area:${tag.controller}:${tag.area}`, ctrlFolder, AREA_FOLDER_NAMES[tag.area]);
        parent = areaFolder;
        const segs = splitTagSegments(tag.name);
        for (let i = 0; i < segs.length - 1; i++) {
          const seg = segs[i] as string;
          parent = getFolder(`seg:${tag.controller}:${tag.area}:${segs.slice(0, i + 1).join('.')}`, parent, seg);
        }
      } else {
        const vcsFolder = getFolder('vcs', objects, 'VCS');
        const ctrlFolder = getFolder(`vcs:${tag.controller}`, vcsFolder, tag.controller);
        parent = getFolder(`vcs:${tag.controller}:${tag.area}`, ctrlFolder, AREA_FOLDER_NAMES[tag.area]);
      }
      const browseName =
        cfg.nodeIdScheme === 's7-1500' ? (splitTagSegments(tag.name).at(-1) as string) : tag.name;
      const dataType = opcuaDataType(tag.type);
      const access = tag.writable
        ? makeAccessLevelFlag('CurrentRead | CurrentWrite')
        : makeAccessLevelFlag('CurrentRead');
      const variable = ns.addVariable({
        browseName,
        nodeId,
        dataType,
        value: {
          timestamped_get: () => this.#readDataValue(tag),
          timestamped_set: (dataValue: DataValue) => Promise.resolve(this.#writeValue(tag, dataValue)),
        },
        accessLevel: access,
        userAccessLevel: access,
        minimumSamplingInterval: cfg.limits.minSamplingIntervalMs,
        ...(tag.description !== undefined && tag.description !== '' ? { description: tag.description } : {}),
        componentOf: parent,
      });
      this.#variables.set(tag.name, variable);
    }
  }

  #buildSimulationNodes(ns: INamespace, parent: UAObject, nsIndex: number, minSamplingIntervalMs: number): void {
    const defs: Array<{ name: string; dataType: DataType; get: () => boolean | number | string }> = [
      { name: 'State', dataType: DataType.String, get: () => this.#simState().state },
      { name: 'SimTimeMs', dataType: DataType.UInt32, get: () => this.#simState().simTimeMs },
      { name: 'StepCount', dataType: DataType.UInt32, get: () => this.#simState().stepCount },
      { name: 'TimeScale', dataType: DataType.Double, get: () => this.#simState().timeScale },
    ];
    for (const d of defs) {
      ns.addVariable({
        browseName: d.name,
        nodeId: simulationNodeId(nsIndex, d.name),
        dataType: d.dataType,
        value: {
          timestamped_get: () =>
            new DataValue({
              value: new Variant({ dataType: d.dataType, value: d.get() }),
              statusCode: StatusCodes.Good,
              sourceTimestamp: new Date(),
              serverTimestamp: new Date(),
            }),
        },
        accessLevel: makeAccessLevelFlag('CurrentRead'),
        userAccessLevel: makeAccessLevelFlag('CurrentRead'),
        // minimumSamplingInterval = 0 gây cảnh báo W31 của node-opcua
        // ("unpredictable behavior") — dùng cùng giới hạn cấu hình.
        minimumSamplingInterval: minSamplingIntervalMs,
        description: `Trạng thái mô phỏng: ${d.name} (chỉ đọc, M4 §7.1)`,
        componentOf: parent,
      });
    }
  }

  #readDataValue(tag: BrokerTag): DataValue {
    this.#reads++;
    this.#onRequest?.({ kind: 'read', tag: tag.name });
    const v = this.#broker.read(tag.name);
    return new DataValue({
      value: new Variant({ dataType: opcuaDataType(tag.type), value: v.value }),
      statusCode: qualityToStatusCode(v.quality),
      sourceTimestamp: new Date(v.tsWallMs),
      serverTimestamp: new Date(),
    });
  }

  #writeValue(tag: BrokerTag, dataValue: DataValue): StatusCode {
    this.#onRequest?.({ kind: 'write', tag: tag.name });
    const raw: unknown = dataValue.value.value;
    const coerced = coerceWriteValue(tag.type, raw);
    if (!coerced.ok) {
      this.#errors++;
      return writeFailureToStatusCode(coerced.code);
    }
    const res = this.#broker.write(tag.name, coerced.value, 'gateway');
    this.#writes++;
    if (!res.ok) {
      this.#errors++;
      return writeFailureToStatusCode(res.code);
    }
    return StatusCodes.Good;
  }
}
