// OPC UA client adapter (external:opcua) — @vcs/comms (M4 §8 + §9, P4.5).
// Trên khung ExternalAdapterBase của P4.3 (step() đồng bộ + cache + vòng
// nền): đọc Q bằng MỘT subscription (mỗi tag Q một monitored item,
// samplingInterval = publishingIntervalMs, queueSize 10, discardOldest),
// ghi I theo lô (writeBatchMs, một session.write), đọc DataType +
// AccessLevel lúc nối, COM-W010/COM-W011, mất kết nối/đồng bộ lại,
// getDiagnostics() theo §8.2.6.
// Nối lại do khung điều phối (connectTick mỗi pollMs); client node-opcua
// KHÔNG tự nối lại (connectionStrategy maxRetry: 0) để tránh 2 vòng nối
// lại chồng nhau. Backoff nối lại (initialMs → maxMs) do adapter tự giữ.
// Ghi chọn kiểu Variant theo DataType của node (không theo kiểu tag, §8.2.2).
// Tương thích kiểu xét theo chiều dữ liệu chảy (tier B, OQ-415): tag I cần
// tag→node không mất; tag Q cần node→tag không mất.

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import {
  AccessLevelFlag,
  AttributeIds,
  DataType,
  MessageSecurityMode,
  OPCUACertificateManager,
  OPCUAClient,
  SecurityPolicy,
  StatusCodes,
  TimestampsToReturn,
  UserTokenType,
  type ClientMonitoredItemGroup,
  type ClientSession,
  type ClientSubscription,
  type DataValue,
  type OPCUAClientOptions,
  type StatusCode,
  type Variant,
} from 'node-opcua';
import type { TagValue, DataType as TagDataType } from '@vcs/schemas';
import type { ControllerDiagnostics, Quality } from '@vcs/kernel';
import { ExternalAdapterBase, type ExternalAdapterOptions } from '../external/adapter.js';
import { coerceWriteValue, opcuaDataType } from './mapping.js';
import {
  isLosslessOpcuaConversion,
  opcuaDataTypeFromAttributeValue,
  opcuaDataTypeFromName,
  tagValueToVariant,
} from './compat.js';

/** Cấu hình adapter trong `ControllerDef.config` (endpoint lấy từ `def.endpoint`). */
export const opcuaAdapterConfigSchema = z.object({
  securityMode: z.enum(['None', 'Sign', 'SignAndEncrypt']).default('None'),
  securityPolicy: z.enum(['Basic256Sha256', 'Aes128_Sha256_RsaOaep', 'Aes256_Sha256_RsaPss']).default('Basic256Sha256'),
  auth: z
    .union([
      z.object({ type: z.literal('anonymous') }),
      z.object({ type: z.literal('username'), user: z.string().min(1), passwordEnv: z.string().min(1) }),
    ])
    .default({ type: 'anonymous' }),
  nodeIdScheme: z.enum(['s7-1500', 'vcs', 'explicit']).default('s7-1500'),
  /** Chỉ số namespace mong muốn (≥ 2); bỏ trống → mặc định theo scheme (s7-1500: 3, vcs: 2, explicit: 3). */
  namespaceIndex: z.number().int().min(2).optional(),
  /** Đường dẫn file mapping (YAML `{map: [{tag, nodeId, dataType?}]}`), tương đối projectDir. */
  mapping: z.string().min(1).optional(),
  publishingIntervalMs: z.number().int().min(1).default(50),
  writeBatchMs: z.number().int().min(1).default(20),
  connectTimeoutMs: z.number().int().min(1).default(5000),
  reconnect: z
    .object({ initialMs: z.number().int().min(1).default(500), maxMs: z.number().int().min(1).default(10000) })
    .default({ initialMs: 500, maxMs: 10000 }),
  onDisconnect: z.enum(['hold', 'zero']).default('hold'),
  /** Chu kỳ tick vòng nền của khung (nối lại + poll); mặc định 50 ms. */
  pollMs: z.number().int().min(1).default(50),
  /** Chỉ cho dev/test: chấp nhận chứng chỉ server lạ (mặc định false — từ chối). */
  autoTrustServer: z.boolean().default(false),
});

export type OpcuaAdapterConfig = z.infer<typeof opcuaAdapterConfigSchema>;

