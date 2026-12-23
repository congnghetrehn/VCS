// Test faceplate lõi thuần (P6.4.5 Q1–Q3=A): 7 template, binding MEM,
// lý do chỉ-đọc từng lệnh, validate lệnh/confirm, trạng thái, pen trend,
// onClick openFaceplate schema/validate/stringify.
import { describe, expect, it } from 'vitest';
import {
  FACEPLATE_KINDS,
  deriveFaceplateStatus,
  faceplateKindForModel,
  faceplateTrendPens,
  resolveFaceplate,
  validateFaceplateCommand,
  type FaceplateTagInfo,
} from './faceplate.js';
import { parseHmiScreen } from './schemas.js';
import { stringifyScreen } from './stringify.js';
import { validateScreen } from './validate.js';

const boolFree: FaceplateTagInfo = { type: 'bool', writable: true, area: 'M' };
const numFree: FaceplateTagInfo = { type: 'number', writable: true, area: 'DB' };
const tags: Record<string, FaceplateTagInfo> = {
  RUN_FB: { type: 'bool', writable: false, area: 'I' },
  OVL_OK: { type: 'bool', writable: false, area: 'I' },
  CUR: { type: 'number', writable: false, area: 'I' },
  HMI_START: boolFree,
  HMI_STOP: boolFree,
  HMI_AUTO: boolFree,
  HMI_MAN: boolFree,
  HMI_RESET: boolFree,
  HMI_SP: numFree,
};

function motor(signals: Record<string, string>, role: 'engineer' | 'trainee' | 'witness' | 'instructor' | null = 'engineer') {
  const r = resolveFaceplate({ id: 'M01', model: 'motor_dol', signals }, tags, role);
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics));
  return r.faceplate;
}

describe('template + suy kind', () => {
  it('đủ 7 kind, model plant ánh xạ đúng, model lạ không đoán', () => {
    expect(FACEPLATE_KINDS).toEqual(['motor', 'motor_vfd', 'valve_onoff', 'valve_ctrl', 'analog', 'pid', 'group']);
    expect(faceplateKindForModel('motor_dol')).toBe('motor');
    expect(faceplateKindForModel('conveyor_simple')).toBe('motor');
    expect(faceplateKindForModel('damper')).toBe('valve_ctrl');
    expect(faceplateKindForModel('silo_bin')).toBe('analog');
    expect(faceplateKindForModel('unknown_model')).toBeUndefined();
    const r = resolveFaceplate({ id: 'X1', model: 'unknown_model', signals: {} }, tags, 'engineer');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0]?.code).toBe('HMI-E009');
  });

  it('mỗi kind resolve được với signals tối thiểu', () => {
    const cases = [
      { id: 'M01', model: 'motor_dol', signals: { runFb: 'RUN_FB' } },
      { id: 'V01', model: 'motor_vfd', signals: { runFb: 'RUN_FB' } },
      { id: 'XV01', model: 'valve_onoff', signals: {} },
      { id: 'FCV01', model: 'valve_ctrl', signals: {} },
      { id: 'TT01', model: 'analog_sensor', signals: { raw: 'CUR' } },
      { id: 'PID01', model: 'pid', signals: { pv: 'CUR', hmiSetpoint: 'HMI_SP' } },
      { id: 'G01', model: 'group', signals: { hmiStart: 'HMI_START' }, members: ['M01'] },
    ];
    for (const eq of cases) {
      const r = resolveFaceplate(eq, tags, 'engineer');
      expect(r.ok, eq.id).toBe(true);
    }
  });
});

