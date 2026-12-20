// Test lõi design review DR-001…012 (P6.1.5, §7.5) — kỳ vọng tính tay
// từ fixture nhỏ, không sinh từ code. Mẫu crusher thật (7×DR-008) kiểm
// ở server design-review.test.ts trên examples/crusher-sequence.
import { describe, expect, it } from 'vitest';
import type { TopologyFile } from '@vcs/schemas';
import {
  dedupeCeOrphanProblems,
  isEstopCause,
  parseDesignReviewFile,
  runDesignReview,
  serializeDesignReviewFile,
  type DesignReviewCe,
  type DesignReviewCeCause,
  type DesignReviewCeCell,
  type DesignReviewCeEffect,
  type DesignReviewInput,
} from './design-review.js';

let row = 0;
function cause(partial: Partial<DesignReviewCeCause> & { id: string }): DesignReviewCeCause {
  row += 1;
  return {
    description: `cause ${partial.id}`,
    src: { file: 'io/CE.xlsx', line: row, col: 2 },
    ...partial,
  };
}
function effect(partial: Partial<DesignReviewCeEffect> & { id: string }): DesignReviewCeEffect {
  return {
    verb: 'stop',
    description: `effect ${partial.id}`,
    src: { file: 'io/CE.xlsx', line: 5, col: 6 },
    ...partial,
  };
}
function cell(
  causeId: string,
  effectId: string,
  action = 'stop',
  delayMs?: number,
): DesignReviewCeCell {
  row += 1;
  return {
    cause: causeId,
    effect: effectId,
    action,
    symbol: action === 'trip' ? 'T' : '●',
    ...(delayMs !== undefined ? { delayMs } : {}),
    src: { file: 'io/CE.xlsx', line: row, col: 6 },
  };
}
function input(ce: DesignReviewCe, extra: Partial<DesignReviewInput> = {}): DesignReviewInput {
  return {
    ce,
    equipment: [{ id: 'AF01' }, { id: 'BC01' }, { id: 'BC02' }, { id: 'CR01' }],
    tagNames: ['AF01_OVL', 'BC01_OVL', 'BC02_OVL', 'CR01_OVL', 'ESTOP_OK'],
    ...extra,
  };
}
function rulesOf(result: ReturnType<typeof runDesignReview>): string[] {
  return result.findings.map((f) => f.rule);
}
const materialTopology: TopologyFile = {
  schemaVersion: 1,
  nodes: [{ equipment: 'AF01' }, { equipment: 'CR01' }, { equipment: 'BC01' }, { equipment: 'BC02' }],
  edges: [
    { id: 'e1', from: 'AF01', to: 'CR01', kind: 'material' },
    { id: 'e2', from: 'CR01', to: 'BC01', kind: 'material' },
    { id: 'e3', from: 'BC01', to: 'BC02', kind: 'material' },
  ],
};

describe('DR-001/002 mồ côi C&E', () => {
  it('cause không cell → DR-001 kèm bằng chứng hàng', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' })],
      effects: [],
      cells: [],
    };
    const r = runDesignReview(input(ce));
    expect(rulesOf(r)).toEqual(['DR-001']);
    expect(r.findings[0]?.evidence[0]?.cause).toBe('CE-001');
    expect(r.findings[0]?.suggestion).toContain('Thêm cell');
  });

  it('effect không cell → DR-002', () => {
    const ce: DesignReviewCe = {
      causes: [],
      effects: [effect({ id: 'E-01', equipmentId: 'AF01' })],
      cells: [],
    };
    const r = runDesignReview(input(ce));
    expect(rulesOf(r)).toEqual(['DR-002']);
    expect(r.findings[0]?.subject).toEqual({ effect: 'E-01', equipment: 'AF01' });
  });

  it('ma trận khớp đủ → 0 finding, 10 rule ran + DR-010/011 not-run', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'BC01_OVL', equipmentId: 'BC01' })],
      effects: [effect({ id: 'E-01', equipmentId: 'BC01' })],
      cells: [cell('CE-001', 'E-01')],
    };
    const r = runDesignReview(input(ce, { topology: materialTopology }));
    expect(r.findings).toEqual([]);
    expect(r.rules.filter((x) => x.status === 'ran')).toHaveLength(10);
    const notRun = r.rules.filter((x) => x.status === 'not-run');
    expect(notRun.map((x) => x.rule)).toEqual(['DR-010', 'DR-011']);
    expect(notRun[0]?.reason).toContain('chưa chạy — M6.3');
  });
});

