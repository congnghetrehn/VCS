// Test autobind (M4 §11.5).
import { describe, expect, it } from 'vitest';
import { autobindInputs, resolveWidgetInputs } from './autobind.js';

const CRUSHER_ROLES = {
  runFb: 'RUN_FB_CR01',
  overloadOk: 'OVERLOAD_OK_CR01',
  vfdFaultOk: 'VFD_FAULT_OK_CR01',
  speedFb: 'SPEED_FB_CR01',
  zeroSpeed: 'ZERO_SPEED_CR01',
};

describe('autobindInputs (§11.5)', () => {
  it('motor (fixture crusher): run + fault = not overloadOk', () => {
    expect(autobindInputs('motor', 'CR01', CRUSHER_ROLES)).toEqual({
      run: '$CR01.runFb',
      fault: 'not $CR01.overloadOk',
    });
  });

  it('P4.8 (F2): motor/motor_vfd bind ready ← ready (§11.5); không có role thì bỏ trống', () => {
    expect(autobindInputs('motor', 'M1', { runFb: 'RUN_M1', ready: 'READY_M1' })).toEqual({
      run: '$M1.runFb',
      ready: '$M1.ready',
    });
    expect(autobindInputs('motor_vfd', 'M1', { runFb: 'RUN_M1', speedFb: 'SPD_M1', ready: 'READY_M1' })).toEqual({
      run: '$M1.runFb',
      speed: '$M1.speedFb',
      ready: '$M1.ready',
    });
    // Không có role ready → không bind ready (không lỗi).
    expect(autobindInputs('motor', 'CR01', CRUSHER_ROLES)).not.toHaveProperty('ready');
  });

  it('motor.fault fallback: faultTag → vfdFaultOk → không có thì bỏ trống', () => {
    expect(autobindInputs('motor', 'M1', { faultTag: 'FAULT_M1' })).toEqual({ fault: '$M1.faultTag' });
    expect(autobindInputs('motor', 'M1', { vfdFaultOk: 'VFD_OK_M1' })).toEqual({ fault: 'not $M1.vfdFaultOk' });
    expect(autobindInputs('motor', 'M1', {})).toEqual({});
  });

  it('motor_vfd + fan + pump + conveyor theo role thật', () => {
    expect(autobindInputs('motor_vfd', 'CR01', CRUSHER_ROLES)).toEqual({
      run: '$CR01.runFb',
      fault: 'not $CR01.overloadOk',
      speed: '$CR01.speedFb',
    });
    expect(autobindInputs('conveyor', 'CV01', CRUSHER_ROLES)).toEqual({
      run: '$CV01.runFb',
      fault: 'not $CV01.overloadOk',
      zeroSpeed: '$CV01.zeroSpeed',
    });
    expect(autobindInputs('pump', 'P1', { runFb: 'RUN_P1' })).toEqual({ run: '$P1.runFb' });
  });

  it('valve_onoff: open/closed theo openLs/closedLs (spec §11.5)', () => {
    expect(autobindInputs('valve_onoff', 'V1', { openLs: 'OPEN_V1', closedLs: 'CLOSED_V1' })).toEqual({
      open: '$V1.openLs',
      closed: '$V1.closedLs',
    });
    expect(autobindInputs('valve_onoff', 'V1', { openLs: 'OPEN_V1' })).toEqual({ open: '$V1.openLs' });
  });

  it('valve_ctrl: pos theo posFb; silo/tank: high/low theo highLs/lowLs, level KHÔNG bind', () => {
    expect(autobindInputs('valve_ctrl', 'V2', { posFb: 'POS_V2' })).toEqual({ pos: '$V2.posFb' });
    expect(autobindInputs('silo', 'S1', { highLs: 'HIGH_S1', lowLs: 'LOW_S1' })).toEqual({
      high: '$S1.highLs',
      low: '$S1.lowLs',
    });
    expect(autobindInputs('tank', 'T1', {})).toEqual({});
  });

  it('instrument: value theo raw, alarm theo alarm; switch: active theo di rồi active', () => {
    expect(autobindInputs('instrument', 'I1', { raw: 'RAW_I1', alarm: 'ALM_I1' })).toEqual({
      value: '$I1.raw',
      alarm: '$I1.alarm',
    });
    expect(autobindInputs('switch', 'S1', { di: 'DI_S1' })).toEqual({ active: '$S1.di' });
    expect(autobindInputs('switch', 'S1', { active: 'ACT_S1' })).toEqual({ active: '$S1.active' });
  });

  it('symbol lạ → {} (không lỗi)', () => {
    expect(autobindInputs('custom-thing', 'X1', CRUSHER_ROLES)).toEqual({});
  });

  it('role lạ trong equipment không ảnh hưởng (chỉ role trong bảng mới bind)', () => {
    expect(autobindInputs('motor', 'CR01', { runCmd: 'RUN_CMD', pullCord: 'PULL' })).toEqual({});
  });
});

describe('resolveWidgetInputs', () => {
  it('tường minh thắng autobind; không equipment → chỉ tường minh', () => {
    expect(resolveWidgetInputs('motor', 'CR01', CRUSHER_ROLES, { run: 'MANUAL_RUN' })).toEqual({
      run: 'MANUAL_RUN',
      fault: 'not $CR01.overloadOk',
    });
    expect(resolveWidgetInputs('motor', undefined, undefined, { run: 'X' })).toEqual({ run: 'X' });
  });
});
