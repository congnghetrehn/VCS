// Test P7.0 signal-contract v1 + role registry r1.0 (M7 §5,
// docs/plans/P7.0.md §10). Golden converter tính tay: raw 0/13824/
// 27648 → 0/5/10 bar; encode 5 bar → 13824, 2.5 bar → 6912.
import { describe, expect, it } from 'vitest';
import { SIG_CATALOG } from './diagnostics-catalog.js';
import {
  ROLE_REGISTRY_R1,
  decodeSignal,
  encodeSignal,
  getSignalRole,
  mapModelState,
  migrateSignalContract,
  parseSignalContract,
  resolveSignalState,
  semanticRoleFor,
  validateElementAssembly,
  validateRoleRegistry,
  validateSignalBindings,
  validateSignalContract,
  validateSignalSources,
  validateStateProfile,
  type SignalContract,
  type StateProfile,
} from './signal-contract.js';
import { MOTOR_DOL_PROFILE, SIGNAL_FIXTURES, SYNTHETIC_MOTOR_ELEMENT } from './signal-fixtures.js';

const pressure = SIGNAL_FIXTURES['pressureSensor']?.contracts[0] as SignalContract;
const codes = (ds: readonly { code: string }[]): string[] => ds.map((d) => d.code);

describe('role registry r1.0', () => {
  it('registry đóng băng hợp lệ, version tách schema', () => {
    expect(ROLE_REGISTRY_R1.registryVersion).toBe('1.0.0');
    expect(validateRoleRegistry(ROLE_REGISTRY_R1, { sourcePack: 'core' })).toEqual([]);
    expect(getSignalRole('motor.runFeedback')?.direction).toBe('plantToController');
    expect(getSignalRole('valve.faultHealthy')).toBeUndefined();
    expect(getSignalRole('valve.faultActive')?.trueMeans?.en).toContain('active');
  });

  it('modelRoleMap: model cố định + tổng quát unclassified + MEM', () => {
    expect(semanticRoleFor('motor_dol', 'runFb')).toBe('motor.runFeedback');
    expect(semanticRoleFor('motor_dol', 'overloadOk')).toBe('motor.overloadHealthy');
    expect(semanticRoleFor('valve_onoff', 'fault')).toBe('valve.faultActive');
    expect(semanticRoleFor('damper', 'posFb')).toBe('valve.positionFeedback');
    expect(semanticRoleFor('analog_sensor', 'raw')).toBe('unclassified');
    expect(semanticRoleFor('switch_di', 'di')).toBe('unclassified');
    expect(semanticRoleFor('motor_dol', 'hmiStart')).toBe('hmi.startRequest');
    expect(semanticRoleFor('unknown_model', 'x')).toBe('unclassified');
  });

  it('SIG-E001 namespace chưa đăng ký, SIG-E002 trùng, SIG-E004 pack non-core', () => {
    const badNs = structuredClone(ROLE_REGISTRY_R1);
    badNs.roles.push({
      ...badNs.roles[0]!,
      id: 'foo.bar',
      family: 'foo',
    });
    expect(codes(validateRoleRegistry(badNs))).toContain('SIG-E001');
    const dup = structuredClone(ROLE_REGISTRY_R1);
    dup.roles.push({ ...dup.roles[0]! });
    expect(codes(validateRoleRegistry(dup))).toContain('SIG-E002');
    expect(codes(validateRoleRegistry(ROLE_REGISTRY_R1, { sourcePack: 'other' }))).toContain(
      'SIG-E004',
    );
  });

  it('SIG-E003 strict: trường lạ / boolean thiếu trueMeans bị từ chối', () => {
    const extra = { ...structuredClone(ROLE_REGISTRY_R1), extraField: 1 };
    expect(codes(validateRoleRegistry(extra))).toContain('SIG-E003');
    const noTrue = structuredClone(ROLE_REGISTRY_R1);
    delete noTrue.roles[0]!.trueMeans;
    expect(codes(validateRoleRegistry(noTrue))).toContain('SIG-E003');
  });

  it('SIG-E015 đổi nghĩa ID đã phát hành; thêm role minor không lỗi', () => {
    const changed = structuredClone(ROLE_REGISTRY_R1);
    changed.roles[0]!.direction = 'plantToController';
    expect(codes(validateRoleRegistry(changed, { previous: ROLE_REGISTRY_R1 }))).toContain(
      'SIG-E015',
    );
    const added = structuredClone(ROLE_REGISTRY_R1);
    added.registryVersion = '1.1.0';
    added.roles.push({
      id: 'kiln.shellTemperaturePV',
      family: 'kiln',
      valueKind: 'analog',
      direction: 'plantToController',
      semantic: { vi: 'Nhiệt vỏ lò', en: 'Kiln shell temperature' },
      quantity: 'temperature',
      acceptedUnits: ['°C'],
      capabilities: { sceneInitializable: false, generatable: false, faultTransformable: false },
      status: 'active',
    });
    expect(validateRoleRegistry(added, { previous: ROLE_REGISTRY_R1 })).toEqual([]);
  });
});

