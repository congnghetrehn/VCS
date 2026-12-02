// Test sơ đồ NodeId OPC UA — @vcs/comms (M4 §7.1, §13.1: node id ≥ 15).
// Golden tính tay theo spec:
//   s7-1500: START_PB → ns=3;s="START_PB"; DB_Motor.M01.Start → ns=3;s="DB_Motor"."M01"."Start"
//   vcs: PLC1.START_PB → ns=2;s=PLC1.START_PB
//   Simulation: ns=3;s=VCS.Simulation.State
import { describe, expect, it } from 'vitest';
import {
  buildNodeIdMap,
  isValidNodeIdString,
  opcuaBrowsePath,
  s71500NodeId,
  simulationNodeId,
  splitTagSegments,
  vcsNodeId,
} from './nodeid.js';

describe('s7-1500', () => {
  it('tag đơn đoạn → ns=3;s="START_PB"', () => {
    expect(s71500NodeId(3, 'START_PB')).toBe('ns=3;s="START_PB"');
  });

  it('tag chấm → mỗi đoạn một cặp ngoặc kép', () => {
    expect(s71500NodeId(3, 'DB_Motor.M01.Start')).toBe('ns=3;s="DB_Motor"."M01"."Start"');
  });

  it('namespaceIndex khác → ns tương ứng', () => {
    expect(s71500NodeId(5, 'A.B')).toBe('ns=5;s="A"."B"');
  });

  it('đoạn chứa " và \\ được escape', () => {
    expect(s71500NodeId(3, 'A"B\\C')).toBe('ns=3;s="A\\"B\\\\C"');
  });
});

describe('vcs', () => {
  it('PLC1.START_PB → ns=2;s=PLC1.START_PB', () => {
    expect(vcsNodeId(2, 'PLC1', 'START_PB')).toBe('ns=2;s=PLC1.START_PB');
  });

  it('tag chấm giữ nguyên, không trích dẫn đoạn', () => {
    expect(vcsNodeId(2, 'PLC1', 'DB_Motor.M01.Start')).toBe('ns=2;s=PLC1.DB_Motor.M01.Start');
  });
});

describe('splitTagSegments', () => {
  it('tách theo dấu chấm', () => {
    expect(splitTagSegments('DB_Motor.M01.Start')).toEqual(['DB_Motor', 'M01', 'Start']);
    expect(splitTagSegments('START_PB')).toEqual(['START_PB']);
  });
});

describe('simulationNodeId', () => {
  it('4 node chẩn đoán mô phỏng', () => {
    expect(simulationNodeId(3, 'State')).toBe('ns=3;s=VCS.Simulation.State');
    expect(simulationNodeId(3, 'SimTimeMs')).toBe('ns=3;s=VCS.Simulation.SimTimeMs');
    expect(simulationNodeId(3, 'StepCount')).toBe('ns=3;s=VCS.Simulation.StepCount');
    expect(simulationNodeId(3, 'TimeScale')).toBe('ns=3;s=VCS.Simulation.TimeScale');
  });
});

describe('isValidNodeIdString', () => {
  it('chấp nhận ns=N;s=... và ns=N;i=<số>', () => {
    expect(isValidNodeIdString('ns=3;s="X"."Y"')).toBe(true);
    expect(isValidNodeIdString('ns=2;s=PLC1.Tag')).toBe(true);
    expect(isValidNodeIdString('ns=3;i=1001')).toBe(true);
  });

  it('từ chối dạng sai', () => {
    expect(isValidNodeIdString('s="X"')).toBe(false);
    expect(isValidNodeIdString('ns=3;s=')).toBe(false);
    expect(isValidNodeIdString('ns=3;i=abc')).toBe(false);
    expect(isValidNodeIdString('ns=x;s=A')).toBe(false);
    expect(isValidNodeIdString('')).toBe(false);
  });
});

