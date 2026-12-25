// Rename preview thuần — @vcs/analysis (M6 §7.4, P6.1.1).
// Chỉ tính edit span + diff + nội dung file mới dự kiến; ghi giao dịch,
// audit và undo ở biên I/O (server/CLI). Không sửa file sinh tự động,
// không sửa vị trí không chắc chắn — chặn/cảnh báo tường minh.

import { diag, TAG_NAME_RE, type Diagnostic } from '@vcs/schemas';
import {
  buildReferenceGraph,
  type EntityKind,
  type ProjectFile,
  type RefEdge,
  type Span,
} from './graph.js';

export type RenameKind = 'tag' | 'equipment' | 'hmiScreen' | 'test';

export interface RenameEdit {
  file: string;
  start: number;
  end: number;
  line: number;
  col: number;
  oldText: string;
  newText: string;
  via: string;
}

export interface RenameFileChange {
  file: string;
  edits: RenameEdit[];
  /** Diff hiển thị theo dòng (@@ file:line @@, - cũ, + mới). */
  diff: string;
  /** Nội dung file sau rename (biên I/O ghi giao dịch). */
  newText: string;
}

export interface RenameFileRename {
  from: string;
  to: string;
}

export interface RenamePreview {
  kind: RenameKind;
  oldId: string;
  newId: string;
  /** true → không được apply (diagnostics chứa error). */
  blocked: boolean;
  diagnostics: Diagnostic[];
  files: RenameFileChange[];
  fileRenames: RenameFileRename[];
  /** Số tham chiếu sẽ sửa (không tính định nghĩa). */
  referenceCount: number;
}

export interface RenameOptions {
  /** Xác nhận tường minh rename tag thuộc nguồn I/O list (REF-E002). */
  confirmIoSource?: boolean;
}

// Quy ước id hiện hữu: tag theo TAG_NAME_RE (@vcs/schemas); screen theo
// SCREEN_ID_RE (@vcs/hmi schemas); test theo TEST_ID_RE (@vcs/testing dsl);
// equipment schema chỉ min(1) nhưng expr $EQ.role cần ident → siết an toàn.
const ID_RULES: Record<RenameKind, { re: RegExp; label: string }> = {
  tag: { re: TAG_NAME_RE, label: 'tên tag (TAG_NAME_RE)' },
  equipment: { re: /^[A-Za-z_][A-Za-z0-9_-]*$/, label: 'id equipment (ident cho $EQ.role)' },
  hmiScreen: { re: /^[a-z0-9][a-z0-9_-]{0,63}$/, label: 'id màn hình HMI (SCREEN_ID_RE)' },
  test: { re: /^[A-Za-z0-9_.-]+$/, label: 'id test (TEST_ID_RE)' },
};

function lineDiff(file: string, oldText: string, edits: readonly RenameEdit[]): string {
  const lines = oldText.split('\n');
  const out: string[] = [];
  const byLine = new Map<number, RenameEdit[]>();
  for (const e of edits) {
    const list = byLine.get(e.line) ?? [];
    list.push(e);
    byLine.set(e.line, list);
  }
  for (const lineNo of [...byLine.keys()].sort((a, c) => a - c)) {
    const oldLine = lines[lineNo - 1] ?? '';
    let newLine = oldLine;
    const lineEdits = [...(byLine.get(lineNo) ?? [])].sort((a, c) => c.col - a.col);
    for (const e of lineEdits) {
      const at = e.col - 1;
      if (newLine.slice(at, at + e.oldText.length) === e.oldText) {
        newLine = newLine.slice(0, at) + e.newText + newLine.slice(at + e.oldText.length);
      }
    }
    out.push(`@@ ${file}:${String(lineNo)} @@`, `- ${oldLine}`, `+ ${newLine}`);
  }
  return out.join('\n');
}

function applyEdits(text: string, edits: readonly RenameEdit[]): string {
  let out = text;
  for (const e of [...edits].sort((a, c) => c.start - a.start)) {
    out = out.slice(0, e.start) + e.newText + out.slice(e.end);
  }
  return out;
}

