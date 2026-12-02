// Sinh màn hình HMI mẫu cho examples/motor-interlock (P4.8, §11.1).
// JSON màn hình KHÔNG sửa tay — sửa file này rồi chạy lại:
//   npx tsx scripts/gen-hmi-sample.ts
// Màn hình overview: symbol motor M01 (autobind run/fault), đèn RUN/FAULT,
// nút START (momentary → START_PB), STOP (toggle → STOP_OK, NC: bấm 1 dừng,
// bấm lại nhả), RESET (momentary → RESET_PB). START/STOP/RESET là tag owner
// 'free' nên HMI ghi được; RUN_FB/OVL_OK thuộc plant, RUN_CMD/FAULT_LAMP
// thuộc controller nên chỉ đọc (đèn).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseScreenJson,
  stringifyScreen,
  type HmiScreen,
} from '../packages/hmi/src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'examples', 'motor-interlock', 'hmi', 'screens');

const screen: HmiScreen = {
  schemaVersion: 1,
  id: 'overview',
  title: 'Motor Interlock — Overview',
  size: { w: 1280, h: 720 },
  widgets: [
    { id: 'panel', type: 'rect', x: 40, y: 70, w: 560, h: 240, fill: 'token:bg', stroke: 'token:border', strokeWidth: 1 },
    { id: 'title', type: 'text', x: 40, y: 24, w: 600, h: 32, text: 'Motor Interlock — Overview', fontSize: 24, align: 'left', fontWeight: 'bold', fill: 'token:fg' },
    { id: 'motor', type: 'symbol', x: 60, y: 90, w: 180, h: 180, symbol: 'motor', inputs: {}, equipment: 'M01' },
    { id: 'lamp-run', type: 'lamp', x: 300, y: 110, w: 48, h: 48, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' },
    { id: 'label-run', type: 'text', x: 360, y: 122, w: 120, h: 24, text: 'RUN', fontSize: 14, align: 'left', fontWeight: 'normal', fill: 'token:fg' },
    { id: 'lamp-fault', type: 'lamp', x: 300, y: 180, w: 48, h: 48, on: 'FAULT_LAMP', onColor: 'token:fault', offColor: 'token:muted', shape: 'circle' },
    { id: 'label-fault', type: 'text', x: 360, y: 192, w: 120, h: 24, text: 'FAULT', fontSize: 14, align: 'left', fontWeight: 'normal', fill: 'token:fg' },
    { id: 'btn-start', type: 'button', x: 60, y: 330, w: 140, h: 56, mode: 'momentary', label: 'START', tag: 'START_PB' },
    { id: 'btn-stop', type: 'button', x: 220, y: 330, w: 140, h: 56, mode: 'toggle', label: 'STOP', tag: 'STOP_OK' },
    { id: 'note-stop', type: 'text', x: 60, y: 400, w: 560, h: 24, text: 'STOP: bấm để dừng (STOP_OK=false), bấm lại để nhả (STOP_OK=true).', fontSize: 14, align: 'left', fontWeight: 'normal', fill: 'token:fg' },
    { id: 'btn-reset', type: 'button', x: 380, y: 330, w: 140, h: 56, mode: 'momentary', label: 'RESET', tag: 'RESET_PB' },
  ],
};

const text = stringifyScreen(screen);
const parsed = parseScreenJson(text);
if (!parsed.ok) {
  console.error(parsed.diagnostics.map((d) => `${d.code}: ${d.message}`).join('\n'));
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'overview.json'), text);
// hmi.yaml là config tay (4 dòng, không phải JSON màn hình): startScreen +
// theme/standard theo §11.1. Chưa có REST đọc hmi.yaml (OQ-418) nên web tạm
// chọn màn hình đầu tiên trong danh sách; với 1 màn hình thì giống nhau.
writeFileSync(
  join(root, 'examples', 'motor-interlock', 'hmi', 'hmi.yaml'),
  'schemaVersion: 1\nstartScreen: overview\ntheme: auto\nstandard: default\n',
);
console.log('wrote examples/motor-interlock/hmi/screens/overview.json + hmi.yaml');
