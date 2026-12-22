// Lõi sổ nguồn thuần — @vcs/analysis (M6 §7.1, P6.1.2): parse/serialize
// sources/sources.yaml tất định, tính lại trạng thái stale/error từ hash
// hiện tại (biên I/O cấp hash; null = file mất), slug id, đường file chép
// vào dự án, khớp header profile. Không đọc đĩa/đồng hồ.

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  diag,
  sourcesFileSchema,
  SRC_CATALOG,
  type Diagnostic,
  type IntakeBaseline,
  type SourceEntry,
  type SourceKind,
  type SourceStatus,
  type SourcesFile,
} from '@vcs/schemas';

export const SOURCES_FILE = 'sources/sources.yaml';

export interface SourceView extends SourceEntry {
  /** Trạng thái tính lại khi đọc (stale/error theo hash hiện tại). */
  computedStatus: SourceStatus;
  currentHash?: string;
  diagnostics: Diagnostic[];
}

export interface ParseSourcesResult {
  file: SourcesFile;
  diagnostics: Diagnostic[];
}

/** Parse sources.yaml; rỗng/thiếu nội dung → sổ rỗng v1 (không lỗi). */
export function parseSourcesFile(text: string | undefined): ParseSourcesResult {
  if (text === undefined || text.trim() === '') {
    return { file: { schemaVersion: 1, sources: [] }, diagnostics: [] };
  }
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (err) {
    return {
      file: { schemaVersion: 1, sources: [] },
      diagnostics: [
        diag('SRC-E003', 'error', `sources/sources.yaml không parse được: ${err instanceof Error ? err.message : String(err)}`,
          { file: SOURCES_FILE }, SRC_CATALOG.get('SRC-E003')?.hint),
      ],
    };
  }
  const parsed = sourcesFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      file: { schemaVersion: 1, sources: [] },
      diagnostics: parsed.error.issues.map((i) =>
        diag('SRC-E003', 'error', `sources/sources.yaml sai schema tại ${i.path.join('.')}: ${i.message}`,
          { file: SOURCES_FILE }, SRC_CATALOG.get('SRC-E003')?.hint),
      ),
    };
  }
  const diagnostics: Diagnostic[] = [];
  const seenBaselines = new Set<string>();
  for (const b of parsed.data.intakeBaselines ?? []) {
    if (seenBaselines.has(b.id)) {
      diagnostics.push(
        diag('SRC-E003', 'error', `id baseline tư vấn '${b.id}' trùng trong sổ`, { file: SOURCES_FILE },
          SRC_CATALOG.get('SRC-E003')?.hint),
      );
    }
    seenBaselines.add(b.id);
  }
  const seen = new Set<string>();
  for (const s of parsed.data.sources) {
    if (seenBaselines.has(s.id)) {
      diagnostics.push(
        diag('SRC-E003', 'error', `id '${s.id}' trùng giữa nguồn và baseline tư vấn trong sổ`, { file: SOURCES_FILE },
          SRC_CATALOG.get('SRC-E003')?.hint),
      );
    }
    if (seen.has(s.id)) {
      diagnostics.push(
        diag('SRC-E003', 'error', `id nguồn '${s.id}' trùng trong sổ`, { file: SOURCES_FILE },
          SRC_CATALOG.get('SRC-E003')?.hint),
      );
    }
    seen.add(s.id);
  }
  return { file: parsed.data, diagnostics };
}

