/** P7.2a fixture FX-1…FX-4 synthetic headless (plan §8). Không dữ liệu thật. */
import type { Template, EquipmentList } from './template.js';

const base = {
  schemaVersion: 1 as const, version: '1.0.0', synthetic: true as const,
  parameters: [], sizeTables: [], optionGroups: [], rules: [], topology: [],
  layout: { origin: [0, 0, 0] as [number, number, number], spacingRule: 'bbox+1.0m', levels: [] },
  interfaces: [],
};

export const FX1: Template = {
  ...base, id: 'fixture.fx1-linear-line', title: { vi: 'FX-1 tuyến tính', en: 'FX-1 linear line' },
  parameters: [{ id: 'capacityTph', type: 'number', unit: 't/h', range: { min: 100, max: 1000 }, required: true, default: 600 }],
  sizeTables: [{ id: 'crusher-size', by: 'capacityTph', classes: [
    { id: 'S', upTo: 400, elementSizeClass: 'S' }, { id: 'L', upTo: 800, elementSizeClass: 'L' },
  ] }],
  slots: [
    { id: 'feeder', role: 'feed', cardinality: { min: 1, max: 1 }, allowedElements: ['core.feeder.apron@^1.0.0'], signals: [], tagPattern: ['{EQ}_RUN'], stateProfile: 'default', scope: 'supplied', state: 'on', eq: 'FD01', defaultItems: [] },
    { id: 'crusher', role: 'crush', cardinality: { min: 1, max: 1 }, allowedElements: ['core.crusher.singleRotor@^1.0.0'], sizeRule: { by: 'capacityTph', table: 'crusher-size' }, signals: [{ role: 'motor.runFeedback', required: true }], tagPattern: ['{EQ}_RUN'], stateProfile: 'default', scope: 'supplied', state: 'on', eq: 'CR01', defaultItems: [] },
    { id: 'conveyor', role: 'convey', cardinality: { min: 1, max: 6 }, allowedElements: ['core.conveyor.belt@^1.0.0'], signals: [], tagPattern: ['{EQ}_RUN'], stateProfile: 'default', scope: 'supplied', state: 'on', indexPattern: 'BC{index:02d}', defaultItems: [
      { id: 'BC01', eq: 'BC01', state: 'on' }, { id: 'BC02', eq: 'BC02', state: 'on' }, { id: 'BC03', eq: 'BC03', state: 'off' },
    ] },
    { id: 'bin', role: 'store', cardinality: { min: 1, max: 1 }, allowedElements: ['core.bin.cylindrical@^1.0.0'], signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'on', eq: 'BIN01', defaultItems: [] },
    { id: 'dedusting', role: 'dedust', cardinality: { min: 0, max: 1 }, allowedElements: ['core.fan.centrifugal@^1.0.0'], signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'off', eq: 'FAN01', defaultItems: [] },
  ],
  optionGroups: [{ id: 'dedusting-opt', slots: ['dedusting'], default: 'off' }],
  rules: [{ id: 'cap-rule', when: 'capacityTph > 800', require: 'dedusting.state == on', code: 'LIB-E019' }],
  topology: [
    { id: 't1', from: 'feeder.out', to: 'crusher.in', cycle: false },
    { id: 't2', from: 'crusher.out', to: 'conveyor.in', cycle: false },
    { id: 't3', from: 'conveyor.out', to: 'bin.in', cycle: false },
  ],
};

export const FX2: Template = {
  ...base, id: 'fixture.fx2-grinding-circuit', title: { vi: 'FX-2 vòng nghiền', en: 'FX-2 grinding circuit' },
  slots: [
    { id: 'mill', role: 'mill', cardinality: { min: 1, max: 1 }, allowedElements: ['core.mill.tableRollers@^1.0.0'], signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'on', eq: 'ML01', defaultItems: [] },
    { id: 'separator', role: 'separate', cardinality: { min: 1, max: 1 }, allowedElements: ['core.separator.rotor@^1.0.0'], signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'on', eq: 'SEP01', defaultItems: [] },
    { id: 'elevator', role: 'lift', cardinality: { min: 1, max: 1 }, allowedElements: ['core.conveyor.bucketElevator@^1.0.0'], signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'on', eq: 'BE01', defaultItems: [] },
  ],
  topology: [
    { id: 't1', from: 'mill.out', to: 'elevator.in', cycle: false },
    { id: 't2', from: 'elevator.out', to: 'separator.in', cycle: false },
    { id: 't3', from: 'separator.out', to: 'mill.in', cycle: true },
  ],
};

