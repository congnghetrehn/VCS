// Validate data pack thuần — @vcs/packs (M6 §11.4, P6.5.1 Q1=A,
// docs/plans/P6.5.1.md). Đầu vào là danh sách file (đường tương đối +
// byte) từ loader thư mục/zip/built-in; mọi luật an toàn áp ở đây một
// chỗ: đường dẫn, đuôi file, magic bytes, SVG, checksum, provides.
// SVG sanitizer strict của @vcs/hmi tiêm từ host để giữ đồ thị
// packs → schemas (spec §3.1); pre-check thuần vẫn chặn script/
// handler/external ref/CSS-escape kể cả khi host quên tiêm.

import { createHash } from 'node:crypto';
import { parse as parseYaml } from 'yaml';
import {
  packDiag,
  parsePackManifestYaml,
  type Diagnostic,
  type PackManifest,
} from '@vcs/schemas';

export interface PackFileInput {
  /** Đường tương đối trong pack, phân cách `/`. */
  path: string;
  data: Buffer;
}

export interface PackLimits {
  /** Trần byte file zip tải lên. */
  maxZipBytes: number;
  /** Trần tổng byte giải nén / tổng nội dung thư mục. */
  maxTotalBytes: number;
  /** Trần một file bất kỳ. */
  maxFileBytes: number;
  /** Trần file text định nghĩa (yaml/json/svg/md/txt/csv). */
  maxTextBytes: number;
  /** Trần SVG (khớp symbol import P6.4.3). */
  maxSvgBytes: number;
  maxEntries: number;
  /** Tỉ lệ nén tối đa cho entry/tổng từ 1 MiB giải nén. */
  maxCompressionRatio: number;
}

export const DEFAULT_PACK_LIMITS: PackLimits = {
  maxZipBytes: 64 * 1024 * 1024,
  maxTotalBytes: 256 * 1024 * 1024,
  maxFileBytes: 64 * 1024 * 1024,
  maxTextBytes: 4 * 1024 * 1024,
  maxSvgBytes: 512 * 1024,
  maxEntries: 2000,
  maxCompressionRatio: 100,
};

export function resolvePackLimits(partial?: Partial<PackLimits>): PackLimits {
  const limits: PackLimits = { ...DEFAULT_PACK_LIMITS, ...(partial ?? {}) };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`giới hạn pack ${key} phải là số hữu hạn > 0, nhận ${String(value)}`);
    }
  }
  return limits;
}

/** Sanitizer SVG host tiêm (@vcs/hmi sanitizeSymbolSvg khớp hình này). */
export type SvgSanitizer = (
  svg: string,
) => { ok: true; svg: string } | { ok: false; diagnostics: Diagnostic[] };

/**
 * Validator nội dung miền host tiêm (P6.5.2: @vcs/process
 * validatePackProcessContent kiểm equipment DSL golden + process
 * graph/catalog). packs -> schemas không import process nên tiêm từ
 * server/CLI như sanitizeSvg; diagnostic lỗi từ hook chặn cài/bật.
 */
export type PackContentValidator = (
  files: readonly PackFileInput[],
) => Diagnostic[];

export interface ValidatePackOptions {
  limits?: Partial<PackLimits>;
  sanitizeSvg?: SvgSanitizer;
  validateContent?: PackContentValidator;
  /** Version VCS hiện tại để kiểm requires.vcs (vd "6.5.1"). */
  vcsVersion?: string;
}

export interface ValidatedPack {
  manifest: PackManifest;
  /** File nội dung + pack.yaml + SHA256SUMS, sắp xếp theo path. */
  files: PackFileInput[];
  manifestHash: string;
  sumsHash: string;
  totalBytes: number;
  diagnostics: Diagnostic[];
}

export type ValidatePackResult =
  | { ok: true; pack: ValidatedPack }
  | { ok: false; diagnostics: Diagnostic[] };

/**
 * Version tương thích pack của bản VCS này (milestone M6.5), dùng kiểm
 * requires.vcs — khác version package 0.1.0. Pack khai >=6.0 theo
 * spec §11.4 chạy được; pack đòi >=7.0 bị PCK-E009 tường minh.
 */
export const PACK_COMPAT_VERSION = '6.5.1';