/** Serialize tất định: sort theo id, khóa theo thứ tự schema, LF cuối file. */
export function serializeSourcesFile(file: SourcesFile): string {
  const sources = [...file.sources]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((s) => {
      const out: Record<string, unknown> = {
        id: s.id,
        kind: s.kind,
        name: s.name,
        path: s.path,
      };
      if (s.hash !== undefined) out['hash'] = s.hash;
      if (s.profile !== undefined) out['profile'] = s.profile;
      if (s.lastImportAt !== undefined) out['lastImportAt'] = s.lastImportAt;
      if (s.lastImportBy !== undefined) out['lastImportBy'] = s.lastImportBy;
      out['status'] = s.status;
      out['targets'] = [...s.targets].sort();
      if (s.note !== undefined) out['note'] = s.note;
      if (s.intake !== undefined) {
        const intake: Record<string, unknown> = {
          fingerprint: s.intake.fingerprint,
        };
        if (s.intake.rungVersion !== undefined) intake['rungVersion'] = s.intake.rungVersion;
        intake['modelVersion'] = s.intake.modelVersion;
        intake['fileSizeBytes'] = s.intake.fileSizeBytes;
        if (s.intake.archiveEntries !== undefined) {
          intake['archiveEntries'] = s.intake.archiveEntries;
        }
        intake['originalArtifact'] = s.intake.originalArtifact;
        intake['snapshotArtifact'] = s.intake.snapshotArtifact;
        intake['counts'] = {
          programs: s.intake.counts.programs,
          dataTypes: s.intake.counts.dataTypes,
          tags: s.intake.counts.tags,
          routines: s.intake.counts.routines,
          rungs: s.intake.counts.rungs,
          textLines: s.intake.counts.textLines,
          modules: s.intake.counts.modules,
          tasks: s.intake.counts.tasks,
          addOns: s.intake.counts.addOns,
          diagnostics: {
            error: s.intake.counts.diagnostics.error,
            warning: s.intake.counts.diagnostics.warning,
            info: s.intake.counts.diagnostics.info,
          },
        };
        intake['protectedBlocks'] = s.intake.protectedBlocks;
        out['intake'] = intake;
      }
      return out;
    });
  const intakeBaselines = [...(file.intakeBaselines ?? [])]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((b) => {
      const out: Record<string, unknown> = {
        id: b.id,
        name: b.name,
        archiveId: b.archiveId,
        fingerprint: b.fingerprint,
        fileSha256: b.fileSha256,
      };
      if (b.rungVersion !== undefined) out['rungVersion'] = b.rungVersion;
      out['modelVersion'] = b.modelVersion;
      if (b.note !== undefined) out['note'] = b.note;
      out['createdAt'] = b.createdAt;
      out['createdBy'] = b.createdBy;
      return out;
    });
  return stringifyYaml(
    intakeBaselines.length > 0
      ? { schemaVersion: 1, sources, intakeBaselines }
      : { schemaVersion: 1, sources },
    { lineWidth: 0 },
  );
}

/**
 * Tính lại trạng thái khi đọc:
 * - file mất (currentHash null) → error + SRC-E001, KHÔNG tự xóa mục.
 * - chưa import (không hash/lastImportAt) → new (trừ khi file mất).
 * - hash hiện tại khác hash lần import → stale + SRC-W004 (đổi 1 byte cũng stale).
 * - khớp → imported.
 */
export function computeSourceStatus(
  entry: SourceEntry,
  currentHash: string | null,
): { status: SourceStatus; diagnostics: Diagnostic[] } {
  if (currentHash === null) {
    return {
      status: 'error',
      diagnostics: [
        diag('SRC-E001', 'error', `file nguồn '${entry.path}' của '${entry.id}' không tồn tại`,
          { file: entry.path }, SRC_CATALOG.get('SRC-E001')?.hint),
      ],
    };
  }
  if (entry.hash === undefined || entry.lastImportAt === undefined) {
    return { status: 'new', diagnostics: [] };
  }
  if (currentHash !== entry.hash) {
    return {
      status: 'stale',
      diagnostics: [
        diag('SRC-W004', 'warning',
          `nguồn '${entry.id}' đã đổi từ lần import gần nhất (hash ${entry.hash.slice(0, 8)} → ${currentHash.slice(0, 8)})`,
          { file: entry.path }, SRC_CATALOG.get('SRC-W004')?.hint),
      ],
    };
  }
  return { status: 'imported', diagnostics: [] };
}

export function toSourceView(entry: SourceEntry, currentHash: string | null): SourceView {
  const { status, diagnostics } = computeSourceStatus(entry, currentHash);
  return {
    ...entry,
    computedStatus: status,
    ...(currentHash !== null ? { currentHash } : {}),
    diagnostics,
  };
}

/** Slug id từ tên file/kind; khử dấu tiếng Việt, chỉ [a-z0-9_-]. */
export function slugifySourceId(name: string, kind?: SourceKind): string {
  const base = name
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  const slug = base === '' ? (kind ?? 'source') : base;
  return /^[a-z0-9]/.test(slug) ? slug : `s-${slug}`;
}