/** Preview rename tag/equipment/screen/test id trên snapshot file. */
export function previewRename(
  files: readonly ProjectFile[],
  kind: RenameKind,
  oldId: string,
  newId: string,
  opts: RenameOptions = {},
): RenamePreview {
  const diagnostics: Diagnostic[] = [];
  const graph = buildReferenceGraph(files);
  const entity = graph.entities.find((e) => e.kind === kind && e.id === oldId);
  const base: RenamePreview = {
    kind,
    oldId,
    newId,
    blocked: false,
    diagnostics,
    files: [],
    fileRenames: [],
    referenceCount: 0,
  };
  if (entity === undefined) {
    diagnostics.push(
      diag('REF-E004', 'error', `Không tìm thấy ${kind} '${oldId}' để rename`, undefined,
        'Kiểm tra lại kind/id trong reference graph (GET /api/v1/data/refs).'),
    );
    return { ...base, blocked: true };
  }
  // Định nghĩa trùng của chính entity: graph chỉ giữ bản đầu nên rename
  // sẽ bỏ sót bản trùng còn lại (tên cũ vẫn tồn tại) → chặn tường minh.
  for (const dup of graph.duplicates.filter((d) => d.kind === kind && d.id === oldId)) {
    diagnostics.push(
      diag('REF-E003', 'error',
        `${kind} '${oldId}' có định nghĩa trùng ở ${dup.file}:${String(dup.line)} (bản đầu ở ${dup.firstFile}:${String(dup.firstLine)}) — rename bị chặn vì sẽ bỏ sót bản trùng`,
        { file: dup.file, line: dup.line, col: dup.col },
        'Xóa hoặc đổi tên định nghĩa trùng trước, rồi rename lại.'),
    );
  }
  // File không parse được / định nghĩa trùng entity khác: graph bỏ qua
  // nên rename có thể bỏ sót tham chiếu trong đó — lộ ra, không im lặng.
  for (const d of graph.diagnostics) {
    if (d.code === 'REF-W003') diagnostics.push(d);
  }
  const rule = ID_RULES[kind];
  if (!rule.re.test(newId)) {
    diagnostics.push(
      diag('REF-E003', 'error', `Tên mới '${newId}' không hợp lệ cho ${rule.label}`,
        { file: entity.file, line: entity.line, col: entity.col },
        `Đặt tên theo ${rule.label}.`),
    );
  }
  if (newId === oldId) {
    diagnostics.push(
      diag('REF-E003', 'error', `Tên mới trùng tên cũ '${oldId}' — không có gì để rename`,
        { file: entity.file, line: entity.line, col: entity.col },
        'Nhập tên mới khác tên hiện tại.'),
    );
  }
  const conflict = graph.entities.find(
    (e) =>
      e.kind === kind &&
      e.id !== oldId &&
      (kind === 'tag' ? e.id.toLowerCase() === newId.toLowerCase() : e.id === newId),
  );
  if (conflict !== undefined) {
    diagnostics.push(
      diag('REF-E003', 'error',
        `Tên mới '${newId}' đã tồn tại (${kind} ở ${conflict.file}:${String(conflict.line)})`,
        { file: conflict.file, line: conflict.line, col: conflict.col },
        'Chọn tên chưa dùng, hoặc rename/xóa entity trùng trước.'),
    );
  }
  // Tag thuộc nguồn I/O list: provenance import + địa chỉ → chặn trừ khi
  // xác nhận tường minh; có địa chỉ nhưng manual → cảnh báo lệch nguồn.
  if (kind === 'tag') {
    const address = entity.meta['address'];
    const provenance = entity.meta['provenance'];
    if (typeof address === 'string' && provenance === 'import') {
      if (opts.confirmIoSource === true) {
        diagnostics.push(
          diag('REF-W004', 'warning',
            `Tag '${oldId}' thuộc nguồn I/O list (provenance import, địa chỉ ${address}) — rename theo xác nhận tường minh, lần import sau có thể lệch nguồn`,
            { file: entity.file, line: entity.line, col: entity.col },
            'Cập nhật I/O list nguồn, hoặc ghi nhận lệch trong hồ sơ FAT.'),
        );
      } else {
        diagnostics.push(
          diag('REF-E002', 'error',
            `Tag '${oldId}' thuộc nguồn I/O list (provenance import, địa chỉ ${address}) — rename bị chặn để tránh lệch nguồn`,
            { file: entity.file, line: entity.line, col: entity.col },
            'Đổi tên trong I/O list rồi import lại, hoặc xác nhận tường minh confirmIoSource để rename tại chỗ.'),
        );
      }
    } else if (typeof address === 'string') {
      diagnostics.push(
        diag('REF-W004', 'warning',
          `Tag '${oldId}' có địa chỉ ${address} — kiểm tra I/O list/SCADA ngoài dự án có đang dùng tên cũ không`,
          { file: entity.file, line: entity.line, col: entity.col },
          'Cập nhật tài liệu/nguồn ngoài nếu tên tag là hợp đồng giao tiếp.'),
      );
    }
  }

  const textByPath = new Map(files.map((f) => [f.path, f.text]));
  const editsByFile = new Map<string, RenameEdit[]>();
  const pushEdit = (file: string, span: Span, via: string, line: number, col: number): boolean => {
    const text = textByPath.get(file) ?? '';
    const oldText = text.slice(span.start, span.end);
    if (oldText !== oldId) {
      diagnostics.push(
        diag('REF-W002', 'warning',
          `Vị trí tham chiếu ${kind} '${oldId}' ở ${file}:${String(line)} không khớp nguyên văn ('${oldText}') — không sửa tự động`,
          { file, line, col },
          'Sửa tay vị trí này sau rename, hoặc viết lại scalar dạng plain/quoted một dòng.'),
      );
      return false;
    }
    const list = editsByFile.get(file) ?? [];
    if (list.some((e) => e.start === span.start && e.end === span.end)) return false;
    list.push({ file, start: span.start, end: span.end, line, col, oldText, newText: newId, via });
    editsByFile.set(file, list);
    return true;
  };

  pushEdit(entity.file, entity.span, 'definition', entity.line, entity.col);
  const refs: RefEdge[] = graph.edges.filter(
    (e) => e.to.kind === kind && e.to.id === oldId && e.certainty === 'certain',
  );
  let referenceCount = 0;
  for (const edge of refs) {
    if (!edge.renameable) {
      diagnostics.push(
        diag('REF-W002', 'warning',
          `Tham chiếu ${kind} '${oldId}' ở ${edge.file}:${String(edge.line)} (${edge.via}) ở vị trí không sửa tự động được — rename sẽ bỏ sót chỗ này`,
          { file: edge.file, line: edge.line, col: edge.col },
          'Viết lại scalar dạng plain/quoted một dòng rồi rename lại, hoặc sửa tay sau rename.'),
      );
      continue;
    }
    if (pushEdit(edge.file, edge.span, edge.via, edge.line, edge.col)) referenceCount += 1;
  }

  // File sinh tự động: không sửa tay (AGENTS §4/§11) → chặn toàn bộ.
  for (const file of editsByFile.keys()) {
    if (file.includes('/generated/') || file.startsWith('tests/generated/')) {
      diagnostics.push(
        diag('REF-E006', 'error',
          `Rename ${kind} '${oldId}' chạm file sinh tự động ${file} — không sửa file generated`,
          { file },
          'Rename ở nguồn (bindings/C&E/template/sequence) rồi sinh lại bằng wizard Sinh test hoặc vcs verify generate, hoặc chọn entity không nằm trong generated.'),
      );
    }
  }

  const fileRenames: RenameFileRename[] = [];
  if (kind === 'hmiScreen') {
    const baseName = entity.file.split('/').pop() ?? '';
    if (baseName === `${oldId}.json`) {
      const to = `${entity.file.slice(0, entity.file.length - baseName.length)}${newId}.json`;
      if (textByPath.has(to)) {
        diagnostics.push(
          diag('REF-E003', 'error', `File màn hình đích ${to} đã tồn tại`, { file: to },
            'Chọn id màn hình khác hoặc xóa file đích trước.'),
        );
      } else {
        fileRenames.push({ from: entity.file, to });
      }
    }
  }

  const changes: RenameFileChange[] = [...editsByFile.entries()]
    .sort(([a], [c]) => (a < c ? -1 : 1))
    .map(([file, edits]) => {
      const sorted = [...edits].sort((a, c) => a.start - c.start);
      const oldText = textByPath.get(file) ?? '';
      return {
        file,
        edits: sorted,
        diff: lineDiff(file, oldText, sorted),
        newText: applyEdits(oldText, sorted),
      };
    });

  return {
    ...base,
    blocked: diagnostics.some((d) => d.severity === 'error'),
    files: changes,
    fileRenames,
    referenceCount,
  };
}

export type { EntityKind };