export function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/**
 * Kiểm một đường tương đối trong pack. Trả lý do từ chối hoặc null.
 * Cùng luật archive-guard intake (P6.8.1): traversal, tuyệt đối, ổ
 * đĩa, ADS `:`, backslash, tên dành riêng Windows, đoạn kết thúc
 * chấm/khoảng trắng, ký tự điều khiển, đoạn rỗng/`.`/`..`.
 */
export function packPathProblem(path: string): string | null {
  if (path === '') return 'đường dẫn rỗng';
  if (path.includes('\\')) return `đường '${path}' chứa backslash (thoát thư mục kiểu Windows)`;
  if (path.startsWith('/')) return `đường '${path}' là đường tuyệt đối`;
  if (/^[A-Za-z]:/.test(path)) return `đường '${path}' chứa ổ đĩa Windows`;
  if (path.includes(':')) return `đường '${path}' chứa ':' (alternate data stream Windows)`;
  if (path.length > 512) return `đường '${path.slice(0, 64)}…' dài hơn 512 ký tự`;
  for (const segment of path.split('/')) {
    if (segment === '..' || segment === '.') {
      return `đường '${path}' chứa đoạn '${segment}' (path traversal)`;
    }
    if (segment === '') return `đường '${path}' chứa đoạn rỗng`;
    if (/[. ]$/.test(segment)) {
      return `đường '${path}' có đoạn kết thúc bằng chấm/khoảng trắng (Windows)`;
    }
    if (WINDOWS_RESERVED.test(segment)) {
      return `đường '${path}' chứa tên thiết bị dành riêng Windows '${segment}'`;
    }
    for (const ch of segment) {
      const code = ch.codePointAt(0) ?? 0;
      if (code < 0x20 || code === 0x7f) return 'đường chứa ký tự điều khiển';
    }
  }
  return null;
}

/** Đuôi file data pack cho phép (Q1=A); còn lại PCK-E004. */
export const PACK_ALLOWED_EXTENSIONS: ReadonlySet<string> = new Set([
  '.yaml',
  '.yml',
  '.json',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.glb',
  '.md',
  '.txt',
  '.csv',
]);

const TEXT_EXTENSIONS: ReadonlySet<string> = new Set([
  '.yaml',
  '.yml',
  '.json',
  '.svg',
  '.md',
  '.txt',
  '.csv',
]);

export function packExtension(path: string): string {
  const base = path.split('/').pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? '' : base.slice(dot).toLowerCase();
}

/** File gốc được miễn provides: manifest, sums, tài liệu gốc. */
function isRootMetaFile(path: string): boolean {
  return (
    path === 'pack.yaml' ||
    path === 'SHA256SUMS' ||
    path === 'README.md' ||
    path === 'CHANGELOG.md' ||
    path === 'LICENSE' ||
    path === 'LICENSE.md' ||
    path === 'LICENSE.txt'
  );
}

/** Glob provides → regex: `*` trong một cấp, `**` trọn đoạn, `?` một ký tự. */
export function packGlobMatches(glob: string, path: string): boolean {
  const g = glob.split('/');
  const p = path.split('/');
  const matchFrom = (gi: number, pi: number): boolean => {
    if (gi === g.length) return pi === p.length;
    const seg = g[gi] ?? '';
    if (seg === '**') {
      for (let skip = pi; skip <= p.length; skip += 1) {
        if (matchFrom(gi + 1, skip)) return true;
      }
      return false;
    }
    if (pi >= p.length) return false;
    const re = new RegExp(
      `^${seg
        .split('')
        .map((ch) =>
          ch === '*'
            ? '[^/]*'
            : ch === '?'
              ? '[^/]'
              : ch.replace(/[.+^${}()|[\]\\]/g, '\\$&'),
        )
        .join('')}$`,
    );
    return re.test(p[pi] ?? '') && matchFrom(gi + 1, pi + 1);
  };
  return matchFrom(0, 0);
}

/**
 * Executable đổi đuôi text: magic PE/ELF/Mach-O hoặc shebang ở byte 0
 * trong file text/SVG/tài liệu gốc → từ chối (Q1: chỉ data pack).
 * Script trích trong tài liệu phải thụt lề/code block, không ở byte 0.
 */
