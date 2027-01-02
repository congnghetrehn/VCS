// Fixture synthetic P7.0 (D9: tên trung lập, provenance synthetic,
// không ký hiệu/kích thước/tag thiết bị thật). Motor DOL/VFD, valve
// on/off, pressure sensor, level sensor — docs/plans/P7.0.md §7.

import type {
  ElementAssemblyContract,
  SignalBinding,
  SignalContract,
  StateProfile,
} from './signal-contract.js';

const SYNTHETIC = { kind: 'synthetic', reference: 'P7.0 synthetic fixture' } as const;

function boolContract(roleId: string, direction: SignalContract['direction']): SignalContract {
  return {
    schemaVersion: 1,
    roleId,
    valueKind: 'boolean',
    direction,
    provenance: { ...SYNTHETIC },
  };
}

export const MOTOR_DOL_PROFILE: StateProfile = {
  id: 'synthetic-motor-dol',
  requiredRoles: ['motor.runCommand', 'motor.runFeedback'],
  faultRoleIds: [],
  allowForced: false,
  qualityPolicy: 'goodOnly',
  rules: [
    {
      state: 'starting',
      priority: 30,
      when: [
        { roleId: 'motor.runCommand', equals: true },
        { roleId: 'motor.runFeedback', equals: false },
      ],
    },
    {
      state: 'running',
      priority: 20,
      when: [
        { roleId: 'motor.runCommand', equals: true },
        { roleId: 'motor.runFeedback', equals: true },
      ],
    },
    {
      state: 'stopping',
      priority: 10,
      when: [
        { roleId: 'motor.runCommand', equals: false },
        { roleId: 'motor.runFeedback', equals: true },
      ],
    },
    {
      state: 'stopped',
      priority: 0,
      when: [
        { roleId: 'motor.runCommand', equals: false },
        { roleId: 'motor.runFeedback', equals: false },
      ],
    },
  ],
};

export interface SignalFixture {
  contracts: SignalContract[];
  bindings: SignalBinding[];
  profile?: StateProfile;
}