describe('signal contract v1', () => {
  it('fixture synthetic 5 bộ đều hợp lệ', () => {
    for (const [name, fixture] of Object.entries(SIGNAL_FIXTURES)) {
      for (const c of fixture.contracts) {
        expect(validateSignalContract(c), `${name}:${c.roleId}`).toEqual([]);
        expect(c.provenance.kind).toBe('synthetic');
      }
      expect(validateSignalBindings(fixture.bindings), name).toEqual([]);
    }
  });

  it('SIG-E001 role chưa đăng ký, SIG-E005 lệch kind/direction/owner', () => {
    expect(codes(validateSignalContract({ ...pressure, roleId: 'sensor.unknownPV' }))).toContain(
      'SIG-E001',
    );
    expect(
      codes(validateSignalContract({ ...pressure, direction: 'controllerToPlant' })),
    ).toContain('SIG-E005');
    expect(codes(validateSignalContract({ ...pressure, primaryOwner: 'controller' }))).toContain(
      'SIG-E005',
    );
  });

  it('SIG-E006 thiếu engineering/unit lệch, SIG-E007 range suy biến', () => {
    const noEng = { ...pressure, engineering: undefined };
    expect(codes(validateSignalContract(noEng))).toContain('SIG-E006');
    expect(
      codes(
        validateSignalContract({
          ...pressure,
          engineering: { ...pressure.engineering!, unit: 'psi' },
        }),
      ),
    ).toContain('SIG-E006');
    expect(
      codes(
        validateSignalContract({
          ...pressure,
          engineering: { ...pressure.engineering!, range: { min: 10, max: 10 } },
        }),
      ),
    ).toContain('SIG-E007');
  });

  it('SIG-E008 AF01-like identity raw 0..27648 khai % bị từ chối', () => {
    const af01: SignalContract = {
      schemaVersion: 1,
      roleId: 'drive.speedFeedback',
      valueKind: 'analog',
      direction: 'plantToController',
      engineering: { type: 'Real', unit: '%', range: { min: 0, max: 100 } },
      raw: { type: 'Int', range: { min: 0, max: 27648 } },
      conversion: { kind: 'identity', rounding: 'adapterM2' },
      provenance: { kind: 'synthetic', reference: 'AF01-like probe' },
    };
    expect(codes(validateSignalContract(af01))).toContain('SIG-E008');
  });

  it('A2: extension mustUnderstand:false bỏ qua có ghi nhận; true → SIG-E013', () => {
    const ok = parseSignalContract({
      ...pressure,
      extensions: [{ id: 'x-note', mustUnderstand: false, data: { a: 1 } }],
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.ignoredExtensions).toEqual(['x-note']);
    const bad = parseSignalContract({
      ...pressure,
      extensions: [{ id: 'x-new-field', mustUnderstand: true }],
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(codes(bad.diagnostics)).toContain('SIG-E013');
    expect(codes(validateSignalContract({ ...pressure, schemaVersion: 2 }))).toContain('SIG-E013');
    expect(migrateSignalContract(pressure).ok).toBe(true);
    expect(migrateSignalContract({ ...pressure, schemaVersion: 0 }).ok).toBe(false);
  });

  it('strict: invert ở contract/binding bị từ chối (polarity M2)', () => {
    expect(validateSignalContract({ ...pressure, invert: true }).length).toBeGreaterThan(0);
    expect(
      codes(
        validateSignalBindings([
          { equipmentId: 'EQ1', roleId: 'motor.runFeedback', tagName: 'T1', invert: true },
        ]),
      ),
    ).toContain('SIG-E010');
  });
});

describe('converter thuần', () => {
  it('golden tính tay 0/13824/27648 → 0/5/10 bar và encode ngược', () => {
    expect(decodeSignal(pressure, 0)).toEqual({ ok: true, value: 0 });
    expect(decodeSignal(pressure, 13824)).toEqual({ ok: true, value: 5 });
    expect(decodeSignal(pressure, 27648)).toEqual({ ok: true, value: 10 });
    expect(encodeSignal(pressure, 5)).toEqual({ ok: true, value: 13824 });
    expect(encodeSignal(pressure, 2.5)).toEqual({ ok: true, value: 6912 });
    expect(encodeSignal(pressure, 0)).toEqual({ ok: true, value: 0 });
    expect(encodeSignal(pressure, 10)).toEqual({ ok: true, value: 27648 });
  });

  it('SIG-E009 ngoài dải/NaN/Infinity/sai kiểu/over-range: không clamp', () => {
    for (const raw of [
      -1,
      27649,
      32511,
      -4864,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '13824',
      1.5,
    ]) {
      const r = decodeSignal(pressure, raw);
      expect(r.ok, String(raw)).toBe(false);
      if (!r.ok) expect(r.diagnostic.code).toBe('SIG-E009');
    }
    for (const eng of [-0.1, 10.1, Number.NaN]) {
      expect(encodeSignal(pressure, eng).ok).toBe(false);
    }
  });

  it('round-trip lưới giá trị + rounding Math.round trùng adapter M2', () => {
    // Adapter M2 engToRaw: Math.round(rawMin + (eng-engMin)/span*(rawMax-rawMin))
    // rồi clamp plant; trong dải khai báo hai phép phải bằng nhau.
    for (let i = 0; i <= 40; i++) {
      const eng = i / 4;
      const adapterRaw = Math.round(0 + ((eng - 0) / 10) * 27648);
      expect(encodeSignal(pressure, eng)).toEqual({ ok: true, value: adapterRaw });
      const back = decodeSignal(pressure, adapterRaw);
      expect(back.ok).toBe(true);
      if (back.ok) expect(Math.abs((back.value as number) - eng)).toBeLessThan(0.001);
    }
  });

  it('identity tường minh + boolean type check', () => {
    const identity: SignalContract = {
      schemaVersion: 1,
      roleId: 'sensor.levelPV',
      valueKind: 'analog',
      direction: 'plantToController',
      engineering: { type: 'Real', unit: '%', range: { min: 0, max: 100 } },
      conversion: { kind: 'identity', rounding: 'adapterM2' },
      provenance: { kind: 'synthetic', reference: 'identity fixture' },
    };
    expect(validateSignalContract(identity)).toEqual([]);
    expect(decodeSignal(identity, 42)).toEqual({ ok: true, value: 42 });
    expect(decodeSignal(identity, 101).ok).toBe(false);
    const bool = SIGNAL_FIXTURES['motorDol']!.contracts[0]!;
    expect(decodeSignal(bool, true)).toEqual({ ok: true, value: true });
    expect(decodeSignal(bool, 1).ok).toBe(false);
  });
});

describe('binding + source vocabulary', () => {
  it('SIG-E002/E010 trùng, tag/equipment không tồn tại, cặp fault/healthy', () => {
    const dup = [
      { equipmentId: 'EQ1', roleId: 'motor.runFeedback', tagName: 'T1' },
      { equipmentId: 'EQ1', roleId: 'motor.runFeedback', tagName: 'T2' },
    ];
    expect(codes(validateSignalBindings(dup))).toContain('SIG-E002');
    expect(
      codes(validateSignalBindings(dup.slice(0, 1), { equipmentIds: ['EQ2'], tagNames: ['TX'] })),
    ).toContain('SIG-E010');
    const pair = [
      { equipmentId: 'EQ1', roleId: 'valve.faultActive', tagName: 'T1' },
      // faultHealthy chưa đăng ký ở r1.0 → E001; cặp khai quan hệ dùng
      // conveyor pullCordHealthy + switch tương đương kiểm ở dưới.
      { equipmentId: 'EQ1', roleId: 'conveyor.pullCordHealthy', tagName: 'T2' },
    ];
    expect(codes(validateSignalBindings(pair))).not.toContain('SIG-E010');
    // Cặp healthy/active cùng stem trên một equipment chưa khai quan hệ.
    const registry = structuredClone(ROLE_REGISTRY_R1);
    registry.roles.push({
      id: 'conveyor.pullCordActive',
      family: 'conveyor',
      valueKind: 'boolean',
      direction: 'plantToController',
      semantic: { vi: 'Pull-cord tác động', en: 'Pull-cord actuated' },
      trueMeans: { vi: 'Pull-cord đã giật', en: 'Pull-cord is pulled' },
      capabilities: { sceneInitializable: false, generatable: false, faultTransformable: false },
      status: 'active',
    });
    const pairBindings = [
      { equipmentId: 'EQ1', roleId: 'conveyor.pullCordHealthy', tagName: 'T1' },
      { equipmentId: 'EQ1', roleId: 'conveyor.pullCordActive', tagName: 'T2' },
    ];
    expect(codes(validateSignalBindings(pairBindings, { registry }))).toContain('SIG-E010');
    const declared = [
      { ...pairBindings[0]!, relatedRoleIds: ['conveyor.pullCordActive'] },
      pairBindings[1]!,
    ];
    expect(validateSignalBindings(declared, { registry })).toEqual([]);
  });

  it('SIG-E011 nhiều primary, scene liên tục, capability, force', () => {
    const c = SIGNAL_FIXTURES['motorDol']!.contracts[1]!;
    expect(
      codes(
        validateSignalSources(c, [
          { kind: 'plant', role: 'primary' },
          { kind: 'controller', role: 'primary' },
        ]),
      ),
    ).toContain('SIG-E011');
    expect(
      codes(
        validateSignalSources(c, [
          { kind: 'plant', role: 'primary' },
          { kind: 'sceneSeed', role: 'primary', continuous: true },
        ]),
      ),
    ).toContain('SIG-E011');
    expect(
      codes(
        validateSignalSources(c, [
          { kind: 'plant', role: 'primary' },
          { kind: 'injector', role: 'transform' },
        ]),
      ),
    ).toContain('SIG-E011');
    expect(
      validateSignalSources(
        {
          ...c,
          capabilities: { sceneInitializable: true, generatable: false, faultTransformable: true },
        },
        [
          { kind: 'plant', role: 'primary' },
          { kind: 'sceneSeed', role: 'seed' },
          { kind: 'injector', role: 'transform' },
          { kind: 'force', role: 'override' },
        ],
      ),
    ).toEqual([]);
  });
});

describe('state profile', () => {
  const obs = (value: boolean, quality: 'good' | 'bad' | 'uncertain' = 'good', forced = false) => ({
    value,
    quality,
    forced,
  });

  it('bảng chân trị motor DOL', () => {
    const run = (cmd: boolean, fb: boolean) =>
      resolveSignalState(MOTOR_DOL_PROFILE, {
        'motor.runCommand': obs(cmd),
        'motor.runFeedback': obs(fb),
      }).state;
    expect(run(true, false)).toBe('starting');
    expect(run(true, true)).toBe('running');
    expect(run(false, true)).toBe('stopping');
    expect(run(false, false)).toBe('stopped');
  });

  it('thiếu/bad/uncertain/forced → unknown + SIG-W002, không stopped', () => {
    expect(resolveSignalState(MOTOR_DOL_PROFILE, {}).state).toBe('unknown');
    const bad = resolveSignalState(MOTOR_DOL_PROFILE, {
      'motor.runCommand': obs(false),
      'motor.runFeedback': obs(false, 'bad'),
    });
    expect(bad.state).toBe('unknown');
    expect(codes(bad.diagnostics)).toContain('SIG-W002');
    expect(
      resolveSignalState(MOTOR_DOL_PROFILE, {
        'motor.runCommand': obs(false),
        'motor.runFeedback': obs(false, 'uncertain'),
      }).state,
    ).toBe('unknown');
    expect(
      resolveSignalState(MOTOR_DOL_PROFILE, {
        'motor.runCommand': obs(false, 'good', true),
        'motor.runFeedback': obs(false),
      }).state,
    ).toBe('unknown');
    const allowForced: StateProfile = { ...MOTOR_DOL_PROFILE, allowForced: true };
    expect(
      resolveSignalState(allowForced, {
        'motor.runCommand': obs(false, 'good', true),
        'motor.runFeedback': obs(false),
      }).state,
    ).toBe('stopped');
  });

  it('fault usable ưu tiên fault kể cả khi required thiếu', () => {
    const profile: StateProfile = {
      ...MOTOR_DOL_PROFILE,
      faultRoleIds: ['valve.faultActive'],
    };
    expect(resolveSignalState(profile, { 'valve.faultActive': obs(true) }).state).toBe('fault');
    expect(resolveSignalState(profile, { 'valve.faultActive': obs(true, 'bad') }).state).toBe(
      'unknown',
    );
  });

  it('SIG-E012 profile trùng priority / role lạ; ánh xạ state M2', () => {
    expect(validateStateProfile(MOTOR_DOL_PROFILE)).toEqual([]);
    const dupPriority: StateProfile = {
      ...MOTOR_DOL_PROFILE,
      rules: MOTOR_DOL_PROFILE.rules.map((r) => ({ ...r, priority: 1 })),
    };
    expect(codes(validateStateProfile(dupPriority))).toContain('SIG-E012');
    expect(mapModelState('motor_dol', 'TRIPPED')).toBe('fault');
    expect(mapModelState('motor_vfd', 'RAMP_UP')).toBe('starting');
    expect(mapModelState('motor_vfd', 'AT_SPEED')).toBe('running');
    expect(mapModelState('valve_onoff', 'OPEN')).toBeUndefined();
  });
});

describe('element assembly (A3)', () => {
  it('fixture synthetic hợp lệ', () => {
    expect(validateElementAssembly(SYNTHETIC_MOTOR_ELEMENT)).toEqual([]);
  });

  it('SIG-E014 part/sub-slot trùng, binding thiếu contract; nameplate bị từ chối', () => {
    const dupPart = structuredClone(SYNTHETIC_MOTOR_ELEMENT);
    dupPart.assembly.parts.push(structuredClone(dupPart.assembly.parts[0]!));
    expect(codes(validateElementAssembly(dupPart))).toContain('SIG-E014');
    expect(
      codes(validateElementAssembly({ ...SYNTHETIC_MOTOR_ELEMENT, nameplate: { tag: 'X' } })),
    ).toContain('SIG-E014');
    expect(codes(validateElementAssembly({ ...SYNTHETIC_MOTOR_ELEMENT, loto: [] }))).toContain(
      'SIG-E014',
    );
    expect(codes(validateElementAssembly({ ...SYNTHETIC_MOTOR_ELEMENT, checklist: [] }))).toContain(
      'SIG-E014',
    );
  });
});

describe('SIG catalog', () => {
  it('mọi mã SIG phát ra đều đăng ký', () => {
    for (const code of [
      'SIG-E001',
      'SIG-E002',
      'SIG-E003',
      'SIG-E004',
      'SIG-E005',
      'SIG-E006',
      'SIG-E007',
      'SIG-E008',
      'SIG-E009',
      'SIG-E010',
      'SIG-E011',
      'SIG-E012',
      'SIG-E013',
      'SIG-E014',
      'SIG-E015',
      'SIG-W002',
    ]) {
      expect(SIG_CATALOG.has(code), code).toBe(true);
    }
  });
});