describe('buildNodeIdMap', () => {
  it('s7-1500: dựng map cho nhiều tag', () => {
    const r = buildNodeIdMap(
      [
        { tagName: 'START_PB', controller: 'PLC1' },
        { tagName: 'DB_Motor.M01.Start', controller: 'PLC1' },
      ],
      { scheme: 's7-1500', namespaceIndex: 3 },
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.nodeIds.get('START_PB')).toBe('ns=3;s="START_PB"');
    expect(r.nodeIds.get('DB_Motor.M01.Start')).toBe('ns=3;s="DB_Motor"."M01"."Start"');
  });

  it('vcs: dựng map theo controller', () => {
    const r = buildNodeIdMap([{ tagName: 'START_PB', controller: 'PLC1' }], {
      scheme: 'vcs',
      namespaceIndex: 2,
    });
    expect(r.diagnostics).toEqual([]);
    expect(r.nodeIds.get('START_PB')).toBe('ns=2;s=PLC1.START_PB');
  });

  it('ghi đè thắng nodeId tự sinh', () => {
    const r = buildNodeIdMap(
      [{ tagName: 'START_PB', controller: 'PLC1', override: 'ns=3;s="Custom"."PB"' }],
      { scheme: 's7-1500', namespaceIndex: 3 },
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.nodeIds.get('START_PB')).toBe('ns=3;s="Custom"."PB"');
  });

  it('ghi đè dạng i= được chấp nhận', () => {
    const r = buildNodeIdMap(
      [{ tagName: 'T1', controller: 'PLC1', override: 'ns=3;i=1001' }],
      { scheme: 's7-1500', namespaceIndex: 3 },
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.nodeIds.get('T1')).toBe('ns=3;i=1001');
  });

  it('ghi đè sai định dạng → COM-E001, tag bị bỏ', () => {
    const r = buildNodeIdMap(
      [
        { tagName: 'BAD', controller: 'PLC1', override: 'not-a-nodeid' },
        { tagName: 'OK', controller: 'PLC1' },
      ],
      { scheme: 's7-1500', namespaceIndex: 3 },
    );
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.code).toBe('COM-E001');
    expect(r.nodeIds.has('BAD')).toBe(false);
    expect(r.nodeIds.get('OK')).toBe('ns=3;s="OK"');
  });

  it('hai tag cùng ghi đè một nodeId → COM-E010, tag sau bị bỏ', () => {
    const r = buildNodeIdMap(
      [
        { tagName: 'A', controller: 'PLC1', override: 'ns=3;s="Same"' },
        { tagName: 'B', controller: 'PLC1', override: 'ns=3;s="Same"' },
      ],
      { scheme: 's7-1500', namespaceIndex: 3 },
    );
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.code).toBe('COM-E010');
    expect(r.nodeIds.get('A')).toBe('ns=3;s="Same"');
    expect(r.nodeIds.has('B')).toBe(false);
  });

  it('ghi đè trùng nodeId tự sinh của tag khác → COM-E010', () => {
    const r = buildNodeIdMap(
      [
        { tagName: 'B', controller: 'PLC1' },
        { tagName: 'A', controller: 'PLC1', override: 'ns=3;s="B"' },
      ],
      { scheme: 's7-1500', namespaceIndex: 3 },
    );
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.code).toBe('COM-E010');
    expect(r.nodeIds.get('B')).toBe('ns=3;s="B"');
    expect(r.nodeIds.has('A')).toBe(false);
  });

  it('tên tag có đoạn rỗng (A..B) → COM-E001', () => {
    const r = buildNodeIdMap([{ tagName: 'A..B', controller: 'PLC1' }], {
      scheme: 's7-1500',
      namespaceIndex: 3,
    });
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]?.code).toBe('COM-E001');
    expect(r.nodeIds.size).toBe(0);
  });
});

describe('opcuaBrowsePath (P4.6)', () => {
  it('s7-1500: Q + tag DB → PLC1/Outputs/DB_Motor/RUN_CMD', () => {
    expect(opcuaBrowsePath('s7-1500', 'PLC1', 'Q', 'DB_Motor.RUN_CMD')).toBe(
      'PLC1/Outputs/DB_Motor/RUN_CMD',
    );
  });

  it('s7-1500: I + tag đơn → PLC1/Inputs/START_PB', () => {
    expect(opcuaBrowsePath('s7-1500', 'PLC1', 'I', 'START_PB')).toBe('PLC1/Inputs/START_PB');
  });

  it('vcs: có tiền tố VCS/', () => {
    expect(opcuaBrowsePath('vcs', 'PLC1', 'Q', 'START_PB')).toBe('VCS/PLC1/Outputs/START_PB');
  });

  it('M/DB → Memory/DataBlocks', () => {
    expect(opcuaBrowsePath('s7-1500', 'PLC1', 'M', 'M_Flag')).toBe('PLC1/Memory/M_Flag');
    expect(opcuaBrowsePath('s7-1500', 'PLC1', 'DB', 'DB_Motor')).toBe('PLC1/DataBlocks/DB_Motor');
  });
});
