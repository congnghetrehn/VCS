// Lõi gói FAT ZIP v1 — @vcs/report (M6 §9.11, P6.3.9 Q3=A
// docs/plans/P6.3.9.md): manifest.json + SHA256SUMS + đóng gói tất
// định (entry sắp xếp, timestamp biên cấp = thời điểm ký/đóng gói,
// nén cố định) + verify thuần trên bytes không DB (manifest/
// SHA256SUMS, sha256 từng tệp, thừa/thiếu/đổi tên, content_hash
// khớp results/signatures, baseline definition hash, snapshot
// hash) exit 0 đạt / 2 lệch / 3 hỏng. Không bí mật (hàng rào như
// baseline P6.3.6), tên evidence làm sạch chống traversal.

import { createHash } from 'node:crypto';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import * as yauzl from 'yauzl';
import * as yazl from 'yazl';
import { z } from 'zod';
import { fatContentHash, type ExpandedProcedure, type ResultStatus } from '@vcs/fat';
import {
  PKG_CATALOG,
  diag,
  equivalenceDefinitionSchema,
  type Diagnostic,
} from '@vcs/schemas';
import { canonicalJson, sha256Hex } from './model.js';
import { isSecretLikeName } from './template.js';

export function pkgDiag(code: string, message: string, file?: string): Diagnostic {
  const info = PKG_CATALOG.get(code);
  return diag(code, info?.severity ?? 'error', message, file !== undefined ? { file } : undefined, info?.hint);
}

export class PackageError extends Error {
  readonly diagnostics: Diagnostic[];
  constructor(diagnostics: Diagnostic[]) {
    super(diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '));
    this.name = 'PackageError';
    this.diagnostics = diagnostics;
  }
}

// --- results.json / baseline.json ----------------------------------------------

export interface FatPackageResultRow {
  id: string;
  stepId: string;
  status: string;
  byName: string;
  byRole: string;
  at: string;
  runId?: string;
  comment?: string;
  evidence: Array<{ artifactId: string; name: string; mime: string; size: number }>;
  value?: unknown;
  supersedesId?: string;
  current: boolean;
}

export interface FatPackagePunchRow {
  id: string;
  title: string;
  severity: string;
  status: string;
  source?: unknown;
  waiver?: unknown;
  [key: string]: unknown;
}

export interface FatPackageBaseline {
  id: string;
  label: string;
  locked: boolean;
  definitionHash?: string;
  projectHash?: string;
  files: Array<{ path: string; sha256: string; size: number }>;
  toolVersions?: Record<string, unknown>;
}

export interface FatPackageResults {
  format: 'vcs-fat-results';
  version: 1;
  draft: boolean;
  session: {
    id: string;
    procedureId: string;
    procedureVersion?: string;
    kind: string;
    state: string;
    baselineId?: string;
    procedureHash?: string;
    definitionHash?: string;
    parentSessionId?: string;
    createdBy?: string;
    started?: string;
    ended?: string;
  };
  snapshot: ExpandedProcedure;
  snapshotHash: string;
  baseline: FatPackageBaseline | null;
  results: FatPackageResultRow[];
  deviations: unknown[];
  witnessConfirmations: Array<{
    id: string;
    stepId: string;
    resultId: string;
    decision: string;
    byName: string;
    supersedesId?: string;
    current: boolean;
    [key: string]: unknown;
  }>;
  signatures: Array<{
    id: string;
    name: string;
    role: string;
    company?: string;
    at: string;
    statement: string;
    contentHash?: string;
    statementVersion?: number;
    supersedesId?: string;
    current: boolean;
  }>;
  punch: FatPackagePunchRow[];
  gate: { canComplete: boolean; canSign: boolean };
  /** Content hash ký lite P6.3.8 (vắng khi chưa gắn baseline). */
  contentHash?: string;
}

/** Definition hash baseline P6.3.6: sha256 "path\0sha256\0size\n" sắp xếp. */
export function definitionHashOfFiles(
  files: readonly { path: string; sha256: string; size: number }[],
): string {
  const hash = createHash('sha256');
  for (const f of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    hash.update(`${f.path}\0${f.sha256}\0${String(f.size)}\n`, 'utf8');
  }
  return hash.digest('hex');
}

/**
 * Content hash tính lại từ results.json (luật P6.3.8 @vcs/fat):
 * snapshot + baseline + definition hash + kết quả hiện hành +
 * punch liên quan phiên + witness confirmed phủ result hiện hành.
 * undefined khi phiên chưa gắn baseline/definition hash.
 */
export function recomputeFatContentHash(results: FatPackageResults): string | undefined {
  const { session } = results;
  if (session.baselineId === undefined || session.definitionHash === undefined) return undefined;
  const current = results.results.filter((r) => r.current);
  const currentIds = new Set(current.map((r) => r.id));
  const witness = results.witnessConfirmations
    .filter((c) => c.current && c.decision === 'confirmed' && currentIds.has(c.resultId))
    .map((c) => ({
      stepId: c.stepId,
      resultId: c.resultId,
      confirmationId: c.id,
      byName: c.byName,
    }));
  return fatContentHash({
    procedureHash: session.procedureHash ?? '',
    snapshot: results.snapshot,
    baselineId: session.baselineId,
    definitionHash: session.definitionHash,
    results: current.map((r) => ({
      stepId: r.stepId,
      resultId: r.id,
      status: r.status as ResultStatus,
      ...(r.runId !== undefined ? { runId: r.runId } : {}),
      // P6.3.10: điểm đo loop vào content hash (sửa measured trong
      // results.json mà không đổi hash = lệch); kết quả FAT cũ không
      // có value kind loop nên hash cũ nguyên vẹn.
      ...(typeof r.value === 'object' && r.value !== null &&
      (r.value as { kind?: unknown }).kind === 'loop'
        ? { value: r.value }
        : {}),
      evidenceArtifactIds: r.evidence.map((e) => e.artifactId),
    })),
    punch: results.punch
      .filter(
        (p) =>
          (p.source as { sessionId?: string } | undefined)?.sessionId === session.id,
      )
      .map((p) => ({
        id: p.id,
        severity: p.severity,
        status: p.status,
        ...((p.waiver as { expires?: string } | undefined)?.expires !== undefined
          ? { waiverExpires: (p.waiver as { expires: string }).expires }
          : {}),
      })),
    witness,
  });
}

// --- Tên evidence ----------------------------------------------------------------

/**
 * Làm sạch tên evidence chống traversal: bỏ thư mục, ký tự điều
 * khiển/không an toàn thành '-', không bắt đầu/kết thúc chấm-khoảng
 * trắng (Windows), trần 120 ký tự giữ đuôi mở rộng.
 */
export function sanitizeEvidenceName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? '';
  let clean = Array.from(base)
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 0x20 || code === 0x7f || '<>:"|?*'.includes(ch) ? '-' : ch;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '');
  if (clean === '') clean = 'evidence';
  if (clean.length > 120) {
    const dot = clean.lastIndexOf('.');
    const ext = dot > 0 ? clean.slice(dot).slice(0, 16) : '';
    clean = `${clean.slice(0, 120 - ext.length)}${ext}`;
  }
  return clean;
}

export function evidencePackagePath(artifactId: string, name: string): string {
  return `evidence/${artifactId}-${sanitizeEvidenceName(name)}`;
}

// --- Đóng gói ----------------------------------------------------------------------

export interface FatPackageEvidenceInput {
  artifactId: string;
  name: string;
  mime: string;
  bytes: Buffer;
}

export interface BuildFatPackageInput {
  /** results chưa có snapshotHash/contentHash — lõi tính và ghi vào. */
  results: Omit<FatPackageResults, 'snapshotHash' | 'contentHash'>;
  reportHtml: string;
  reportPdf?: Buffer;
  punchXlsx: Buffer;
  evidence: FatPackageEvidenceInput[];
  /** Timestamp entry zip: thời điểm ký (signed) hoặc đóng gói. */
  timestamp: Date;
}

export type FatPackageKind = 'fat-package' | 'loopcheck' | 'sat' | 'equivalence' | 'mutation';

/** Manifest kind từ kind phiên: fat giữ 'fat-package' tương thích ngược. */
export function packageKindForSession(sessionKind: string): FatPackageKind {
  return sessionKind === 'loopcheck' || sessionKind === 'sat' ? sessionKind : 'fat-package';
}

export interface FatPackageManifest {
  schemaVersion: 1;
  kind: FatPackageKind;
  draft: boolean;
  sessionId: string;
  procedureId: string;
  state: string;
  baselineId?: string | undefined;
  contentHash?: string | undefined;
  snapshotHash: string;
  definitionHash?: string | undefined;
  timestamp: string;
  files: Array<{ path: string; size: number; sha256: string }>;
}

export interface BuildFatPackageResult {
  zip: Buffer;
  manifest: FatPackageManifest;
  results: FatPackageResults;
  diagnostics: Diagnostic[];
}

function packageReadme(manifest: FatPackageManifest): string {
  return [
    `# Gói ${manifest.kind === 'fat-package' ? 'FAT' : manifest.kind} VCS — phiên ${manifest.sessionId}${manifest.draft ? ' (DRAFT)' : ''}`,
    '',
    manifest.draft
      ? '> **DRAFT**: phiên chưa completed|signed|closed — gói này không phải bằng chứng nghiệm thu chính thức.'
      : '> Gói bản chính (phiên completed|signed|closed).',
    '',
    `- Procedure: ${manifest.procedureId}`,
    `- Trạng thái phiên: ${manifest.state}`,
    `- Baseline: ${manifest.baselineId ?? 'thiếu (chưa gắn baseline)'}`,
    `- Content hash: ${manifest.contentHash ?? 'thiếu (chưa gắn baseline)'}`,
    `- Snapshot hash: ${manifest.snapshotHash}`,
    `- Definition hash: ${manifest.definitionHash ?? 'thiếu'}`,
    `- Timestamp đóng gói/ký: ${manifest.timestamp}`,
    '',
    '## Kiểm chứng độc lập (không cần DB)',
    '',
    '```',
    'vcs package verify <file.zip>   # exit 0 đạt / 2 lệch / 3 hỏng',
    '```',
    '',
    'Verify tính lại sha256 từng tệp so manifest.json + SHA256SUMS,',
    'phát hiện thừa/thiếu/đổi tên, content_hash từ results.json +',
    'signatures, baseline definition hash và snapshot hash.',
    'Chữ ký lite trong VCS không phải chữ ký PKI pháp lý (D-018 chưa chốt).',
    'Mẫu FAT công ty thật chưa đối chiếu (X-009) khi fixture tổng hợp.',
    '',
  ].join('\n');
}

function prettyCanonical(value: unknown): string {
  return `${JSON.stringify(JSON.parse(canonicalJson(value)) as unknown, null, 2)}\n`;
}

/**
 * Đóng gói tất định: cùng đầu vào + cùng timestamp → cùng byte zip.
 * Chặn: evidence giống bí mật (PKG-E003), evidence bytes không khớp
 * artifactId content-addressed (PKG-E001), phiên chưa complete mà
 * không draft (PKG-E002 — kiểm ở đây, server không tự quyết lặng).
 */