describe('DR-003 chỉ E-stop', () => {
  it('thiết bị chỉ dừng bởi E-stop → DR-003', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-019', tag: 'ESTOP_OK', description: 'E-stop' })],
      effects: [effect({ id: 'E-01', equipmentId: 'AF01' })],
      cells: [cell('CE-019', 'E-01')],
    };
    const r = runDesignReview(input(ce));
    expect(rulesOf(r)).toEqual(['DR-003']);
  });

  it('có bảo vệ riêng ngoài E-stop → không DR-003', () => {
    const ce: DesignReviewCe = {
      causes: [
        cause({ id: 'CE-019', tag: 'ESTOP_OK', description: 'E-stop' }),
        cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' }),
      ],
      effects: [effect({ id: 'E-01', equipmentId: 'AF01' })],
      cells: [cell('CE-019', 'E-01'), cell('CE-001', 'E-01')],
    };
    expect(rulesOf(runDesignReview(input(ce)))).toEqual([]);
  });

  it('isEstopCause nhận tag/mô tả, không nhận overload', () => {
    expect(isEstopCause(cause({ id: 'X', tag: 'ESTOP_OK' }))).toBe(true);
    expect(isEstopCause(cause({ id: 'X', description: 'E-stop khu vực' }))).toBe(true);
    expect(isEstopCause(cause({ id: 'X', tag: 'AF01_OVL', description: 'overload' }))).toBe(false);
  });
});

describe('DR-004 mâu thuẫn start/stop', () => {
  it('một cause start + stop cùng thiết bị → DR-004 error', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' })],
      effects: [
        effect({ id: 'E-01', verb: 'stop', equipmentId: 'AF01' }),
        effect({ id: 'E-02', verb: 'start', equipmentId: 'AF01' }),
        effect({ id: 'E-03', verb: 'inhibit', equipmentId: 'AF01' }),
      ],
      cells: [
        cell('CE-001', 'E-01', 'stop'),
        cell('CE-001', 'E-02', 'start'),
        cell('CE-001', 'E-03', 'inhibit'),
      ],
    };
    const r = runDesignReview(input(ce));
    expect(rulesOf(r)).toEqual(['DR-004']);
    expect(r.findings[0]?.severity).toBe('error');
    expect(r.findings[0]?.evidence).toHaveLength(2);
  });

  it('start thiết bị này stop thiết bị khác → không mâu thuẫn', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' })],
      effects: [
        effect({ id: 'E-01', verb: 'stop', equipmentId: 'AF01' }),
        effect({ id: 'E-02', verb: 'start', equipmentId: 'BC01' }),
        effect({ id: 'E-03', verb: 'inhibit', equipmentId: 'BC01' }),
      ],
      cells: [
        cell('CE-001', 'E-01', 'stop'),
        cell('CE-001', 'E-02', 'start'),
        cell('CE-001', 'E-03', 'inhibit'),
      ],
    };
    expect(rulesOf(runDesignReview(input(ce)))).toEqual([]);
  });
});

describe('DR-005 hướng lan truyền trip', () => {
  it('cause thượng nguồn dừng hạ nguồn → DR-005', () => {
    // AF01 (thượng nguồn) lỗi mà dừng BC02 (hạ nguồn) thay vì chính nó/thượng nguồn.
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' })],
      effects: [effect({ id: 'E-01', equipmentId: 'BC02' })],
      cells: [cell('CE-001', 'E-01')],
    };
    const r = runDesignReview(input(ce, { topology: materialTopology }));
    expect(rulesOf(r)).toEqual(['DR-005']);
    expect(r.findings[0]?.subject.equipment).toBe('BC02');
    expect(r.findings[0]?.subject.relatedEquipment).toBe('AF01');
  });

  it('cause hạ nguồn dừng thượng nguồn → đúng hướng, 0 finding', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'BC02_OVL', equipmentId: 'BC02' })],
      effects: [
        effect({ id: 'E-01', equipmentId: 'AF01' }),
        effect({ id: 'E-02', equipmentId: 'BC01' }),
        effect({ id: 'E-03', equipmentId: 'BC02' }),
      ],
      cells: [cell('CE-001', 'E-01'), cell('CE-001', 'E-02'), cell('CE-001', 'E-03')],
    };
    expect(rulesOf(runDesignReview(input(ce, { topology: materialTopology })))).toEqual([]);
  });

  it('thiếu topology material → DR-005 not-run có lý do', () => {
    const ce: DesignReviewCe = { causes: [], effects: [], cells: [] };
    const r = runDesignReview(input(ce));
    const dr005 = r.rules.find((x) => x.rule === 'DR-005');
    expect(dr005?.status).toBe('not-run');
    expect(dr005?.reason).toContain('topology');
  });
});