/** Một dòng file mapping YAML (ghi đè/bổ sung nodeId, §8.1). */
export const opcuaMappingFileSchema = z.object({
  map: z
    .array(
      z.object({
        tag: z.string().min(1),
        nodeId: z.string().min(1),
        dataType: z.string().min(1).optional(),
      }),
    )
    .default([]),
});

export type OpcuaMappingFile = z.output<typeof opcuaMappingFileSchema>;

/** Phân tích `endpoint` của controller ngoài thành host/port. Sai → lỗi COM-E001. */
export function parseOpcuaEndpoint(endpoint: string): { host: string; port: number } {
  const m = /^opc\.tcp:\/\/([^:/]+):(\d+)(\/.*)?$/.exec(endpoint);
  if (m === null) {
    throw new Error(`COM-E001: endpoint '${endpoint}' phải có dạng opc.tcp://host:port[/path]`);
  }
  const port = Number(m[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`COM-E001: endpoint '${endpoint}' có port ngoài 1..65535`);
  }
  return { host: m[1] as string, port };
}

const MODE_MAP: Record<string, MessageSecurityMode> = {
  None: MessageSecurityMode.None,
  Sign: MessageSecurityMode.Sign,
  SignAndEncrypt: MessageSecurityMode.SignAndEncrypt,
};

const POLICY_MAP: Record<string, SecurityPolicy> = {
  Basic256Sha256: SecurityPolicy.Basic256Sha256,
  Aes128_Sha256_RsaOaep: SecurityPolicy.Aes128_Sha256_RsaOaep,
  Aes256_Sha256_RsaPss: SecurityPolicy.Aes256_Sha256_RsaPss,
};

/** Node đã xác minh lúc nối (có trong map ghi/đọc). */
interface ResolvedNode {
  nodeId: string;
  dataType: DataType;
  writable: boolean;
}

export interface OpcuaAdapterOptions extends ExternalAdapterOptions {
  /** Endpoint đầy đủ, vd opc.tcp://127.0.0.1:4840. */
  endpoint: string;
  securityMode?: 'None' | 'Sign' | 'SignAndEncrypt';
  securityPolicy?: 'Basic256Sha256' | 'Aes128_Sha256_RsaOaep' | 'Aes256_Sha256_RsaPss';
  /** Mật khẩu đã giải từ passwordEnv (extension đọc env; adapter không đọc env). */
  auth?: { type: 'anonymous' } | { type: 'username'; user: string; password: string };
  nodeIdScheme: 's7-1500' | 'vcs' | 'explicit';
  namespaceIndex: number;
  /** tag → nodeId (đã resolve: scheme + file mapping). */
  nodeIds: ReadonlyMap<string, string>;
  /** tag → DataType mong đợi của node (dataType? trong mapping, mặc định kiểu tag). */
  expectedTypes: ReadonlyMap<string, DataType>;
  /** area từng tag (từ TagDef) — mapping không mang area. */
  tagAreas: ReadonlyMap<string, 'I' | 'Q' | 'M' | 'DB'>;
  tagTypes: ReadonlyMap<string, TagDataType>;
  publishingIntervalMs?: number;
  writeBatchMs?: number;
  connectTimeoutMs?: number;
  reconnect?: { initialMs: number; maxMs: number };
  /** Chỉ cho dev/test: chấp nhận chứng chỉ server lạ. */
  autoTrustServer?: boolean;
  /** Thư mục chứng chỉ client (mặc định tmpdir/vcs-opcua-client-<id>). */
  certificateFolder?: string;
}

/** StatusCode ghi lỗi ở cấp node → chặn tag tới khi nối lại (§8.2.4). */
function isNodeWriteRejection(rc: StatusCode): boolean {
  return (
    rc.value === StatusCodes.BadNodeIdUnknown.value ||
    rc.value === StatusCodes.BadNotWritable.value ||
    rc.value === StatusCodes.BadTypeMismatch.value
  );
}