describe('binding MEM + chỉ-đọc kèm lý do (Q2/Q3)', () => {
  it('thiếu MEM (fixture motor-interlock) → mọi lệnh khóa missing-mem-role, hiển thị vẫn bind', () => {
    const fp = motor({ runCmd: 'RUN_CMD', runFb: 'RUN_FB', overloadOk: 'OVL_OK' });
    expect(fp.readOnly).toBe(true);
    expect(fp.commands.every((c) => !c.enabled && c.reason === 'missing-mem-role')).toBe(true);
    expect(fp.commands[0]?.reasonText?.vi).toContain('hmiStart');
    expect(fp.displays.find((d) => d.role === 'runFb')?.tag).toBe('RUN_FB');
    expect(fp.displays.find((d) => d.role === 'ready')?.tag).toBeUndefined();
  });

  it('có MEM free đúng kiểu → engineer/trainee lệnh được, witness/instructor khóa role-not-allowed', () => {
    const signals = { runFb: 'RUN_FB', hmiStart: 'HMI_START', hmiStop: 'HMI_STOP' };
    for (const role of ['engineer', 'trainee', null] as const) {
      const fp = motor(signals, role);
      expect(fp.commands.find((c) => c.id === 'start')?.enabled, String(role)).toBe(true);
      expect(fp.readOnly).toBe(false);
    }
    for (const role of ['witness', 'instructor'] as const) {
      const fp = motor(signals, role);
      expect(fp.commands.every((c) => !c.enabled && c.reason === 'role-not-allowed'), role).toBe(true);
      expect(fp.readOnly).toBe(true);
    }
  });

  it('tag MEM lạ / không writable / sai kiểu → khóa đúng lý do từng lệnh', () => {
    const fp = motor({ hmiStart: 'NOPE', hmiStop: 'RUN_FB', hmiAuto: 'HMI_SP' });
    expect(fp.commands.find((c) => c.id === 'start')?.reason).toBe('tag-missing');
    expect(fp.commands.find((c) => c.id === 'stop')?.reason).toBe('tag-not-writable');
    expect(fp.commands.find((c) => c.id === 'auto')?.reason).toBe('tag-type-mismatch');
  });
});

describe('validate lệnh + confirm nguy hiểm', () => {
  const fp = motor({ runFb: 'RUN_FB', hmiStart: 'HMI_START', hmiStop: 'HMI_STOP' });

  it('start nguy hiểm thiếu confirm → HMI-E009; có confirm → pulse 500ms đúng tag MEM', () => {
    const no = validateFaceplateCommand(fp, 'start', undefined, false);
    expect(no.ok).toBe(false);
    if (!no.ok) expect(no.diagnostics[0]?.code).toBe('HMI-E009');
    const yes = validateFaceplateCommand(fp, 'start', undefined, true);
    expect(yes.ok).toBe(true);
    if (yes.ok) expect(yes.writes).toEqual([{ tag: 'HMI_START', value: true, pulseMs: 500 }]);
  });

  it('stop không cần confirm; lệnh khóa/lạ/giá trị sai bị từ chối', () => {
    expect(validateFaceplateCommand(fp, 'stop', undefined, false).ok).toBe(true);
    expect(validateFaceplateCommand(fp, 'reset', undefined, true).ok).toBe(false);
    expect(validateFaceplateCommand(fp, 'jump', undefined, true).ok).toBe(false);
    expect(validateFaceplateCommand(fp, 'stop', false, false).ok).toBe(false);
  });

  it('setpoint VFD kiểm dải 0–100 + confirm; pid dùng spMin/spMax params', () => {
    const vfd = resolveFaceplate(
      { id: 'V01', model: 'motor_vfd', signals: { hmiSetpoint: 'HMI_SP' } }, tags, 'trainee',
    );
    if (!vfd.ok) throw new Error('vfd');
    expect(validateFaceplateCommand(vfd.faceplate, 'setpoint', 50, false).ok).toBe(false);
    expect(validateFaceplateCommand(vfd.faceplate, 'setpoint', 101, true).ok).toBe(false);
    const ok = validateFaceplateCommand(vfd.faceplate, 'setpoint', 50, true);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.writes).toEqual([{ tag: 'HMI_SP', value: 50 }]);

    const pid = resolveFaceplate(
      { id: 'PID01', model: 'pid', signals: { pv: 'CUR', hmiSetpoint: 'HMI_SP' }, params: { spMin: 10, spMax: 90, unit: '°C' } },
      tags, 'engineer',
    );
    if (!pid.ok) throw new Error('pid');
    expect(pid.faceplate.unit).toBe('°C');
    expect(validateFaceplateCommand(pid.faceplate, 'setpoint', 5, false).ok).toBe(false);
    expect(validateFaceplateCommand(pid.faceplate, 'setpoint', 50, false).ok).toBe(true);
  });
});

