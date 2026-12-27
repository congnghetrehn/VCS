// Journey hồi quy hotfix AF01 scale (2026-12-27): chạy chuỗi crusher
// đầy đủ đúng thứ tự tutorial chương 8 (FN01→OP01→BC03→BC02→BC01→
// CR01→AF01) trên ProjectSession thật, rồi dừng AF01 đúng quy trình
// (STOP_AF01=FALSE). Khóa: AF01_SPEED_FB khai scaling raw 0..27648 →
// eng 0..100 % (TagDB/PLC giữ raw, twin/watch đọc eng), label AF01
// trong 0..100%, rotate AF01 không cô lập TWN-W004, góc đổi theo sim
// time; khi dừng seal nhả ngay (RUN_CMD tắt) nhưng RUN_FB còn TRUE
// trong lúc VFD decel 10 s (30 bước = 3 s, tốc độ còn ~70% > ngưỡng
// runThresholdPct 2% — ngữ nghĩa mẫu đúng, không phải seal-in kẹt),
// và sau decel đủ RUN_FB tắt + tốc độ hiệu dụng 0 + góc đứng yên.
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { TagValue } from '@vcs/schemas';
import {
  evaluateTwinBehaviors,
  parseTwinDef,
  twinRotateEffectiveSpeed,
  type TwinRotateBehaviorDef,
} from '@vcs/twin';
import { AuthLite } from './auth.js';
import { resolveServerConfig } from './config.js';
import { ProjectSession } from './project-session.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CHAIN = ['FN01', 'OP01', 'BC03', 'BC02', 'BC01', 'CR01', 'AF01'] as const;

const sessions: ProjectSession[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of sessions.splice(0)) await s.close();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

