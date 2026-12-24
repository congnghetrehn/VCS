// Golden Problems project mẫu — HOTFIX 2026-12-24 (triage 33/57/0 trên
// bản sạch e720471 → sau sửa 30/5/0, toàn warning kỳ vọng; crusher
// không về 9 vì gán equipment cho tag lệnh bị revert — xem allowlist).
// Mở
// ProjectSession thật trên bản sao tạm từng example (noComms), khóa:
// error = 0 cả 3 mẫu; warning khớp ĐÚNG allowlist viết tay dưới đây
// (code + khóa nhận diện trong message, kèm lý do từng mục). Cấm
// snapshot mù: diagnostic mới/lạ xuất hiện là test đỏ, muốn thêm vào
// allowlist phải ghi lý do tại đây. Không sửa examples gốc.
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { Diagnostic } from '@vcs/schemas';
import { AuthLite } from './auth.js';
import { resolveServerConfig } from './config.js';
import { ProjectSession } from './project-session.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

interface AllowEntry {
  code: string;
  /** Khóa nhận diện phải xuất hiện trong message diagnostic. */
  key: string;
  /** Lý do cảnh báo này là kỳ vọng ở project mẫu (không phải báo sai). */
  reason: string;
}

// crusher-sequence: 30 warning kỳ vọng, 0 error.
// - DR-008 ×7: trip chốt trong C&E nhưng ma trận không có effect/cell
//   reset — fixture demo design-review chủ đích (e2e
//   data-design-review kỳ vọng đúng 7 finding để demo accept/revoke);
//   đường xử lý project thật là acceptance kèm lý do, không suppress
//   trong mẫu.
// - CON-W006 ×21 tag lệnh START_/STOP_/RESET_<EQ>: input lệnh ảo
//   (virtual input) cố ý không gán equipment. ĐÃ THỬ gán equipment
//   2026-12-24 và REVERT theo plan §2.2: hash chạy mẫu + bindings.
//   expected không đổi, nhưng sinh motor test mất 14 test
//   (M.start_inhibit_STOP_<EQ> + control ×7, 87→73) vì B49 coi tag có
//   equipment = tag tự thân do plant phát, không `set` được từ test →
//   UNBOUND. Trường equipment đang mang nghĩa sở hữu tín hiệu, không
//   phải liên kết lệnh; cơ chế khai đúng cần OQ-684, không sửa kỳ vọng
//   golden/demo cho xanh.
// - CON-W006 ESTOP_OK: tag an toàn toàn hệ, không thuộc một thiết bị
//   (cơ chế khai "tag hệ thống cố ý không gán" chưa có — OQ-684).
// - CON-W006 BIN01: equipment signals {} chủ đích B62 (level switch là
//   LSH01/LSHH01 riêng, ghi ở đầu plant/equipment.yaml).
const CRUSHER_EQUIPMENT = ['AF01', 'BC01', 'BC02', 'BC03', 'CR01', 'FN01', 'OP01'];
const CRUSHER_ALLOWLIST: AllowEntry[] = [
  ...CRUSHER_EQUIPMENT.map((eq) => ({
    code: 'DR-008',
    key: eq,
    reason: `demo design-review: ${eq} trip chốt thiếu reset trong ma trận C&E`,
  })),
  ...CRUSHER_EQUIPMENT.flatMap((eq) =>
    ['START', 'STOP', 'RESET'].map((cmd) => ({
      code: 'CON-W006',
      key: `${cmd}_${eq}`,
      reason:
        'tag lệnh virtual input cố ý không gán equipment (gán làm mất ' +
        'M.start_inhibit_STOP_* theo B49 — OQ-684)',
    })),
  ),
  {
    code: 'CON-W006',
    key: 'ESTOP_OK',
    reason: 'tag an toàn toàn hệ, cố ý không gán một thiết bị (OQ-684)',
  },
  {
    code: 'CON-W006',
    key: 'BIN01',
    reason: 'equipment signals {} chủ đích B62, level switch riêng LSH01/LSHH01',
  },
];