describe('DR-006 chu trình khóa', () => {
  it('A khóa B, B khóa A → một DR-006 members sắp xếp', () => {
    const ce: DesignReviewCe = {
      causes: [
        cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' }),
        cause({ id: 'CE-002', tag: 'BC01_OVL', equipmentId: 'BC01' }),
      ],
      effects: [
        effect({ id: 'E-01', verb: 'inhibit', equipmentId: 'BC01' }),
        effect({ id: 'E-02', verb: 'inhibit', equipmentId: 'AF01' }),
      ],
      cells: [cell('CE-001', 'E-01', 'inhibit'), cell('CE-002', 'E-02', 'inhibit')],
    };
    const r = runDesignReview(input(ce));
    expect(rulesOf(r)).toEqual(['DR-006']);
    expect(r.findings[0]?.subject.members).toEqual(['AF01', 'BC01']);
    expect(r.findings[0]?.severity).toBe('error');
  });

  it('chu trình qua cạnh interlock topology cũng bị bắt', () => {
    const ce: DesignReviewCe = { causes: [], effects: [], cells: [] };
    const topology: TopologyFile = {
      schemaVersion: 1,
      nodes: [{ equipment: 'AF01' }, { equipment: 'BC01' }],
      edges: [
        { id: 'i1', from: 'AF01', to: 'BC01', kind: 'interlock' },
        { id: 'i2', from: 'BC01', to: 'AF01', kind: 'interlock' },
      ],
    };
    const r = runDesignReview(input(ce, { topology }));
    expect(rulesOf(r)).toEqual(['DR-006']);
    expect(r.findings[0]?.evidence[0]?.source).toBe('topology');
  });

  it('tự trip chính mình không phải chu trình', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' })],
      effects: [
        effect({ id: 'E-01', equipmentId: 'AF01' }),
        effect({ id: 'E-02', verb: 'reset', equipmentId: 'AF01' }),
      ],
      cells: [cell('CE-001', 'E-01', 'trip'), cell('CE-001', 'E-02', 'reset')],
    };
    expect(rulesOf(runDesignReview(input(ce)))).toEqual([]);
  });
});

describe('DR-007/008 permissive + reset', () => {
  it('start không inhibit → DR-007', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' })],
      effects: [effect({ id: 'E-01', verb: 'start', equipmentId: 'AF01' })],
      cells: [cell('CE-001', 'E-01', 'start')],
    };
    expect(rulesOf(runDesignReview(input(ce)))).toEqual(['DR-007']);
  });

  it('trip chốt không reset → DR-008 mỗi thiết bị một finding', () => {
    const ce: DesignReviewCe = {
      causes: [
        cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' }),
        cause({ id: 'CE-002', tag: 'BC01_OVL', equipmentId: 'BC01' }),
      ],
      effects: [
        effect({ id: 'E-01', equipmentId: 'AF01' }),
        effect({ id: 'E-02', equipmentId: 'BC01' }),
      ],
      cells: [
        cell('CE-002', 'E-01', 'trip'),
        cell('CE-002', 'E-02', 'trip'),
        cell('CE-001', 'E-01', 'trip'),
      ],
    };
    const r = runDesignReview(input(ce));
    expect(rulesOf(r)).toEqual(['DR-008', 'DR-008']);
    expect(r.findings.map((f) => f.subject.equipment)).toEqual(['AF01', 'BC01']);
    // Bằng chứng AF01 gồm 2 cell trip (CE-001 + CE-002).
    expect(r.findings[0]?.evidence).toHaveLength(2);
  });

  it('có effect reset có cell → hết DR-008', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' })],
      effects: [
        effect({ id: 'E-01', equipmentId: 'AF01' }),
        effect({ id: 'E-02', verb: 'reset', equipmentId: 'AF01' }),
      ],
      cells: [cell('CE-001', 'E-01', 'trip'), cell('CE-001', 'E-02', 'reset')],
    };
    expect(rulesOf(runDesignReview(input(ce)))).toEqual([]);
  });

  it('stop thường (không trip) không đòi reset', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' })],
      effects: [effect({ id: 'E-01', equipmentId: 'AF01' })],
      cells: [cell('CE-001', 'E-01', 'stop')],
    };
    expect(rulesOf(runDesignReview(input(ce)))).toEqual([]);
  });
});

