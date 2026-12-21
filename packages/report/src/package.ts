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
import { PKG_CATALOG, diag, type Diagnostic } from '@vcs/schemas';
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

export interface FatPackageManifest {
  schemaVersion: 1;
  kind: 'fat-package';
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
    `# Gói FAT VCS — phiên ${manifest.sessionId}${manifest.draft ? ' (DRAFT)' : ''}`,
    '',
    manifest.draft
      ? '> **DRAFT**: phiên chưa completed|signed|closed — gói này không phải bằng chứng nghiệm thu chính thức.'
      : '> Gói FAT bản chính (phiên completed|signed|closed).',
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
  const snapshotYaml = stringifyYaml(input.results.snapshot);
  const snapshotHash = sha256Hex(snapshotYaml);
  const results: FatPackageResults = {
    ...input.results,
    snapshotHash,
  };
  const contentHash = recomputeFatContentHash(results);
  if (contentHash !== undefined) results.contentHash = contentHash;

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
    const path = evidencePackagePath(ev.artifactId, ev.name);
    if (seenEvidence.has(path)) continue;
    seenEvidence.add(path);
    add(path, ev.bytes);
  }
  const manifest: FatPackageManifest = {
    schemaVersion: 1,
    kind: 'fat-package',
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
  kind: z.literal('fat-package'),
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

async function readZipEntries(
  zipBytes: Buffer,
): Promise<Map<string, Buffer> | { error: string }> {
  return new Promise((resolvePromise) => {
    yauzl.fromBuffer(
      zipBytes,
      { lazyEntries: true, validateEntrySizes: false, autoClose: true },
      (err, zip) => {
        if (err) {
          resolvePromise({ error: err.message });
          return;
        }
        const entries = new Map<string, Buffer>();
        let total = 0;
        let count = 0;
        let failed: string | undefined;
        zip.on('error', (e: Error) => {
          failed = e.message;
        });
        zip.on('entry', (entry: yauzl.Entry) => {
          count += 1;
          const name = entry.fileName;
          const fail = (msg: string): void => {
            failed = msg;
            zip.close();
          };
          if (count > PACKAGE_VERIFY_LIMITS.maxEntries) {
            fail(`vượt trần ${String(PACKAGE_VERIFY_LIMITS.maxEntries)} entry`);
            return;
          }
          if (name.endsWith('/')) {
            zip.readEntry();
            return;
          }
          if (unsafeZipPath(name)) {
            fail(`entry '${name}' đường dẫn nguy hiểm (traversal/tuyệt đối)`);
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
            stream.on('data', (c: Buffer) => { chunks.push(c); });
            stream.on('error', (e: Error) => { fail(e.message); });
            stream.on('end', () => {
              entries.set(name, Buffer.concat(chunks));
              zip.readEntry();
            });
          });
        });
        zip.on('end', () => {
          resolvePromise(failed !== undefined ? { error: failed } : entries);
        });
        zip.on('close', () => {
          if (failed !== undefined) resolvePromise({ error: failed });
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
    sums.set(m[2] as string, m[1] as string);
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
  items.push({ path: 'SHA256SUMS', status: 'ok' });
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

  // Nội dung ngữ nghĩa: results/baseline/snapshot/content_hash.
  const resultsBytes = entries.get('results.json');
  const snapshotBytes = entries.get('procedure-snapshot.yaml');
  const baselineBytes = entries.get('baseline.json');
  if (resultsBytes !== undefined && snapshotBytes !== undefined) {
    let results: FatPackageResults | undefined;
    try {
      results = JSON.parse(resultsBytes.toString('utf8')) as FatPackageResults;
    } catch {
      mismatch('results.json', 'không phải JSON hợp lệ');
    }
    if (results !== undefined) {
      const rawResults = results as unknown as Record<string, unknown>;
      if (rawResults['format'] !== 'vcs-fat-results' || rawResults['version'] !== 1) {
        mismatch('results.json', 'format/version không phải vcs-fat-results v1');
      }
      if (results.draft !== manifest.draft) {
        mismatch('manifest.json', `draft manifest=${String(manifest.draft)} lệch results=${String(results.draft)}`);
      }
      if ((rawResults['session'] as { id?: string } | undefined)?.id !== manifest.sessionId) {
        mismatch('results.json', 'session id lệch manifest');
      }
      const snapshotSha = sha256Hex(snapshotBytes);
      if (snapshotSha !== manifest.snapshotHash || snapshotSha !== results.snapshotHash) {
        mismatch(
          'procedure-snapshot.yaml',
          `snapshot hash lệch (thực ${snapshotSha.slice(0, 12)}…, manifest ${manifest.snapshotHash.slice(0, 12)}…)`,
        );
      } else {
        // Snapshot YAML phải khớp snapshot trong results.json.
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
      for (const sig of results.signatures) {
        if (sig.current && sig.contentHash !== undefined && sig.contentHash !== recomputed) {
          mismatch(
            'results.json#signatures',
            `chữ ký hiện hành ${sig.role}/${sig.name} content_hash lệch nội dung gói`,
          );
        }
      }
      // Evidence trong gói phải khớp artifactId + khai trong results.
      for (const [path, data] of entries) {
        if (!path.startsWith('evidence/')) continue;
        const artifactId = path.slice('evidence/'.length).split('-')[0] ?? '';
        if (/^[0-9a-f]{64}$/.test(artifactId) && sha256Hex(data) !== artifactId) {
          mismatch(path, 'bytes evidence không khớp artifactId content-addressed trong tên tệp');
        }
      }
    }
  }
  if (baselineBytes !== undefined && manifest.definitionHash !== undefined) {
    try {
      const baseline = JSON.parse(baselineBytes.toString('utf8')) as FatPackageBaseline;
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