/** Id duy nhất: thêm -2, -3… khi trùng (không ghi đè mục cũ im lặng). */
export function uniqueSourceId(base: string, existing: ReadonlySet<string>): string {
  if (!existing.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${String(n)}`;
    if (!existing.has(candidate)) return candidate;
  }
}

/** Đường file nguồn chép vào dự án (Q1=A): sources/files/<id>-<hash8>.<ext>. */
export function sourceFilePath(id: string, hash: string, filename: string): string {
  const m = /\.([A-Za-z0-9]{1,10})$/.exec(filename);
  const ext = m === null ? 'bin' : (m[1] as string).toLowerCase();
  return `sources/files/${id}-${hash.slice(0, 8)}.${ext}`;
}

export function sourceProfilePath(id: string): string {
  return `sources/profiles/${id}.yaml`;
}

/** Thêm/cập nhật một mục (giữ thứ tự còn lại; serialize sẽ sort). */
export function upsertSource(file: SourcesFile, entry: SourceEntry): SourcesFile {
  const rest = file.sources.filter((s) => s.id !== entry.id);
  return { ...file, schemaVersion: 1, sources: [...rest, entry] };
}

export function removeSource(file: SourcesFile, id: string): SourcesFile {
  return { ...file, schemaVersion: 1, sources: file.sources.filter((s) => s.id !== id) };
}

/** Thêm/cập nhật baseline tư vấn intake (P6.8.3 Q2=A, không khóa FAT). */
export function upsertIntakeBaseline(file: SourcesFile, baseline: IntakeBaseline): SourcesFile {
  const rest = (file.intakeBaselines ?? []).filter((b) => b.id !== baseline.id);
  return { ...file, schemaVersion: 1, intakeBaselines: [...rest, baseline] };
}

export function removeIntakeBaseline(file: SourcesFile, id: string): SourcesFile {
  return {
    ...file,
    schemaVersion: 1,
    intakeBaselines: (file.intakeBaselines ?? []).filter((b) => b.id !== id),
  };
}

/**
 * Khớp header profile: bộ header bằng nhau không kể thứ tự/hoa-thường/
 * khoảng trắng thừa (mirror OQ-333 của import I/O). Profile không lưu
 * headers → không kết luận khớp (false) trừ khi caller xác nhận mapping.
 */
export function headersMatch(profileHeaders: readonly string[] | undefined, current: readonly string[]): boolean {
  if (profileHeaders === undefined) return false;
  const norm = (xs: readonly string[]): string[] =>
    xs.map((x) => x.trim().toLowerCase()).filter((x) => x !== '').sort();
  const a = norm(profileHeaders);
  const b = norm(current);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Diff dòng đơn giản tất định cho preview (LCS theo dòng, trần kích thước). */
export function lineDiffText(file: string, oldText: string, newText: string): string {
  if (oldText === newText) return '';
  const a = oldText === '' ? [] : oldText.replace(/\n$/, '').split('\n');
  const b = newText === '' ? [] : newText.replace(/\n$/, '').split('\n');
  const header = `--- ${file} (hiện tại)\n+++ ${file} (sau import)`;
  // Trần LCS: file đích lớn → tóm tắt số dòng thay vì ma trận khổng lồ.
  if (a.length * b.length > 400_000) {
    return `${header}\n@@ ${String(a.length)} dòng → ${String(b.length)} dòng (diff rút gọn) @@`;
  }
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  const cell = (i: number, j: number): number => dp[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const row = dp[i] as number[];
      row[j] = a[i] === b[j] ? cell(i + 1, j + 1) + 1 : Math.max(cell(i + 1, j), cell(i, j + 1));
    }
  }
  const lines: string[] = [header];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      lines.push(` ${a[i] as string}`);
      i += 1;
      j += 1;
    } else if (cell(i + 1, j) >= cell(i, j + 1)) {
      lines.push(`-${a[i] as string}`);
      i += 1;
    } else {
      lines.push(`+${b[j] as string}`);
      j += 1;
    }
  }
  while (i < a.length) lines.push(`-${a[i++] as string}`);
  while (j < b.length) lines.push(`+${b[j++] as string}`);
  return lines.join('\n');
}