describe('DR-009 delay bất thường', () => {
  function delayCe(delays: number[]): DesignReviewCe {
    return {
      causes: delays.map((_, i) =>
        cause({ id: `CE-00${String(i + 1)}`, tag: 'AF01_OVL', equipmentId: 'AF01' }),
      ),
      effects: [effect({ id: 'E-01', equipmentId: 'AF01' })],
      cells: delays.map((d, i) => cell(`CE-00${String(i + 1)}`, 'E-01', 'stop', d)),
    };
  }

  it('delay 120 s giữa nhóm 1 s → DR-009', () => {
    const r = runDesignReview(input(delayCe([1000, 1000, 1000, 1000, 120_000])));
    expect(rulesOf(r)).toEqual(['DR-009']);
    expect(r.findings[0]?.message).toContain('120000');
  });

  it('delay 5 s/10 s cùng nhóm (mẫu crusher) → không DR-009', () => {
    const r = runDesignReview(input(delayCe([5000, 5000, 10_000, 10_000, 10_000, 10_000])));
    expect(rulesOf(r)).toEqual([]);
  });

  it('delay 0 tường minh → DR-009', () => {
    const r = runDesignReview(input(delayCe([0])));
    expect(rulesOf(r)).toEqual(['DR-009']);
    expect(r.findings[0]?.message).toContain('0 ms');
  });

  it('ít mẫu (<4) không kết luận ngoại lai', () => {
    const r = runDesignReview(input(delayCe([1000, 1000, 120_000])));
    expect(rulesOf(r)).toEqual([]);
  });
});

describe('DR-010/011 sequence (lõi, fixture cấp tay)', () => {
  const ce: DesignReviewCe = {
    causes: [cause({ id: 'CE-001', tag: 'BC01_OVL', equipmentId: 'BC01' })],
    effects: [effect({ id: 'E-01', equipmentId: 'BC01' })],
    cells: [cell('CE-001', 'E-01')],
  };

  it('sequence tham chiếu thiết bị ngoài C&E → DR-010', () => {
    const r = runDesignReview(
      input(ce, {
        topology: materialTopology,
        sequences: [{ id: 'SEQ1', steps: [{ equipment: 'BC02', action: 'start' }] }],
      }),
    );
    expect(rulesOf(r)).toEqual(['DR-010']);
    expect(r.rules.find((x) => x.rule === 'DR-010')?.status).toBe('ran');
  });

  it('start xuôi dòng vật liệu → DR-011; start ngược dòng thì không', () => {
    const ceAll: DesignReviewCe = {
      causes: [
        cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' }),
        cause({ id: 'CE-002', tag: 'BC02_OVL', equipmentId: 'BC02' }),
      ],
      effects: [
        effect({ id: 'E-01', equipmentId: 'AF01' }),
        effect({ id: 'E-02', equipmentId: 'BC02' }),
      ],
      cells: [cell('CE-001', 'E-01'), cell('CE-002', 'E-02')],
    };
    const bad = runDesignReview(
      input(ceAll, {
        topology: materialTopology,
        sequences: [
          {
            id: 'SEQ1',
            steps: [
              { equipment: 'AF01', action: 'start' },
              { equipment: 'BC02', action: 'start' },
            ],
          },
        ],
      }),
    );
    expect(rulesOf(bad)).toEqual(['DR-011']);
    const good = runDesignReview(
      input(ceAll, {
        topology: materialTopology,
        sequences: [
          {
            id: 'SEQ1',
            steps: [
              { equipment: 'BC02', action: 'start' },
              { equipment: 'AF01', action: 'start' },
            ],
          },
        ],
      }),
    );
    expect(rulesOf(good)).toEqual([]);
  });

  it('stop hạ nguồn trước thượng nguồn → DR-011', () => {
    const ceAll: DesignReviewCe = {
      causes: [
        cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' }),
        cause({ id: 'CE-002', tag: 'BC02_OVL', equipmentId: 'BC02' }),
      ],
      effects: [
        effect({ id: 'E-01', equipmentId: 'AF01' }),
        effect({ id: 'E-02', equipmentId: 'BC02' }),
      ],
      cells: [cell('CE-001', 'E-01'), cell('CE-002', 'E-02')],
    };
    const r = runDesignReview(
      input(ceAll, {
        topology: materialTopology,
        sequences: [
          {
            id: 'SEQ1',
            steps: [
              { equipment: 'BC02', action: 'stop' },
              { equipment: 'AF01', action: 'stop' },
            ],
          },
        ],
      }),
    );
    expect(rulesOf(r)).toEqual(['DR-011']);
  });
});