export class OpcuaAdapter extends ExternalAdapterBase {
  readonly #endpoint: string;
  readonly #securityMode: MessageSecurityMode;
  readonly #securityPolicy: SecurityPolicy;
  readonly #auth: { type: 'anonymous' } | { type: 'username'; user: string; password: string };
  readonly #nodeIds: ReadonlyMap<string, string>;
  readonly #expectedTypes: ReadonlyMap<string, DataType>;
  readonly #tagAreas: ReadonlyMap<string, 'I' | 'Q' | 'M' | 'DB'>;
  readonly #tagTypes: ReadonlyMap<string, TagDataType>;
  readonly #publishingIntervalMs: number;
  readonly #connectTimeoutMs: number;
  readonly #reconnect: { initialMs: number; maxMs: number };
  readonly #autoTrustServer: boolean;
  readonly #certificateFolder: string;

  #client: OPCUAClient | undefined;
  #clientCertManager: OPCUACertificateManager | undefined;
  #session: ClientSession | undefined;
  #subscription: ClientSubscription | undefined;
  #monitored: ClientMonitoredItemGroup | undefined;
  /** Tag → node đã xác minh (sau lần nối gần nhất). */
  readonly #nodes = new Map<string, ResolvedNode>();
  /** NodeId không tồn tại lúc nối (COM-W010) — hiện trong getDiagnostics(). */
  readonly #missingNodes = new Set<string>();
  /** Tag bị chặn ghi tới khi nối lại (§8.2.4). */
  readonly #writeBlocked = new Set<string>();
  /** Tag đã báo COM-W011 do ghi bị chặn (báo một lần). */
  readonly #writeBlockedWarned = new Set<string>();
  /** Tag đã báo COM-W011 do mã hóa ghi lỗi (báo một lần). */
  readonly #encodeWarned = new Set<string>();
  /** Thông báo lỗi monitored item đã báo (báo một lần mỗi thông báo). */
  readonly #monitorWarned = new Set<string>();
  #backoffMs: number;
  #nextAttemptAtMs = 0;
  #rttSumMs = 0;
  #rttCount = 0;
  #rttMaxMs = 0;
  #lastWriteWallMs: number | undefined;
  #lastReadWallMs: number | undefined;

  constructor(id: string, opts: OpcuaAdapterOptions) {
    const mappedInputs = new Set<string>();
    const mappedOutputs = new Set<string>();
    for (const [tag, area] of opts.tagAreas) {
      if (!opts.nodeIds.has(tag)) continue;
      if (area === 'I') mappedInputs.add(tag);
      else if (area === 'Q') mappedOutputs.add(tag);
    }
    super(id, {
      pollMs: opts.pollMs ?? 50,
      writeMs: opts.writeBatchMs ?? 20,
      onDisconnect: opts.onDisconnect ?? 'hold',
      mappedInputs,
      mappedOutputs,
      ...(opts.onEvent !== undefined ? { onEvent: opts.onEvent } : {}),
      ...(opts.onDiagnostic !== undefined ? { onDiagnostic: opts.onDiagnostic } : {}),
      ...(opts.setIntervalFn !== undefined ? { setIntervalFn: opts.setIntervalFn } : {}),
      ...(opts.clearIntervalFn !== undefined ? { clearIntervalFn: opts.clearIntervalFn } : {}),
    });
    const parsed = parseOpcuaEndpoint(opts.endpoint);
    void parsed; // endpoint đầy đủ dùng cho client.connect; parse chỉ để validate
    this.#endpoint = opts.endpoint;
    this.#securityMode = MODE_MAP[opts.securityMode ?? 'None'] as MessageSecurityMode;
    this.#securityPolicy = POLICY_MAP[opts.securityPolicy ?? 'Basic256Sha256'] as SecurityPolicy;
    this.#auth = opts.auth ?? { type: 'anonymous' };
    this.#nodeIds = opts.nodeIds;
    this.#expectedTypes = opts.expectedTypes;
    this.#tagAreas = opts.tagAreas;
    this.#tagTypes = opts.tagTypes;
    this.#publishingIntervalMs = opts.publishingIntervalMs ?? 50;
    this.#connectTimeoutMs = opts.connectTimeoutMs ?? 5000;
    this.#reconnect = opts.reconnect ?? { initialMs: 500, maxMs: 10000 };
    this.#autoTrustServer = opts.autoTrustServer ?? false;
    this.#certificateFolder =
      opts.certificateFolder ?? join(tmpdir(), 'vcs-opcua-client', id);
    this.#backoffMs = this.#reconnect.initialMs;
    // Tag M/DB trong mapping: khung chỉ trao đổi I/Q (§9) — cảnh báo + bỏ qua.
    for (const [tag, area] of opts.tagAreas) {
      if ((area === 'M' || area === 'DB') && opts.nodeIds.has(tag)) {
        this.emitWarning(
          'COM-W010',
          `tag '${tag}' (area ${area}) có mapping nhưng adapter OPC UA chỉ trao đổi tag I/Q — không đọc/ghi qua adapter '${id}'`,
        );
      }
    }
    for (const tag of opts.nodeIds.keys()) {
      if (!opts.tagAreas.has(tag)) {
        throw new Error(`COM-E001: mapping OPC UA của adapter '${id}' nhắc tag '${tag}' không có trong catalog`);
      }
    }
  }

