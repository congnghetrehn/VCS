// Fixture ghim hai lớp sim + training cho P8.0a a0 (T8a-9, PD8-2).
//
// Mục đích: trước mọi refactor hợp nhất hàm toán M2 -> @vcs/signals,
// ghim một phiên "cũ" mà kết quả phụ thuộc thật vào thứ tự gọi rand(),
// công thức noise Box-Muller, lag và raw conversion:
// - TT01_NOISY: analog_sensor noiseStd > 0 (2 rand()/bước).
// - TT02_QUIET: analog_sensor noiseStd = 0 trên cùng source ramp;
//   OQ-285: không gọi rand(), nên không được làm trôi chuỗi TT01.
// Alarm HIGH sinh từ lần đầu TT01 vượt ngưỡng trong sim, rồi đưa vào
// scoreTraining cùng sự kiện operator cố định (ack đúng biên within,
// sequence, avoid, critical, một eventId trùng để ghim khử trùng replay).
// Đổi thứ tự/công thức rand, lag, hashSeed, thứ tự equipment hay raw
// conversion phải làm traceHash / alarmMs / canonical lệch và test đỏ.
//
// Số expected được đo một lần trên base develop 34971356 (chưa refactor)
// trong commit a0; sau đó chỉ đổi khi có quyết định tầng C ghi rõ lý do.
// Dữ liệu SYNTHETIC, không phải dữ liệu khách hàng/hiện trường.

import { createHash } from 'node:crypto';

import { ManualClock, TagDB, TraceHasher, type TagHandle } from '@vcs/kernel';
import {
  PlantEngine,
  analogSensorModel,
  createModelRegistry,
  rawToEng,
  type PlantConfig,
} from '@vcs/plant';
import {
  parseTrainingActionsYaml,
  parseTrainingScenarioYaml,
  trainingReferenceDiagnostics,
  type EquipmentInstance,
  type TagDef,
  type TrainingEvent,
} from '@vcs/schemas';
import { scoreTraining, type TrainingScoreResult } from '@vcs/training';

export const P80_REPLAY_META = {
  baseSha: '34971356ccef88de96adce7573e9173f4e91677e',
  seed: 42,
  stepMs: 100,
  steps: 601,
  highDegC: 75,
  hhDegC: 88,
  labels: ['synthetic'],
} as const;

const SCENARIO_YAML = `
id: tr_p80_replay
title: { vi: "Replay ghim P8.0a", en: "P8.0a pinned replay" }
level: basic
passScore: 70
timeline:
  - { at: 120s, end: true }
objectives:
  - { vi: "Xác nhận alarm nhiệt độ cao", en: "Acknowledge high temperature alarm" }
scoring:
  - { id: r1, title: { vi: "Ack trong 30s", en: "Ack within 30s" }, weight: 20, kind: response,
      trigger: { alarm: ALM_TT01_HIGH }, expect: "ackAlarm(ALM_TT01_HIGH)", within: 30s }
  - { id: r2, title: { vi: "Giảm tải đúng trình tự", en: "Unload in sequence" }, weight: 40,
      kind: sequence, trigger: { alarm: ALM_TT01_HIGH },
      expect: ["setManual(AF01)", "stop(AF01)"], within: 120s }
  - { id: r3, title: { vi: "Không vượt HH", en: "No HH excursion" }, weight: 30, kind: avoid,
      forbid: { alarm: ALM_TT01_HH } }
  - { id: r4, title: { vi: "Không start CR01 khi dầu thấp", en: "No CR01 start on low oil" },
      weight: 10, kind: avoid, critical: true, forbid: { action: "start(CR01)" },
      whileTag: { tag: PS01_LOW_OIL, equals: true } }
`;

