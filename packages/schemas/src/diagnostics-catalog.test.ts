// Test DiagnosticCatalog (M0 §4.1).
import { describe, expect, it } from 'vitest';
import { COM_CATALOG, HMI_CATALOG, IO_CATALOG, PL_CATALOG, PRJ_CATALOG, SCL_CATALOG, VER_CATALOG, TIA_CATALOG, defineDiagnostics } from './diagnostics-catalog.js';

describe('PRJ_CATALOG', () => {
  it('chứa đủ mã M0 §4.5', () => {
    for (const code of [
      'PRJ-E001',
      'PRJ-E002',
      'PRJ-E003',
      'PRJ-E004',
      'PRJ-E005',
      'PRJ-E006',
      'PRJ-E007',
      'PRJ-E010',
      'PRJ-E011',
      'PRJ-E012',
      'PRJ-E013',
      'PRJ-E014',
      'PRJ-W001',
      'PRJ-W002',
      'SIM-W001',
      'SIM-E001',
      'SIM-E002',
      'SIM-E003',
      'TAG-E001',
      'TAG-E002',
      'TAG-E003',
      'WS-E001',
      'WS-E002',
    ]) {
      expect(PRJ_CATALOG.has(code), code).toBe(true);
    }
  });

  it('mỗi mã có severity + title', () => {
    for (const [code, info] of PRJ_CATALOG.entries()) {
      expect(['error', 'warning', 'info']).toContain(info.severity);
      expect(info.title.length, code).toBeGreaterThan(0);
    }
  });

  it('PRJ-E003 là error, PRJ-W001 là warning', () => {
    expect(PRJ_CATALOG.get('PRJ-E003')?.severity).toBe('error');
    expect(PRJ_CATALOG.get('PRJ-W001')?.severity).toBe('warning');
  });

  it('mã chưa đăng ký → undefined', () => {
    expect(PRJ_CATALOG.get('PRJ-E999')).toBeUndefined();
  });
});

describe('SCL_CATALOG (P1.2, M1 §4.4)', () => {
  it('chứa đủ 5 mã SCL (P1.2) + 13 mã P1.3 (codes() sort theo bảng chữ cái)', () => {
    expect(SCL_CATALOG.codes()).toEqual([
      'SCL-L001',
      'SCL-P001',
      'SCL-P002',
      'SCL-P003',
      'SCL-S020',
      'SCL-T001',
      'SCL-T002',
      'SCL-T003',
      'SCL-T004',
      'SCL-T005',
      'SCL-T006',
      'SCL-T007',
      'SCL-T008',
      'SCL-T009',
      'SCL-T010',
      'SCL-T011',
      'SCL-U001',
      'SCL-W001',
    ]);
  });

  it('mỗi mã có severity + title', () => {
    for (const [code, info] of SCL_CATALOG.entries()) {
      expect(['error', 'warning', 'info']).toContain(info.severity);
      expect(info.title.length, code).toBeGreaterThan(0);
    }
  });

  it('SCL-L001/P001/P002/P003/U001/T001–T011/S020 đều là error, W001 là warning', () => {
    for (const code of [
      'SCL-L001',
      'SCL-P001',
      'SCL-P002',
      'SCL-P003',
      'SCL-U001',
      'SCL-T001',
      'SCL-T002',
      'SCL-T003',
      'SCL-T004',
      'SCL-T005',
      'SCL-T006',
      'SCL-T007',
      'SCL-T008',
      'SCL-T009',
      'SCL-T010',
      'SCL-T011',
      'SCL-S020',
    ]) {
      expect(SCL_CATALOG.get(code)?.severity, code).toBe('error');
    }
    expect(SCL_CATALOG.get('SCL-W001')?.severity).toBe('warning');
  });

  it('mã chưa đăng ký → undefined', () => {
    expect(SCL_CATALOG.get('SCL-X001')).toBeUndefined();
  });
});

describe('defineDiagnostics', () => {
  it('đăng ký thêm mã cho milestone sau', () => {
    const cat = defineDiagnostics({
      'IO-E001': { severity: 'error', title: 'Lỗi IO mẫu' },
    });
    expect(cat.has('IO-E001')).toBe(true);
    expect(cat.codes()).toEqual(['IO-E001']);
  });
});