export async function buildFatPackage(
  input: BuildFatPackageInput,
): Promise<BuildFatPackageResult> {
  const diagnostics: Diagnostic[] = [];
  const { session } = input.results;
  const mainStates = ['completed', 'signed', 'closed'];
  if (!input.results.draft && !mainStates.includes(session.state)) {
    throw new PackageError([
      pkgDiag(
        'PKG-E002',
        `phiên ${session.id} đang ${session.state} — bản chính chỉ cho completed|signed|closed, chọn đóng gói DRAFT tường minh`,
      ),
    ]);
  }
  if (input.results.draft) {
    diagnostics.push(
      pkgDiag('PKG-W001', `gói DRAFT cho phiên ${session.id} (${session.state}) — đóng dấu report/manifest`),
    );
  }
  if (!['fat', 'loopcheck', 'sat'].includes(session.kind)) {
    throw new PackageError([
      pkgDiag('PKG-E001', `kind phiên '${session.kind}' không thuộc fat|loopcheck|sat — không đóng gói relabel thành fat-package`),
    ]);
  }
  if (input.results.snapshot.kind !== session.kind || input.results.snapshot.id !== session.procedureId) {
    throw new PackageError([
      pkgDiag('PKG-E001', `snapshot ${input.results.snapshot.kind}/${input.results.snapshot.id} lệch phiên ${session.kind}/${session.procedureId} — không đóng gói`),
    ]);
  }
  const snapshotYaml = stringifyYaml(input.results.snapshot);
  const snapshotHash = sha256Hex(snapshotYaml);
  const results: FatPackageResults = {
    ...input.results,
    snapshotHash,
  };
  const contentHash = recomputeFatContentHash(results);
  if (contentHash !== undefined) results.contentHash = contentHash;
  // Phiên signed phải có chữ ký lite hiện hành engineer + witness gắn
  // đúng content hash (P6.3.8) — thiếu là bằng chứng giả, chặn đóng gói.
  if (session.state === 'signed') {
    const current = results.signatures.filter((sig) => sig.current);
    const roles = new Set(current.map((sig) => sig.role));
    if (!roles.has('engineer') || !roles.has('witness')) {
      throw new PackageError([
        pkgDiag('PKG-E001', `phiên ${session.id} trạng thái signed nhưng thiếu chữ ký lite hiện hành engineer/witness — không đóng gói bản signed giả`),
      ]);
    }
    for (const sig of current) {
      if (sig.contentHash === undefined || sig.contentHash !== contentHash) {
        throw new PackageError([
          pkgDiag('PKG-E001', `chữ ký hiện hành ${sig.role}/${sig.name} thiếu content_hash hoặc lệch nội dung gói — không đóng gói`),
        ]);
      }
    }
  }
  if (session.baselineId !== undefined) {
    if (results.baseline === null || results.baseline.id !== session.baselineId || !results.baseline.locked) {
      throw new PackageError([
        pkgDiag('PKG-E001', `baseline của phiên ${session.id} thiếu/lệch id/chưa khóa — không đóng gói gói lệch baseline`),
      ]);
    }
  }
  // Evidence khai trong results phải có nguyên byte trong gói.
  const inputEvidenceIds = new Set(input.evidence.map((ev) => ev.artifactId));
  const referencedEvidenceIds = new Set(
    results.results.flatMap((row) => row.evidence.map((ref) => ref.artifactId)),
  );
  for (const ev of input.evidence) {
    if (!referencedEvidenceIds.has(ev.artifactId)) {
      throw new PackageError([
        pkgDiag('PKG-E001', `evidence '${ev.name}' đóng gói nhưng không khai trong results — gói thừa bằng chứng không truy vết`),
      ]);
    }
  }
  for (const row of results.results) {
    for (const ref of row.evidence) {
      if (!inputEvidenceIds.has(ref.artifactId)) {
        throw new PackageError([
          pkgDiag('PKG-E001', `evidence '${ref.name}' (${ref.artifactId.slice(0, 12)}…) khai trong results nhưng thiếu bytes đóng gói`),
        ]);
      }
      if (isSecretLikeName(ref.name)) {
        throw new PackageError([
          pkgDiag('PKG-E003', `evidence '${ref.name}' giống tệp bí mật — bị chặn khỏi gói FAT`),
        ]);
      }
    }
  }

  const files = new Map<string, Buffer>();
  const add = (path: string, data: Buffer | string): void => {
    files.set(path, typeof data === 'string' ? Buffer.from(data, 'utf8') : data);
  };
  add('report.html', input.reportHtml);
  if (input.reportPdf !== undefined) add('report.pdf', input.reportPdf);
  add('results.json', prettyCanonical(results));
  add('procedure-snapshot.yaml', snapshotYaml);
  add(
    'baseline.json',
    prettyCanonical(
      results.baseline ?? {
        missing: true,
        note: 'phiên chưa gắn baseline — thiếu tường minh, không baseline giả',
      },
    ),
  );
  add('punch.xlsx', input.punchXlsx);
  const seenEvidence = new Set<string>();
  for (const ev of input.evidence) {
    if (isSecretLikeName(ev.name)) {
      throw new PackageError([
        pkgDiag('PKG-E003', `evidence '${ev.name}' giống tệp bí mật — bị chặn khỏi gói FAT`),
      ]);
    }
    if (sha256Hex(ev.bytes) !== ev.artifactId) {
      throw new PackageError([
        pkgDiag(
          'PKG-E001',
          `evidence '${ev.name}' bytes không khớp artifactId ${ev.artifactId} (content-addressed) — artifact hỏng/đã sửa`,
        ),
      ]);
    }
    if (seenEvidence.has(ev.artifactId)) continue;
    seenEvidence.add(ev.artifactId);
    const path = evidencePackagePath(ev.artifactId, ev.name);
    add(path, ev.bytes);
  }
  const manifest: FatPackageManifest = {
    schemaVersion: 1,
    kind: packageKindForSession(session.kind),
    draft: results.draft,
    sessionId: session.id,
    procedureId: session.procedureId,
    state: session.state,
    ...(session.baselineId !== undefined ? { baselineId: session.baselineId } : {}),
    ...(contentHash !== undefined ? { contentHash } : {}),
    snapshotHash,
    ...(session.definitionHash !== undefined ? { definitionHash: session.definitionHash } : {}),
    timestamp: input.timestamp.toISOString(),
    files: [],
  };
  add('README.md', packageReadme(manifest));
  manifest.files = [...files.entries()]
    .map(([path, data]) => ({ path, size: data.length, sha256: sha256Hex(data) }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
  add('manifest.json', prettyCanonical(manifest));
  const sums = [...files.entries()]
    .map(([path, data]) => `${sha256Hex(data)}  ${path}`)
    .sort((a, b) => {
      const pa = a.slice(66);
      const pb = b.slice(66);
      return pa < pb ? -1 : pa > pb ? 1 : 0;
    })
    .join('\n');
  add('SHA256SUMS', `${sums}\n`);

  const zip = new yazl.ZipFile();
  for (const path of [...files.keys()].sort()) {
    zip.addBuffer(files.get(path) as Buffer, path, {
      mtime: input.timestamp,
      mode: 0o100644,
      compress: true,
      compressionLevel: 9,
    });
  }
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
  return { zip: Buffer.concat(chunks), manifest, results, diagnostics };
}

// --- Verify ------------------------------------------------------------------------

export const PACKAGE_VERIFY_LIMITS = {
  maxEntries: 20_000,
  maxUncompressedBytes: 2 * 1024 * 1024 * 1024,
  maxManifestBytes: 16 * 1024 * 1024,
} as const;

export interface PackageVerifyItem {
  path: string;
  status: 'ok' | 'mismatch' | 'missing' | 'extra' | 'renamed';
  detail?: string;
}

export interface PackageVerifyResult {
  exitCode: 0 | 2 | 3;
  ok: boolean;
  draft?: boolean;
  sessionId?: string;
  contentHash?: string;
  items: PackageVerifyItem[];
  diagnostics: Diagnostic[];
}

const manifestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  kind: z.enum(['fat-package', 'loopcheck', 'sat', 'equivalence', 'mutation']),
  draft: z.boolean(),
  sessionId: z.string().min(1),
  procedureId: z.string().min(1),
  state: z.string().min(1),
  baselineId: z.string().optional(),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  snapshotHash: z.string().regex(/^[0-9a-f]{64}$/),
  definitionHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  timestamp: z.string().min(1),
  files: z.array(
    z.strictObject({
      path: z.string().min(1),
      size: z.number().int().min(0),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
    }),
  ),
});

function unsafeZipPath(name: string): boolean {
  return (
    name === '' ||
    name.includes('\\') ||
    name.includes('\0') ||
    name.startsWith('/') ||
    /^[A-Za-z]:/.test(name) ||
    name.split('/').some((seg) => seg === '..' || seg === '.')
  );
}

