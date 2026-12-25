// Regression HOTFIX 2026-12-24 (Problems triage §3): "Tới nguồn" phải
// nhảy đúng màn theo file diagnostic + mang ngữ cảnh ?src=&line=; file
// không map được → null (ẩn nút) thay vì thả vào /data/refs không ngữ
// cảnh. Route đích đối chiếu apps/web/src/modules/index.ts.
import { describe, expect, it } from 'vitest';
import type { ProblemItem } from '../registry/registry.js';
import { problemTarget } from './DiagnosticList.js';

function item(file: string, line?: number): ProblemItem {
  return {
    code: 'X-001',
    severity: 'warning',
    message: 'demo',
    file,
    ...(line !== undefined ? { line } : {}),
  };
}

describe('problemTarget — bảng map file → màn đích + ngữ cảnh src/line', () => {
  const cases: Array<[string, string]> = [
    ['tags/tags.yaml', '/p/proj/data/io'],
    ['plant/equipment.yaml', '/p/proj/model/equipment'],
    ['hmi/screens/main.json', '/p/proj/hmi/screens'],
    ['plc/Main.scl', '/p/proj/controller/code'],
    ['tests/bindings.yaml', '/p/proj/data/ce'],
    ['tests/ce-matrix.normalized.yaml', '/p/proj/data/ce'],
    ['tests/manual/motor.test.yaml', '/p/proj/verify/tests'],
    ['comms/opcua.yaml', '/p/proj/data/refs'],
    // io/: profile C&E + file ma trận → màn C&E; còn lại → màn import.
    ['io/ce-profile.yaml', '/p/proj/data/ce'],
    ['io/ce-profile.yml', '/p/proj/data/ce'],
    ['io/CE_matrix.xlsx', '/p/proj/data/ce'],
    ['io/import-profile.yaml', '/p/proj/data/import'],
    ['io/io-list.xlsx', '/p/proj/data/import'],
    // Tiền tố bổ sung theo route thật modules/index.ts.
    ['alarms/alarms.yaml', '/p/proj/hmi/alarms'],
    ['twin/twin.yaml', '/p/proj/twin/viewer'],
    ['training/drill.yaml', '/p/proj/training'],
    ['fat/procedures.yaml', '/p/proj/fat/procedures'],
    ['sequences/crusher.yaml', '/p/proj/verify/sequences'],
    ['scenarios/a-normal.yaml', '/p/proj/verify/library'],
    ['verify/verify.yaml', '/p/proj/verify/dashboard'],
    ['verify/equivalence/eq.yaml', '/p/proj/verify/equivalence'],
    ['sources/sources.yaml', '/p/proj/data/sources'],
    ['run/layouts.yaml', '/p/proj/run/overview'],
    ['process/process.yaml', '/p/proj/model/process'],
  ];

  it.each(cases)('%s → %s kèm ?src=&line=', (file, route) => {
    expect(problemTarget(item(file, 7), 'proj')).toBe(
      `${route}?src=${encodeURIComponent(file)}&line=7`,
    );
  });

  it('không có line → chỉ ?src= (không bịa line)', () => {
    expect(problemTarget(item('io/ce-profile.yaml'), 'proj')).toBe(
      '/p/proj/data/ce?src=io%2Fce-profile.yaml',
    );
  });

  it('file DR-008 mang tiền tố examples/<project>/ vẫn map /data/ce, src giữ nguyên văn', () => {
    const file = 'examples/crusher-sequence/io/CE_matrix.xlsx';
    expect(problemTarget(item(file, 11), 'crusher-sequence')).toBe(
      `/p/crusher-sequence/data/ce?src=${encodeURIComponent(file)}&line=11`,
    );
    expect(problemTarget(item('examples/crusher-sequence/tags/tags.yaml', 3), 'crusher-sequence')).toBe(
      '/p/crusher-sequence/data/io?src=examples%2Fcrusher-sequence%2Ftags%2Ftags.yaml&line=3',
    );
  });

  it('file lạ không map được → null (ẩn nút, không mặc định refs)', () => {
    for (const file of ['README.md', 'reports/fat.md', 'golden/trace.json', 'vcs.project.yaml', 'notes.txt']) {
      expect(problemTarget(item(file, 1), 'proj')).toBeNull();
    }
  });

  it('thiếu projectId/file → null; projectId được mã hóa URI', () => {
    expect(problemTarget(item('tags/tags.yaml', 1), null)).toBeNull();
    expect(problemTarget(item('tags/tags.yaml', 1), '')).toBeNull();
    expect(
      problemTarget({ code: 'X-001', severity: 'error', message: 'demo' }, 'proj'),
    ).toBeNull();
    expect(problemTarget(item('tags/tags.yaml', 1), 'dự án 1')).toBe(
      `/p/${encodeURIComponent('dự án 1')}/data/io?src=tags%2Ftags.yaml&line=1`,
    );
  });
});