  /** Endpoint đã cấu hình (cho getDiagnostics). */
  get endpoint(): string {
    return this.#endpoint;
  }

  /** NodeId đã map (cho test/diagnostic). */
  get mappedNodeCount(): number {
    return this.#nodes.size;
  }

  /** Tag đang bị chặn ghi (cho test). */
  get writeBlockedTags(): string[] {
    return [...this.#writeBlocked];
  }

  override getDiagnostics(): ControllerDiagnostics {
    const base = super.getDiagnostics();
    const now = Date.now();
    return {
      ...base,
      info: {
        ...base.info,
        endpoint: this.#endpoint,
        rttMsAvg: this.#rttCount > 0 ? Math.round(this.#rttSumMs / this.#rttCount) : null,
        rttMsMax: this.#rttCount > 0 ? this.#rttMaxMs : null,
        lastWriteAgeMs: this.#lastWriteWallMs === undefined ? null : now - this.#lastWriteWallMs,
        lastReadAgeMs: this.#lastReadWallMs === undefined ? null : now - this.#lastReadWallMs,
        dirtyCount: this.takeDirtyInputs().length,
        missingNodes: [...this.#missingNodes],
      },
    };
  }

  protected async connectTransport(): Promise<void> {
    const now = Date.now();
    // Backoff nối lại (§8.1 reconnect): chưa tới lượt thử → NÉM (không
    // return lặng — khung coi connectTransport() resolve là đã nối thành
    // công và sẽ set CONNECTED; base nuốt lỗi nối lại theo thiết kế P4.3).
    if (now < this.#nextAttemptAtMs) {
      throw new Error(`backoff nối lại: thử lại sau ${String(this.#nextAttemptAtMs - now)} ms`);
    }
    await this.#teardownTransport();
    const client = this.#createClient();
    this.#client = client;
    client.on('connection_lost', () => {
      this.transportFailed(new Error('mất kết nối OPC UA (connection_lost)'));
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        client.connect(this.#endpoint),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(
            () => reject(new Error(`hết thời gian nối ${String(this.#connectTimeoutMs)} ms tới '${this.#endpoint}'`)),
            this.#connectTimeoutMs,
          );
        }),
      ]);
    } catch (err) {
      await this.#teardownTransport();
      this.#noteConnectFailure();
      throw err instanceof Error ? err : new Error(String(err));
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    let session: ClientSession;
    try {
      session =
        this.#auth.type === 'username'
          ? await client.createSession({
              type: UserTokenType.UserName,
              userName: this.#auth.user,
              password: this.#auth.password,
            })
          : await client.createSession();
    } catch (err) {
      await this.#teardownTransport();
      this.#noteConnectFailure();
      throw err instanceof Error ? err : new Error(String(err));
    }
    this.#session = session;
    session.on('session_closed', () => {
      this.transportFailed(new Error('phiên OPC UA đã đóng (session_closed)'));
    });
    try {
      await this.#setupNodesAndSubscription(session);
    } catch (err) {
      await this.#teardownTransport();
      this.#noteConnectFailure();
      throw err instanceof Error ? err : new Error(String(err));
    }
    // Nối thành công: reset backoff; khôi phục quality các tag từng bị chặn ghi.
    this.#backoffMs = this.#reconnect.initialMs;
    this.#nextAttemptAtMs = 0;
    for (const tag of this.#writeBlocked) {
      this.setInputQuality(tag, 'good');
    }
    this.#writeBlocked.clear();
    this.#writeBlockedWarned.clear();
  }

  protected async disconnectTransport(): Promise<void> {
    await this.#teardownTransport();
  }