export const SIGNAL_FIXTURES: Readonly<Record<string, SignalFixture>> = {
  motorDol: {
    contracts: [
      boolContract('motor.runCommand', 'controllerToPlant'),
      boolContract('motor.runFeedback', 'plantToController'),
      boolContract('motor.readyHealthy', 'plantToController'),
      boolContract('motor.overloadHealthy', 'plantToController'),
    ],
    bindings: [
      { equipmentId: 'EQ-SYN-001', roleId: 'motor.runCommand', tagName: 'SYN_M01_RUN_CMD' },
      { equipmentId: 'EQ-SYN-001', roleId: 'motor.runFeedback', tagName: 'SYN_M01_RUN_FB' },
      { equipmentId: 'EQ-SYN-001', roleId: 'motor.readyHealthy', tagName: 'SYN_M01_READY' },
      { equipmentId: 'EQ-SYN-001', roleId: 'motor.overloadHealthy', tagName: 'SYN_M01_OL_OK' },
    ],
    profile: MOTOR_DOL_PROFILE,
  },
  motorVfd: {
    contracts: [
      boolContract('motor.runCommand', 'controllerToPlant'),
      boolContract('motor.runFeedback', 'plantToController'),
      boolContract('drive.faultHealthy', 'plantToController'),
      {
        schemaVersion: 1,
        roleId: 'drive.speedReference',
        valueKind: 'analog',
        direction: 'controllerToPlant',
        engineering: { type: 'Real', unit: '%', range: { min: 0, max: 100 } },
        raw: { type: 'Int', range: { min: 0, max: 27648 } },
        conversion: { kind: 'linear', rounding: 'adapterM2' },
        provenance: { ...SYNTHETIC },
      },
      {
        schemaVersion: 1,
        roleId: 'drive.speedFeedback',
        valueKind: 'analog',
        direction: 'plantToController',
        engineering: { type: 'Real', unit: '%', range: { min: 0, max: 100 } },
        raw: { type: 'Int', range: { min: 0, max: 27648 } },
        conversion: { kind: 'linear', rounding: 'adapterM2' },
        provenance: { ...SYNTHETIC },
      },
    ],
    bindings: [
      { equipmentId: 'EQ-SYN-002', roleId: 'motor.runCommand', tagName: 'SYN_V01_RUN_CMD' },
      { equipmentId: 'EQ-SYN-002', roleId: 'drive.speedReference', tagName: 'SYN_V01_SPEED_REF' },
      { equipmentId: 'EQ-SYN-002', roleId: 'drive.speedFeedback', tagName: 'SYN_V01_SPEED_FB' },
    ],
  },
  valveOnoff: {
    contracts: [
      boolContract('valve.openCommand', 'controllerToPlant'),
      boolContract('valve.closeCommand', 'controllerToPlant'),
      boolContract('valve.openLimit', 'plantToController'),
      boolContract('valve.closedLimit', 'plantToController'),
      boolContract('valve.faultActive', 'plantToController'),
    ],
    bindings: [
      { equipmentId: 'EQ-SYN-003', roleId: 'valve.openCommand', tagName: 'SYN_XV01_OPEN_CMD' },
      { equipmentId: 'EQ-SYN-003', roleId: 'valve.openLimit', tagName: 'SYN_XV01_OPEN_LS' },
      { equipmentId: 'EQ-SYN-003', roleId: 'valve.closedLimit', tagName: 'SYN_XV01_CLOSED_LS' },
    ],
  },
  pressureSensor: {
    contracts: [
      {
        schemaVersion: 1,
        roleId: 'sensor.pressurePV',
        valueKind: 'analog',
        direction: 'plantToController',
        engineering: { type: 'Real', unit: 'bar', range: { min: 0, max: 10 } },
        raw: { type: 'Int', range: { min: 0, max: 27648 } },
        conversion: { kind: 'linear', rounding: 'adapterM2' },
        limits: { alarmHigh: 9 },
        provenance: { ...SYNTHETIC },
      },
    ],
    bindings: [{ equipmentId: 'EQ-SYN-004', roleId: 'sensor.pressurePV', tagName: 'SYN_PT01_PV' }],
  },
  levelSensor: {
    contracts: [
      {
        schemaVersion: 1,
        roleId: 'sensor.levelPV',
        valueKind: 'analog',
        direction: 'plantToController',
        engineering: { type: 'Real', unit: '%', range: { min: 0, max: 100 } },
        raw: { type: 'Int', range: { min: 0, max: 27648 } },
        conversion: { kind: 'linear', rounding: 'adapterM2' },
        provenance: { ...SYNTHETIC },
      },
    ],
    bindings: [{ equipmentId: 'EQ-SYN-005', roleId: 'sensor.levelPV', tagName: 'SYN_LT01_PV' }],
  },
};

/** Element assembly synthetic: motor + part/sub-slot (quyết định A3). */
export const SYNTHETIC_MOTOR_ELEMENT: ElementAssemblyContract = {
  schemaVersion: 1,
  identity: { id: 'synthetic.motor.dol', version: '1.0.0' },
  machineClass: 'motor',
  behavior: { stateProfileId: MOTOR_DOL_PROFILE.id },
  mapping: {
    signals: SIGNAL_FIXTURES['motorDol']?.contracts ?? [],
    bindings: SIGNAL_FIXTURES['motorDol']?.bindings ?? [],
  },
  assembly: {
    parts: [
      {
        partId: 'drive-end',
        element: { id: 'synthetic.motor.frame', version: '1.0.0' },
        subSlots: [
          { slotId: 'run-feedback', roleId: 'motor.runFeedback' },
          { slotId: 'ready', roleId: 'motor.readyHealthy' },
        ],
      },
    ],
  },
};
