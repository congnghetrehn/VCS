// Kế hoạch sinh: dedupe chữ ký + phân loại drift — @vcs/testing
// (M6 §9.2, P6.3.3, Q1=A): stale/hand-edit/orphan/superseded chỉ
// ghi đè/xóa khi tick đúng danh sách; mặc định không xóa. Trùng id
// khác chữ ký chặn VF-E011; trùng chữ ký skipExact mặc định.

import {
  VF_CATALOG,
  diag,
  type Diagnostic,
  type GenerateFileStatus,
  type GenerateTestPlan,
  type GeneratedManifest,
  type GeneratedManifestEntry,
} from '@vcs/schemas';

import type { GeneratedTest } from '../ce/generate.js';
import {
  reserializeCandidate,
  type CandidateFile,
  type GenerateContext,
} from './generate-core.js';
import {
  generatedToBody,
  sha256Hex,
  testSignature,
  type TestBody,
} from './signature.js';

/** File sẵn có trên đĩa (biên I/O đọc). */
export interface ExistingFile {
  path: string;
  text: string;
  tests: TestBody[];
}

/** Một file trong kế hoạch (nội bộ server/CLI, giàu hơn API plan). */
export interface PlannedFile {
  path: string;
  status: GenerateFileStatus;
  candidate?: CandidateFile;
  existingText?: string;
  manifestEntry?: GeneratedManifestEntry;
  reason?: string;
  /** Ghi file ứng viên khi apply (new/missing/unchanged-adopt/tick). */
  write: boolean;
  /** Cần tick overwrite mới được ghi (stale/hand-edit/conflict). */
  needsOverwriteTick: boolean;
  /** Cần tick delete mới được xóa (orphan/superseded). */
  needsDeleteTick: boolean;
  /** Test ứng viên bị dedupe skipExact loại — ghi vào manifest. */
  excludedTests?: { id: string; signature: string }[];
}

export interface GenerationPlan {
  files: PlannedFile[];
  tests: GenerateTestPlan[];
  diagnostics: Diagnostic[];
  /** Test còn tồn tại sau apply giả định (coverage dự kiến delta). */
  finalTests: TestBody[];
}

function vfDiag(
  code: string,
  message: string,
  file?: string,
): Diagnostic {
  const info = VF_CATALOG.get(code);
  return diag(
    code,
    info?.severity ?? 'error',
    message,
    file !== undefined ? { file } : undefined,
    info?.hint,
  );
}

function isLegacyMotorPath(path: string): boolean {
  return /^tests\/generated\/motor\/[^/]+\.test\.yaml$/.test(path);
}

/**
 * Dựng kế hoạch từ ứng viên + đĩa + manifest.
 * - `existingGenerated`: mọi file tests/generated/**.test.yaml trên đĩa.
 * - `otherTests`: test ngoài generated (manual/recorded) cho dedupe.
 * - destination manual: ứng viên ghi tests/manual/**, không manifest,
 *   không orphan/superseded.
 */