describe('twin crusher journey — AF01 speed scale raw↔eng %', () => {
  it(
    'khởi động đủ chuỗi → label 0..100% không W004 góc đổi; dừng STOP_AF01 → seal nhả, decel xong RUN_FB tắt góc đứng yên',
    async () => {
      const root = await mkdtemp(join(tmpdir(), 'vcs-twin-crusher-journey-'));
      dirs.push(root);
      const dir = join(root, 'crusher-sequence');
      await cp(join(ROOT, 'examples', 'crusher-sequence'), dir, {
        recursive: true,
        filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
      });
      await rm(join(dir, '.vcs'), { recursive: true, force: true });
      const session = await ProjectSession.open('crusher-sequence', dir, {
        auth: new AuthLite({ bindHost: '127.0.0.1' }),
        config: resolveServerConfig({ port: 0 }),
        noComms: true,
      });
      sessions.push(session);
      const svc = session.service;

      const tag = (name: string): TagValue | undefined => {
        const snap = svc.snapshot();
        const idx = snap.defs.findIndex((d) => d.name === name);
        return idx >= 0 ? snap.values[idx] : undefined;
      };
      const write = (name: string, value: boolean): void => {
        const r = svc.tagWrite(name, value, 'watch');
        expect(r.ok, `${name}=${String(value)}: ${r.message ?? ''}`).toBe(true);
      };
      const step = (n: number): void => {
        const r = svc.step(n);
        expect(r.ok, `step ${String(n)}: ${r.message ?? ''}`).toBe(true);
      };

      // Permissive tutorial chương 8: ESTOP_OK + STOP_<EQ> mọi máy.
      write('ESTOP_OK', true);
      for (const eq of CHAIN) write(`STOP_${eq}`, true);

      // Khởi động đúng thứ tự, chờ RUN_FB từng máy mới sang máy kế.
      for (const eq of CHAIN) {
        write(`START_${eq}`, true);
        let steps = 0;
        while (tag(`${eq}_RUN_FB`) !== true && steps < 40) {
          step(1);
          steps += 1;
        }
        expect(tag(`${eq}_RUN_FB`), `${eq} RUN_FB sau ${String(steps)} bước`).toBe(true);
        expect(tag(`FAULT_${eq}`), `${eq} không fault`).toBe(false);
      }

      // AF01 tăng tốc VFD accel 10 s: chạy tiếp tới gần 100% raw.
      let guard = 0;
      while (typeof tag('AF01_SPEED_FB') === 'number' &&
        (tag('AF01_SPEED_FB') as number) < 26_000 && guard < 200) {
        step(5);
        guard += 1;
      }
      const rawFb = tag('AF01_SPEED_FB');
      expect(typeof rawFb).toBe('number');
      expect(rawFb as number).toBeGreaterThanOrEqual(26_000);
      expect(rawFb as number).toBeLessThanOrEqual(27_648);
      // PLC ghi raw 27648 = 100% (OB1.scl), TagDB giữ raw.
      expect(tag('AF01_SPEED_REF')).toBe(27_648);

      // Scaling khai tường minh ở nguồn (tags.yaml) cho cả FB lẫn REF:
      // trước hotfix hai tag này không scaling nên twin đọc raw như %.
      const snap = svc.snapshot();
      const fbDef = snap.defs.find((d) => d.name === 'AF01_SPEED_FB');
      const refDef = snap.defs.find((d) => d.name === 'AF01_SPEED_REF');
      const pctScaling = {
        rawMin: 0, rawMax: 27_648, engMin: 0, engMax: 100, unit: '%',
      };
      expect(fbDef?.scaling).toEqual(pctScaling);
      expect(refDef?.scaling).toEqual(pctScaling);

      // Giá trị eng twin phải đọc (raw→eng theo scaling, như Watch):
      // 26000..27648 raw → 94..100 %, không phải 9527% như ảnh lỗi.
      const engFb = ((rawFb as number) / 27_648) * 100;
      expect(engFb).toBeGreaterThanOrEqual(0);
      expect(engFb).toBeLessThanOrEqual(100);

      // Behavior thật từ twin.yaml mẫu, cấp giá trị eng như TwinView.
      const twinYaml = await readFile(join(dir, 'twin', 'twin.yaml'), 'utf8');
      const parsed = parseTwinDef(twinYaml);
      expect(parsed.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      const behaviors = parsed.def?.behaviors ?? [];
      const engValues = new Map<string, TagValue>();
      for (const def of snap.defs) {
        const idx = snap.defs.indexOf(def);
        const value = snap.values[idx];
        if (value === undefined) continue;
        engValues.set(
          def.name,
          def.scaling !== undefined && typeof value === 'number'
            ? def.scaling.engMin +
              ((value - def.scaling.rawMin) /
                (def.scaling.rawMax - def.scaling.rawMin)) *
                (def.scaling.engMax - def.scaling.engMin)
            : value,
        );
      }
      const simTimeMs = svc.snapshot().simTimeMs;
      const history = new Map([
        ['af01_head_rotate', [{ simTimeMs: 0, speedDegPerSec: engFb * 3.6 }]],
        ['af01_tail_rotate', [{ simTimeMs: 0, speedDegPerSec: engFb * 3.6 }]],
      ]);
      const evaluated = evaluateTwinBehaviors(behaviors, {
        simTimeMs,
        tagValues: engValues,
        alarmActive: new Set<string>(),
        rotateHistory: history,
      });
      // Không behavior AF01 nào cô lập (trước sửa: raw×3,6 vượt trần
      // 3600°/s → TWN-W004, label hiện raw%).
      expect(
        evaluated.diagnostics.filter((d) => d.code === 'TWN-W004'),
      ).toEqual([]);
      const label = evaluated.results.find((r) => r.behaviorId === 'af01_speed_label');
      expect(label?.problem).toBeUndefined();
      const labelPct = Number(/AF01 ([0-9.]+) %/.exec(label?.text ?? '')?.[1]);
      expect(labelPct).toBeGreaterThanOrEqual(0);
      expect(labelPct).toBeLessThanOrEqual(100);
      const rotate = evaluated.results.find((r) => r.behaviorId === 'af01_head_rotate');
      expect(rotate?.problem).toBeUndefined();
      expect(rotate?.accumulatedDeg ?? 0).toBeGreaterThan(0);

      // Góc đổi theo sim time: cùng lịch sử, simTime +1 s → tích lũy
      // tăng đúng tốc độ hiệu dụng (eng% × 3,6 °/s), không đứng yên.
      const later = evaluateTwinBehaviors(behaviors, {
        simTimeMs: simTimeMs + 1000,
        tagValues: engValues,
        alarmActive: new Set<string>(),
        rotateHistory: history,
      });
      const rotateLater = later.results.find(
        (r) => r.behaviorId === 'af01_head_rotate',
      );
      expect(
        (rotateLater?.accumulatedDeg ?? 0) - (rotate?.accumulatedDeg ?? 0),
      ).toBeCloseTo(engFb * 3.6, 6);

      // Dừng đúng quy trình: STOP_AF01=FALSE (iStopOk của FB_Motor).
      // Seal nhả ngay: RUN_CMD tắt trong vài bước, không chờ decel.
      write('STOP_AF01', false);
      step(2);
      expect(tag('AF01_RUN_CMD')).toBe(false);
      // 30 bước sau khi bỏ permissive RUN_FB vẫn TRUE là decel VFD
      // 10 s (tốc độ còn > ngưỡng 2%), không phải seal-in kẹt: tốc độ
      // phải đang giảm rõ so với lúc chạy.
      step(28);
      expect(tag('AF01_RUN_FB')).toBe(true);
      const rawDecel = tag('AF01_SPEED_FB') as number;
      expect(rawDecel).toBeLessThan(rawFb as number);
      expect(rawDecel).toBeGreaterThan(0);

      // Decel đủ (tổng >10 s từ lúc dừng): RUN_FB tắt, raw về 0.
      guard = 0;
      while (tag('AF01_RUN_FB') === true && guard < 40) {
        step(5);
        guard += 1;
      }
      expect(tag('AF01_RUN_FB')).toBe(false);
      guard = 0;
      while ((tag('AF01_SPEED_FB') as number) > 0 && guard < 40) {
        step(5);
        guard += 1;
      }
      expect(tag('AF01_SPEED_FB')).toBe(0);

      // Tốc độ hiệu dụng 0 → góc đứng yên giữa hai mốc sim time.
      const afRotate = behaviors.find(
        (b): b is TwinRotateBehaviorDef =>
          b.kind === 'rotate' && b.id === 'af01_head_rotate',
      );
      expect(afRotate).toBeDefined();
      const stoppedValues = new Map(engValues);
      stoppedValues.set('AF01_SPEED_FB', 0);
      stoppedValues.set('AF01_RUN_FB', false);
      expect(
        twinRotateEffectiveSpeed(afRotate as TwinRotateBehaviorDef, stoppedValues),
      ).toEqual({ speedDegPerSec: 0 });
      const stopHistory = new Map([
        ['af01_head_rotate', [{ simTimeMs: 0, speedDegPerSec: 0 }]],
      ]);
      const angleAt = (t: number): number =>
        evaluateTwinBehaviors([afRotate as TwinRotateBehaviorDef], {
          simTimeMs: t,
          tagValues: stoppedValues,
          alarmActive: new Set<string>(),
          rotateHistory: stopHistory,
        }).results[0]?.accumulatedDeg ?? Number.NaN;
      expect(angleAt(20_000)).toBe(angleAt(25_000));
    },
    120_000,
  );
});