const CRC32_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = (CRC32_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function readZipEntries(
  zipBytes: Buffer,
): Promise<Map<string, Buffer> | { error: string }> {
  return new Promise((resolvePromise) => {
    let settled = false;
    const settle = (value: Map<string, Buffer> | { error: string }): void => {
      if (settled) return;
      settled = true;
      resolvePromise(value);
    };
    yauzl.fromBuffer(
      zipBytes,
      { lazyEntries: true, validateEntrySizes: false, autoClose: true },
      (err, zip) => {
        if (err) {
          settle({ error: err.message });
          return;
        }
        const entries = new Map<string, Buffer>();
        let total = 0;
        let count = 0;
        let failed: string | undefined;
        zip.on('error', (e: Error) => {
          failed = e.message;
          settle({ error: e.message });
        });
        zip.on('entry', (entry: yauzl.Entry) => {
          count += 1;
          const name = entry.fileName;
          const fail = (msg: string): void => {
            failed = msg;
            zip.close();
            settle({ error: msg });
          };
          if (count > PACKAGE_VERIFY_LIMITS.maxEntries) {
            fail(`vượt trần ${String(PACKAGE_VERIFY_LIMITS.maxEntries)} entry`);
            return;
          }
          if (unsafeZipPath(name.replace(/\/$/, ''))) {
            fail(`entry '${name}' đường dẫn nguy hiểm (traversal/tuyệt đối)`);
            return;
          }
          // Symlink/fifo/device không phải tệp thường của gói v1:
          // giải nén có thể trỏ ra ngoài thư mục đích.
          const mode = (entry.externalFileAttributes >>> 16) & 0xffff;
          const fileType = mode & 0o170000;
          // fileType 0 = tool đóng gói ngoài không ghi loại tệp
          // (python zipfile/Windows): coi là tệp thường, chỉ chặn
          // loại đặc biệt tường minh (symlink/fifo/device/socket).
          if (fileType !== 0 && fileType !== 0o100000 && fileType !== 0o040000) {
            fail(`entry '${name}' không phải tệp thường (symlink/đặc biệt) — gói FAT v1 chỉ chứa tệp thường`);
            return;
          }
          if (name.endsWith('/')) {
            zip.readEntry();
            return;
          }
          if (entries.has(name)) {
            fail(`entry trùng '${name}'`);
            return;
          }
          if ((entry.generalPurposeBitFlag & 0x1) !== 0) {
            fail(`entry '${name}' mã hóa — gói FAT v1 không mã hóa`);
            return;
          }
          if (entry.compressionMethod !== 0 && entry.compressionMethod !== 8) {
            fail(`entry '${name}' method nén ${String(entry.compressionMethod)} lạ`);
            return;
          }
          total += entry.uncompressedSize;
          if (total > PACKAGE_VERIFY_LIMITS.maxUncompressedBytes) {
            fail('tổng giải nén vượt trần chống zip-bomb');
            return;
          }
          zip.openReadStream(entry, (streamErr, stream) => {
            if (streamErr) {
              fail(streamErr.message);
              return;
            }
            const chunks: Buffer[] = [];
            let actual = 0;
            stream.on('data', (c: Buffer) => {
              actual += c.length;
              // Header khai size nhỏ nhưng stream nở lớn (zip-bomb
              // trá hình): đếm byte thật, vượt khai/trần là hỏng.
              if (actual > entry.uncompressedSize || actual > PACKAGE_VERIFY_LIMITS.maxUncompressedBytes) {
                fail(`entry '${name}' giải nén vượt size khai trong header/trần chống zip-bomb`);
                return;
              }
              chunks.push(c);
            });
            stream.on('error', (e: Error) => { fail(e.message); });
            stream.on('end', () => {
              if (failed !== undefined) return;
              const data = Buffer.concat(chunks);
              if (data.length !== entry.uncompressedSize) {
                fail(`entry '${name}' size thực ${String(data.length)} lệch header ${String(entry.uncompressedSize)}`);
                return;
              }
              if (crc32(data) !== entry.crc32) {
                fail(`entry '${name}' CRC32 lệch header zip — tệp đã bị sửa/hỏng`);
                return;
              }
              entries.set(name, data);
              zip.readEntry();
            });
          });
        });
        zip.on('end', () => {
          settle(failed !== undefined ? { error: failed } : entries);
        });
        zip.on('close', () => {
          if (failed !== undefined) settle({ error: failed });
        });
        zip.readEntry();
      },
    );
  });
}

function corrupt(message: string): PackageVerifyResult {
  return {
    exitCode: 3,
    ok: false,
    items: [],
    diagnostics: [pkgDiag('PKG-E006', message)],
  };
}

/**
 * Verify gói FAT từ bytes, không DB. Hỏng cấu trúc (không zip/
 * thiếu manifest-SHA256SUMS/manifest sai schema/entry nguy hiểm)
 * exit 3; lệch nội dung (hash/thừa/thiếu/đổi tên/content_hash/
 * definition hash/snapshot hash/bí mật) exit 2 liệt kê từng mục.
 */
export async function verifyFatPackage(zipBytes: Buffer): Promise<PackageVerifyResult> {
  const read = await readZipEntries(zipBytes);
  if (!(read instanceof Map)) return corrupt(`gói hỏng: ${read.error}`);
  const entries = read;
  const manifestBytes = entries.get('manifest.json');
  const sumsBytes = entries.get('SHA256SUMS');
  if (manifestBytes === undefined || sumsBytes === undefined) {
    return corrupt(
      `gói thiếu ${manifestBytes === undefined ? 'manifest.json' : 'SHA256SUMS'} — không phải gói FAT v1`,
    );
  }
  if (manifestBytes.length > PACKAGE_VERIFY_LIMITS.maxManifestBytes) {
    return corrupt('manifest.json vượt trần kích thước');
  }
  let manifest: FatPackageManifest;
  try {
    const parsed = manifestSchema.safeParse(JSON.parse(manifestBytes.toString('utf8')) as unknown);
    if (!parsed.success) {
      return corrupt(
        `manifest.json sai schema: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
    }
    manifest = parsed.data;
  } catch {
    return corrupt('manifest.json không phải JSON hợp lệ');
  }
  {
    const seen = new Set<string>();
    for (const f of manifest.files) {
      if (seen.has(f.path)) return corrupt(`manifest.json khai trùng tệp '${f.path}'`);
      seen.add(f.path);
      if (f.path === 'manifest.json' || f.path === 'SHA256SUMS' || unsafeZipPath(f.path)) {
        return corrupt(`manifest.json khai đường dẫn không hợp lệ '${f.path}'`);
      }
    }
  }

  const items: PackageVerifyItem[] = [];
  const diagnostics: Diagnostic[] = [];
  const mismatch = (path: string, detail: string): void => {
    items.push({ path, status: 'mismatch', detail });
    diagnostics.push(pkgDiag('PKG-E005', `${path}: ${detail}`, path));
  };

  // SHA256SUMS: "<sha256>  <path>" mỗi dòng.
  const sums = new Map<string, string>();
  for (const line of sumsBytes.toString('utf8').split('\n')) {
    if (line.trim() === '') continue;
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (m === null) {
      mismatch('SHA256SUMS', `dòng không hợp lệ: ${line.slice(0, 80)}`);
      continue;
    }
    const sumPath = m[2] as string;
    if (sums.has(sumPath)) {
      mismatch('SHA256SUMS', `dòng trùng cho '${sumPath}'`);
      continue;
    }
    sums.set(sumPath, m[1] as string);
  }
  for (const sumPath of sums.keys()) {
    if (sumPath === 'SHA256SUMS' || !entries.has(sumPath)) {
      mismatch('SHA256SUMS', `dòng cho tệp không có trong gói: '${sumPath}'`);
    }
  }

  const manifestFiles = new Map(manifest.files.map((f) => [f.path, f]));
  const actualSha = new Map<string, string>();
  for (const [path, data] of entries) actualSha.set(path, sha256Hex(data));

  // Tệp khai trong manifest: thiếu/đổi nội dung; SHA256SUMS khớp manifest.
  const missing: string[] = [];
  for (const f of manifest.files) {
    const data = entries.get(f.path);
    if (data === undefined) {
      missing.push(f.path);
      continue;
    }
    if (data.length !== f.size || actualSha.get(f.path) !== f.sha256) {
      mismatch(
        f.path,
        `sha256 lệch manifest (manifest ${f.sha256.slice(0, 12)}…, thực ${String(actualSha.get(f.path)).slice(0, 12)}…, size ${String(data.length)}/${String(f.size)})`,
      );
    } else if (sums.get(f.path) !== f.sha256) {
      mismatch(f.path, 'SHA256SUMS không khớp manifest cho tệp này');
    } else {
      items.push({ path: f.path, status: 'ok' });
    }
  }
  // manifest.json tự nó phải khớp SHA256SUMS.
  if (sums.get('manifest.json') !== actualSha.get('manifest.json')) {
    mismatch('manifest.json', 'SHA256SUMS không khớp sha256 manifest.json thực');
  } else {
    items.push({ path: 'manifest.json', status: 'ok' });
  }
  if (!items.some((i) => i.path === 'SHA256SUMS' && i.status !== 'ok')) {
    items.push({ path: 'SHA256SUMS', status: 'ok' });
  }
  // Tệp lõi v1 bắt buộc: thiếu (kể cả khi manifest đã sửa theo) là lệch.
  const coreFiles =
    manifest.kind === 'equivalence'
      ? ['README.md', 'report.html', 'results.json', 'definition-snapshot.yaml', 'baseline.json', 'tags.xlsx']
      : manifest.kind === 'mutation'
        ? ['README.md', 'report.html', 'results.json', 'baseline.json', 'mutants.xlsx']
        : ['README.md', 'report.html', 'results.json', 'procedure-snapshot.yaml', 'baseline.json', 'punch.xlsx'];
  for (const core of coreFiles) {
    if (!entries.has(core) && !manifestFiles.has(core)) {
      mismatch(core, `thiếu tệp lõi gói ${manifest.kind} v1 (entry/manifest)`);
    }
  }
  // Thừa/đổi tên: entry không khai; cùng sha với tệp thiếu = đổi tên.
  const extra = [...entries.keys()].filter(
    (p) => p !== 'manifest.json' && p !== 'SHA256SUMS' && !manifestFiles.has(p),
  );
  const renamedFrom = new Set<string>();
  for (const path of extra) {
    const sha = actualSha.get(path);
    const from = missing.find(
      (m) => !renamedFrom.has(m) && manifestFiles.get(m)?.sha256 === sha,
    );
    if (from !== undefined) {
      renamedFrom.add(from);
      items.push({ path, status: 'renamed', detail: `đổi tên từ ${from}` });
      diagnostics.push(
        pkgDiag('PKG-E005', `${path}: tệp đổi tên từ ${from} (cùng sha256, khác đường dẫn)`, path),
      );
    } else {
      items.push({ path, status: 'extra', detail: 'tệp thừa không khai trong manifest' });
      diagnostics.push(pkgDiag('PKG-E005', `${path}: tệp thừa không khai trong manifest`, path));
    }
  }
  for (const path of missing) {
    if (renamedFrom.has(path)) continue;
    items.push({ path, status: 'missing', detail: 'thiếu tệp khai trong manifest' });
    diagnostics.push(pkgDiag('PKG-E005', `${path}: thiếu tệp khai trong manifest`, path));
  }
  // Bí mật trong gói = lệch an toàn, nêu rõ.
  for (const path of entries.keys()) {
    if (isSecretLikeName(path)) {
      diagnostics.push(pkgDiag('PKG-E003', `${path}: tên tệp giống bí mật trong gói FAT`, path));
      if (!items.some((i) => i.path === path && i.status !== 'ok')) {
        items.push({ path, status: 'mismatch', detail: 'tên tệp giống bí mật' });
      }
    }
  }

  if (manifest.kind === 'mutation') {
    verifyMutationSemantic(entries, manifest, mismatch);
    items.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const okMut = diagnostics.every((d) => d.severity !== 'error');
    if (manifest.draft) {
      diagnostics.push(pkgDiag('PKG-W001', `gói DRAFT mutation run ${manifest.sessionId} — chưa done`));
    }
    return {
      exitCode: okMut ? 0 : 2,
      ok: okMut,
      draft: manifest.draft,
      sessionId: manifest.sessionId,
      ...(manifest.contentHash !== undefined ? { contentHash: manifest.contentHash } : {}),
      items,
      diagnostics,
    };
  }

  if (manifest.kind === 'equivalence') {
    verifyEquivalenceSemantic(entries, manifest, mismatch, diagnostics);
    items.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const okEq = diagnostics.every((d) => d.severity !== 'error');
    if (manifest.draft) {
      diagnostics.push(pkgDiag('PKG-W001', `gói DRAFT equivalence run ${manifest.sessionId} — chưa đạt/chưa đóng`));
    }
    return {
      exitCode: okEq ? 0 : 2,
      ok: okEq,
      draft: manifest.draft,
      sessionId: manifest.sessionId,
      ...(manifest.contentHash !== undefined ? { contentHash: manifest.contentHash } : {}),
      items,
      diagnostics,
    };
  }

  // Nội dung ngữ nghĩa: results/baseline/snapshot/content_hash.
  // results.json là dữ liệu ngoài: validate shape trước khi dùng,
  // hỏng shape = lệch exit 2 nêu rõ, không throw sập verify/CLI.
  const resultsBytes = entries.get('results.json');
  const snapshotBytes = entries.get('procedure-snapshot.yaml');
  const baselineBytes = entries.get('baseline.json');
  const hex64 = z.string().regex(/^[0-9a-f]{64}$/);
  const resultsSchema = z.looseObject({
    format: z.literal('vcs-fat-results'),
    version: z.literal(1),
    draft: z.boolean(),
    session: z.looseObject({
      id: z.string().min(1),
      procedureId: z.string().min(1),
      kind: z.enum(['fat', 'loopcheck', 'sat']),
      state: z.string().min(1),
      baselineId: z.string().optional(),
      definitionHash: hex64.optional(),
      procedureHash: z.string().optional(),
    }),
    snapshot: z.looseObject({ id: z.string().min(1), kind: z.enum(['fat', 'loopcheck', 'sat']) }),
    snapshotHash: hex64,
    baseline: z
      .looseObject({
        id: z.string(),
        locked: z.boolean(),
        definitionHash: hex64.optional(),
        files: z.array(
          z.looseObject({ path: z.string(), sha256: hex64, size: z.number().int().min(0) }),
        ),
      })
      .nullable(),
    results: z.array(
      z.looseObject({
        id: z.string(),
        stepId: z.string(),
        status: z.string(),
        current: z.boolean(),
        evidence: z.array(
          z.looseObject({
            artifactId: hex64,
            name: z.string(),
            mime: z.string(),
            size: z.number().int().min(0),
          }),
        ),
      }),
    ),
    deviations: z.array(z.unknown()),
    witnessConfirmations: z.array(
      z.looseObject({
        id: z.string(),
        stepId: z.string(),
        resultId: z.string(),
        decision: z.string(),
        byName: z.string(),
        current: z.boolean(),
      }),
    ),
    signatures: z.array(
      z.looseObject({
        id: z.string(),
        name: z.string(),
        role: z.string(),
        at: z.string(),
        current: z.boolean(),
        contentHash: hex64.optional(),
      }),
    ),
    punch: z.array(z.looseObject({ id: z.string(), severity: z.string(), status: z.string() })),
    gate: z.looseObject({ canComplete: z.boolean(), canSign: z.boolean() }),
    contentHash: hex64.optional(),
  });
  let results: FatPackageResults | undefined;
  if (resultsBytes !== undefined) {
    let raw: unknown;
    try {
      raw = JSON.parse(resultsBytes.toString('utf8')) as unknown;
    } catch {
      mismatch('results.json', 'không phải JSON hợp lệ');
    }
    if (raw !== undefined) {
      const parsed = resultsSchema.safeParse(raw);
      if (!parsed.success) {
        mismatch(
          'results.json',
          `sai schema vcs-fat-results v1: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        );
      } else {
        results = raw as FatPackageResults;
      }
    }
  }
  if (results !== undefined && snapshotBytes !== undefined) {
    const { session } = results;
    if (results.draft !== manifest.draft) {
      mismatch('manifest.json', `draft manifest=${String(manifest.draft)} lệch results=${String(results.draft)}`);
    }
    // Bản chính chỉ completed|signed|closed: relabel DRAFT thành bản
    // chính (sửa cả manifest+results+hash) vẫn bị bắt ở đây.
    if (!manifest.draft && !['completed', 'signed', 'closed'].includes(session.state)) {
      mismatch(
        'results.json#session',
        `gói bản chính nhưng phiên đang ${session.state} — chưa complete chỉ được DRAFT đóng dấu`,
      );
    }
    if (session.id !== manifest.sessionId) mismatch('results.json', 'session id lệch manifest');
    if (packageKindForSession(session.kind) !== manifest.kind) {
      mismatch(
        'manifest.json',
        `manifest kind ${manifest.kind} lệch kind phiên ${session.kind} trong results.json`,
      );
    }
    if (session.procedureId !== manifest.procedureId) {
      mismatch('results.json', `procedureId ${session.procedureId} lệch manifest ${manifest.procedureId}`);
    }
    if (session.state !== manifest.state) {
      mismatch('results.json', `state phiên ${session.state} lệch manifest ${manifest.state}`);
    }
    if (session.baselineId !== manifest.baselineId) {
      mismatch('results.json', 'baselineId phiên lệch manifest');
    }
    if (session.definitionHash !== manifest.definitionHash) {
      mismatch('results.json', 'definitionHash phiên lệch manifest');
    }
    const snapshotId = (results.snapshot as { id?: string }).id;
    if (snapshotId !== undefined && snapshotId !== session.procedureId) {
      mismatch('procedure-snapshot.yaml', `snapshot id ${snapshotId} lệch procedureId phiên`);
    }
    if (results.snapshot.kind !== session.kind) {
      mismatch(
        'procedure-snapshot.yaml',
        `snapshot kind ${results.snapshot.kind} lệch kind phiên ${session.kind} — gói relabel kind`,
      );
    }
    const snapshotSha = sha256Hex(snapshotBytes);
    if (snapshotSha !== manifest.snapshotHash || snapshotSha !== results.snapshotHash) {
      mismatch(
        'procedure-snapshot.yaml',
        `snapshot hash lệch (thực ${snapshotSha.slice(0, 12)}…, manifest ${manifest.snapshotHash.slice(0, 12)}…)`,
      );
    } else {
      try {
        const parsedSnapshot = parseYaml(snapshotBytes.toString('utf8')) as unknown;
        if (canonicalJson(parsedSnapshot) !== canonicalJson(results.snapshot)) {
          mismatch('procedure-snapshot.yaml', 'snapshot YAML lệch snapshot trong results.json');
        }
      } catch {
        mismatch('procedure-snapshot.yaml', 'YAML hỏng');
      }
    }
    const recomputed = recomputeFatContentHash(results);
    if (recomputed !== manifest.contentHash || recomputed !== results.contentHash) {
      mismatch(
        'results.json#contentHash',
        `content_hash tính lại ${recomputed?.slice(0, 12) ?? 'thiếu'}… lệch manifest ${manifest.contentHash?.slice(0, 12) ?? 'thiếu'}…/results ${results.contentHash?.slice(0, 12) ?? 'thiếu'}…`,
      );
    }
    const currentSigs = results.signatures.filter((sig) => sig.current);
    for (const sig of currentSigs) {
      if (sig.contentHash === undefined) {
        mismatch(
          'results.json#signatures',
          `chữ ký hiện hành ${sig.role}/${sig.name} thiếu content_hash — không gắn nội dung gói`,
        );
      } else if (sig.contentHash !== recomputed) {
        mismatch(
          'results.json#signatures',
          `chữ ký hiện hành ${sig.role}/${sig.name} content_hash lệch nội dung gói`,
        );
      }
    }
    if (session.state === 'signed') {
      const roles = new Set(currentSigs.map((sig) => sig.role));
      if (!roles.has('engineer') || !roles.has('witness')) {
        mismatch(
          'results.json#signatures',
          'phiên signed nhưng thiếu chữ ký lite hiện hành engineer/witness — bằng chứng ký giả',
        );
      }
    }
    // Evidence: tập artifactId trong gói phải khớp đúng khai trong
    // results (thiếu/thừa đều lệch), tên bí mật + size khai khớp thật.
    const referenced = new Map<string, { name: string; size: number }>();
    for (const row of results.results) {
      for (const ref of row.evidence) {
        if (!referenced.has(ref.artifactId)) referenced.set(ref.artifactId, ref);
        if (isSecretLikeName(ref.name)) {
          diagnostics.push(
            pkgDiag('PKG-E003', `evidence '${ref.name}' khai trong results giống tệp bí mật`, 'results.json'),
          );
        }
      }
    }
    const packaged = new Map<string, string>();
    for (const [path, data] of entries) {
      if (!path.startsWith('evidence/')) continue;
      const artifactId = path.slice('evidence/'.length).split('-')[0] ?? '';
      if (!/^[0-9a-f]{64}$/.test(artifactId)) {
        mismatch(path, 'tên evidence không có tiền tố artifactId sha256');
        continue;
      }
      if (packaged.has(artifactId)) {
        mismatch(path, `evidence trùng artifactId ${artifactId.slice(0, 12)}… với ${packaged.get(artifactId) ?? ''} — thừa bằng chứng cùng artifact`);
      }
      packaged.set(artifactId, path);
      if (sha256Hex(data) !== artifactId) {
        mismatch(path, 'bytes evidence không khớp artifactId content-addressed trong tên tệp');
      }
      const ref = referenced.get(artifactId);
      if (ref === undefined) {
        mismatch(path, 'evidence trong gói không khai trong results.json');
      } else if (ref.size !== data.length) {
        mismatch(path, `size evidence khai ${String(ref.size)} lệch byte thật ${String(data.length)}`);
      }
    }
    for (const [artifactId, ref] of referenced) {
      if (!packaged.has(artifactId)) {
        mismatch(
          `evidence/${artifactId}-${sanitizeEvidenceName(ref.name)}`,
          'evidence khai trong results.json nhưng thiếu trong gói',
        );
      }
    }
    // Baseline đối chiếu chéo session/manifest/results.
    if (session.baselineId !== undefined) {
      if (results.baseline === null || results.baseline.id !== session.baselineId) {
        mismatch('baseline.json', 'baseline trong results thiếu/lệch baselineId phiên');
      } else if (!results.baseline.locked) {
        mismatch('baseline.json', 'baseline gắn phiên chưa khóa (locked=false)');
      }
    } else if (results.baseline !== null) {
      mismatch('baseline.json', 'phiên không gắn baseline nhưng results khai baseline');
    }
  }
  if (baselineBytes !== undefined) {
    try {
      const baseline = JSON.parse(baselineBytes.toString('utf8')) as FatPackageBaseline & {
        missing?: boolean;
      };
      if (manifest.definitionHash !== undefined) {
        if (Array.isArray(baseline.files)) {
          const recomputedDef = definitionHashOfFiles(baseline.files);
          if (recomputedDef !== manifest.definitionHash || recomputedDef !== baseline.definitionHash) {
            mismatch(
              'baseline.json#definitionHash',
              `definition hash tính lại ${recomputedDef.slice(0, 12)}… lệch manifest/baseline`,
            );
          }
        } else {
          mismatch('baseline.json', 'thiếu danh sách files để kiểm definition hash');
        }
        if (manifest.baselineId !== undefined && baseline.id !== manifest.baselineId) {
          mismatch('baseline.json', `baseline id ${baseline.id} lệch manifest ${manifest.baselineId}`);
        }
        if (!baseline.locked) {
          mismatch('baseline.json', 'baseline trong gói chưa khóa (locked!=true)');
        }
        if (
          results?.baseline !== null &&
          results?.baseline !== undefined &&
          canonicalJson(baseline) !== canonicalJson(results.baseline)
        ) {
          mismatch('baseline.json', 'baseline.json lệch baseline trong results.json');
        }
      } else if (baseline.missing !== true) {
        mismatch('baseline.json', 'manifest không khai definitionHash nhưng baseline.json không phải dấu thiếu tường minh');
      }
    } catch {
      mismatch('baseline.json', 'không phải JSON hợp lệ');
    }
  }

  items.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const ok = diagnostics.every((d) => d.severity !== 'error');
  if (manifest.draft) {
    diagnostics.push(pkgDiag('PKG-W001', `gói DRAFT phiên ${manifest.sessionId} — chưa complete`));
  }
  return {
    exitCode: ok ? 0 : 2,
    ok,
    draft: manifest.draft,
    sessionId: manifest.sessionId,
    ...(manifest.contentHash !== undefined ? { contentHash: manifest.contentHash } : {}),
    items,
    diagnostics,
  };
}