describe('trạng thái + pen trend', () => {
  it('motor chạy/dừng/trip/unknown không đoán', () => {
    const fp = motor({ runFb: 'RUN_FB', overloadOk: 'OVL_OK', currentFb: 'CUR' });
    expect(deriveFaceplateStatus(fp, { runFb: true, overloadOk: true }).code).toBe('running');
    expect(deriveFaceplateStatus(fp, { runFb: false, overloadOk: true }).code).toBe('stopped');
    expect(deriveFaceplateStatus(fp, { runFb: false, overloadOk: false }).code).toBe('fault');
    expect(deriveFaceplateStatus(fp, {}).code).toBe('unknown');
    expect(faceplateTrendPens(fp).map((p) => p.tag)).toEqual(['RUN_FB', 'CUR']);
  });

  it('valve cả hai limit = fault; analog vượt HH; pid auto/man', () => {
    const valve = resolveFaceplate({ id: 'XV01', model: 'valve_onoff', signals: {} }, tags, 'engineer');
    if (!valve.ok) throw new Error('valve');
    expect(deriveFaceplateStatus(valve.faceplate, { openLs: true, closedLs: true }).code).toBe('fault');
    expect(deriveFaceplateStatus(valve.faceplate, { openLs: false, closedLs: false }).code).toBe('moving');

    const analog = resolveFaceplate(
      { id: 'TT01', model: 'analog_sensor', signals: { raw: 'CUR' }, params: { hi: 80, hiHi: 95, unit: '°C' } },
      tags, 'engineer',
    );
    if (!analog.ok) throw new Error('analog');
    expect(analog.faceplate.displays[0]?.role).toBe('raw');
    expect(deriveFaceplateStatus(analog.faceplate, { raw: 96 }).code).toBe('alarm-hh-ll');
    expect(deriveFaceplateStatus(analog.faceplate, { raw: 50 }).code).toBe('normal');

    const pid = resolveFaceplate({ id: 'PID01', model: 'pid', signals: { pv: 'CUR' } }, tags, 'engineer');
    if (!pid.ok) throw new Error('pid');
    expect(deriveFaceplateStatus(pid.faceplate, { pv: 50, auto: true }).code).toBe('auto');
    expect(deriveFaceplateStatus(pid.faceplate, { pv: 50, man: true }).code).toBe('man');
  });
});

describe('onClick openFaceplate', () => {
  const screen = (onClick: unknown, equipment?: string) => ({
    schemaVersion: 1, id: 'overview', title: 'Tổng quan',
    widgets: [{
      id: 'sym1', type: 'symbol', x: 0, y: 0, w: 64, h: 64,
      symbol: 'motor', inputs: {}, ...(equipment !== undefined ? { equipment } : {}), onClick,
    }],
  });
  const ctx = { tags: {}, equipment: { M01: { runFb: 'RUN_FB' } }, symbols: {} };

  it('openFaceplate id/true qua schema + validate + stringify tất định', () => {
    for (const [onClick, equipment] of [[{ openFaceplate: 'M01' }, undefined], [{ openFaceplate: true }, 'M01']] as const) {
      const parsed = parseHmiScreen(screen(onClick, equipment));
      expect(parsed.ok).toBe(true);
      // validate cần symbol tồn tại nên chỉ kiểm không có HMI-E009 faceplate.
      const validated = validateScreen(screen(onClick, equipment), ctx);
      expect(validated.diagnostics.filter((d) => d.code === 'HMI-E009')).toEqual([]);
      if (parsed.ok) {
        const once = stringifyScreen(parsed.screen);
        expect(once).toContain('"openFaceplate"');
        const reparsed = parseHmiScreen(JSON.parse(once) as unknown);
        expect(reparsed.ok).toBe(true);
        if (reparsed.ok) expect(stringifyScreen(reparsed.screen)).toBe(once);
      }
    }
  });

  it('openFaceplate thiết bị lạ / true thiếu equipment → HMI-E009', () => {
    const bad = validateScreen(screen({ openFaceplate: 'NOPE' }), ctx);
    expect(bad.diagnostics.some((d) => d.code === 'HMI-E009')).toBe(true);
    const bad2 = validateScreen(screen({ openFaceplate: true }), ctx);
    expect(bad2.diagnostics.some((d) => d.code === 'HMI-E009')).toBe(true);
  });
});

