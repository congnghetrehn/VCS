// Test logic thẻ PLCSIM/S7 + sim bar + TIA report (P5.9a, M5 §11.2).
import { describe, expect, it } from 'vitest';
import {
  displayNum,
  plcsimCardState,
  s7CardState,
  s7ChecklistKeys,
  simBarRange,
} from './adapter-cards.js';
import type { CommsAdapterWire } from './api/comms.js';
import {
  tiaBlockStatusCounts,
  tiaDiffSummary,
  tiaReportSummary,
  type TiaReportWire,
} from './api/tia.js';

function adapter(partial: Partial<CommsAdapterWire>): CommsAdapterWire {
  return {
    id: 'PLC1',
    kind: 'plcsim-adapter',
    state: 'STOP',
    diagnostics: { state: 'STOP', scanCount: 0, lastScanSimMs: 0, faults: [], info: {} },
    ...partial,
  };
}

const PLCSIM_CONNECTED = adapter({
  state: 'RUN',
  diagnostics: {
    state: 'RUN',
    scanCount: 42,
    lastScanSimMs: 100,
    faults: [],
    info: {
      connected: true,
      instanceId: 'VCS_2',
      endpoint: 'tcp://127.0.0.1:4850',
      sync: 'lockstep',
      operatingMode: 'singleStepCT',
      plcsimVersion: 'V8.0',
      apiVersion: '6.0',
      scaleFactor: 1,
      driftMs: -3,
      rttMsAvg: 1.25,
      rttMsMax: 4,
      virtualTimeMs: 1230,
      cycleCount: 42,
      missingTags: ['DB_X.y'],
    },
  },
});

describe('plcsimCardState', () => {
  it('không adapter → no-adapter, không bấm được nút nào', () => {
    const c = plcsimCardState(undefined);
    expect(c.agent).toBe('no-adapter');
    expect(c.connected).toBe(false);
    expect(c.canRun).toBe(false);
    expect(c.canStopReset).toBe(false);
    expect(c.driftMs).toBeUndefined();
  });

  it('adapter chưa nối → not-connected; Run được, Stop/Reset/tags không', () => {
    const c = plcsimCardState(
      adapter({
        diagnostics: {
          state: 'STOP',
          scanCount: 0,
          lastScanSimMs: 0,
          faults: [],
          info: { connected: false, instanceId: 'PLC1', sync: 'realtime' },
        },
      }),
    );
    expect(c.agent).toBe('not-connected');
    expect(c.canRun).toBe(true);
    expect(c.canStopReset).toBe(false);
    expect(c.canUpdateTags).toBe(false);
    expect(c.instanceId).toBe('PLC1');
  });

  it('đã nối → đủ version/sync/drift/RTT/virtual/cycle + missingTags', () => {
    const c = plcsimCardState(PLCSIM_CONNECTED);
    expect(c.agent).toBe('connected');
    expect(c.plcsimVersion).toBe('V8.0');
    expect(c.apiVersion).toBe('6.0');
    expect(c.sync).toBe('lockstep');
    expect(c.driftMs).toBe(-3);
    expect(c.rttMsAvg).toBe(1.25);
    expect(c.virtualTimeMs).toBe(1230);
    expect(c.cycleCount).toBe(42);
    expect(c.missingTags).toEqual(['DB_X.y']);
    expect(c.canStopReset).toBe(true);
    expect(c.canUpdateTags).toBe(true);
  });

  it('info sai kiểu → undefined/rỗng, không bịa số', () => {
    const c = plcsimCardState(
      adapter({
        diagnostics: {
          state: 'STOP',
          scanCount: 0,
          lastScanSimMs: 0,
          faults: [],
          info: { connected: 'yes', driftMs: '3', missingTags: [1, 'A'] },
        },
      }),
    );
    expect(c.connected).toBe(false);
    expect(c.driftMs).toBeUndefined();
    expect(c.missingTags).toEqual(['A']);
  });
});