// --- Gói equivalence (P6.3.11 Q3=A) ---------------------------------------------
// Cùng khung manifest/SHA256SUMS/verify không DB như gói FAT;
// manifest kind='equivalence', sessionId=run id, procedureId=
// definition id, state=verdict hiệu lực. Bản chính chỉ run done +
// verdict hiệu lực pass (kể cả sau chấp nhận); chưa đạt chỉ DRAFT.
// Verify tính lại điểm/verdict từ tags + chấp nhận, definition
// hash từ định nghĩa canonical, snapshot YAML khớp định nghĩa,
// evidence trace khớp khai, content hash — sửa results+manifest+
// SHA256SUMS đồng bộ vẫn bị bắt ở các đối chiếu chéo này. Mỏ neo
// hash ngoài gói vẫn là giới hạn chung (OQ-594).

export interface EquivalencePackageResults {
  format: 'vcs-equivalence-results';
  version: 1;
  draft: boolean;
  run: {
    id: string;
    definitionId: string;
    definitionHash: string;
    mode: string;
    status: string;
    verdict: 'pass' | 'fail';
    effectiveVerdict: 'pass' | 'fail';
    scorePercent: number;
    timeMatchPercent: number;
    firstDiffMs: number | null;
    bestEffort: boolean;
    baselineId?: string;
    baselineState?: string;
    started?: string;
    ended?: string;
  };
  definition: Record<string, unknown>;
  result: Record<string, unknown>;
  accepted: Array<Record<string, unknown>>;
  traces: Array<{ kind: string; artifactId: string; name: string; size: number }>;
  baseline: FatPackageBaseline | null;
  snapshotHash: string;
  contentHash: string;
}

export interface BuildEquivalencePackageInput {
  results: Omit<EquivalencePackageResults, 'snapshotHash' | 'contentHash'>;
  reportHtml: string;
  reportPdf?: Buffer;
  tagsXlsx: Buffer;
  definitionYaml: string;
  evidence: FatPackageEvidenceInput[];
  timestamp: Date;
}

export interface BuildEquivalencePackageResult {
  zip: Buffer;
  manifest: FatPackageManifest;
  results: EquivalencePackageResults;
  diagnostics: Diagnostic[];
}

/** Content hash equivalence: định nghĩa + kết quả + chấp nhận + verdict. */
export function equivalenceContentHash(
  results: Omit<EquivalencePackageResults, 'snapshotHash' | 'contentHash'>,
): string {
  return sha256Hex(
    canonicalJson({
      v: 1,
      run: results.run,
      definition: results.definition,
      result: results.result,
      accepted: results.accepted,
      traces: results.traces,
      baselineId: results.baseline?.id ?? null,
    }),
  );
}

interface EqTagRow {
  tag: string;
  classification: string;
  firstDiffMs: number | null;
  lastDiffMs: number | null;
  comparedPoints: number;
  matchedPoints: number;
}

/** Tính lại điểm/verdict từ tags + chấp nhận (luật Q2, thuần). */
export function recomputeEquivalenceVerdict(
  result: Record<string, unknown>,
  accepted: Array<Record<string, unknown>>,
): {
  scorePercent: number;
  timeMatchPercent: number;
  verdict: 'pass' | 'fail';
  effectiveVerdict: 'pass' | 'fail';
  firstDiffMs: number | null;
  counts: Record<string, number>;
} {
  const tags = (Array.isArray(result['tags']) ? result['tags'] : []) as EqTagRow[];
  const counts: Record<string, number> = {
    identical: 0,
    'time-shift': 0,
    'value-diff': 0,
    missing: 0,
  };
  for (const tag of tags) {
    if (tag.classification in counts) counts[tag.classification] = (counts[tag.classification] ?? 0) + 1;
  }
  const compared = tags.reduce((n, tag) => n + (tag.comparedPoints || 0), 0);
  const matched = tags.reduce((n, tag) => n + (tag.matchedPoints || 0), 0);
  const scorePercent =
    tags.length === 0 ? 0 : (((counts['identical'] ?? 0) + (counts['time-shift'] ?? 0)) / tags.length) * 100;
  const minScore = typeof result['minScorePercent'] === 'number' ? result['minScorePercent'] : 100;
  const unaccepted = tags.filter((tag) => {
    if (tag.classification !== 'value-diff') return false;
    return !accepted.some(
      (a) =>
        a['tag'] === tag.tag &&
        a['role'] === 'engineer' &&
        typeof a['reason'] === 'string' &&
        a['reason'].trim() !== '' &&
        (a['fromMs'] === undefined ||
          (tag.firstDiffMs !== null && typeof a['fromMs'] === 'number' && a['fromMs'] <= tag.firstDiffMs)) &&
        (a['toMs'] === undefined ||
          (tag.lastDiffMs !== null && typeof a['toMs'] === 'number' && a['toMs'] >= tag.lastDiffMs)),
    );
  });
  const firstDiffMs = tags.reduce<number | null>(
    (min, tag) =>
      tag.firstDiffMs === null ? min : min === null ? tag.firstDiffMs : Math.min(min, tag.firstDiffMs),
    null,
  );
  return {
    scorePercent,
    timeMatchPercent: compared === 0 ? 0 : (matched / compared) * 100,
    verdict:
      (counts['identical'] ?? 0) + (counts['time-shift'] ?? 0) > 0 &&
      scorePercent >= minScore &&
      (counts['value-diff'] ?? 0) === 0
        ? 'pass'
        : 'fail',
    effectiveVerdict:
      (counts['identical'] ?? 0) + (counts['time-shift'] ?? 0) > 0 &&
      scorePercent >= minScore &&
      unaccepted.length === 0
        ? 'pass'
        : 'fail',
    firstDiffMs,
    counts,
  };
}