export const FX3: Template = {
  ...base, id: 'fixture.fx3-thermal-tower', title: { vi: 'FX-3 tháp nhiệt', en: 'FX-3 thermal tower' },
  layout: { origin: [0, 0, 0], spacingRule: 'bbox+1.0m', levels: [
    { id: 'L1', elevationM: 0 }, { id: 'L2', elevationM: 12 }, { id: 'L3', elevationM: 24 },
  ] },
  slots: [
    { id: 'cyclone', role: 'cyclone', cardinality: { min: 1, max: 12 }, allowedElements: ['core.cyclone.generic@^1.0.0'], level: 'L2', signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'on', indexPattern: 'CY{level}{branch}', defaultItems: [
      { id: 'CY11', eq: 'CY11', state: 'on', level: 'L1' }, { id: 'CY21', eq: 'CY21', state: 'on', level: 'L2' },
      { id: 'CY22', eq: 'CY22', state: 'on', level: 'L2' }, { id: 'CY31', eq: 'CY31', state: 'off', level: 'L3' },
    ] },
    { id: 'damper', role: 'damper', cardinality: { min: 1, max: 1 }, allowedElements: ['core.damper.blade@^1.0.0'], signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'on', eq: 'DMP01', defaultItems: [] },
  ],
  topology: [{ id: 't1', from: 'cyclone.out', to: 'damper.in', cycle: false }],
};

export const FX4: Template = {
  ...base, id: 'fixture.fx4-cooler-drum', title: { vi: 'FX-4 cooler trống', en: 'FX-4 cooler drum' },
  slots: [
    { id: 'drum', role: 'cool', cardinality: { min: 1, max: 1 }, allowedElements: ['core.drum.slowRotating@^1.0.0'], signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'on', eq: 'DR01', defaultItems: [] },
    { id: 'grate', role: 'grate', cardinality: { min: 1, max: 1 }, allowedElements: ['core.grate.reciprocating@^1.0.0'], signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'on', eq: 'GR01', defaultItems: [] },
    { id: 'fan', role: 'fan', cardinality: { min: 1, max: 24 }, allowedElements: ['core.fan.centrifugal@^1.0.0'], signals: [], tagPattern: [], stateProfile: 'default', scope: 'supplied', state: 'on', indexPattern: 'FAN{index:02d}', defaultItems: Array.from({ length: 22 }, (_, i) => ({
      id: `FAN${String(i + 1).padStart(2, '0')}`, eq: `FAN${String(i + 1).padStart(2, '0')}`,
      state: i < 19 ? 'on' : 'off',
    })) },
  ],
  topology: [
    { id: 't1', from: 'grate.out', to: 'drum.in', cycle: false },
    { id: 't2', from: 'fan.out', to: 'grate.in', cycle: true },
  ],
};

export const FX_TEMPLATES: Template[] = [FX1, FX2, FX3, FX4];

export const FX1_LIST: EquipmentList = {
  schemaVersion: 1, source: 'synthetic',
  equipment: [
    { eq: 'FD01', type: 'core.feeder.apron', source: 'synthetic' },
    { eq: 'CR01', type: 'core.crusher.singleRotor', powerKw: 250, source: 'synthetic' },
    { eq: 'BC01', type: 'core.conveyor.belt', source: 'synthetic' },
    { eq: 'BC02', type: 'core.conveyor.belt', source: 'synthetic' },
    { eq: 'BIN01', type: 'core.bin.cylindrical', source: 'synthetic' },
    { eq: 'XX99', type: 'core.unknown.thing', source: 'synthetic' },
  ],
};