function executableMagicProblem(path: string, data: Buffer): string | null {
  const starts = (bytes: number[]): boolean => bytes.every((b, i) => data[i] === b);
  if (starts([0x4d, 0x5a])) return `file '${path}' chứa magic PE/MZ (executable đổi đuôi)`;
  if (starts([0x7f, 0x45, 0x4c, 0x46])) {
    return `file '${path}' chứa magic ELF (executable đổi đuôi)`;
  }
  if (
    starts([0xfe, 0xed, 0xfa, 0xce]) ||
    starts([0xfe, 0xed, 0xfa, 0xcf]) ||
    starts([0xce, 0xfa, 0xed, 0xfe]) ||
    starts([0xcf, 0xfa, 0xed, 0xfe]) ||
    starts([0xca, 0xfe, 0xba, 0xbe])
  ) {
    return `file '${path}' chứa magic Mach-O (executable đổi đuôi)`;
  }
  if (starts([0x23, 0x21])) return `file '${path}' bắt đầu bằng shebang (script đổi đuôi)`;
  return null;
}

function magicProblem(path: string, data: Buffer): string | null {
  const ext = packExtension(path);
  const starts = (bytes: number[], offset = 0): boolean =>
    bytes.every((b, i) => data[offset + i] === b);
  const ascii = (text: string, offset = 0): boolean =>
    data.subarray(offset, offset + text.length).toString('latin1') === text;
  switch (ext) {
    case '.png': {
      if (!starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
        return `file '${path}' đuôi .png nhưng magic bytes không phải PNG`;
      }
      // Cấu trúc tối thiểu: IHDR (chunk đầu, dài 13) + IEND ở cuối —
      // chỉ signature 8 byte là file cắt ngắn/giả magic.
      if (
        data.length < 45 ||
        data.readUInt32BE(8) !== 13 ||
        !ascii('IHDR', 12) ||
        !ascii('IEND', data.length - 8)
      ) {
        return `file '${path}' PNG thiếu cấu trúc IHDR/IEND (file cắt ngắn hoặc giả magic)`;
      }
      return null;
    }
    case '.jpg':
    case '.jpeg':
      if (!starts([0xff, 0xd8, 0xff])) {
        return `file '${path}' đuôi ${ext} nhưng magic bytes không phải JPEG`;
      }
      return data.length > 10 && starts([0xff, 0xd9], data.length - 2)
        ? null
        : `file '${path}' JPEG thiếu marker kết thúc EOI (file cắt ngắn hoặc giả magic)`;
    case '.gif': {
      if (!ascii('GIF87a') && !ascii('GIF89a')) {
        return `file '${path}' đuôi .gif nhưng magic bytes không phải GIF`;
      }
      const width = data.length >= 10 ? data.readUInt16LE(6) : 0;
      const height = data.length >= 10 ? data.readUInt16LE(8) : 0;
      return data.length >= 14 && width > 0 && height > 0 && data[data.length - 1] === 0x3b
        ? null
        : `file '${path}' GIF thiếu logical screen/trailer (file cắt ngắn hoặc giả magic)`;
    }
    case '.webp': {
      if (!ascii('RIFF') || !ascii('WEBP', 8)) {
        return `file '${path}' đuôi .webp nhưng magic bytes không phải WebP (RIFF/WEBP)`;
      }
      const riffSize = data.length >= 8 ? data.readUInt32LE(4) : -1;
      const chunk = data.subarray(12, 16).toString('latin1');
      return data.length >= 21 &&
        riffSize === data.length - 8 &&
        (chunk === 'VP8 ' || chunk === 'VP8L' || chunk === 'VP8X')
        ? null
        : `file '${path}' WebP lệch kích thước RIFF hoặc thiếu chunk VP8 (file cắt ngắn/giả magic)`;
    }
    case '.glb': {
      if (!starts([0x67, 0x6c, 0x54, 0x46])) {
        return `file '${path}' đuôi .glb nhưng magic bytes không phải glTF binary`;
      }
      if (data.length < 12) return `file '${path}' GLB ngắn hơn header 12 byte`;
      const version = data.readUInt32LE(4);
      const length = data.readUInt32LE(8);
      if (version !== 2) return `file '${path}' GLB version ${String(version)} không phải 2`;
      if (length !== data.length) {
        return `file '${path}' GLB khai length ${String(length)} lệch kích thước file ${String(data.length)}`;
      }
      // Chunk: đầu tiên bắt buộc JSON parse được, mỗi chunk dài bội 4
      // và nằm trọn trong file, tổng chunk lấp đúng length — header
      // đúng mà không chunk là GLB giả/cắt ngắn.
      let offset = 12;
      let first = true;
      while (offset < data.length) {
        if (offset + 8 > data.length) {
          return `file '${path}' GLB chunk header bị cắt ngắn tại byte ${String(offset)}`;
        }
        const chunkLength = data.readUInt32LE(offset);
        const chunkType = data.subarray(offset + 4, offset + 8).toString('latin1');
        if (chunkLength % 4 !== 0 || offset + 8 + chunkLength > data.length) {
          return `file '${path}' GLB chunk '${chunkType}' khai ${String(chunkLength)} byte tràn file/không bội 4`;
        }
        if (first) {
          if (chunkType !== 'JSON') {
            return `file '${path}' GLB chunk đầu là '${chunkType}', bắt buộc JSON`;
          }
          try {
            const parsed: unknown = JSON.parse(
              data.subarray(offset + 8, offset + 8 + chunkLength).toString('utf8'),
            );
            if (typeof parsed !== 'object' || parsed === null) {
              return `file '${path}' GLB JSON chunk không phải object glTF`;
            }
          } catch {
            return `file '${path}' GLB JSON chunk không parse được`;
          }
        }
        first = false;
        offset += 8 + chunkLength;
      }
      if (first) return `file '${path}' GLB không có chunk JSON (chỉ header)`;
      return null;
    }
    default:
      return null;
  }
}