const ACTIONS_YAML = `
actions:
  - { name: "ackAlarm(ALM_TT01_HIGH)", match: { ackAlarm: ALM_TT01_HIGH } }
  - { name: "setManual(AF01)", match: { faceplate: { equipment: AF01, command: man } } }
  - { name: "stop(AF01)", match: { tag: HMI_STOP_AF01, equals: true } }
  - { name: "start(CR01)", match: { tag: HMI_START_CR01, equals: true } }
`;

export interface P80ReplayResult {
  traceHash: string;
  alarmHighMs: number | null;
  alarmHhMs: number | null;
  quietHighMs: number | null;
  finalNoisyRaw: number;
  finalQuietRaw: number;
  score: TrainingScoreResult;
  resultHash: string;
}

/** Expected ghim trên base chưa refactor; xem đầu file. */
export const P80_REPLAY_EXPECTED = {
  traceHash: 'ff2f995730bed9b6743d926bee341e51c4e2b1d4e8d2149736268228e74adcd1',
  alarmHighMs: 47_000,
  alarmHhMs: null,
  quietHighMs: 48_700,
  finalNoisyRaw: 23_115,
  finalQuietRaw: 23_096,
  earned: 100,
  percent: 100,
  verdict: 'pass',
  eventCount: 5,
  duplicatesDropped: 1,
  canonical:
    '{"scenarioId":"tr_p80_replay","verdict":"pass","earned":100,"totalWeight":100,"percent":100,"passScore":70,"criticalViolations":[],"rules":[{"id":"r1","kind":"response","critical":false,"weight":20,"earned":20,"status":"passed","reason":"ok","triggerMs":47000,"responseMs":30000,"violatedMs":null,"completedSteps":[],"missingSteps":[]},{"id":"r2","kind":"sequence","critical":false,"weight":40,"earned":40,"status":"passed","reason":"ok","triggerMs":47000,"responseMs":60000,"violatedMs":null,"completedSteps":["setManual(AF01)","stop(AF01)"],"missingSteps":[]},{"id":"r3","kind":"avoid","critical":false,"weight":30,"earned":30,"status":"passed","reason":"ok","triggerMs":null,"responseMs":null,"violatedMs":null,"completedSteps":[],"missingSteps":[]},{"id":"r4","kind":"avoid","critical":true,"weight":10,"earned":10,"status":"passed","reason":"ok","triggerMs":null,"responseMs":null,"violatedMs":null,"completedSteps":[],"missingSteps":[]}],"eventCount":5,"duplicatesDropped":1}',
  resultHash: '529c73e21f0b669a41a53322a01c58d64092c76de1b241c94f9401c9967dc143',
} as const;

function tagDefs(): TagDef[] {
  const scaling = { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 100, unit: 'degC' };
  return [
    {
      name: 'TT01_NOISY',
      type: 'Int',
      area: 'I',
      address: '%IW64',
      controller: 'PLC1',
      signal: { kind: 'AI', scaling },
    },
    {
      name: 'TT02_QUIET',
      type: 'Int',
      area: 'I',
      address: '%IW66',
      controller: 'PLC1',
      signal: { kind: 'AI', scaling },
    },
  ];
}

function sensor(id: string, noiseStd: number): EquipmentInstance {
  return {
    id,
    model: 'analog_sensor',
    params: { engMin: 0, engMax: 100, unit: 'degC', tauMs: 2000, noiseStd, initialValue: 40 },
    signals: { raw: id },
    source: { kind: 'ramp', from: 40, to: 85, durationMs: 60_000 },
  };
}

function mustHandle(tags: TagDB, name: string): TagHandle {
  const h = tags.handle(name);
  if (h === undefined) throw new Error(`training-p80-replay: tag ${name} không tồn tại.`);
  return h;
}