  /**
   * OPC UA đọc bằng subscription (§8.2.3) — không có vòng poll. Giữ no-op
   * để khung không hiểu nhầm là chưa cài đặt; giá trị tới qua sự kiện
   * monitored item trong #onQChange.
   */
  protected async pollOnce(): Promise<void> {
    return Promise.resolve();
  }

  protected async flushOnce(): Promise<void> {
    const session = this.#session;
    if (session === undefined) return;
    const dirty = this.takeDirtyInputs();
    if (dirty.length === 0) return;
    const toWrite: { tag: string; nodeId: string; value: TagValue; variant: Variant }[] = [];
    for (const d of dirty) {
      // Tag bị chặn ghi → đợi nối lại (§8.2.4); không confirm (giữ dirty).
      if (this.#writeBlocked.has(d.name)) continue;
      const node = this.#nodes.get(d.name);
      if (node === undefined) {
        // Không có node (thiếu/không tương thích/không cho ghi) — không bao
        // giờ gửi được; confirm để không giữ dirty mãi (nối lại sẽ ghi lại
        // toàn bộ qua markAllInputsDirty của khung).
        this.confirmSent([d]);
        continue;
      }
      const conv = tagValueToVariant(d.value, node.dataType);
      if (!conv.ok) {
        if (!this.#encodeWarned.has(d.name)) {
          this.#encodeWarned.add(d.name);
          this.emitWarning('COM-W011', `tag '${d.name}': ${conv.reason} — bỏ qua lần ghi này`);
        }
        continue;
      }
      toWrite.push({ tag: d.name, nodeId: node.nodeId, value: d.value, variant: conv.variant });
    }
    if (toWrite.length === 0) return;
    const t0 = Date.now();
    let results: StatusCode[];
    try {
      results = await session.write(
        toWrite.map((w) => ({
          nodeId: w.nodeId,
          attributeId: AttributeIds.Value,
          value: { value: w.variant },
        })),
      );
    } catch (err) {
      throw err instanceof Error ? err : new Error(String(err));
    }
    const rtt = Date.now() - t0;
    this.#rttSumMs += rtt;
    this.#rttCount += 1;
    this.#rttMaxMs = Math.max(this.#rttMaxMs, rtt);
    const confirmed: { name: string; value: TagValue }[] = [];
    for (let i = 0; i < toWrite.length; i += 1) {
      const w = toWrite[i] as { tag: string; nodeId: string; value: TagValue };
      const rc = results[i] as StatusCode | undefined;
      if (rc === undefined) continue; // phòng thủ: thiếu kết quả → giữ dirty để thử lại
      if (rc.isGood()) {
        confirmed.push({ name: w.tag, value: w.value });
        continue;
      }
      if (isNodeWriteRejection(rc)) {
        if (!this.#writeBlockedWarned.has(w.tag)) {
          this.#writeBlockedWarned.add(w.tag);
          this.emitWarning(
            'COM-W011',
            `ghi tag '${w.tag}' bị từ chối (${rc.toString()}) — ngừng thử tới khi nối lại, quality 'bad'`,
          );
        }
        this.#writeBlocked.add(w.tag);
        this.setInputQuality(w.tag, 'bad');
        continue;
      }
      // Lỗi cấp phiên/kênh → ném để khung chuyển DISCONNECTED + nối lại.
      throw new Error(`ghi OPC UA thất bại: ${rc.toString()} (tag '${w.tag}')`);
    }
    if (confirmed.length > 0) this.#lastWriteWallMs = Date.now();
    this.confirmSent(confirmed);
  }

  // ------------------------------------------------------------------ nội bộ

  #createClient(): OPCUAClient {
    const opts: OPCUAClientOptions = {
      endpointMustExist: false,
      securityMode: this.#securityMode,
      // Policy chỉ có ý nghĩa khi mode != None (mode None + Basic256Sha256
      // là combo vô lý — node-opcua từ chối nối; xem OQ-415).
      securityPolicy:
        this.#securityMode === MessageSecurityMode.None ? SecurityPolicy.None : this.#securityPolicy,
      // Tắt tự nối lại nội bộ của node-opcua (maxRetry 0 = một lần thử,
      // không backoff nội bộ) — khung điều phối nối lại qua connectTick.
      connectionStrategy: {
        maxRetry: 0,
        initialDelay: this.#reconnect.initialMs,
        maxDelay: this.#reconnect.maxMs,
      },
    };
    if (this.#securityMode !== MessageSecurityMode.None) {
      const cm = new OPCUACertificateManager({
        rootFolder: this.#certificateFolder,
        automaticallyAcceptUnknownCertificate: this.#autoTrustServer,
        disableFileWatchers: true,
      });
      this.#clientCertManager = cm;
      opts.clientCertificateManager = cm;
    }
    return OPCUAClient.create(opts);
  }