/**
 * Pre-check SVG thuần: từ chối script/foreignObject/handler on*,
 * external ref (href/src/url() trỏ ngoài fragment), CSS escape che
 * URL, DOCTYPE/ENTITY (XXE/billion laughs), javascript:/data: URI.
 * Sanitizer host tiêm kiểm allowlist đầy đủ sau bước này.
 */
export function svgPrecheckProblem(svg: string): string | null {
  const lower = svg.toLowerCase();
  if (lower.includes('<!doctype') || lower.includes('<!entity')) {
    return 'SVG chứa DOCTYPE/ENTITY (nguy cơ XXE) bị từ chối';
  }
  if (/<\s*(script|foreignobject|iframe|object|embed|link|meta|base|form|input|button|audio|video)\b/i.test(svg)) {
    return 'SVG chứa phần tử thực thi/nhúng ngoài (script/foreignObject/…) bị từ chối';
  }
  // Handler sau khoảng trắng hoặc `/` (<svg/onload=…> trình duyệt vẫn parse).
  if (/[\s/]on[a-z]+\s*=/i.test(svg)) return 'SVG chứa event handler on* bị từ chối';
  if (/javascript\s*:/i.test(svg)) return 'SVG chứa javascript: URI bị từ chối';
  // CSS escape: url(\68 ttps://…) hoặc expression( — giải mã escape
  // đơn giản rồi kiểm lại mẫu nguy hiểm trên bản đã giải.
  const unescaped = svg.replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_m, hex: string) =>
    String.fromCodePoint(Number.parseInt(hex, 16)),
  );
  if (/url\s*\(\s*['"]?\s*(https?:|\/\/|data:|javascript:)/i.test(unescaped)) {
    return 'SVG chứa url() trỏ tài nguyên ngoài bị từ chối';
  }
  if (/expression\s*\(/i.test(unescaped)) return 'SVG chứa CSS expression() bị từ chối';
  if (/@import/i.test(unescaped)) return 'SVG chứa @import bị từ chối';
  // href/xlink:href/src chỉ được fragment nội bộ #id — cả dạng
  // không dấu nháy (href=https://…) trình duyệt vẫn đi theo.
  const refRe = /\b(?:href|xlink:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let m: RegExpExecArray | null;
  while ((m = refRe.exec(svg)) !== null) {
    const value = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (!value.startsWith('#')) {
      return `SVG chứa tham chiếu ngoài '${value.slice(0, 64)}' (chỉ #fragment nội bộ được phép)`;
    }
  }
  if (!/<\s*svg\b/i.test(svg)) return 'file .svg không chứa phần tử <svg> gốc';
  return null;
}

function textProblem(path: string, data: Buffer): string | null {
  const ext = packExtension(path);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return `file '${path}' không phải UTF-8 hợp lệ`;
  }
  if (text.includes('\0')) return `file '${path}' chứa byte NUL (không phải text)`;
  if (ext === '.json') {
    try {
      JSON.parse(text) as unknown;
    } catch (err) {
      return `file '${path}' JSON không parse được: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  if (ext === '.yaml' || ext === '.yml') {
    try {
      parseYaml(text) as unknown;
    } catch (err) {
      return `file '${path}' YAML không parse được: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  return null;
}

/** So version x.y.z; trả -1/0/1. Đầu vào đã qua schema/regex. */
export function comparePackVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10));
  const pb = b.split('.').map((n) => Number.parseInt(n, 10));
  for (let i = 0; i < 3; i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Kiểm khoảng version `>=x.y[.z]` / `^x.y[.z]` / `=x.y.z` / `x.y.z`. */
export function packVersionSatisfies(version: string, range: string): boolean {
  const m = /^(>=|\^|=)?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(range);
  if (m === null) return false;
  const op = m[1] ?? '=';
  const base = `${m[2] ?? '0'}.${m[3] ?? '0'}.${m[4] ?? '0'}`;
  const cmp = comparePackVersions(version, base);
  if (op === '>=') return cmp >= 0;
  if (op === '=') return cmp === 0;
  // ^x.y.z: cùng major (major 0 thì cùng minor, theo semver).
  if (cmp < 0) return false;
  const [vMajor, vMinor] = version.split('.').map((n) => Number.parseInt(n, 10));
  const major = Number.parseInt(m[2] ?? '0', 10);
  const minor = Number.parseInt(m[3] ?? '0', 10);
  return major > 0 ? vMajor === major : vMajor === 0 && vMinor === minor;
}

/** Sinh nội dung SHA256SUMS tất định cho một tập file (trừ chính nó). */
export function buildSha256Sums(files: readonly PackFileInput[]): string {
  return [...files]
    .filter((f) => f.path !== 'SHA256SUMS')
    .sort((a, b) => (a.path < b.path ? -1 : 1))
    .map((f) => `${sha256Hex(f.data)}  ${f.path}\n`)
    .join('');
}

/**
 * Validate trọn một pack từ danh sách file. Mọi lỗi gom thành
 * diagnostics (không ném); ok chỉ khi không diagnostic error.
 * Cảnh báo PCK-W001 (chưa PKI) luôn kèm trong pack.diagnostics khi ok.
 */
export function validatePackFiles(
  input: readonly PackFileInput[],
  opts?: ValidatePackOptions,
): ValidatePackResult {
  const limits = resolvePackLimits(opts?.limits);
  const diagnostics: Diagnostic[] = [];
  const err = (code: string, message: string, file?: string): void => {
    diagnostics.push(packDiag(code, message, file));
  };

  if (input.length === 0) {
    err('PCK-E001', 'pack rỗng: thiếu pack.yaml và SHA256SUMS');
    return { ok: false, diagnostics };
  }
  if (input.length > limits.maxEntries) {
    err(
      'PCK-E010',
      `pack có ${String(input.length)} file vượt trần ${String(limits.maxEntries)} file`,
    );
    return { ok: false, diagnostics };
  }

  // Đường dẫn + duplicate (exact + chuẩn hóa hoa-thường/Unicode).
  const seenExact = new Set<string>();
  const seenNormalized = new Map<string, string>();
  let totalBytes = 0;
  for (const file of input) {
    totalBytes += file.data.length;
    const problem = packPathProblem(file.path);
    if (problem !== null) err('PCK-E010', problem, file.path);
    if (seenExact.has(file.path)) {
      err('PCK-E010', `pack trùng file '${file.path}'`, file.path);
    }
    const normalized = file.path.normalize('NFC').toLowerCase();
    const previous = seenNormalized.get(normalized);
    if (previous !== undefined && previous !== file.path) {
      err(
        'PCK-E010',
        `file '${file.path}' trùng chuẩn hóa hoa-thường/Unicode với '${previous}'`,
        file.path,
      );
    }
    seenExact.add(file.path);
    seenNormalized.set(normalized, file.path);
    if (file.data.length > limits.maxFileBytes) {
      err(
        'PCK-E010',
        `file '${file.path}' ${String(file.data.length)} byte vượt trần ${String(limits.maxFileBytes)} byte/file`,
        file.path,
      );
    }
  }
  if (totalBytes > limits.maxTotalBytes) {
    err(
      'PCK-E010',
      `pack tổng ${String(totalBytes)} byte vượt trần ${String(limits.maxTotalBytes)} byte`,
    );
  }
  // Xung đột file/thư mục: 'a.yaml' + 'a.yaml/b.yaml' không cài được
  // lên đĩa; 'Docs/a' + 'docs/b' gộp thư mục lặng trên Windows
  // (case-insensitive) rồi checksum lệch khó hiểu — từ chối ngay.
  {
    const normalizedFiles = new Set(
      input.map((f) => f.path.normalize('NFC').toLowerCase()),
    );
    const dirOriginalByNormalized = new Map<string, string>();
    for (const file of input) {
      const segments = file.path.split('/');
      for (let i = 1; i < segments.length; i += 1) {
        const dir = segments.slice(0, i).join('/');
        const normalizedDir = dir.normalize('NFC').toLowerCase();
        if (normalizedFiles.has(normalizedDir)) {
          err(
            'PCK-E010',
            `file '${file.path}' nằm dưới '${dir}' vốn là một file trong pack (xung đột file/thư mục)`,
            file.path,
          );
        }
        const previousDir = dirOriginalByNormalized.get(normalizedDir);
        if (previousDir !== undefined && previousDir !== dir) {
          err(
            'PCK-E010',
            `thư mục '${dir}' trùng chuẩn hóa hoa-thường/Unicode với '${previousDir}' (gộp lặng trên Windows)`,
            file.path,
          );
        }
        dirOriginalByNormalized.set(normalizedDir, dir);
      }
    }
  }

  const byPath = new Map(input.map((f) => [f.path, f]));
  const manifestFile = byPath.get('pack.yaml');
  const sumsFile = byPath.get('SHA256SUMS');
  if (manifestFile === undefined) err('PCK-E001', 'pack thiếu pack.yaml ở gốc');
  if (sumsFile === undefined) {
    err('PCK-E003', 'pack thiếu SHA256SUMS ở gốc (bắt buộc, Q1=A)');
  }
  if (manifestFile === undefined || sumsFile === undefined) {
    return { ok: false, diagnostics };
  }

  const manifestText = manifestFile.data.toString('utf8');
  const parsed = parsePackManifestYaml(manifestText, 'pack.yaml');
  diagnostics.push(...parsed.diagnostics);
  if (parsed.value === undefined) return { ok: false, diagnostics };
  const manifest = parsed.value;

  if (opts?.vcsVersion !== undefined && manifest.requires?.vcs !== undefined) {
    if (!packVersionSatisfies(opts.vcsVersion, manifest.requires.vcs)) {
      err(
        'PCK-E009',
        `pack '${manifest.id}@${manifest.version}' yêu cầu VCS ${manifest.requires.vcs}, bản hiện tại ${opts.vcsVersion}`,
        'pack.yaml',
      );
    }
  }

  // Checksum: SHA256SUMS liệt kê đúng mọi file trừ chính nó.
  const sumsText = sumsFile.data.toString('utf8');
  const declared = new Map<string, string>();
  for (const [index, rawLine] of sumsText.split('\n').entries()) {
    const line = rawLine.replace(/\r$/, '');
    if (line === '') continue;
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (m === null) {
      err(
        'PCK-E003',
        `SHA256SUMS dòng ${String(index + 1)} không đúng dạng "<sha256>  <đường>"`,
        'SHA256SUMS',
      );
      continue;
    }
    const path = m[2] ?? '';
    if (declared.has(path)) {
      err('PCK-E003', `SHA256SUMS trùng dòng cho '${path}'`, 'SHA256SUMS');
    }
    declared.set(path, m[1] ?? '');
  }
  for (const file of input) {
    if (file.path === 'SHA256SUMS') continue;
    const want = declared.get(file.path);
    if (want === undefined) {
      err('PCK-E003', `SHA256SUMS thiếu dòng cho file '${file.path}'`, file.path);
    } else if (want !== sha256Hex(file.data)) {
      err(
        'PCK-E003',
        `checksum lệch ở file '${file.path}': SHA256SUMS khai ${want.slice(0, 12)}…, thật ${sha256Hex(file.data).slice(0, 12)}…`,
        file.path,
      );
    }
  }
  for (const path of declared.keys()) {
    if (!byPath.has(path)) {
      err('PCK-E003', `SHA256SUMS khai file không tồn tại '${path}'`, 'SHA256SUMS');
    }
    if (path === 'SHA256SUMS') {
      err('PCK-E003', 'SHA256SUMS không được liệt kê chính nó', 'SHA256SUMS');
    }
  }

  // Đuôi file + magic + text parse + SVG.
  for (const file of input) {
    if (isRootMetaFile(file.path)) {
      const exec = executableMagicProblem(file.path, file.data);
      if (exec !== null) err('PCK-E005', exec, file.path);
      continue;
    }
    const ext = packExtension(file.path);
    if (!PACK_ALLOWED_EXTENSIONS.has(ext)) {
      err(
        'PCK-E004',
        `file '${file.path}' đuôi '${ext === '' ? '(không đuôi)' : ext}' không thuộc data pack cho phép (YAML/JSON/SVG/ảnh/GLB/MD/TXT/CSV)`,
        file.path,
      );
      continue;
    }
    if (TEXT_EXTENSIONS.has(ext) && file.data.length > limits.maxTextBytes) {
      err(
        'PCK-E010',
        `file text '${file.path}' ${String(file.data.length)} byte vượt trần ${String(limits.maxTextBytes)} byte`,
        file.path,
      );
      continue;
    }
    const magic = magicProblem(file.path, file.data);
    if (magic !== null) err('PCK-E005', magic, file.path);
    if (TEXT_EXTENSIONS.has(ext)) {
      const exec = executableMagicProblem(file.path, file.data);
      if (exec !== null) err('PCK-E005', exec, file.path);
    }
    if (TEXT_EXTENSIONS.has(ext)) {
      const text = textProblem(file.path, file.data);
      if (text !== null) err('PCK-E005', text, file.path);
    }
    if (ext === '.svg') {
      if (file.data.length > limits.maxSvgBytes) {
        err(
          'PCK-E010',
          `SVG '${file.path}' ${String(file.data.length)} byte vượt trần ${String(limits.maxSvgBytes)} byte`,
          file.path,
        );
      } else {
        const svg = file.data.toString('utf8');
        const pre = svgPrecheckProblem(svg);
        if (pre !== null) {
          err('PCK-E005', `SVG '${file.path}': ${pre}`, file.path);
        } else if (opts?.sanitizeSvg !== undefined) {
          const sanitized = opts.sanitizeSvg(svg);
          if (!sanitized.ok) {
            const detail = sanitized.diagnostics.map((d) => d.message).join('; ');
            err(
              'PCK-E005',
              `SVG '${file.path}' bị sanitizer strict từ chối: ${detail}`,
              file.path,
            );
          }
        }
      }
    }
  }

  // Provides: glob khớp ≥1 file; file nội dung thuộc ≥1 glob.
  const contentPaths = input.map((f) => f.path).filter((p) => !isRootMetaFile(p));
  const covered = new Set<string>();
  for (const [kind, globs] of Object.entries(manifest.provides)) {
    for (const glob of globs) {
      const hits = contentPaths.filter((p) => packGlobMatches(glob, p));
      if (hits.length === 0) {
        err(
          'PCK-E002',
          `provides.${kind} glob '${glob}' không khớp file nào trong pack`,
          'pack.yaml',
        );
      }
      for (const hit of hits) covered.add(hit);
    }
  }
  for (const path of contentPaths) {
    if (!covered.has(path)) {
      err(
        'PCK-E002',
        `file '${path}' không thuộc glob provides nào đã khai trong pack.yaml`,
        path,
      );
    }
  }

  // Validator nội dung miền (equipment DSL golden/process graph,
  // P6.5.2 Q2): chạy sau checksum/provides để nội dung đã toàn vẹn;
  // lỗi từ hook (PRC-*) chặn cài/bật như lỗi pack.
  if (
    opts?.validateContent !== undefined &&
    !diagnostics.some((d) => d.severity === 'error')
  ) {
    diagnostics.push(...opts.validateContent(input));
  }

  if (diagnostics.some((d) => d.severity === 'error')) {
    return { ok: false, diagnostics };
  }
  const files = [...input].sort((a, b) => (a.path < b.path ? -1 : 1));
  return {
    ok: true,
    pack: {
      manifest,
      files,
      manifestHash: sha256Hex(manifestFile.data),
      sumsHash: sha256Hex(sumsFile.data),
      totalBytes,
      diagnostics: [
        packDiag(
          'PCK-W001',
          `pack '${manifest.id}@${manifest.version}' chưa có chữ ký PKI — checksum/lock là mỏ neo duy nhất, chỉ cài từ nguồn tin cậy`,
        ),
      ],
    },
  };
}