describe('DR-012 tag cause', () => {
  it('tag không tồn tại → DR-012 error', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', tag: 'KHONG_CO', equipmentId: 'AF01' })],
      effects: [effect({ id: 'E-01', equipmentId: 'AF01' })],
      cells: [cell('CE-001', 'E-01')],
    };
    const r = runDesignReview(input(ce));
    expect(rulesOf(r)).toEqual(['DR-012']);
    expect(r.findings[0]?.severity).toBe('error');
  });

  it('cause chưa gán tag → DR-012', () => {
    const ce: DesignReviewCe = {
      causes: [cause({ id: 'CE-001', equipmentId: 'AF01' })],
      effects: [effect({ id: 'E-01', equipmentId: 'AF01' })],
      cells: [cell('CE-001', 'E-01')],
    };
    const r = runDesignReview(input(ce));
    expect(rulesOf(r)).toEqual(['DR-012']);
    expect(r.findings[0]?.message).toContain('chưa gán tag');
  });

  it('không có danh sách tag → DR-012 not-run', () => {
    const ce: DesignReviewCe = { causes: [], effects: [], cells: [] };
    const r = runDesignReview({ ce, equipment: [] });
    expect(r.rules.find((x) => x.rule === 'DR-012')?.status).toBe('not-run');
  });
});