describe('IO_CATALOG (M2 §8.7, P2.6)', () => {
  it('chứa đủ 15 mã IO-*', () => {
    expect(IO_CATALOG.codes()).toEqual([
      'IO-E001',
      'IO-E002',
      'IO-E003',
      'IO-E010',
      'IO-E011',
      'IO-E012',
      'IO-E013',
      'IO-I001',
      'IO-W001',
      'IO-W002',
      'IO-W003',
      'IO-W010',
      'IO-W020',
      'IO-W030',
      'IO-W040',
    ]);
  });

  it('mức độ theo spec §8.7: E* error, W* warning, I001 info', () => {
    for (const code of ['IO-E001', 'IO-E002', 'IO-E003', 'IO-E010', 'IO-E011', 'IO-E012', 'IO-E013']) {
      expect(IO_CATALOG.get(code)?.severity, code).toBe('error');
    }
    for (const code of ['IO-W001', 'IO-W002', 'IO-W003', 'IO-W010', 'IO-W020', 'IO-W030', 'IO-W040']) {
      expect(IO_CATALOG.get(code)?.severity, code).toBe('warning');
    }
    expect(IO_CATALOG.get('IO-I001')?.severity).toBe('info');
  });

  it('mỗi mã có severity + title + hint', () => {
    for (const [code, info] of IO_CATALOG.entries()) {
      expect(info.title.length, code).toBeGreaterThan(0);
      expect(info.hint?.length, code).toBeGreaterThan(0);
    }
  });
});

describe('PL-W010 (M2 §9.4, P2.6, OQ-359)', () => {
  it('PL_CATALOG có PL-W010 warning (spec đã định nghĩa, P2.6 đăng ký)', () => {
    expect(PL_CATALOG.get('PL-W010')?.severity).toBe('warning');
    expect(PL_CATALOG.get('PL-W010')?.title).toContain('re-import');
  });
});

describe('COM_CATALOG (M4 §15, P4.1)', () => {
  it('COM-W020 + COM-W030 là warning, có title + hint', () => {
    for (const code of ['COM-W020', 'COM-W030']) {
      const info = COM_CATALOG.get(code);
      expect(info, code).toBeDefined();
      expect(info?.severity).toBe('warning');
      expect(info?.title.length).toBeGreaterThan(0);
      expect(info?.hint?.length).toBeGreaterThan(0);
    }
  });
});

describe('COM-I001 (OQ-414 điểm 22, T-OQ-007)', () => {
  it('hint tổng quát cho mọi adapter + OPC UA server, không chỉ Modbus client', () => {
    const info = COM_CATALOG.get('COM-I001');
    expect(info?.severity).toBe('info');
    expect(info?.hint).toContain('OPC UA');
    expect(info?.hint).not.toContain('Modbus client');
  });
});

describe('VER_CATALOG (VF-§8, P5.1b — mã chốt 2026-12-05, OQ-424 ĐÃ ĐÓNG)', () => {
  it('chứa đủ 3 mã VER-* (E001/E002/W001)', () => {
    expect(VER_CATALOG.codes()).toEqual(['VER-E001', 'VER-E002', 'VER-W001']);
  });

  it('mức độ: E001/E002 error, W001 warning; mỗi mã có title + hint', () => {
    expect(VER_CATALOG.get('VER-E001')?.severity).toBe('error');
    expect(VER_CATALOG.get('VER-E002')?.severity).toBe('error');
    expect(VER_CATALOG.get('VER-W001')?.severity).toBe('warning');
    for (const [code, info] of VER_CATALOG.entries()) {
      expect(info.title.length, code).toBeGreaterThan(0);
      expect(info.hint?.length, code).toBeGreaterThan(0);
    }
  });
});

