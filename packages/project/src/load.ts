// Nạp dự án — @vcs/project (M0 §5).
// `loadProject` không ném lỗi cho dữ liệu sai: trả diagnostics; có error
// thì `valid = false` và các hàm sau phải từ chối chạy (M0 §5, §6.7 mục 1).

import {
  PRJ_CATALOG,
  PROJECT_SHAPE,
  TAGS_SHAPE,
  createTagCatalog,
  diag,
  equipmentFileSchema,
  hasErrors,
  migrateProject,
  parseYamlWithSchema,
  projectSchema,
  sortDiagnostics,
  tagsFileSchema,
  type Diagnostic,
  type EquipmentInstance,
  type Migration,
  type ProjectConfig,
  type TagCatalog,
  type TagDef,
} from '@vcs/schemas';
import type { ProjectFS } from './fs.js';
import { hashText } from './hash.js';

export interface ProjectModel {
  root: string;
  config: ProjectConfig;
  tags: TagDef[];
  catalog: TagCatalog;
  /** Thiết bị plant (M2 §4.2, P2.4) — undefined khi không có file plant. */
  plant?: EquipmentInstance[] | undefined;
  files: { path: string; sha256: string }[];
  /** sha256 của danh sách (path, sha256) đã sắp xếp. */
  hash: string;
  diagnostics: Diagnostic[];
  /** false khi có diagnostic severity error. */
  valid: boolean;
}

/** Cấu hình suy biến dùng khi thiếu `vcs.project.yaml` (model không hợp lệ). */
export const EMPTY_PROJECT_CONFIG: ProjectConfig = {
  schemaVersion: 0,
  name: '',
  language: 'vi',
  seed: 1,
  simulation: { stepMs: 10, plcScanMs: 10, timeScale: 1, retentiveMBytes: 0 },
  files: {
    tags: 'tags/tags.yaml',
    comms: 'comms/comms.yaml',
    hmi: 'hmi/',
    plant: 'plant/equipment.yaml',
  },
  controllers: [],
};

export interface LoadProjectOptions {
  /** Bảng migration tiêm cho test (seam T-OQ-009); mặc định bảng thật. */
  migrations?: readonly Migration[];
}

export async function loadProject(
  fs: ProjectFS,
  opts?: LoadProjectOptions,
): Promise<ProjectModel> {
  const diagnostics: Diagnostic[] = [];
  const files: { path: string; sha256: string }[] = [];
  let config: ProjectConfig = EMPTY_PROJECT_CONFIG;
  let tags: TagDef[] = [];
  let plant: EquipmentInstance[] | undefined;

  const projectPath = 'vcs.project.yaml';
  if (!(await fs.exists(projectPath))) {
    diagnostics.push(
      diag(
        'PRJ-E001',
        'error',
        'thiếu file bắt buộc vcs.project.yaml',
        { file: projectPath, line: 1, col: 1 },
        PRJ_CATALOG.get('PRJ-E001')?.hint,
      ),
    );
  } else {
    const text = await fs.readText(projectPath);
    files.push({ path: projectPath, sha256: hashText(text) });
    // OQ-011 (T-OQ-009): migrate tài liệu THÔ trước validate và dùng kết
    // quả — schemaVersion cũ được nâng lên 1 rồi mới kiểm schema; vẫn ≠ 1
    // sau migrate → PRJ-E006 ở dưới.
    const parsed = parseYamlWithSchema(projectPath, text, projectSchema, {
      shape: PROJECT_SHAPE,
      transform: (plain) => migrateProject(plain, opts?.migrations).doc,
    });
    diagnostics.push(...parsed.diagnostics);
    if (parsed.value !== undefined) {
      config = parsed.value;
      if (config.schemaVersion !== 1) {
        diagnostics.push(
          diag(
            'PRJ-E006',
            'error',
            `schemaVersion ${String(config.schemaVersion)} không hỗ trợ (hỗ trợ: 1)`,
            { file: projectPath, line: 1, col: 1 },
            PRJ_CATALOG.get('PRJ-E006')?.hint,
          ),
        );
      }

      const tagsPath = config.files.tags;
      if (!(await fs.exists(tagsPath))) {
        diagnostics.push(
          diag(
            'PRJ-W002',
            'warning',
            `không có ${tagsPath} (coi như dự án không có tag)`,
            { file: tagsPath, line: 1, col: 1 },
            PRJ_CATALOG.get('PRJ-W002')?.hint,
          ),
        );
      } else {
        const tagsText = await fs.readText(tagsPath);
        files.push({ path: tagsPath, sha256: hashText(tagsText) });
        const parsedTags = parseYamlWithSchema(tagsPath, tagsText, tagsFileSchema, {
          shape: TAGS_SHAPE,
        });
        diagnostics.push(...parsedTags.diagnostics);
        if (parsedTags.value !== undefined) {
          tags = parsedTags.value.tags;
          // Kiểm tra chéo: controller của tag phải tồn tại (PRJ-E005).
          const known = new Set(config.controllers.map((c) => c.id));
          tags.forEach((tagDef, i) => {
            if (!known.has(tagDef.controller)) {
              diagnostics.push(
                diag(
                  'PRJ-E005',
                  'error',
                  `tag '${tagDef.name}': controller '${tagDef.controller}' không tồn tại`,
                  parsedTags.locate(['tags', i, 'controller']),
                  PRJ_CATALOG.get('PRJ-E005')?.hint,
                ),
              );
            }
          });
        }
      }

      // Plant (M2 §4.2, P2.4 — OQ-312): file thiếu → im lặng, plant
      // undefined (plant là opt-in theo project); file có → parse schema,
      // lỗi schema → diagnostic error như tags; file được tính vào hash.
      const plantPath = config.files.plant;
      if (await fs.exists(plantPath)) {
        const plantText = await fs.readText(plantPath);
        files.push({ path: plantPath, sha256: hashText(plantText) });
        const parsedPlant = parseYamlWithSchema(plantPath, plantText, equipmentFileSchema);
        diagnostics.push(...parsedPlant.diagnostics);
        if (parsedPlant.value !== undefined) {
          plant = parsedPlant.value;
        }
      }
    }
  }

  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const hash = hashText(files.map((f) => `${f.path}:${f.sha256}`).join('\n'));
  const sorted = sortDiagnostics(diagnostics);
  return {
    root: fs.root,
    config,
    tags,
    catalog: createTagCatalog(tags),
    plant,
    files,
    hash,
    diagnostics: sorted,
    valid: !hasErrors(sorted),
  };
}