describe('acceptance + stale + diagnostics', () => {
  const ce: DesignReviewCe = {
    causes: [cause({ id: 'CE-001', tag: 'AF01_OVL', equipmentId: 'AF01' })],
    effects: [effect({ id: 'E-01', equipmentId: 'AF01' })],
    cells: [cell('CE-001', 'E-01', 'trip')],
  };

  it('acceptance khớp khóa → accepted, không vào diagnostics', () => {
    const r = runDesignReview(
      input(ce, {
        acceptances: [
          {
            rule: 'DR-008',
            equipment: 'AF01',
            note: 'reset bằng nút cứng ngoài C&E, đã review FAT',
            acceptedBy: 'engineer-1',
            acceptedAt: '2026-12-20T10:00:00.000Z',
          },
        ],
      }),
    );
    expect(r.findings[0]?.status).toBe('accepted');
    expect(r.summary).toMatchObject({ total: 1, open: 0, accepted: 1, warnings: 0 });
    expect(r.diagnostics).toEqual([]);
    expect(r.staleAcceptances).toEqual([]);
  });

  it('acceptance không khớp finding → stale lộ ra', () => {
    const r = runDesignReview(
      input(ce, {
        acceptances: [
          {
            rule: 'DR-008',
            equipment: 'BC01',
            note: 'đã sửa C&E',
            acceptedBy: 'engineer-1',
            acceptedAt: '2026-12-20T10:00:00.000Z',
          },
        ],
      }),
    );
    expect(r.findings[0]?.status).toBe('open');
    expect(r.staleAcceptances).toHaveLength(1);
    expect(r.diagnostics.map((d) => d.code)).toEqual(['DR-008']);
  });

  it('chưa có C&E → mọi rule C&E not-run, summary 0', () => {
    const r = runDesignReview({ equipment: [] });
    expect(r.findings).toEqual([]);
    expect(r.rules.every((x) => x.status === 'not-run')).toBe(true);
    expect(r.rules[0]?.reason).toContain('ce-matrix.normalized.yaml');
  });

  it('tất định: chạy hai lần cùng kết quả byte-identical', () => {
    const a = runDesignReview(input(ce, { topology: materialTopology }));
    const b = runDesignReview(input(ce, { topology: materialTopology }));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('parse/serialize tests/design-review.yaml', () => {
  it('thiếu file → rỗng v1 không lỗi', () => {
    const r = parseDesignReviewFile(undefined);
    expect(r.file).toEqual({ schemaVersion: 1, acceptances: [] });
    expect(r.diagnostics).toEqual([]);
  });

  it('round-trip tất định, sort theo khóa', () => {
    const file = {
      schemaVersion: 1 as const,
      acceptances: [
        {
          rule: 'DR-008' as const,
          equipment: 'BC01',
          note: 'b',
          acceptedBy: 'eng',
          acceptedAt: '2026-12-20T10:00:00.000Z',
        },
        {
          rule: 'DR-008' as const,
          equipment: 'AF01',
          note: 'a',
          acceptedBy: 'eng',
          acceptedAt: '2026-12-20T10:00:00.000Z',
        },
      ],
    };
    const text = serializeDesignReviewFile(file);
    expect(text.indexOf('AF01')).toBeLessThan(text.indexOf('BC01'));
    const parsed = parseDesignReviewFile(text);
    expect(parsed.diagnostics).toEqual([]);
    expect(serializeDesignReviewFile(parsed.file)).toBe(text);
  });

  it('sai schema (thiếu note) → PRJ-E003, không nuốt', () => {
    const r = parseDesignReviewFile(
      'schemaVersion: 1\nacceptances:\n  - rule: DR-008\n    equipment: AF01\n    acceptedBy: eng\n    acceptedAt: "2026-12-20"\n',
    );
    expect(r.diagnostics.map((d) => d.code)).toEqual(['PRJ-E003']);
  });

  it('YAML hỏng → PRJ-E002', () => {
    const r = parseDesignReviewFile('schemaVersion: [1\n');
    expect(r.diagnostics[0]?.code).toBe('PRJ-E002');
  });

  it('trùng acceptance cùng khóa → PRJ-E003', () => {
    const one =
      '  - rule: DR-008\n    equipment: AF01\n    note: x\n    acceptedBy: eng\n    acceptedAt: "2026-12-20"\n';
    const r = parseDesignReviewFile(`schemaVersion: 1\nacceptances:\n${one}${one}`);
    expect(r.diagnostics.map((d) => d.code)).toEqual(['PRJ-E003']);
  });
});

describe('dedupeCeOrphanProblems', () => {
  it('DR-001/002 có mặt → bỏ CE-W001/W003 cùng cause/effect', () => {
    const diags = [
      { code: 'CE-W001', severity: 'warning' as const, message: 'Cause CE-001 không có effect nào — sẽ không sinh test' },
      { code: 'DR-001', severity: 'warning' as const, message: 'Cause CE-001 (x) không có effect nào trong ma trận C&E' },
      { code: 'CE-W003', severity: 'warning' as const, message: 'Effect E-01 không có cause nào tham chiếu' },
      { code: 'DR-002', severity: 'warning' as const, message: 'Effect E-01 (stop AF01) không có cause nào tham chiếu trong ma trận C&E' },
      { code: 'CE-W001', severity: 'warning' as const, message: 'Cause CE-999 không có effect nào — sẽ không sinh test' },
    ];
    expect(dedupeCeOrphanProblems(diags).map((d) => d.code)).toEqual(['DR-001', 'DR-002', 'CE-W001']);
  });

  it('finding đã accepted (suppressed) vẫn khử CE-W tương ứng', () => {
    const diags = [
      { code: 'CE-W001', severity: 'warning' as const, message: 'Cause CE-001 không có effect nào — sẽ không sinh test' },
    ];
    expect(
      dedupeCeOrphanProblems(diags, { causes: new Set(['CE-001']) }),
    ).toEqual([]);
  });
});
