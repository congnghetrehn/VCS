// RunLayoutsService — @vcs/server (M6 §8.2, P6.2.3 Q3): biên I/O cho
// `run/layouts.yaml` (định nghĩa ở file/git, không DB mới) — đọc/validate
// tham chiếu treo REF-E001, ghi temp+atomic kèm etag (lệch → 409
// PJ-E002 cùng quy ước topology), file hỏng không ghi đè im lặng.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  parseRunLayoutsFile,
  serializeRunLayoutsFile,
  validateRunLayoutsRefs,
  RUN_LAYOUTS_FILE,
} from '@vcs/analysis';
import {
  diag,
  PJ_CATALOG,
  type Diagnostic,
  type RunLayoutsFile,
  type RunLayoutsResponse,
} from '@vcs/schemas';
import { sha256Hex, writeAtomicFile } from './data-service.js';

export class RunLayoutsServiceError extends Error {
  readonly status: number;
  readonly diagnostic: Diagnostic;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first =
      diagnostics[0] ?? diag('PJ-E002', 'error', 'lỗi run layouts service');
    super(`${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostic = first;
    this.diagnostics = diagnostics;
  }
}

export interface RunLayoutsSaveResult {
  layouts: RunLayoutsFile;
  etag: string;
  diagnostics: Diagnostic[];
  oldHash: string | null;
  newHash: string;
  layoutCount: number;
}

export interface RunLayoutsKnown {
  tags: ReadonlySet<string>;
  equipment: ReadonlySet<string>;
}

export class RunLayoutsService {
  readonly dir: string;
  readonly #known: (() => RunLayoutsKnown) | undefined;

  constructor(dir: string, known?: () => RunLayoutsKnown) {
    this.dir = dir;
    this.#known = known;
  }

  get layoutsPath(): string {
    return RUN_LAYOUTS_FILE;
  }

  #abs(): string {
    return join(this.dir, ...RUN_LAYOUTS_FILE.split('/'));
  }

  #read(): string | undefined {
    try {
      return readFileSync(this.#abs(), 'utf8');
    } catch {
      return undefined;
    }
  }

  #refDiagnostics(file: RunLayoutsFile): Diagnostic[] {
    if (this.#known === undefined) return [];
    return validateRunLayoutsRefs(file, this.#known(), RUN_LAYOUTS_FILE);
  }

  /** Trạng thái hiện tại (GET): chưa có file = trống có lý do, không 500. */
  get(): RunLayoutsResponse {
    const exists = existsSync(this.#abs());
    const text = exists ? this.#read() : undefined;
    const parsed = parseRunLayoutsFile(text, RUN_LAYOUTS_FILE);
    const diagnostics = [
      ...parsed.diagnostics,
      ...(exists && parsed.diagnostics.length === 0
        ? this.#refDiagnostics(parsed.file)
        : []),
    ];
    return {
      path: RUN_LAYOUTS_FILE,
      exists,
      ...(exists
        ? {}
        : {
            reason:
              `Chưa có ${RUN_LAYOUTS_FILE} — bố cục Watch/Scope mặc định theo ` +
              'thiết bị/tag của dự án; lưu bố cục từ UI sẽ tạo file này.',
          }),
      layouts: exists ? parsed.file : { schemaVersion: 1, layouts: [] },
      diagnostics,
      etag: text === undefined ? null : sha256Hex(text),
    };
  }

  /** Diagnostic cho Problems hợp nhất (chỉ khi file tồn tại). */
  diagnostics(): Diagnostic[] {
    if (!existsSync(this.#abs())) return [];
    return this.get().diagnostics;
  }

  /**
   * Lưu bố cục: etag lệch → 409 PJ-E002 (không ghi đè bản người khác
   * vừa sửa); file hiện tại hỏng schema → 422 không ghi đè bằng chứng.
   * Tham chiếu treo không chặn lưu (lộ REF-E001 trong diagnostics trả về).
   */
  save(layouts: RunLayoutsFile, etag: string | null): RunLayoutsSaveResult {
    const exists = existsSync(this.#abs());
    const currentText = exists ? this.#read() : undefined;
    const currentEtag = currentText === undefined ? null : sha256Hex(currentText);
    if (etag !== currentEtag) {
      throw new RunLayoutsServiceError(409, [
        diag(
          'PJ-E002',
          'error',
          `${RUN_LAYOUTS_FILE} đã đổi trên đĩa (etag lệch) — nạp lại bố cục trước khi lưu`,
          { file: RUN_LAYOUTS_FILE },
          PJ_CATALOG.get('PJ-E002')?.hint,
        ),
      ]);
    }
    if (exists) {
      const current = parseRunLayoutsFile(currentText, RUN_LAYOUTS_FILE);
      if (current.diagnostics.length > 0) {
        throw new RunLayoutsServiceError(422, current.diagnostics);
      }
    }
    const text = serializeRunLayoutsFile(layouts);
    writeAtomicFile(this.#abs(), Buffer.from(text, 'utf8'));
    const newHash = sha256Hex(text);
    return {
      layouts,
      etag: newHash,
      diagnostics: this.#refDiagnostics(layouts),
      oldHash: currentEtag,
      newHash,
      layoutCount: layouts.layouts.length,
    };
  }
}
