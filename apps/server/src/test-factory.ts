// Factory mô phỏng phía server cho chạy test qua API (P3.8, B68).
// Mirror `createProjectSimulationFactory` ở apps/cli/src/commands/test.ts —
// cùng cách nạp PLC + createSimulation + resolver — nhưng nạp FRESH
// project cho mỗi job (factory mới mỗi job) để test bundle độc lập
// với bundle đang chạy live.

import { ExternalAdapterBase } from '@vcs/comms';
import { createSimulation, type SimulationBundle } from '@vcs/kernel';
import { defaultRegistry } from '@vcs/plant';
import { loadProject, nodeFS } from '@vcs/project';
import { formatDiagnostic, hasErrors } from '@vcs/schemas';
import {
  createHostResolver,
  OrchestratorTestHost,
  type ExprType,
  type SimulationFactory,
  type TestHost,
} from '@vcs/testing';
import { SERVER_EXTENSIONS } from './extensions.js';
import { attachAlarmEngine } from './alarm-service.js';
import { loadPlcProgram, plcExtension, startPlcControllers } from './plc.js';

/** Kiểu của observable theo key (y hệt CLI test.ts). */
function obsTypeOfKey(key: string): ExprType {
  if (key === 'state') return 'string';
  if (
    key === 'active' ||
    key === 'di' ||
    key === 'energized' ||
    key === 'moving' ||
    key === 'running'
  ) {
    return 'bool';
  }
  return 'number';
}

export function createServerSimulationFactory(projectDir: string): SimulationFactory {
  let bundlePromise: Promise<SimulationBundle> | undefined;
  let bundle: SimulationBundle | undefined;
  let host: TestHost | undefined;
  return {
    name: `server:${projectDir}`,
    // OQ-413 điểm 14: dừng adapter ngoài sau job (factory mới mỗi job).
    dispose: async () => {
      if (bundle === undefined) return;
      for (const c of bundle.controllers) {
        if (c instanceof ExternalAdapterBase) await c.stop();
      }
    },
    createHost: async ({ seed }) => {
      if (host !== undefined) return host;
      if (bundlePromise === undefined) {
        bundlePromise = (async () => {
          const project = await loadProject(nodeFS(projectDir));
          project.config.seed = seed;
          const plc = await loadPlcProgram(projectDir, project.catalog.all());
          if (plc !== null && hasErrors(plc.diagnostics)) {
            throw new Error(
              `không nạp được chương trình PLC: ${plc.diagnostics.map((d) => formatDiagnostic(d)).join('; ')}`,
            );
          }
          const created = await createSimulation(project, {
            extensions:
              plc !== null
                ? [...SERVER_EXTENSIONS, plcExtension(plc.program)]
                : [...SERVER_EXTENSIONS],
          });
          bundle = created;
          // Alarm engine như phiên live để @ALM chạy trong test (P6.4.2).
          await attachAlarmEngine(created, projectDir, project.catalog.all(), project.plant ?? []);
          startPlcControllers(created);
          return created;
        })();
      }
      const loadedBundle = await bundlePromise;
      const obsTypes: Record<string, ExprType> = {};
      for (const eq of loadedBundle.project.plant ?? []) {
        const def = defaultRegistry.get(eq.model);
        if (def === undefined) continue;
        for (const o of def.observables) {
          obsTypes[`${eq.id}.${o.key}`] = obsTypeOfKey(o.key);
        }
      }
      const resolver = createHostResolver(loadedBundle, obsTypes);
      host = new OrchestratorTestHost(loadedBundle, { resolver });
      return host;
    },
  };
}
