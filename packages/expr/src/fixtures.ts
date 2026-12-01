// Fixture dùng chung cho test expr (KHÔNG phải file test — tránh import
// file *.test.ts khiến vitest đăng ký test trùng).

import { createMapResolver, type ExprResolver } from './resolver.js';

/** Resolver dùng chung cho test (tag I/Q nhanh, M/DB chậm, $role, @obs). */
export function makeTestResolver(): ExprResolver {
  return createMapResolver({
    tags: {
      START_PB: { type: 'bool', area: 'I' },
      STOP_PB: { type: 'bool', area: 'I' },
      RUN_CMD: { type: 'bool', area: 'Q' },
      RUN_FB: { type: 'bool', area: 'I' },
      FAULT: { type: 'bool', area: 'Q' },
      SPEED: {
        type: 'number',
        area: 'I',
        scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 100, unit: '%' },
      },
      TEMP: { type: 'number', area: 'I' },
      DB_FLAG: { type: 'bool', area: 'DB' },
      DB_VAL: { type: 'number', area: 'M' },
      'Tên Có Dấu Cách': { type: 'bool', area: 'I' },
    },
    roles: {
      'M1.runCmd': 'RUN_CMD',
      'M1.runFb': 'RUN_FB',
      'M1.speed': 'SPEED',
      'CR01_M01.runCmd': 'RUN_CMD',
    },
    obs: {
      'M1.speedPct': 'number',
      'M1.state': 'string',
      'M1.levelPct': 'number',
    },
  });
}