// motor-interlock: 5 warning kỳ vọng, 0 error. CON-W006 ×5 là tag
// panel/hệ thống của motor M01 duy nhất; tags/tags.yaml ghi "M1 §13
// nguyên văn" — không sửa mẫu lệch spec để làm đẹp Problems (cơ chế
// khai cố ý không gán: OQ-684). 52 VF-E001 cũ là báo sai trùng
// namespace scenarios/ (plant scenario M2), đã sửa phân biệt hình dạng.
const MOTOR_ALLOWLIST: AllowEntry[] = [
  'FAULT_LAMP',
  'PERM',
  'RESET_PB',
  'START_PB',
  'STOP_OK',
].map((tag) => ({
  code: 'CON-W006',
  key: tag,
  reason: `tag panel/hệ thống M01, mẫu M1 §13 nguyên văn (OQ-684)`,
}));

// hello-tags: sạch hoàn toàn.
const HELLO_ALLOWLIST: AllowEntry[] = [];

const sessions: ProjectSession[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of sessions.splice(0)) await s.close();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function openExample(name: string): Promise<Diagnostic[]> {
  const root = await mkdtemp(join(tmpdir(), `vcs-problems-golden-${name}-`));
  dirs.push(root);
  const dir = join(root, name);
  await cp(join(ROOT, 'examples', name), dir, { recursive: true });
  const session = await ProjectSession.open(name, dir, {
    auth: new AuthLite({ bindHost: '127.0.0.1' }),
    config: resolveServerConfig({ port: 0 }),
    noComms: true,
  });
  sessions.push(session);
  return session.problems();
}

function describeAll(problems: Diagnostic[]): string {
  return problems
    .map((d) => `${d.severity} ${d.code} ${d.file ?? '-'}:${String(d.line ?? '-')} ${d.message}`)
    .join('\n');
}

function expectGolden(problems: Diagnostic[], allowlist: AllowEntry[]): void {
  const errors = problems.filter((d) => d.severity === 'error');
  expect(errors, `error phải = 0, thực tế:\n${describeAll(problems)}`).toEqual([]);

  const warnings = problems.filter((d) => d.severity === 'warning');
  // Mỗi warning phải khớp đúng một mục allowlist (code + khóa trong
  // message) và mỗi mục allowlist khớp đúng một warning — thừa/thiếu
  // đều đỏ kèm danh sách thực tế để triage, không snapshot mù.
  const matched = new Set<number>();
  const unexpected: string[] = [];
  for (const w of warnings) {
    const idx = allowlist.findIndex(
      (a, i) => !matched.has(i) && a.code === w.code && w.message.includes(a.key),
    );
    if (idx === -1) unexpected.push(`${w.code} ${w.file ?? '-'}: ${w.message}`);
    else matched.add(idx);
  }
  const missing = allowlist
    .filter((_, i) => !matched.has(i))
    .map((a) => `${a.code} ${a.key} (${a.reason})`);
  expect(
    { unexpected, missing },
    `warning lệch allowlist.\nThực tế:\n${describeAll(problems)}`,
  ).toEqual({ unexpected: [], missing: [] });

  // Không severity lạ lọt qua (info cũng phải triage + ghi allowlist).
  expect(
    problems.filter((d) => d.severity !== 'error' && d.severity !== 'warning'),
    `diagnostic ngoài error/warning:\n${describeAll(problems)}`,
  ).toEqual([]);
  expect(problems).toHaveLength(allowlist.length);
}

describe('golden Problems — project mẫu sạch error, warning đúng allowlist', () => {
  it('crusher-sequence: 0 error, 30 warning kỳ vọng (DR-008×7 + CON-W006×23)', async () => {
    expectGolden(await openExample('crusher-sequence'), CRUSHER_ALLOWLIST);
  }, 120_000);

  it('motor-interlock: 0 error, 5 warning kỳ vọng (CON-W006 panel M1 §13)', async () => {
    expectGolden(await openExample('motor-interlock'), MOTOR_ALLOWLIST);
  }, 120_000);

  it('hello-tags: 0 diagnostic', async () => {
    expectGolden(await openExample('hello-tags'), HELLO_ALLOWLIST);
  }, 120_000);
});