export function planGeneration(input: {
  ctx: GenerateContext;
  candidates: CandidateFile[];
  existingGenerated: ExistingFile[];
  otherTests: TestBody[];
  manifest?: GeneratedManifest;
  dedupe: 'skipExact' | 'keep';
  destination: 'generated' | 'manual';
  /** File dự kiến tick xóa: test của chúng không chặn dedupe ứng viên. */
  excludePoolPaths?: readonly string[];
}): GenerationPlan {
  const diagnostics: Diagnostic[] = [];
  const manifestByPath = new Map(
    (input.manifest?.entries ?? []).map((e) => [e.path, e]),
  );
  const existingByPath = new Map(input.existingGenerated.map((f) => [f.path, f]));

  // Đích manual: đổi đường ứng viên, recipe không vào manifest.
  const candidates =
    input.destination === 'manual'
      ? input.candidates.map((c) => ({
          ...c,
          path: c.path.replace('tests/generated/', 'tests/manual/'),
        }))
      : input.candidates;
  const candidatePaths = new Set(candidates.map((c) => c.path));

  // Superseded: legacy motor mà mọi test đã có bản scenario ứng viên
  // trùng chữ ký (cùng thiết bị). Loại khỏi pool dedupe/id.
  const supersededPaths = new Set<string>();
  if (input.destination === 'generated') {
    for (const existing of input.existingGenerated) {
      if (!isLegacyMotorPath(existing.path) || candidatePaths.has(existing.path)) {
        continue;
      }
      const eqId = existing.path.split('/').pop()?.replace('.test.yaml', '') ?? '';
      const scenario = candidates.find(
        (c) => c.path === `tests/generated/scenario/${eqId}.test.yaml`,
      );
      if (scenario === undefined || existing.tests.length === 0) continue;
      const candidateSigs = new Set(scenario.tests.map((t) => testSignature(t)));
      if (existing.tests.every((t) => candidateSigs.has(testSignature(t)))) {
        supersededPaths.add(existing.path);
      }
    }
  }

  // Pool dedupe: test còn tồn tại ngoài file ứng viên/superseded.
  const pool: { body: TestBody; signature: string }[] = [];
  const excludePool = new Set(input.excludePoolPaths ?? []);
  for (const existing of input.existingGenerated) {
    if (
      candidatePaths.has(existing.path) ||
      supersededPaths.has(existing.path) ||
      excludePool.has(existing.path)
    ) {
      continue;
    }
    for (const t of existing.tests) pool.push({ body: t, signature: testSignature(t) });
  }
  for (const t of input.otherTests) {
    if (t.path !== undefined && candidatePaths.has(t.path)) continue;
    pool.push({ body: t, signature: testSignature(t) });
  }
  const poolBySignature = new Map<string, TestBody>();
  const poolById = new Map<string, { body: TestBody; signature: string }>();
  for (const p of pool) {
    if (!poolBySignature.has(p.signature)) poolBySignature.set(p.signature, p.body);
    if (!poolById.has(p.body.id)) poolById.set(p.body.id, p);
  }

  const testPlans: GenerateTestPlan[] = [];
  const seenCandidateById = new Map<string, { signature: string; path: string }>();
  const seenCandidateBySignature = new Map<string, { label: string; path: string }>();
  const planned: PlannedFile[] = [];
  const finalCandidateTests: TestBody[] = [];

  // Ưu tiên giữ test mang truy vết mạnh khi trùng chữ ký xuyên nguồn:
  // C&E (ceCell/requirement) > sequence (GS) > template > legacy-motor.
  const priority = (c: CandidateFile): number =>
    c.recipe.kind === 'ce' ? 0 : c.recipe.kind === 'sequence' ? 1 : c.recipe.kind === 'template' ? 2 : 3;
  const ordered = [...candidates].sort((a, b) => priority(a) - priority(b));
  for (const candidate of ordered) {
    const kept: GeneratedTest[] = [];
    const excludedTests: { id: string; signature: string }[] = [];
    for (const test of candidate.tests) {
      const signature = testSignature(test);
      const planBase = {
        id: test.id,
        title: test.title,
        path: candidate.path,
        ...(test.generated.source === 'scenario' && test.generated.equipment !== undefined
          ? { equipmentId: test.generated.equipment }
          : test.generated.source === 'motor'
            ? { equipmentId: test.generated.equipment }
            : {}),
        requirement: [...test.requirement],
        signature,
      };
      const sameIdPool = poolById.get(test.id);
      const sameIdCandidate = seenCandidateById.get(test.id);
      const conflictWith =
        sameIdPool !== undefined && sameIdPool.signature !== signature
          ? sameIdPool.body.path ?? '(test sẵn có)'
          : sameIdCandidate !== undefined && sameIdCandidate.signature !== signature
            ? sameIdCandidate.path
            : undefined;
      if (conflictWith !== undefined) {
        diagnostics.push(
          vfDiag(
            'VF-E011',
            `trùng id test '${test.id}' khác nội dung: ứng viên ${candidate.path} xung đột với ${conflictWith} — chặn apply, đổi id hoặc xóa test cũ tường minh`,
            candidate.path,
          ),
        );
        continue;
      }
      const dupPool = poolBySignature.get(signature);
      const dupCandidate = seenCandidateBySignature.get(signature);
      // Trùng trong cùng file ứng viên là tập generator chủ ý (khác
      // requirement/ceCell) — dedupe chỉ xuyên file/nguồn, không phá
      // byte file adoptable/recipe tái sinh.
      const duplicateOf =
        dupPool !== undefined
          ? `${dupPool.id} (${dupPool.path ?? 'test sẵn có'})`
          : dupCandidate !== undefined && dupCandidate.path !== candidate.path
            ? dupCandidate.label
            : undefined;
      if (duplicateOf !== undefined && input.dedupe === 'skipExact') {
        testPlans.push({ ...planBase, status: 'duplicate-skipped', duplicateOf });
        excludedTests.push({ id: test.id, signature });
        continue;
      }
      seenCandidateById.set(test.id, { signature, path: candidate.path });
      if (!seenCandidateBySignature.has(signature)) {
        seenCandidateBySignature.set(signature, { label: `${test.id} (${candidate.path})`, path: candidate.path });
      }
      kept.push(test);
      finalCandidateTests.push(generatedToBody(test, candidate.path));
      const existing = existingByPath.get(candidate.path);
      const unchanged =
        existing !== undefined &&
        existing.tests.some(
          (t) => t.id === test.id && testSignature(t) === signature,
        );
      testPlans.push({ ...planBase, status: unchanged ? 'unchanged' : 'new' });
    }

    const finalCandidate =
      kept.length === candidate.tests.length
        ? candidate
        : reserializeCandidate(input.ctx, candidate, kept);
    const existing = existingByPath.get(candidate.path);
    const manifestEntry = manifestByPath.get(candidate.path);
    if (kept.length === 0) {
      planned.push({
        path: candidate.path,
        status: existing !== undefined ? 'unchanged' : 'new',
        candidate: finalCandidate,
        ...(excludedTests.length > 0 ? { excludedTests } : {}),
        ...(existing !== undefined ? { existingText: existing.text } : {}),
        ...(manifestEntry !== undefined ? { manifestEntry } : {}),
        reason: 'mọi test ứng viên trùng chữ ký sẵn có (skipExact) — không ghi file',
        write: false,
        needsOverwriteTick: false,
        needsDeleteTick: false,
      });
      continue;
    }
    if (existing === undefined) {
      planned.push({
        path: candidate.path,
        status: manifestEntry !== undefined ? 'missing' : 'new',
        candidate: finalCandidate,
        ...(excludedTests.length > 0 ? { excludedTests } : {}),
        ...(manifestEntry !== undefined ? { manifestEntry } : {}),
        ...(manifestEntry !== undefined
          ? { reason: 'manifest có recipe nhưng file trên đĩa đã mất — sinh lại' }
          : {}),
        write: true,
        needsOverwriteTick: false,
        needsDeleteTick: false,
      });
      continue;
    }
    if (existing.text === finalCandidate.yaml) {
      planned.push({
        path: candidate.path,
        status: manifestEntry !== undefined ? 'unchanged' : 'adoptable',
        candidate: finalCandidate,
        ...(excludedTests.length > 0 ? { excludedTests } : {}),
        existingText: existing.text,
        ...(manifestEntry !== undefined ? { manifestEntry } : {}),
        ...(manifestEntry === undefined
          ? { reason: 'file legacy khớp tái sinh — nhận nuôi vào manifest, không ghi lại' }
          : {}),
        write: false,
        needsOverwriteTick: false,
        needsDeleteTick: false,
      });
      continue;
    }
    const diskHash = sha256Hex(existing.text);
    const status: GenerateFileStatus =
      manifestEntry === undefined
        ? 'conflict'
        : diskHash !== manifestEntry.fileHash
          ? 'hand-edit'
          : 'stale';
    planned.push({
      path: candidate.path,
      status,
      candidate: finalCandidate,
      ...(excludedTests.length > 0 ? { excludedTests } : {}),
      existingText: existing.text,
      ...(manifestEntry !== undefined ? { manifestEntry } : {}),
      reason:
        status === 'hand-edit'
          ? 'file generated đã sửa tay (lệch hash manifest) — tick ghi đè mới thay'
          : status === 'stale'
            ? 'nguồn đã đổi, file sinh cũ (stale) — tick ghi đè để cập nhật'
            : 'file đích đã có nhưng chưa thuộc manifest — tick ghi đè mới thay',
      write: true,
      needsOverwriteTick: true,
      needsDeleteTick: false,
    });
  }

  // Orphan/superseded: file generated trên đĩa không phải ứng viên.
  if (input.destination === 'generated') {
    for (const existing of input.existingGenerated) {
      if (candidatePaths.has(existing.path)) continue;
      const manifestEntry = manifestByPath.get(existing.path);
      if (supersededPaths.has(existing.path)) {
        planned.push({
          path: existing.path,
          status: 'superseded',
          existingText: existing.text,
          ...(manifestEntry !== undefined ? { manifestEntry } : {}),
          reason:
            'legacy motor đã có bản scenario tương đương — tick xóa để tránh trùng id xuyên file, mặc định giữ',
          write: false,
          needsOverwriteTick: false,
          needsDeleteTick: true,
        });
      } else if (manifestEntry === undefined) {
        planned.push({
          path: existing.path,
          status: 'orphan',
          existingText: existing.text,
          reason: 'file generated không thuộc manifest — tick xóa hoặc nhận nuôi bằng recipe tương ứng',
          write: false,
          needsOverwriteTick: false,
          needsDeleteTick: true,
        });
      }
      // Manifest entry không được chọn lần này: giữ nguyên, không liệt kê.
    }
  }

  planned.sort((a, b) => (a.path < b.path ? -1 : 1));
  testPlans.sort((a, b) =>
    a.path === b.path ? (a.id < b.id ? -1 : 1) : a.path < b.path ? -1 : 1,
  );

  const finalTests: TestBody[] = [
    ...pool.map((p) => p.body),
    ...finalCandidateTests,
  ];
  return { files: planned, tests: testPlans, diagnostics, finalTests };
}