describe('HMI_CATALOG (M4 §15, P4.7)', () => {
  it('chứa đủ 11 mã HMI (E001–E009, W001–W002; E007 P6.4.3, E008 P6.4.4, E009 P6.4.5) + 4 mã HMI-EXPORT-* (P4.8)', () => {
    expect(HMI_CATALOG.codes()).toEqual([
      'HMI-E001',
      'HMI-E002',
      'HMI-E003',
      'HMI-E004',
      'HMI-E005',
      'HMI-E006',
      'HMI-E007',
      'HMI-E008',
      'HMI-E009',
      'HMI-EXPORT-001',
      'HMI-EXPORT-002',
      'HMI-EXPORT-003',
      'HMI-EXPORT-004',
      'HMI-W001',
      'HMI-W002',
    ]);
  });

  it('mức độ theo spec §15: E* error, W* warning; mỗi mã có title + hint', () => {
    for (const code of ['HMI-E001', 'HMI-E002', 'HMI-E003', 'HMI-E004', 'HMI-E005', 'HMI-E006', 'HMI-E007', 'HMI-E008', 'HMI-E009']) {
      expect(HMI_CATALOG.get(code)?.severity, code).toBe('error');
    }
    for (const code of ['HMI-EXPORT-001', 'HMI-EXPORT-002', 'HMI-EXPORT-003', 'HMI-EXPORT-004']) {
      expect(HMI_CATALOG.get(code)?.severity, code).toBe('error');
    }
    for (const code of ['HMI-W001', 'HMI-W002']) {
      expect(HMI_CATALOG.get(code)?.severity, code).toBe('warning');
    }
    for (const [code, info] of HMI_CATALOG.entries()) {
      expect(info.title.length, code).toBeGreaterThan(0);
      expect(info.hint?.length, code).toBeGreaterThan(0);
    }
  });
});

describe('TIA_CATALOG (M5 §8/§15, P5.6)', () => {
  it('chứa đủ 2 mã TIA-* (E010 online, W010 bỏ qua đối tượng)', () => {
    expect(TIA_CATALOG.codes()).toEqual(['TIA-E010', 'TIA-W010']);
  });

  it('mức độ: E010 error, W010 warning; mỗi mã có title + hint', () => {
    expect(TIA_CATALOG.get('TIA-E010')?.severity).toBe('error');
    expect(TIA_CATALOG.get('TIA-W010')?.severity).toBe('warning');
    for (const [code, info] of TIA_CATALOG.entries()) {
      expect(info.title.length, code).toBeGreaterThan(0);
      expect(info.hint?.length, code).toBeGreaterThan(0);
    }
  });
});

describe('Catalog M6 P6.0.2 (STO/JOB/AUTH/WA/PJ)', () => {
  it('đủ mã + mức độ + title/hint từng mã', async () => {
    const { STO_CATALOG, JOB_CATALOG, AUTH_CATALOG, WA_CATALOG, PJ_CATALOG } =
      await import('./diagnostics-catalog.js');
    expect(STO_CATALOG.codes()).toEqual(['STO-E001', 'STO-E002', 'STO-E003', 'STO-E004', 'STO-W001']);
    expect(JOB_CATALOG.codes()).toEqual(['JOB-E001', 'JOB-E002', 'JOB-E003']);
    expect(AUTH_CATALOG.codes()).toEqual(['AUTH-E001', 'AUTH-E002', 'AUTH-E003', 'AUTH-E004', 'AUTH-W001']);
    expect(WA_CATALOG.codes()).toEqual(['WA-E001', 'WA-E002', 'WA-W001']);
    expect(PJ_CATALOG.codes()).toEqual([
      'PJ-E001', 'PJ-E002', 'PJ-E003', 'PJ-E004', 'PJ-E005', 'PJ-E006',
      'PJ-E007', 'PJ-E008', 'PJ-E009', 'PJ-E010', 'PJ-E011', 'PJ-E012',
      'PJ-E013', 'PJ-E014', 'PJ-E015', 'PJ-E016', 'PJ-E017', 'PJ-E018',
      'PJ-W001', 'PJ-W002',
    ]);
    for (const cat of [STO_CATALOG, JOB_CATALOG, AUTH_CATALOG, WA_CATALOG, PJ_CATALOG]) {
      for (const [code, info] of cat.entries()) {
        expect(info.severity, code).toBe(code.includes('-W') ? 'warning' : 'error');
        expect(info.title.length, code).toBeGreaterThan(0);
        expect(info.hint?.length, code).toBeGreaterThan(0);
      }
    }
  });
});

describe('PID_CATALOG (P6.2.2)', () => {
  it('PID-E001 error + PID-W001 warning, đủ title/hint', async () => {
    const { PID_CATALOG } = await import('./diagnostics-catalog.js');
    expect(PID_CATALOG.codes()).toEqual(['PID-E001', 'PID-W001']);
    expect(PID_CATALOG.get('PID-E001')?.severity).toBe('error');
    expect(PID_CATALOG.get('PID-W001')?.severity).toBe('warning');
    for (const [code, info] of PID_CATALOG.entries()) {
      expect(info.title.length, code).toBeGreaterThan(0);
      expect(info.hint?.length, code).toBeGreaterThan(0);
    }
  });
});
