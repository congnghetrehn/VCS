// Lõi bố cục Run console thuần — @vcs/analysis (docs/specs/
// M6-webapp-spec.md/§8.2, P6.2.3 Q3): parse/serialize
// `run/layouts.yaml` tất định byte-identical + validate tham chiếu
// tag/equipment treo (REF-E001 cùng quy ước reference graph §7.4).
// Không I/O/đồng hồ; biên server cấp danh sách tag/equipment đã biết.

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  diag,
  runLayoutsFileSchema,
  type Diagnostic,
  type RunLayout,
  type RunLayoutsFile,
} from '@vcs/schemas';

export const RUN_LAYOUTS_FILE = 'run/layouts.yaml';

export interface ParseRunLayoutsResult {
  file: RunLayoutsFile;
  diagnostics: Diagnostic[];
}

/** Parse layouts.yaml; thiếu/rỗng → file trống v1 không lỗi. */
export function parseRunLayoutsFile(
  text: string | undefined,
  file: string = RUN_LAYOUTS_FILE,
): ParseRunLayoutsResult {
  const empty: RunLayoutsFile = { schemaVersion: 1, layouts: [] };
  if (text === undefined || text.trim() === '') return { file: empty, diagnostics: [] };
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (err) {
    return {
      file: empty,
      diagnostics: [
        diag(
          'PRJ-E002',
          'error',
          `${file} không parse được: ${err instanceof Error ? err.message : String(err)}`,
          { file },
          'Sửa cú pháp YAML của file bố cục Run console, hoặc xóa file để bắt đầu trống.',
        ),
      ],
    };
  }
  const parsed = runLayoutsFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      file: empty,
      diagnostics: parsed.error.issues.map((issue) =>
        diag(
          'PRJ-E003',
          'error',
          `${file} sai schema bố cục v1 tại ${issue.path.join('.') || '(gốc)'}: ${issue.message}`,
          { file },
          'Sửa theo schema run/layouts.yaml v1 (docs/specs/M6-webapp-spec.md/§8.2); lưu từ UI Watch/Scope sẽ ghi đúng dạng.',
        ),
      ),
    };
  }
  return { file: parsed.data, diagnostics: [] };
}

function layoutToPlain(layout: RunLayout): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: layout.id,
    name: layout.name,
    watchGroups: layout.watchGroups.map((group) => ({
      id: group.id,
      name: group.name,
      items: group.items.map((item) => {
        if (item.kind === 'tag') return { kind: 'tag', tag: item.tag };
        if (item.kind === 'equipment') return { kind: 'equipment', equipment: item.equipment };
        return {
          kind: 'expr',
          expr: item.expr,
          ...(item.label !== undefined ? { label: item.label } : {}),
        };
      }),
    })),
    scopeSignals: layout.scopeSignals.map((signal) => ({
      tag: signal.tag,
      ...(signal.axis !== undefined ? { axis: signal.axis } : {}),
      ...(signal.color !== undefined ? { color: signal.color } : {}),
    })),
  };
  if (layout.trigger !== undefined) {
    const t = layout.trigger;
    out['trigger'] = {
      mode: t.mode,
      ...(t.tag !== undefined ? { tag: t.tag } : {}),
      ...(t.expr !== undefined ? { expr: t.expr } : {}),
      edge: t.edge,
      ...(t.level !== undefined ? { level: t.level } : {}),
      preMs: t.preMs,
      postMs: t.postMs,
    };
  }
  if (layout.windowMs !== undefined) out['windowMs'] = layout.windowMs;
  return out;
}

/**
 * Serialize tất định: thứ tự bố cục/nhóm/mục/tín hiệu giữ nguyên thứ tự
 * người dùng sắp (bố cục là trình bày, không sắp lại), khóa theo thứ tự
 * schema — cùng nội dung logic luôn ra cùng byte.
 */
export function serializeRunLayoutsFile(file: RunLayoutsFile): string {
  return stringifyYaml(
    {
      schemaVersion: 1,
      ...(file.activeLayoutId !== undefined ? { activeLayoutId: file.activeLayoutId } : {}),
      layouts: file.layouts.map(layoutToPlain),
    },
    { lineWidth: 0 },
  );
}

/**
 * Tham chiếu treo trong bố cục: tag/equipment không tồn tại → REF-E001
 * (hiện ở Problems + GET layouts; không chặn lưu nháp bố cục — người
 * dùng có thể lưu trước khi khai tag, nhưng lỗi lộ rõ, không im lặng).
 * Biểu thức không kiểm ở đây (expr validator + reference graph lo).
 */
export function validateRunLayoutsRefs(
  file: RunLayoutsFile,
  known: { tags: ReadonlySet<string>; equipment: ReadonlySet<string> },
  filePath: string = RUN_LAYOUTS_FILE,
): Diagnostic[] {
  const out: Diagnostic[] = [];
  const dangling = (kind: 'tag' | 'equipment', id: string, where: string): void => {
    out.push(
      diag(
        'REF-E001',
        'error',
        `Tham chiếu treo: bố cục Run console → ${kind} '${id}' (${where}) không tồn tại`,
        { file: filePath },
        `Khai báo ${kind} '${id}' hoặc sửa/xóa mục trong ${filePath} (${where}).`,
      ),
    );
  };
  for (const layout of file.layouts) {
    for (const group of layout.watchGroups) {
      for (const item of group.items) {
        if (item.kind === 'tag' && !known.tags.has(item.tag)) {
          dangling('tag', item.tag, `layouts.${layout.id}.watchGroups.${group.id}`);
        }
        if (item.kind === 'equipment' && !known.equipment.has(item.equipment)) {
          dangling('equipment', item.equipment, `layouts.${layout.id}.watchGroups.${group.id}`);
        }
      }
    }
    for (const signal of layout.scopeSignals) {
      if (!known.tags.has(signal.tag)) {
        dangling('tag', signal.tag, `layouts.${layout.id}.scopeSignals`);
      }
    }
    const triggerTag = layout.trigger?.tag;
    if (triggerTag !== undefined && !known.tags.has(triggerTag)) {
      dangling('tag', triggerTag, `layouts.${layout.id}.trigger`);
    }
  }
  return out;
}