/**
 * Đối chiếu ngữ nghĩa results equivalence (gate P6.3.11): định
 * nghĩa strict + không tự so, minScore khớp định nghĩa, tag không
 * trùng/không matched>compared, chấp nhận engineer+lý do trên
 * value-diff, trace đúng hai phía eq-reference/eq-candidate,
 * result/run không mâu thuẫn. Dùng chung build (chặn đóng gói) và
 * verify (gói sửa đồng bộ manifest/SHA256SUMS/contentHash vẫn lệch
 * khi số không khớp nhau).
 */
export function equivalenceSemanticProblems(
  results: Omit<EquivalencePackageResults, 'snapshotHash' | 'contentHash'>,
): string[] {
  const problems: string[] = [];
  const { run, definition, result, accepted, traces } = results;
  const parsedDef = equivalenceDefinitionSchema.safeParse(definition);
  if (!parsedDef.success) {
    problems.push(
      `định nghĩa trong results sai schema strict: ${parsedDef.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  } else {
    const def = parsedDef.data;
    if (def.id !== run.definitionId) {
      problems.push(`definition.id ${def.id} lệch run.definitionId ${run.definitionId}`);
    }
    if (def.inputs.mode !== run.mode) {
      problems.push(`definition.inputs.mode ${def.inputs.mode} lệch run.mode ${run.mode}`);
    }
    if (
      def.reference.kind === 'controller' &&
      def.reference.controller === def.candidate.controller
    ) {
      problems.push(
        `reference và candidate cùng controller '${def.candidate.controller}' — tự so identical giả`,
      );
    }
    if (def.reference.kind === 'recording-trace') {
      if (!('recording' in def.inputs.source) || def.inputs.source.recording !== def.reference.recording) {
        problems.push('reference recording-trace phải đi với inputs.source.recording cùng bản ghi');
      }
    }
    if (result['minScorePercent'] !== def.acceptance.minScorePercent) {
      problems.push(
        `result.minScorePercent ${String(result['minScorePercent'])} lệch definition.acceptance.minScorePercent ${String(def.acceptance.minScorePercent)}`,
      );
    }
  }
  if (result['definitionId'] !== undefined && result['definitionId'] !== run.definitionId) {
    problems.push(`result.definitionId ${JSON.stringify(result['definitionId'])} lệch run.definitionId ${run.definitionId}`);
  }
  if (result['mode'] !== undefined && result['mode'] !== run.mode) {
    problems.push(`result.mode ${JSON.stringify(result['mode'])} lệch run.mode ${run.mode}`);
  }
  if (result['bestEffort'] !== undefined && result['bestEffort'] !== run.bestEffort) {
    problems.push(
      `result.bestEffort ${JSON.stringify(result['bestEffort'])} lệch run.bestEffort ${String(run.bestEffort)} — nhãn best-effort không được hạ`,
    );
  }
  const tags = (Array.isArray(result['tags']) ? result['tags'] : []) as EqTagRow[];
  const seenTags = new Set<string>();
  for (const tag of tags) {
    if (seenTags.has(tag.tag)) {
      problems.push(`tag '${tag.tag}' trùng dòng trong result.tags — pha loãng điểm`);
    }
    seenTags.add(tag.tag);
    if (
      !Number.isInteger(tag.comparedPoints) ||
      !Number.isInteger(tag.matchedPoints) ||
      tag.comparedPoints < 0 ||
      tag.matchedPoints < 0 ||
      tag.matchedPoints > tag.comparedPoints
    ) {
      problems.push(
        `tag '${tag.tag}' điểm lưới không hợp lệ matched ${String(tag.matchedPoints)}/compared ${String(tag.comparedPoints)}`,
      );
    }
    if (
      (tag.classification === 'identical' || tag.classification === 'time-shift') &&
      tag.firstDiffMs !== null
    ) {
      problems.push(`tag '${tag.tag}' ${tag.classification} nhưng firstDiffMs=${String(tag.firstDiffMs)}`);
    }
    if (tag.classification === 'value-diff' && tag.firstDiffMs === null) {
      problems.push(`tag '${tag.tag}' value-diff nhưng firstDiffMs null`);
    }
  }
  const recomputed = recomputeEquivalenceVerdict(result, accepted);
  const near = (a: unknown, b: number): boolean =>
    typeof a === 'number' && Math.abs(a - b) <= 1e-9;
  if (result['verdict'] !== undefined && result['verdict'] !== recomputed.verdict) {
    problems.push(`result.verdict ${JSON.stringify(result['verdict'])} lệch tính lại ${recomputed.verdict}`);
  }
  if (result['scorePercent'] !== undefined && !near(result['scorePercent'], recomputed.scorePercent)) {
    problems.push(
      `result.scorePercent ${JSON.stringify(result['scorePercent'])} lệch tính lại ${String(recomputed.scorePercent)}`,
    );
  }
  if (
    result['timeMatchPercent'] !== undefined &&
    !near(result['timeMatchPercent'], recomputed.timeMatchPercent)
  ) {
    problems.push(
      `result.timeMatchPercent ${JSON.stringify(result['timeMatchPercent'])} lệch tính lại ${String(recomputed.timeMatchPercent)}`,
    );
  }
  if (result['firstDiffMs'] !== undefined && result['firstDiffMs'] !== recomputed.firstDiffMs) {
    problems.push(
      `result.firstDiffMs ${JSON.stringify(result['firstDiffMs'])} lệch tính lại ${String(recomputed.firstDiffMs)}`,
    );
  }
  if (result['counts'] !== undefined) {
    const counts = result['counts'] as Record<string, unknown>;
    for (const key of ['identical', 'time-shift', 'value-diff', 'missing']) {
      if (counts[key] !== recomputed.counts[key]) {
        problems.push(
          `result.counts.${key} ${String(counts[key])} lệch tính lại ${String(recomputed.counts[key])}`,
        );
      }
    }
  }
  for (const a of accepted) {
    const tagName = typeof a['tag'] === 'string' ? a['tag'] : '';
    const tag = tags.find((t) => t.tag === tagName);
    if (tag === undefined || tag.classification !== 'value-diff') {
      problems.push(`chấp nhận tag '${tagName}' không phải value-diff trong kết quả`);
    }
    if (a['role'] !== 'engineer') {
      problems.push(`chấp nhận tag '${tagName}' vai ${String(a['role'])} — chỉ engineer`);
    }
    if (typeof a['reason'] !== 'string' || a['reason'].trim() === '') {
      problems.push(`chấp nhận tag '${tagName}' thiếu lý do`);
    }
    if (
      typeof a['fromMs'] === 'number' &&
      typeof a['toMs'] === 'number' &&
      a['fromMs'] > a['toMs']
    ) {
      problems.push(`chấp nhận tag '${tagName}' khoảng fromMs>toMs`);
    }
  }
  const traceKinds = traces.map((t) => t.kind).sort();
  if (traceKinds.join(',') !== 'eq-candidate,eq-reference') {
    problems.push(
      `traces phải đúng hai phía eq-reference+eq-candidate, khai [${traceKinds.join(', ')}]`,
    );
  }
  if (run.baselineState !== undefined) {
    if (run.baselineState === 'clean' && run.baselineId === undefined) {
      problems.push('run.baselineState clean nhưng không baselineId');
    }
    if (run.baselineState !== 'clean' && run.baselineId !== undefined) {
      problems.push(
        `run.baselineState ${run.baselineState} nhưng gắn baselineId — dirty không gắn baseline giả`,
      );
    }
  }
  return problems;
}

function equivalenceReadme(manifest: FatPackageManifest): string {
  return [
    `# Gói equivalence VCS — run ${manifest.sessionId}${manifest.draft ? ' (DRAFT)' : ''}`,
    '',
    manifest.draft
      ? '> **DRAFT**: run chưa done/verdict chưa pass — gói này không phải bằng chứng tương đương chính thức.'
      : '> Gói bản chính (run done, verdict hiệu lực pass).',
    '',
    `- Định nghĩa: ${manifest.procedureId}`,
    `- Verdict hiệu lực: ${manifest.state}`,
    `- Baseline: ${manifest.baselineId ?? 'thiếu (chưa gắn baseline)'}`,
    `- Content hash: ${manifest.contentHash ?? 'thiếu'}`,
    `- Definition snapshot hash: ${manifest.snapshotHash}`,
    `- Definition hash: ${manifest.definitionHash ?? 'thiếu'}`,
    `- Timestamp đóng gói: ${manifest.timestamp}`,
    '',
    '## Kiểm chứng độc lập (không cần DB)',
    '',
    '```',
    'vcs package verify <file.zip>   # exit 0 đạt / 2 lệch / 3 hỏng',
    '```',
    '',
    'Verify tính lại sha256 từng tệp so manifest.json + SHA256SUMS,',
    'điểm/verdict từ tags + chấp nhận trong results.json, definition',
    'hash từ định nghĩa canonical, snapshot YAML, evidence trace hai',
    'phía và content hash. Best-effort (controller không tất định)',
    'ghi rõ trong results.json — không khẳng định tất định.',
    '',
  ].join('\n');
}

export async function buildEquivalencePackage(
  input: BuildEquivalencePackageInput,
): Promise<BuildEquivalencePackageResult> {
  const diagnostics: Diagnostic[] = [];
  const { run } = input.results;
  const isMain = run.status === 'done' && run.effectiveVerdict === 'pass';
  if (!input.results.draft && !isMain) {
    throw new PackageError([
      pkgDiag(
        'PKG-E002',
        `run equivalence ${run.id} status=${run.status} verdict=${run.effectiveVerdict} — bản chính chỉ done+pass, chọn đóng gói DRAFT tường minh`,
      ),
    ]);
  }
  if (input.results.draft) {
    diagnostics.push(
      pkgDiag('PKG-W001', `gói DRAFT equivalence run ${run.id} (${run.status}/${run.effectiveVerdict}) — đóng dấu report/manifest`),
    );
  }
  const definitionHash = sha256Hex(canonicalJson(input.results.definition));
  if (definitionHash !== run.definitionHash) {
    throw new PackageError([
      pkgDiag(
        'PKG-E001',
        `definition hash tính lại ${definitionHash.slice(0, 12)}… lệch run ${run.definitionHash.slice(0, 12)}… — không đóng gói định nghĩa lệch snapshot run`,
      ),
    ]);
  }
  try {
    const parsedYaml = parseYaml(input.definitionYaml) as unknown;
    if (canonicalJson(parsedYaml) !== canonicalJson(input.results.definition)) {
      throw new PackageError([
        pkgDiag('PKG-E001', 'definition-snapshot.yaml lệch định nghĩa snapshot trong run — không đóng gói'),
      ]);
    }
  } catch (err) {
    if (err instanceof PackageError) throw err;
    throw new PackageError([pkgDiag('PKG-E001', 'definition-snapshot.yaml không parse được')]);
  }
  const recomputed = recomputeEquivalenceVerdict(input.results.result, input.results.accepted);
  if (
    recomputed.verdict !== run.verdict ||
    recomputed.effectiveVerdict !== run.effectiveVerdict ||
    Math.abs(recomputed.scorePercent - run.scorePercent) > 1e-9
  ) {
    throw new PackageError([
      pkgDiag(
        'PKG-E001',
        `verdict/điểm khai (${run.verdict}/${run.effectiveVerdict}/${String(run.scorePercent)}) lệch tính lại (${recomputed.verdict}/${recomputed.effectiveVerdict}/${String(recomputed.scorePercent)}) — không đóng gói kết quả lệch`,
      ),
    ]);
  }
  const semanticProblems = equivalenceSemanticProblems(input.results);
  if (semanticProblems.length > 0) {
    throw new PackageError(
      semanticProblems.map((p) => pkgDiag('PKG-E001', `results equivalence lệch ngữ nghĩa: ${p}`)),
    );
  }
  if (run.baselineId !== undefined) {
    if (
      input.results.baseline === null ||
      input.results.baseline.id !== run.baselineId ||
      !input.results.baseline.locked
    ) {
      throw new PackageError([
        pkgDiag('PKG-E001', `baseline của run ${run.id} thiếu/lệch id/chưa khóa — không đóng gói`),
      ]);
    }
  }
  const referenced = new Set(input.results.traces.map((trace) => trace.artifactId));
  const provided = new Set(input.evidence.map((ev) => ev.artifactId));
  for (const ev of input.evidence) {
    if (!referenced.has(ev.artifactId)) {
      throw new PackageError([
        pkgDiag('PKG-E001', `evidence '${ev.name}' đóng gói nhưng không khai trong results.traces — thừa bằng chứng`),
      ]);
    }
    if (isSecretLikeName(ev.name)) {
      throw new PackageError([pkgDiag('PKG-E003', `evidence '${ev.name}' giống tệp bí mật — bị chặn khỏi gói equivalence`)]);
    }
    if (sha256Hex(ev.bytes) !== ev.artifactId) {
      throw new PackageError([
        pkgDiag('PKG-E001', `evidence '${ev.name}' bytes không khớp artifactId ${ev.artifactId} — artifact hỏng/đã sửa`),
      ]);
    }
  }
  for (const trace of input.results.traces) {
    if (!provided.has(trace.artifactId)) {
      throw new PackageError([
        pkgDiag('PKG-E001', `trace ${trace.kind} (${trace.artifactId.slice(0, 12)}…) khai trong results nhưng thiếu bytes đóng gói`),
      ]);
    }
  }

  const snapshotHash = sha256Hex(input.definitionYaml);
  const results: EquivalencePackageResults = {
    ...input.results,
    snapshotHash,
    contentHash: equivalenceContentHash(input.results),
  };
  const files = new Map<string, Buffer>();
  const add = (path: string, data: Buffer | string): void => {
    files.set(path, typeof data === 'string' ? Buffer.from(data, 'utf8') : data);
  };
  add('report.html', input.reportHtml);
  if (input.reportPdf !== undefined) add('report.pdf', input.reportPdf);
  add('results.json', prettyCanonical(results));
  add('definition-snapshot.yaml', input.definitionYaml);
  add(
    'baseline.json',
    prettyCanonical(
      results.baseline ?? {
        missing: true,
        note: 'run chưa gắn baseline — thiếu tường minh, không baseline giả',
      },
    ),
  );
  add('tags.xlsx', input.tagsXlsx);
  const seen = new Set<string>();
  for (const ev of input.evidence) {
    if (seen.has(ev.artifactId)) continue;
    seen.add(ev.artifactId);
    add(evidencePackagePath(ev.artifactId, ev.name), ev.bytes);
  }
  const manifest: FatPackageManifest = {
    schemaVersion: 1,
    kind: 'equivalence',
    draft: results.draft,
    sessionId: run.id,
    procedureId: run.definitionId,
    state: run.effectiveVerdict,
    ...(run.baselineId !== undefined ? { baselineId: run.baselineId } : {}),
    contentHash: results.contentHash,
    snapshotHash,
    definitionHash: run.definitionHash,
    timestamp: input.timestamp.toISOString(),
    files: [],
  };
  add('README.md', equivalenceReadme(manifest));
  manifest.files = [...files.entries()]
    .map(([path, data]) => ({ path, size: data.length, sha256: sha256Hex(data) }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
  add('manifest.json', prettyCanonical(manifest));
  const sums = [...files.entries()]
    .map(([path, data]) => `${sha256Hex(data)}  ${path}`)
    .sort((a, b) => {
      const pa = a.slice(66);
      const pb = b.slice(66);
      return pa < pb ? -1 : pa > pb ? 1 : 0;
    })
    .join('\n');
  add('SHA256SUMS', `${sums}\n`);

  const zip = new yazl.ZipFile();
  for (const path of [...files.keys()].sort()) {
    zip.addBuffer(files.get(path) as Buffer, path, {
      mtime: input.timestamp,
      mode: 0o100644,
      compress: true,
      compressionLevel: 9,
    });
  }
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
  return { zip: Buffer.concat(chunks), manifest, results, diagnostics };
}

function verifyEquivalenceSemantic(
  entries: Map<string, Buffer>,
  manifest: FatPackageManifest,
  mismatch: (path: string, detail: string) => void,
  diagnostics: Diagnostic[],
): void {
  const resultsBytes = entries.get('results.json');
  const snapshotBytes = entries.get('definition-snapshot.yaml');
  const baselineBytes = entries.get('baseline.json');
  const hex64 = z.string().regex(/^[0-9a-f]{64}$/);
  const schema = z.looseObject({
    format: z.literal('vcs-equivalence-results'),
    version: z.literal(1),
    draft: z.boolean(),
    run: z.looseObject({
      id: z.string().min(1),
      definitionId: z.string().min(1),
      definitionHash: hex64,
      mode: z.string(),
      status: z.string(),
      verdict: z.enum(['pass', 'fail']),
      effectiveVerdict: z.enum(['pass', 'fail']),
      scorePercent: z.number(),
      timeMatchPercent: z.number(),
      firstDiffMs: z.number().nullable(),
      bestEffort: z.boolean(),
      baselineId: z.string().optional(),
    }),
    definition: z.record(z.string(), z.unknown()),
    result: z.looseObject({
      tags: z.array(
        z.looseObject({
          tag: z.string(),
          classification: z.enum(['identical', 'time-shift', 'value-diff', 'missing']),
          firstDiffMs: z.number().nullable(),
          lastDiffMs: z.number().nullable(),
          comparedPoints: z.number(),
          matchedPoints: z.number(),
        }),
      ),
      minScorePercent: z.number(),
      definitionHash: hex64.optional(),
    }),
    accepted: z.array(z.looseObject({ tag: z.string(), reason: z.string() })),
    traces: z.array(
      z.looseObject({
        kind: z.string(),
        artifactId: hex64,
        name: z.string(),
        size: z.number().int().min(0),
      }),
    ),
    baseline: z
      .looseObject({
        id: z.string(),
        locked: z.boolean(),
        definitionHash: hex64.optional(),
        files: z.array(z.looseObject({ path: z.string(), sha256: hex64, size: z.number().int().min(0) })),
      })
      .nullable(),
    snapshotHash: hex64,
    contentHash: hex64,
  });
  let results: EquivalencePackageResults | undefined;
  if (resultsBytes !== undefined) {
    let raw: unknown;
    try {
      raw = JSON.parse(resultsBytes.toString('utf8')) as unknown;
    } catch {
      mismatch('results.json', 'không phải JSON hợp lệ');
    }
    if (raw !== undefined) {
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        mismatch(
          'results.json',
          `sai schema vcs-equivalence-results v1: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        );
      } else {
        results = raw as EquivalencePackageResults;
      }
    }
  }
  if (results === undefined) return;
  const { run } = results;
  if (results.draft !== manifest.draft) {
    mismatch('manifest.json', `draft manifest=${String(manifest.draft)} lệch results=${String(results.draft)}`);
  }
  if (!manifest.draft && !(run.status === 'done' && run.effectiveVerdict === 'pass')) {
    mismatch(
      'results.json#run',
      `gói bản chính nhưng run status=${run.status} verdict=${run.effectiveVerdict} — chưa đạt chỉ được DRAFT đóng dấu`,
    );
  }
  if (run.id !== manifest.sessionId) mismatch('results.json', 'run id lệch manifest');
  if (run.definitionId !== manifest.procedureId) {
    mismatch('results.json', `definitionId ${run.definitionId} lệch manifest ${manifest.procedureId}`);
  }
  if (run.effectiveVerdict !== manifest.state) {
    mismatch('results.json', `verdict hiệu lực ${run.effectiveVerdict} lệch manifest state ${manifest.state}`);
  }
  if (run.baselineId !== manifest.baselineId) mismatch('results.json', 'baselineId run lệch manifest');
  if (run.definitionHash !== manifest.definitionHash) {
    mismatch('results.json', 'definitionHash run lệch manifest');
  }
  const definitionHash = sha256Hex(canonicalJson(results.definition));
  if (definitionHash !== run.definitionHash) {
    mismatch(
      'results.json#definition',
      `definition hash tính lại ${definitionHash.slice(0, 12)}… lệch khai ${run.definitionHash.slice(0, 12)}…`,
    );
  }
  const resultDefHash = (results.result as { definitionHash?: unknown }).definitionHash;
  if (resultDefHash !== undefined && resultDefHash !== run.definitionHash) {
    mismatch('results.json#result', 'result.definitionHash lệch run.definitionHash');
  }
  if (snapshotBytes !== undefined) {
    const snapshotSha = sha256Hex(snapshotBytes);
    if (snapshotSha !== manifest.snapshotHash || snapshotSha !== results.snapshotHash) {
      mismatch(
        'definition-snapshot.yaml',
        `snapshot hash lệch (thực ${snapshotSha.slice(0, 12)}…, manifest ${manifest.snapshotHash.slice(0, 12)}…)`,
      );
    } else {
      try {
        const parsedYaml = parseYaml(snapshotBytes.toString('utf8')) as unknown;
        if (canonicalJson(parsedYaml) !== canonicalJson(results.definition)) {
          mismatch('definition-snapshot.yaml', 'snapshot YAML lệch định nghĩa trong results.json');
        }
      } catch {
        mismatch('definition-snapshot.yaml', 'YAML hỏng');
      }
    }
  }
  const recomputed = recomputeEquivalenceVerdict(results.result, results.accepted);
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9;
  if (
    recomputed.verdict !== run.verdict ||
    recomputed.effectiveVerdict !== run.effectiveVerdict ||
    !near(recomputed.scorePercent, run.scorePercent) ||
    !near(recomputed.timeMatchPercent, run.timeMatchPercent) ||
    recomputed.firstDiffMs !== run.firstDiffMs
  ) {
    mismatch(
      'results.json#verdict',
      `điểm/verdict tính lại ${recomputed.verdict}/${recomputed.effectiveVerdict}/${String(recomputed.scorePercent)} lệch khai ${run.verdict}/${run.effectiveVerdict}/${String(run.scorePercent)}`,
    );
  }
  const contentHash = equivalenceContentHash(results);
  if (contentHash !== manifest.contentHash || contentHash !== results.contentHash) {
    mismatch(
      'results.json#contentHash',
      `content_hash tính lại ${contentHash.slice(0, 12)}… lệch manifest ${manifest.contentHash?.slice(0, 12) ?? 'thiếu'}…/results ${results.contentHash.slice(0, 12)}…`,
    );
  }
  for (const problem of equivalenceSemanticProblems(results)) {
    mismatch('results.json#semantic', problem);
  }
  // Evidence trace: tập artifact khớp khai, bytes content-addressed.
  const referenced = new Map(results.traces.map((trace) => [trace.artifactId, trace]));
  const packaged = new Map<string, string>();
  for (const [path, data] of entries) {
    if (!path.startsWith('evidence/')) continue;
    const artifactId = path.slice('evidence/'.length).split('-')[0] ?? '';
    if (!/^[0-9a-f]{64}$/.test(artifactId)) {
      mismatch(path, 'tên evidence không có tiền tố artifactId sha256');
      continue;
    }
    if (packaged.has(artifactId)) {
      mismatch(path, `evidence trùng artifactId ${artifactId.slice(0, 12)}… — thừa bằng chứng cùng artifact`);
    }
    packaged.set(artifactId, path);
    if (sha256Hex(data) !== artifactId) {
      mismatch(path, 'bytes evidence không khớp artifactId content-addressed trong tên tệp');
    }
    const ref = referenced.get(artifactId);
    if (ref === undefined) mismatch(path, 'evidence trong gói không khai trong results.traces');
    else if (ref.size !== data.length) {
      mismatch(path, `size evidence khai ${String(ref.size)} lệch byte thật ${String(data.length)}`);
    }
  }
  for (const trace of results.traces) {
    if (!packaged.has(trace.artifactId)) {
      mismatch(
        `evidence/${trace.artifactId}-${sanitizeEvidenceName(trace.name)}`,
        'trace khai trong results.json nhưng thiếu trong gói',
      );
    }
    if (isSecretLikeName(trace.name)) {
      diagnostics.push(pkgDiag('PKG-E003', `trace '${trace.name}' khai trong results giống tệp bí mật`, 'results.json'));
    }
  }
  // Baseline đối chiếu chéo.
  if (run.baselineId !== undefined) {
    if (results.baseline === null || results.baseline.id !== run.baselineId) {
      mismatch('baseline.json', 'baseline trong results thiếu/lệch baselineId run');
    } else if (!results.baseline.locked) {
      mismatch('baseline.json', 'baseline gắn run chưa khóa (locked=false)');
    }
  } else if (results.baseline !== null) {
    mismatch('baseline.json', 'run không gắn baseline nhưng results khai baseline');
  }
  if (baselineBytes !== undefined) {
    try {
      const baseline = JSON.parse(baselineBytes.toString('utf8')) as FatPackageBaseline & {
        missing?: boolean;
      };
      if (results.baseline === null) {
        if (baseline.missing !== true) {
          mismatch('baseline.json', 'results không baseline nhưng baseline.json không phải dấu thiếu tường minh');
        }
      } else {
        if (canonicalJson(baseline) !== canonicalJson(results.baseline)) {
          mismatch('baseline.json', 'baseline.json lệch baseline trong results.json');
        }
        if (baseline.definitionHash !== undefined && Array.isArray(baseline.files)) {
          const recomputedDef = definitionHashOfFiles(baseline.files);
          if (recomputedDef !== baseline.definitionHash) {
            mismatch('baseline.json#definitionHash', 'definition hash baseline tính lại lệch khai');
          }
        }
      }
    } catch {
      mismatch('baseline.json', 'không phải JSON hợp lệ');
    }
  }
}

// --- Gói mutation (P6.3.12 Q3=A) --------------------------------------------
// Cùng khung manifest/SHA256SUMS/verify không DB như gói FAT;
// manifest kind='mutation', sessionId=run id, procedureId='mutation',
// state=status run. Bản chính chỉ run done; chưa done chỉ DRAFT.
// Verify tính lại counts/hai score/mẫu số từ results + phân loại
// hiện hành, phân loại chỉ alive/engineer/lý do, mutant id không
// trùng, sample khớp selection.sampleIds — sửa results+manifest+
// SHA256SUMS đồng bộ vẫn bị bắt khi số không khớp nhau. Mỏ neo
// hash ngoài gói vẫn là giới hạn chung (OQ-594).

export interface MutationPackageScore {
  sample: number;
  killed: number;
  alive: number;
  invalid: number;
  error: number;
  equivalent: number;
  rawScorePercent: number | null;
  rawDenominator: number;
  classifiedScorePercent: number | null;
  classifiedDenominator: number;
}

export interface MutationPackageResults {
  format: 'vcs-mutation-results';
  version: 1;
  draft: boolean;
  run: {
    id: string;
    status: string;
    sample: number;
    seed: number;
    score: MutationPackageScore;
    baselineId?: string;
    baselineState?: string;
    started?: string;
    ended?: string;
  };
  selection: Record<string, unknown>;
  results: Array<Record<string, unknown>>;
  classifications: Array<Record<string, unknown>>;
  baseline: FatPackageBaseline | null;
  snapshotHash: string;
  contentHash: string;
}

export interface BuildMutationPackageInput {
  results: Omit<MutationPackageResults, 'snapshotHash' | 'contentHash'>;
  reportHtml: string;
  reportPdf?: Buffer;
  mutantsXlsx: Buffer;
  timestamp: Date;
}

export interface BuildMutationPackageResult {
  zip: Buffer;
  manifest: FatPackageManifest;
  results: MutationPackageResults;
  diagnostics: Diagnostic[];
}

/** Content hash mutation: run + selection + results + phân loại. */
export function mutationContentHash(
  results: Omit<MutationPackageResults, 'snapshotHash' | 'contentHash'>,
): string {
  return sha256Hex(
    canonicalJson({
      v: 1,
      run: results.run,
      selection: results.selection,
      results: results.results,
      classifications: results.classifications,
      baselineId: results.baseline?.id ?? null,
    }),
  );
}

const MUTATION_OPERATORS = new Set([
  'M-NEG',
  'M-ANDOR',
  'M-DEL',
  'M-CONST',
  'M-EDGE',
  'M-NC',
  'M-ORD',
]);
const MUTATION_STATUSES = new Set(['killed', 'alive', 'invalid', 'error']);
const MUTATION_CLASSIFY_KINDS = new Set([
  'equivalent',
  'missing-test',
  'missing-binding',
  'accepted-risk',
]);

/** Tính lại hai score từ results + phân loại hiện hành (thuần). */
export function recomputeMutationScore(
  results: Array<Record<string, unknown>>,
  classifications: Array<Record<string, unknown>>,
): MutationPackageScore {
  const superseded = new Set(
    classifications
      .map((c) => c['supersedesId'])
      .filter((v): v is string => typeof v === 'string'),
  );
  const current = new Map<string, string>();
  for (const c of classifications) {
    if (typeof c['id'] === 'string' && superseded.has(c['id'])) continue;
    if (typeof c['mutantId'] === 'string' && typeof c['kind'] === 'string') {
      current.set(c['mutantId'], c['kind']);
    }
  }
  let killed = 0;
  let alive = 0;
  let invalid = 0;
  let error = 0;
  let equivalent = 0;
  for (const r of results) {
    if (r['status'] === 'killed') killed += 1;
    else if (r['status'] === 'alive') {
      alive += 1;
      if (typeof r['id'] === 'string' && current.get(r['id']) === 'equivalent') {
        equivalent += 1;
      }
    } else if (r['status'] === 'invalid') invalid += 1;
    else if (r['status'] === 'error') error += 1;
  }
  const sample = results.length;
  const rawDenominator = sample - invalid;
  const classifiedDenominator = rawDenominator - equivalent;
  return {
    sample,
    killed,
    alive,
    invalid,
    error,
    equivalent,
    rawScorePercent: rawDenominator === 0 ? null : (killed / rawDenominator) * 100,
    rawDenominator,
    classifiedScorePercent:
      classifiedDenominator === 0 ? null : (killed / classifiedDenominator) * 100,
    classifiedDenominator,
  };
}

/**
 * Đối chiếu ngữ nghĩa results mutation: id không trùng, toán tử/
 * trạng thái hợp lệ, phân loại chỉ alive + engineer + lý do +
 * supersedes đúng mutant, sample khớp selection, score khai khớp
 * tính lại, baselineState không gắn giả. Dùng chung build/verify.
 */
export function mutationSemanticProblems(
  results: Omit<MutationPackageResults, 'snapshotHash' | 'contentHash'>,
): string[] {
  const problems: string[] = [];
  const { run, selection, classifications } = results;
  const rows = results.results;
  const seen = new Set<string>();
  const byId = new Map<string, Record<string, unknown>>();
  for (const r of rows) {
    const id = typeof r['id'] === 'string' ? r['id'] : '';
    if (id === '') problems.push('mutant thiếu id');
    if (seen.has(id)) problems.push(`mutant '${id}' trùng dòng — pha loãng score`);
    seen.add(id);
    byId.set(id, r);
    if (typeof r['operator'] !== 'string' || !MUTATION_OPERATORS.has(r['operator'])) {
      problems.push(`mutant '${id}' toán tử không hợp lệ ${String(r['operator'])}`);
    }
    if (typeof r['status'] !== 'string' || !MUTATION_STATUSES.has(r['status'])) {
      problems.push(`mutant '${id}' trạng thái không hợp lệ ${String(r['status'])}`);
    }
  }
  const mutSelection =
    typeof selection['mutation'] === 'object' && selection['mutation'] !== null
      ? (selection['mutation'] as Record<string, unknown>)
      : undefined;
  if (mutSelection === undefined) {
    problems.push('selection.mutation thiếu — không đối chiếu được sample/seed');
  }
  const sampleIdsRaw = mutSelection?.['sampleIds'];
  const sampleIds = Array.isArray(sampleIdsRaw)
    ? (sampleIdsRaw as unknown[]).filter(
        (v): v is string => typeof v === 'string',
      )
    : undefined;
  if (sampleIds === undefined || sampleIds.length !== (sampleIdsRaw as unknown[] | undefined)?.length) {
    // Xóa sampleIds là đường cắt mutant sống khỏi results rồi sửa
    // score đồng bộ — sampleIds bắt buộc (gate đối kháng P6.3.12).
    problems.push('selection.mutation.sampleIds thiếu/không phải mảng id');
  } else {
    const sampleSet = new Set(sampleIds);
    if (sampleSet.size !== sampleIds.length) {
      problems.push('selection.sampleIds trùng id');
    }
    // Run done: results phải đủ đúng mẫu. Run chưa done (DRAFT
    // cancelled/error/baseline-fail): results là tập con của mẫu —
    // đóng gói DRAFT được, không đòi đủ (gate đối kháng P6.3.12).
    if (run.status === 'done') {
      for (const id of sampleIds) {
        if (!seen.has(id)) problems.push(`mutant mẫu '${id}' thiếu trong results`);
      }
    }
    for (const id of seen) {
      if (!sampleSet.has(id)) problems.push(`mutant '${id}' ngoài selection.sampleIds`);
    }
    if (run.sample !== sampleIds.length) {
      problems.push(
        `run.sample ${String(run.sample)} lệch selection.sampleIds ${String(sampleIds.length)}`,
      );
    }
  }
  // run.sample/seed phải khớp selection (relabel một phía bị bắt
  // dù sửa manifest/SHA256SUMS/content hash đồng bộ).
  if (mutSelection !== undefined) {
    if (mutSelection['sample'] !== run.sample) {
      problems.push(
        `run.sample ${String(run.sample)} lệch selection.mutation.sample ${String(mutSelection['sample'])}`,
      );
    }
    if (mutSelection['seed'] !== run.seed) {
      problems.push(
        `run.seed ${String(run.seed)} lệch selection.mutation.seed ${String(mutSelection['seed'])}`,
      );
    }
  }
  // Baseline chéo selection: state lúc chạy ghi ở selection.baseline
  // phải khớp run.baselineState/baselineId (dirty không gắn giả
  // bằng cách sửa run + baseline.json đồng bộ).
  const selBaseline =
    typeof selection['baseline'] === 'object' && selection['baseline'] !== null
      ? (selection['baseline'] as Record<string, unknown>)
      : undefined;
  if (selBaseline === undefined || typeof selBaseline['state'] !== 'string') {
    problems.push('selection.baseline.state thiếu — không đối chiếu được baseline');
  } else {
    if (run.baselineState !== selBaseline['state']) {
      problems.push(
        `run.baselineState ${String(run.baselineState)} lệch selection.baseline.state ${String(selBaseline['state'])}`,
      );
    }
    if (
      selBaseline['state'] === 'clean' &&
      selBaseline['baselineId'] !== run.baselineId
    ) {
      problems.push('selection.baseline.baselineId lệch run.baselineId khi clean');
    }
    if (selBaseline['state'] !== 'clean' && run.baselineId !== undefined) {
      problems.push(
        `selection.baseline.state ${String(selBaseline['state'])} nhưng run gắn baselineId — dirty không gắn baseline giả`,
      );
    }
  }
  const classById = new Map<string, Record<string, unknown>>();
  for (const c of classifications) {
    if (typeof c['id'] === 'string') {
      if (classById.has(c['id'])) problems.push(`phân loại '${c['id']}' trùng id`);
      classById.set(c['id'], c);
    }
  }
  const superseded = new Set(
    classifications
      .map((c) => c['supersedesId'])
      .filter((v): v is string => typeof v === 'string'),
  );
  const currentPerMutant = new Map<string, number>();
  for (const c of classifications) {
    const mutantId = typeof c['mutantId'] === 'string' ? c['mutantId'] : '';
    const target = byId.get(mutantId);
    if (target === undefined) {
      problems.push(`phân loại mutant '${mutantId}' không có trong results`);
    } else if (target['status'] !== 'alive') {
      problems.push(
        `phân loại mutant '${mutantId}' trạng thái ${String(target['status'])} — chỉ alive`,
      );
    }
    if (typeof c['kind'] !== 'string' || !MUTATION_CLASSIFY_KINDS.has(c['kind'])) {
      problems.push(`phân loại mutant '${mutantId}' kind không hợp lệ ${String(c['kind'])}`);
    }
    if (c['role'] !== 'engineer') {
      problems.push(`phân loại mutant '${mutantId}' vai ${String(c['role'])} — chỉ engineer`);
    }
    if (typeof c['reason'] !== 'string' || c['reason'].trim().length < 3) {
      problems.push(`phân loại mutant '${mutantId}' thiếu lý do`);
    }
    // Người phân loại + thời điểm là bằng chứng equivalent tay —
    // thiếu là phân loại vô danh, không nhận (gate đối kháng).
    if (typeof c['actor'] !== 'string' || c['actor'].trim() === '') {
      problems.push(`phân loại mutant '${mutantId}' thiếu actor`);
    }
    if (typeof c['at'] !== 'string' || c['at'].trim() === '') {
      problems.push(`phân loại mutant '${mutantId}' thiếu thời điểm at`);
    }
    if (typeof c['supersedesId'] === 'string') {
      const prev = classById.get(c['supersedesId']);
      if (prev === undefined) {
        problems.push(`phân loại '${String(c['id'])}' supersedes id không tồn tại`);
      } else if (prev['mutantId'] !== mutantId) {
        problems.push(`phân loại '${String(c['id'])}' supersedes phân loại của mutant khác`);
      }
    }
    if (typeof c['id'] === 'string' && !superseded.has(c['id'])) {
      currentPerMutant.set(mutantId, (currentPerMutant.get(mutantId) ?? 0) + 1);
    }
  }
  for (const [mutantId, count] of currentPerMutant) {
    if (count > 1) {
      problems.push(`mutant '${mutantId}' có ${String(count)} phân loại hiện hành — chuỗi supersedes hỏng`);
    }
  }
  const recomputed = recomputeMutationScore(rows, classifications);
  const near = (a: number | null, b: number | null): boolean =>
    a === null || b === null ? a === b : Math.abs(a - b) <= 1e-9;
  const declared = run.score;
  for (const key of [
    'sample',
    'killed',
    'alive',
    'invalid',
    'error',
    'equivalent',
    'rawDenominator',
    'classifiedDenominator',
  ] as const) {
    if (declared[key] !== recomputed[key]) {
      problems.push(
        `score.${key} khai ${String(declared[key])} lệch tính lại ${String(recomputed[key])}`,
      );
    }
  }
  if (!near(declared.rawScorePercent, recomputed.rawScorePercent)) {
    problems.push(
      `score.rawScorePercent khai ${String(declared.rawScorePercent)} lệch tính lại ${String(recomputed.rawScorePercent)}`,
    );
  }
  if (!near(declared.classifiedScorePercent, recomputed.classifiedScorePercent)) {
    problems.push(
      `score.classifiedScorePercent khai ${String(declared.classifiedScorePercent)} lệch tính lại ${String(recomputed.classifiedScorePercent)}`,
    );
  }
  if (run.baselineState !== undefined) {
    if (run.baselineState === 'clean' && run.baselineId === undefined) {
      problems.push('run.baselineState clean nhưng không baselineId');
    }
    if (run.baselineState !== 'clean' && run.baselineId !== undefined) {
      problems.push(
        `run.baselineState ${run.baselineState} nhưng gắn baselineId — dirty không gắn baseline giả`,
      );
    }
  }
  return problems;
}

function mutationReadme(manifest: FatPackageManifest): string {
  return [
    `# Gói mutation VCS — run ${manifest.sessionId}${manifest.draft ? ' (DRAFT)' : ''}`,
    '',
    manifest.draft
      ? '> **DRAFT**: run chưa done — gói này không phải bằng chứng mutation chính thức.'
      : '> Gói bản chính (run done).',
    '',
    `- Trạng thái run: ${manifest.state}`,
    `- Baseline: ${manifest.baselineId ?? 'thiếu (chưa gắn baseline)'}`,
    `- Content hash: ${manifest.contentHash ?? 'thiếu'}`,
    `- Selection snapshot hash: ${manifest.snapshotHash}`,
    `- Timestamp đóng gói: ${manifest.timestamp}`,
    '',
    '## Kiểm chứng độc lập (không cần DB)',
    '',
    '```',
    'vcs package verify <file.zip>   # exit 0 đạt / 2 lệch / 3 hỏng',
    '```',
    '',
    'Verify tính lại sha256 từng tệp so manifest.json + SHA256SUMS,',
    'counts/hai score/mẫu số từ results + phân loại hiện hành trong',
    'results.json, phân loại chỉ alive/engineer/lý do, sample khớp',
    'selection và content hash. Equivalent do engineer phân loại tay',
    '— hệ thống không tự nhận diện tương đương ngữ nghĩa.',
    '',
  ].join('\n');
}

export async function buildMutationPackage(
  input: BuildMutationPackageInput,
): Promise<BuildMutationPackageResult> {
  const diagnostics: Diagnostic[] = [];
  const { run } = input.results;
  const isMain = run.status === 'done';
  if (!input.results.draft && !isMain) {
    throw new PackageError([
      pkgDiag(
        'PKG-E002',
        `run mutation ${run.id} status=${run.status} — bản chính chỉ done, chọn đóng gói DRAFT tường minh`,
      ),
    ]);
  }
  if (input.results.draft) {
    diagnostics.push(
      pkgDiag(
        'PKG-W001',
        `gói DRAFT mutation run ${run.id} (${run.status}) — đóng dấu report/manifest`,
      ),
    );
  }
  const semanticProblems = mutationSemanticProblems(input.results);
  if (semanticProblems.length > 0) {
    throw new PackageError(
      semanticProblems.map((p) => pkgDiag('PKG-E001', `results mutation lệch ngữ nghĩa: ${p}`)),
    );
  }
  if (run.baselineId !== undefined) {
    if (
      input.results.baseline === null ||
      input.results.baseline.id !== run.baselineId ||
      !input.results.baseline.locked
    ) {
      throw new PackageError([
        pkgDiag('PKG-E001', `baseline của run ${run.id} thiếu/lệch id/chưa khóa — không đóng gói`),
      ]);
    }
  }
  const snapshotHash = sha256Hex(canonicalJson(input.results.selection));
  const results: MutationPackageResults = {
    ...input.results,
    snapshotHash,
    contentHash: mutationContentHash(input.results),
  };
  const files = new Map<string, Buffer>();
  const add = (path: string, data: Buffer | string): void => {
    files.set(path, typeof data === 'string' ? Buffer.from(data, 'utf8') : data);
  };
  add('report.html', input.reportHtml);
  if (input.reportPdf !== undefined) add('report.pdf', input.reportPdf);
  add('results.json', prettyCanonical(results));
  add(
    'baseline.json',
    prettyCanonical(
      results.baseline ?? {
        missing: true,
        note: 'run chưa gắn baseline — thiếu tường minh, không baseline giả',
      },
    ),
  );
  add('mutants.xlsx', input.mutantsXlsx);
  const manifest: FatPackageManifest = {
    schemaVersion: 1,
    kind: 'mutation',
    draft: results.draft,
    sessionId: run.id,
    procedureId: 'mutation',
    state: run.status,
    ...(run.baselineId !== undefined ? { baselineId: run.baselineId } : {}),
    contentHash: results.contentHash,
    snapshotHash,
    definitionHash: snapshotHash,
    timestamp: input.timestamp.toISOString(),
    files: [],
  };
  add('README.md', mutationReadme(manifest));
  manifest.files = [...files.entries()]
    .map(([path, data]) => ({ path, size: data.length, sha256: sha256Hex(data) }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
  add('manifest.json', prettyCanonical(manifest));
  const sums = [...files.entries()]
    .map(([path, data]) => `${sha256Hex(data)}  ${path}`)
    .sort((a, b) => {
      const pa = a.slice(66);
      const pb = b.slice(66);
      return pa < pb ? -1 : pa > pb ? 1 : 0;
    })
    .join('\n');
  add('SHA256SUMS', `${sums}\n`);

  const zip = new yazl.ZipFile();
  for (const path of [...files.keys()].sort()) {
    zip.addBuffer(files.get(path) as Buffer, path, {
      mtime: input.timestamp,
      mode: 0o100644,
      compress: true,
      compressionLevel: 9,
    });
  }
  zip.end();
  const chunks: Buffer[] = [];
  for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
  return { zip: Buffer.concat(chunks), manifest, results, diagnostics };
}

function verifyMutationSemantic(
  entries: Map<string, Buffer>,
  manifest: FatPackageManifest,
  mismatch: (path: string, detail: string) => void,
): void {
  const resultsBytes = entries.get('results.json');
  const baselineBytes = entries.get('baseline.json');
  const hex64 = z.string().regex(/^[0-9a-f]{64}$/);
  const scoreSchema = z.looseObject({
    sample: z.number().int().min(0),
    killed: z.number().int().min(0),
    alive: z.number().int().min(0),
    invalid: z.number().int().min(0),
    error: z.number().int().min(0),
    equivalent: z.number().int().min(0),
    rawScorePercent: z.number().nullable(),
    rawDenominator: z.number().int().min(0),
    classifiedScorePercent: z.number().nullable(),
    classifiedDenominator: z.number().int().min(0),
  });
  const schema = z.looseObject({
    format: z.literal('vcs-mutation-results'),
    version: z.literal(1),
    draft: z.boolean(),
    run: z.looseObject({
      id: z.string().min(1),
      status: z.string().min(1),
      sample: z.number().int().min(0),
      seed: z.number().int().min(0),
      score: scoreSchema,
      baselineId: z.string().optional(),
    }),
    selection: z.record(z.string(), z.unknown()),
    results: z.array(
      z.looseObject({
        id: z.string().min(1),
        operator: z.string(),
        status: z.string(),
      }),
    ),
    classifications: z.array(
      z.looseObject({
        id: z.string().min(1),
        mutantId: z.string().min(1),
        kind: z.string(),
        reason: z.string(),
        role: z.string(),
      }),
    ),
    baseline: z
      .looseObject({
        id: z.string(),
        locked: z.boolean(),
        definitionHash: hex64.optional(),
        files: z.array(
          z.looseObject({
            path: z.string(),
            sha256: hex64,
            size: z.number().int().min(0),
          }),
        ),
      })
      .nullable(),
    snapshotHash: hex64,
    contentHash: hex64,
  });
  let results: MutationPackageResults | undefined;
  if (resultsBytes !== undefined) {
    let raw: unknown;
    try {
      raw = JSON.parse(resultsBytes.toString('utf8')) as unknown;
    } catch {
      mismatch('results.json', 'không phải JSON hợp lệ');
    }
    if (raw !== undefined) {
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        mismatch(
          'results.json',
          `sai schema vcs-mutation-results v1: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        );
      } else {
        results = raw as MutationPackageResults;
      }
    }
  }
  if (results === undefined) return;
  const { run } = results;
  if (results.draft !== manifest.draft) {
    mismatch(
      'manifest.json',
      `draft manifest=${String(manifest.draft)} lệch results=${String(results.draft)}`,
    );
  }
  if (!manifest.draft && run.status !== 'done') {
    mismatch(
      'results.json#run',
      `gói bản chính nhưng run status=${run.status} — chưa done chỉ được DRAFT đóng dấu`,
    );
  }
  if (run.id !== manifest.sessionId) mismatch('results.json', 'run id lệch manifest');
  if (run.status !== manifest.state) {
    mismatch('results.json', `status ${run.status} lệch manifest state ${manifest.state}`);
  }
  if (run.baselineId !== manifest.baselineId) {
    mismatch('results.json', 'baselineId run lệch manifest');
  }
  const snapshotHash = sha256Hex(canonicalJson(results.selection));
  if (snapshotHash !== manifest.snapshotHash || snapshotHash !== results.snapshotHash) {
    mismatch(
      'results.json#selection',
      `selection snapshot hash tính lại ${snapshotHash.slice(0, 12)}… lệch manifest ${manifest.snapshotHash.slice(0, 12)}…`,
    );
  }
  const contentHash = mutationContentHash(results);
  if (contentHash !== manifest.contentHash || contentHash !== results.contentHash) {
    mismatch(
      'results.json#contentHash',
      `content_hash tính lại ${contentHash.slice(0, 12)}… lệch manifest ${manifest.contentHash?.slice(0, 12) ?? 'thiếu'}…/results ${results.contentHash.slice(0, 12)}…`,
    );
  }
  for (const problem of mutationSemanticProblems(results)) {
    mismatch('results.json#semantic', problem);
  }
  if (run.baselineId !== undefined) {
    if (results.baseline === null || results.baseline.id !== run.baselineId) {
      mismatch('baseline.json', 'baseline trong results thiếu/lệch baselineId run');
    } else if (!results.baseline.locked) {
      mismatch('baseline.json', 'baseline gắn run chưa khóa (locked=false)');
    }
  } else if (results.baseline !== null) {
    mismatch('baseline.json', 'run không gắn baseline nhưng results khai baseline');
  }
  if (baselineBytes !== undefined) {
    try {
      const baseline = JSON.parse(baselineBytes.toString('utf8')) as FatPackageBaseline & {
        missing?: boolean;
      };
      if (results.baseline === null) {
        if (baseline.missing !== true) {
          mismatch(
            'baseline.json',
            'results không baseline nhưng baseline.json không phải dấu thiếu tường minh',
          );
        }
      } else {
        if (canonicalJson(baseline) !== canonicalJson(results.baseline)) {
          mismatch('baseline.json', 'baseline.json lệch baseline trong results.json');
        }
        if (baseline.definitionHash !== undefined && Array.isArray(baseline.files)) {
          const recomputedDef = definitionHashOfFiles(baseline.files);
          if (recomputedDef !== baseline.definitionHash) {
            mismatch('baseline.json#definitionHash', 'definition hash baseline tính lại lệch khai');
          }
        }
      }
    } catch {
      mismatch('baseline.json', 'không phải JSON hợp lệ');
    }
  }
}