  /** Ghi nhận lần nối thất bại: tăng backoff (nhân đôi tới maxMs). */
  #noteConnectFailure(): void {
    this.#nextAttemptAtMs = Date.now() + this.#backoffMs;
    this.#backoffMs = Math.min(this.#backoffMs * 2, this.#reconnect.maxMs);
  }

  /**
   * Sau khi có session: đọc DataType + AccessLevel của mọi node đã map
   * (một lần, theo lô), kiểm tương thích kiểu, rồi dựng MỘT subscription
   * cho các tag Q còn lại. Node thiếu → COM-W010; kiểu không tương thích
   * hoặc không có quyền cần thiết → COM-W011; cả hai đều loại node khỏi map.
   */
  async #setupNodesAndSubscription(session: ClientSession): Promise<void> {
    const tags = [...this.#nodeIds.keys()];
    const items: { nodeId: string; attributeId: AttributeIds }[] = [];
    for (const tag of tags) {
      const nodeId = this.#nodeIds.get(tag) as string;
      items.push(
        { nodeId, attributeId: AttributeIds.DataType },
        { nodeId, attributeId: AttributeIds.AccessLevel },
      );
    }
    const results = await session.read(items);
    this.#nodes.clear();
    this.#missingNodes.clear();
    const qTags: string[] = [];
    for (let k = 0; k < tags.length; k += 1) {
      const tag = tags[k] as string;
      const nodeId = this.#nodeIds.get(tag) as string;
      const area = this.#tagAreas.get(tag);
      if (area === 'M' || area === 'DB') continue; // đã cảnh báo COM-W010 ở constructor
      const dvType = results[2 * k] as DataValue;
      const dvAccess = results[2 * k + 1] as DataValue;
      if (dvType.statusCode.value === StatusCodes.BadNodeIdUnknown.value) {
        this.#missingNodes.add(nodeId);
        this.emitWarning('COM-W010', `node '${nodeId}' của tag '${tag}' không tồn tại trên PLC — tag giữ quality 'bad'`);
        continue;
      }
      if (dvType.statusCode.isBad()) {
        this.emitWarning(
          'COM-W011',
          `không đọc được DataType của node '${nodeId}' (tag '${tag}'): ${dvType.statusCode.toString()} — bỏ qua node này`,
        );
        continue;
      }
      // Attribute DataType trả về NodeId của kiểu (vd "ns=0;i=1" = Boolean),
      // không phải số enum — phải dịch (xem OQ-415).
      const nodeDataType = opcuaDataTypeFromAttributeValue(dvType.value.value);
      if (nodeDataType === undefined) {
        this.emitWarning(
          'COM-W011',
          `DataType của node '${nodeId}' (tag '${tag}') không dịch được từ giá trị ${String(dvType.value.value)} — bỏ qua node này`,
        );
        continue;
      }
      const tagType = this.#tagTypes.get(tag) as TagDataType;
      const expected = this.#expectedTypes.get(tag) ?? opcuaDataType(tagType);
      // Tương thích theo chiều dữ liệu chảy (OQ-415): I cần tag→node không
      // mất; Q cần node→tag không mất.
      const from = area === 'Q' ? nodeDataType : expected;
      const to = area === 'Q' ? expected : nodeDataType;
      if (!isLosslessOpcuaConversion(from, to)) {
        this.emitWarning(
          'COM-W011',
          `kiểu của node '${nodeId}' (${String(nodeDataType)}) không tương thích với tag '${tag}' (${String(expected)}) — không ghi/đọc node này`,
        );
        continue;
      }
      const access = dvAccess.statusCode.isGood() ? (dvAccess.value.value as number) : 0;
      const writable = (access & AccessLevelFlag.CurrentWrite) !== 0;
      const readable = (access & AccessLevelFlag.CurrentRead) !== 0;
      // Tag I → node không cho ghi: GIỮ node (không loại lúc setup) —
      // §8.2.4 xử lý lúc ghi: BadNotWritable → chặn tag + quality 'bad'.
      // Chỉ loại tag Q → node không cho đọc (không subscribe được).
      // (Quyết định tier B — xem OQ-415.)
      if (area === 'Q' && !readable) {
        this.emitWarning('COM-W011', `node '${nodeId}' của tag Q '${tag}' không cho đọc (AccessLevel ${String(access)}) — không đọc node này`);
        continue;
      }
      this.#nodes.set(tag, { nodeId, dataType: nodeDataType, writable });
      if (area === 'Q') qTags.push(tag);
    }
    if (qTags.length === 0) return;
    const sub = await session.createSubscription2({
      requestedPublishingInterval: this.#publishingIntervalMs,
      requestedMaxKeepAliveCount: 10,
      requestedLifetimeCount: 100,
      maxNotificationsPerPublish: 100,
      publishingEnabled: true,
      priority: 10,
    });
    this.#subscription = sub;
    sub.on('terminated', () => {
      this.transportFailed(new Error('subscription OPC UA đã kết thúc (terminated)'));
    });
    const group = await sub.monitorItems(
      qTags.map((tag) => ({
        nodeId: (this.#nodes.get(tag) as ResolvedNode).nodeId,
        attributeId: AttributeIds.Value,
      })),
      { samplingInterval: this.#publishingIntervalMs, queueSize: 10, discardOldest: true },
      TimestampsToReturn.Both,
    );
    this.#monitored = group;
    group.on('changed', (_item, dv, index) => {
      const tag = qTags[index] as string;
      this.#onQChange(tag, dv);
    });
    group.on('terminated', () => {
      this.transportFailed(new Error('monitored items OPC UA đã kết thúc (terminated)'));
    });
    group.on('err', (message) => {
      if (!this.#monitorWarned.has(message)) {
        this.#monitorWarned.add(message);
        this.emitWarning('COM-W011', `monitored item OPC UA lỗi: ${message}`);
      }
    });
  }

  /** Giá trị Q mới từ subscription → cache của khung (kèm kiểm khoảng lúc đọc). */
  #onQChange(tag: string, dv: DataValue): void {
    const tagType = this.#tagTypes.get(tag);
    if (tagType === undefined) return;
    if (dv.statusCode.isBad()) {
      this.updateQBad(tag, `giá trị từ PLC có status ${dv.statusCode.toString()}`);
      return;
    }
    const coerced = coerceWriteValue(tagType, dv.value.value);
    if (!coerced.ok) {
      this.updateQBad(tag, `giá trị ${String(dv.value.value)} không ép được về kiểu ${tagType} (${coerced.code})`);
      return;
    }
    let value: TagValue = coerced.value;
    // DWord/UDInt > 2^31: giữ nguyên số ở TagDB dạng >>> 0 (như §9).
    if ((tagType === 'DWord' || tagType === 'UDInt') && typeof value === 'number') {
      value = value >>> 0;
    }
    this.updateQ(tag, value);
    this.#lastReadWallMs = Date.now();
  }

  /** Dọn transport theo thứ tự ngược lúc dựng; không ném (dọn dẹp). */
  async #teardownTransport(): Promise<void> {
    const group = this.#monitored;
    this.#monitored = undefined;
    const sub = this.#subscription;
    this.#subscription = undefined;
    const session = this.#session;
    this.#session = undefined;
    const client = this.#client;
    this.#client = undefined;
    const cm = this.#clientCertManager;
    this.#clientCertManager = undefined;
    if (group !== undefined) {
      try {
        await group.terminate();
      } catch {
        // Dọn dẹp không ném.
      }
    }
    if (sub !== undefined) {
      try {
        await sub.terminate();
      } catch {
        // Dọn dẹp không ném.
      }
    }
    if (session !== undefined) {
      try {
        await session.close();
      } catch {
        // Dọn dẹp không ném.
      }
    }
    if (client !== undefined) {
      try {
        await client.disconnect();
      } catch {
        // Dọn dẹp không ném.
      }
    }
    if (cm !== undefined) {
      try {
        await cm.dispose();
      } catch {
        // Dọn dẹp không ném.
      }
    }
  }
}