describe('probe đối kháng gate P6.4.5', () => {
  it('MEM trỏ tag I free (broker writable) vẫn khóa tag-not-writable', () => {
    const r = resolveFaceplate(
      { id: 'M01', model: 'motor_dol', signals: { hmiStart: 'BTN_START' } },
      { ...tags, BTN_START: { type: 'bool', writable: true, area: 'I' } },
      'engineer',
    );
    if (!r.ok) throw new Error('resolve');
    expect(r.faceplate.commands.find((c) => c.id === 'start')?.reason).toBe('tag-not-writable');
    expect(validateFaceplateCommand(r.faceplate, 'start', undefined, true).ok).toBe(false);
  });

  it('params spMin/spMax không nới dải VFD 0–100; pid dải ngược khóa lệnh', () => {
    const vfd = resolveFaceplate(
      { id: 'V01', model: 'motor_vfd', signals: { hmiSetpoint: 'HMI_SP' }, params: { spMin: -50, spMax: 10000 } },
      tags, 'engineer',
    );
    if (!vfd.ok) throw new Error('vfd');
    expect(vfd.faceplate.commands.find((c) => c.id === 'setpoint')).toMatchObject({ min: 0, max: 100, enabled: true });
    expect(validateFaceplateCommand(vfd.faceplate, 'setpoint', 500, true).ok).toBe(false);

    const pid = resolveFaceplate(
      { id: 'PID01', model: 'pid', signals: { pv: 'CUR', hmiSetpoint: 'HMI_SP' }, params: { spMin: 100, spMax: 0 } },
      tags, 'engineer',
    );
    if (!pid.ok) throw new Error('pid');
    expect(pid.faceplate.commands.find((c) => c.id === 'setpoint')?.reason).toBe('invalid-setpoint-range');
  });

  it('MEM trùng tag giữa các lệnh/role hiển thị → khóa duplicate-mem-tag', () => {
    const fp = motor({ hmiStart: 'HMI_START', hmiStop: 'HMI_START', hmiAuto: 'HMI_AUTO', hmiMan: 'HMI_AUTO' });
    for (const id of ['start', 'stop', 'auto', 'man']) {
      expect(fp.commands.find((c) => c.id === id)?.reason, id).toBe('duplicate-mem-tag');
    }
    const fp2 = motor({ runFb: 'HMI_START', hmiStart: 'HMI_START' });
    expect(fp2.commands.find((c) => c.id === 'start')?.reason).toBe('duplicate-mem-tag');
  });

  it('group pen trend runFb thành viên ≤8 + pulse ms binding giữ nguyên', () => {
    const memberTags = Array.from({ length: 10 }, (_, i) => ({ id: `M${String(i)}`, tag: `RUN_${String(i)}` }));
    const r = resolveFaceplate(
      {
        id: 'GRP1', model: 'group', kind: 'group',
        signals: { hmiStart: 'HMI_START' }, members: memberTags.map((m) => m.id),
        memberTags, commandPulseMs: { hmiStart: 200 },
      },
      tags, 'engineer',
    );
    if (!r.ok) throw new Error('group');
    expect(faceplateTrendPens(r.faceplate)).toHaveLength(8);
    expect(faceplateTrendPens(r.faceplate)[0]?.tag).toBe('RUN_0');
    const yes = validateFaceplateCommand(r.faceplate, 'start', undefined, true);
    expect(yes.ok).toBe(true);
    if (yes.ok) expect(yes.writes).toEqual([{ tag: 'HMI_START', value: true, pulseMs: 200 }]);
  });
});