describe('s7CardState + checklist PUT/GET', () => {
  it('không adapter → no-adapter, checklist rỗng', () => {
    const c = s7CardState(undefined);
    expect(c.agent).toBe('no-adapter');
    expect(c.pduSize).toBeUndefined();
    expect(c.checklistKeys).toEqual([]);
  });

  it('đã nối → PDU/item/readRanges/watch/queuedWrites', () => {
    const c = s7CardState(
      adapter({
        kind: 's7-adapter',
        diagnostics: {
          state: 'RUN',
          scanCount: 7,
          lastScanSimMs: 0,
          faults: [],
          info: {
            connected: true,
            pduSize: 480,
            itemCount: 12,
            readRanges: 3,
            watchSize: 5,
            queuedWrites: 1,
          },
        },
      }),
    );
    expect(c.agent).toBe('connected');
    expect(c.pduSize).toBe(480);
    expect(c.itemCount).toBe(12);
    expect(c.readRanges).toBe(3);
  });

  it('fault S7-E011 → checklist 5 mục PUT/GET', () => {
    const keys = s7ChecklistKeys([{ code: 'S7-E011', message: 'CPU từ chối (0x81 0x04)' }]);
    expect(keys).toHaveLength(5);
    expect(keys[0]).toBe('comms.s7.check.putGet');
  });

  it('message chứa 0x8104 (không mã) → vẫn checklist', () => {
    expect(s7ChecklistKeys([{ code: 'COM-E001', message: 'refused 0x8104' }])).toHaveLength(5);
  });

  it('fault khác → không checklist', () => {
    expect(s7ChecklistKeys([{ code: 'S7-E010', message: 'sym tag' }])).toEqual([]);
    expect(s7ChecklistKeys([])).toEqual([]);
  });
});

describe('simBarRange + displayNum', () => {
  it('không range → none (không hiện)', () => {
    expect(simBarRange(undefined)).toEqual({ kind: 'none' });
  });

  it('locked → kind locked + reason', () => {
    expect(simBarRange({ min: 1, max: 1, locked: true, reason: 'khóa bởi PLC1' })).toEqual({
      kind: 'locked',
      min: 1,
      max: 1,
      reason: 'khóa bởi PLC1',
    });
  });

  it('min==max dù locked false → vẫn locked', () => {
    expect(simBarRange({ min: 2, max: 2, locked: false }).kind).toBe('locked');
  });

  it('dải rộng → range min/max', () => {
    expect(simBarRange({ min: 0.1, max: 20, locked: false })).toMatchObject({
      kind: 'range',
      min: 0.1,
      max: 20,
    });
  });

  it('displayNum: undefined → —, có số → kèm suffix', () => {
    expect(displayNum(undefined)).toBe('—');
    expect(displayNum(3, ' ms')).toBe('3 ms');
    expect(displayNum(0)).toBe('0');
  });
});

const REPORT: TiaReportWire = {
  generatedAt: '2026-12-14T00:00:00.000Z',
  tiaVersion: 'V21',
  blocks: [
    { name: 'OB1', kind: 'OB', status: 'OK', source: 'ob.xml', tags: 0, notes: [] },
    { name: 'DB1', kind: 'DB', status: 'PARTIAL', source: 'db.xml', tags: 3, notes: [] },
    { name: 'FB1', kind: 'FB', status: 'SKIPPED', source: 'fb.xml', tags: 0, notes: [] },
  ],
  metrics: { files: 3, blocks: 3, tags: 3, skipped: 1, partial: 1, warnings: 2, errors: 0 },
  conflicts: [],
  warnings: [],
  notes: [],
  organization: [{ ob: 1, block: 'OB1' }],
  files: [],
};

describe('TIA report formatting', () => {
  it('summary symbols: đủ file/block/tag/skipped/partial/warning/error', () => {
    expect(tiaReportSummary(REPORT)).toBe(
      '3 file · 3 block · 3 tag · 1 skipped · 1 partial · 2 warning · 0 error',
    );
  });

  it('summary logic: thêm converted', () => {
    const r: TiaReportWire = {
      ...REPORT,
      metrics: { ...REPORT.metrics, logicBlocks: 4, logicConverted: 3 },
    };
    expect(tiaReportSummary(r)).toContain('logic 3/4 converted');
  });

  it('đếm block theo trạng thái', () => {
    expect(tiaBlockStatusCounts(REPORT)).toEqual({ OK: 1, PARTIAL: 1, UNSUPPORTED: 0, SKIPPED: 1 });
  });

  it('diff summary +a/-r/~c/=u', () => {
    expect(tiaDiffSummary({ added: ['A', 'B'], removed: ['C'], changed: [], unchanged: 9 })).toBe(
      '+2 / -1 / ~0 / =9',
    );
  });
});