/** Chạy sim hai sensor + chấm training; tất định theo meta ở trên. */
export function runP80ReplayFixture(): P80ReplayResult {
  const defs = tagDefs();
  const tags = new TagDB(defs, new ManualClock());
  const models = createModelRegistry();
  models.register(analogSensorModel);
  const cfg: PlantConfig = {
    stepMs: P80_REPLAY_META.stepMs,
    seed: P80_REPLAY_META.seed,
    equipment: [sensor('TT01_NOISY', 1), sensor('TT02_QUIET', 0)],
    tags: new Map(defs.map((d) => [d.name, d])),
  };
  const engine = new PlantEngine(cfg, tags, models);
  const hasher = new TraceHasher(tags);
  const noisyH = mustHandle(tags, 'TT01_NOISY');
  const quietH = mustHandle(tags, 'TT02_QUIET');
  const range = { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 100 };
  let alarmHighMs: number | null = null;
  let alarmHhMs: number | null = null;
  let quietHighMs: number | null = null;
  for (let k = 0; k < P80_REPLAY_META.steps; k += 1) {
    const t = k * P80_REPLAY_META.stepMs;
    engine.step(t, P80_REPLAY_META.stepMs);
    tags.flush();
    const noisyEng = rawToEng(Number(tags.get(noisyH)), range);
    const quietEng = rawToEng(Number(tags.get(quietH)), range);
    if (alarmHighMs === null && noisyEng >= P80_REPLAY_META.highDegC) alarmHighMs = t;
    if (alarmHhMs === null && noisyEng >= P80_REPLAY_META.hhDegC) alarmHhMs = t;
    if (quietHighMs === null && quietEng >= P80_REPLAY_META.highDegC) quietHighMs = t;
  }
  const traceHash = hasher.hash();
  hasher.dispose();
  if (alarmHighMs === null) {
    throw new Error('training-p80-replay: TT01 không vượt ngưỡng HIGH trong sim ghim.');
  }

  const scenarioParsed = parseTrainingScenarioYaml(SCENARIO_YAML);
  const actionsParsed = parseTrainingActionsYaml(ACTIONS_YAML);
  if (scenarioParsed.value === undefined || actionsParsed.value === undefined) {
    throw new Error('training-p80-replay: scenario/actions YAML không parse được.');
  }
  const refDiags = trainingReferenceDiagnostics(scenarioParsed.value, actionsParsed.value);
  if (refDiags.length > 0) {
    throw new Error(`training-p80-replay: action chưa khai: ${refDiags[0]?.message ?? ''}`);
  }

  const ack: TrainingEvent = {
    kind: 'action',
    name: 'ackAlarm(ALM_TT01_HIGH)',
    simMs: alarmHighMs + 30_000,
    eventId: 'p80-ack-1',
  };
  const events: TrainingEvent[] = [
    { kind: 'tag', tag: 'PS01_LOW_OIL', value: false, simMs: 0, eventId: 'p80-oil-1' },
    {
      kind: 'alarm',
      id: 'ALM_TT01_HIGH',
      state: 'active',
      simMs: alarmHighMs,
      eventId: 'p80-alm-1',
    },
    ...(alarmHhMs === null
      ? []
      : [
          {
            kind: 'alarm',
            id: 'ALM_TT01_HH',
            state: 'active',
            simMs: alarmHhMs,
            eventId: 'p80-hh-1',
          } satisfies TrainingEvent,
        ]),
    ack,
    { ...ack },
    {
      kind: 'action',
      name: 'setManual(AF01)',
      simMs: alarmHighMs + 40_000,
      eventId: 'p80-seq-1',
    },
    { kind: 'action', name: 'stop(AF01)', simMs: alarmHighMs + 60_000, eventId: 'p80-seq-2' },
  ];
  const score = scoreTraining(scenarioParsed.value, events, { finished: true });
  return {
    traceHash,
    alarmHighMs,
    alarmHhMs,
    quietHighMs,
    finalNoisyRaw: Number(tags.get(noisyH)),
    finalQuietRaw: Number(tags.get(quietH)),
    score,
    resultHash: createHash('sha256').update(score.canonical, 'utf8').digest('hex'),
  };
}