/**
 * Phân loại drift cho --check/Problems: tái sinh từng recipe manifest
 * so đĩa + file generated lạ. `regenerated` do caller cấp theo path
 * (undefined = không tái sinh được).
 */
export function classifyManifestDrift(input: {
  manifest?: GeneratedManifest;
  existingGenerated: ExistingFile[];
  regenerated: Map<string, CandidateFile | undefined>;
}): { path: string; status: GenerateFileStatus; reason?: string }[] {
  const out: { path: string; status: GenerateFileStatus; reason?: string }[] = [];
  const existingByPath = new Map(input.existingGenerated.map((f) => [f.path, f]));
  const manifestPaths = new Set<string>();
  for (const entry of input.manifest?.entries ?? []) {
    manifestPaths.add(entry.path);
    const existing = existingByPath.get(entry.path);
    if (existing === undefined) {
      out.push({ path: entry.path, status: 'missing', reason: 'manifest có recipe, file đã mất' });
      continue;
    }
    if (sha256Hex(existing.text) !== entry.fileHash) {
      out.push({
        path: entry.path,
        status: 'hand-edit',
        reason: 'file generated lệch hash manifest (sửa tay hoặc ghi dở)',
      });
      continue;
    }
    const regen = input.regenerated.get(entry.path);
    if (regen === undefined) {
      out.push({
        path: entry.path,
        status: 'stale',
        reason: 'không tái sinh được từ recipe (nguồn đã mất/đổi)',
      });
    } else if (regen.yaml !== existing.text) {
      out.push({
        path: entry.path,
        status: 'stale',
        reason: 'nguồn đã đổi so với file sinh hiện tại',
      });
    } else {
      out.push({ path: entry.path, status: 'unchanged' });
    }
  }
  for (const existing of input.existingGenerated) {
    if (!manifestPaths.has(existing.path)) {
      out.push({
        path: existing.path,
        status: 'orphan',
        reason:
          input.manifest === undefined
            ? 'chưa có manifest — file legacy có thể nhận nuôi qua trình sinh'
            : 'file generated không thuộc manifest',
      });
    }
  }
  out.sort((a, b) => (a.path < b.path ? -1 : 1));
  return out;
}
