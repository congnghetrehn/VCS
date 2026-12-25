// GP3 — Witness tablet (P6.7.2, docs/specs/M6-webapp-spec.md/§15.2):
// viewport tablet 1024×768 (giả lập — tablet thật CHƯA CHẠY), token
// witness thật: xem phiên đã completed → xác nhận chứng kiến bước
// 1.1 → tạo punch B từ bước → ký witness; không sửa được gì khác
// (không nút chạy/ghi kết quả trong F3, API ghi kết quả bằng token
// witness bị 403). Tiền điều kiện "engineer đã dựng + thực hiện
// phiên" gieo qua API thật như fat-session P6.3.8 (procedure/
// baseline/session/results/complete) — hành trình GP3 của witness
// đi trọn qua UI. Ảnh docs/acceptance/M6/P6.7.2/gp3-*.png.
import { expect, test } from '@playwright/test';
import {
  axeClean,
  roleToken,
  seedSmokeGate,
  setRole,
  shot,
  startGoldenServer,
  type GoldenServer,
} from './helpers.js';

const PORT = 4213;
let srv: GoldenServer;
let sessionId = '';
const witnessToken = roleToken('witness');

async function api<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${srv.base}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json()) as T;
  if (!res.ok) throw new Error(`${path} ${String(res.status)}: ${JSON.stringify(json)}`);
  return json;
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  srv = await startGoldenServer({
    port: PORT,
    example: 'crusher-sequence',
    tokens: { witness: witnessToken },
    mutate: seedSmokeGate,
  });
  await api('/api/v1/fat/procedures', {
    procedure: {
      kind: 'fat',
      id: 'FAT-GP3',
      version: 1,
      title: 'FAT GP3 witness',
      sections: [
        {
          id: '1',
          title: 'Phần cứng',
          steps: [
            { id: '1.1', kind: 'manual', title: 'Kiểm tra CPU', witnessRequired: true },
            { id: '1.3', kind: 'auto', title: 'Smoke AF01', test: 'SMOKE-1' },
          ],
        },
      ],
    },
    etag: null,
  });
  const session = await api<{ id: string }>('/api/v1/fat/sessions', {
    procedureId: 'FAT-GP3',
  });
  sessionId = session.id;
  const gate = await api<{ jobId: string }>('/api/v1/verify/gate/run', {});
  const deadline = Date.now() + 120_000;
  for (;;) {
    const body = await api<{ job: { state: string } }>(`/api/v1/jobs/${gate.jobId}/result`);
    if (body.job.state === 'done') break;
    if (Date.now() > deadline) throw new Error('gate GP3 không xong');
    await new Promise((r) => setTimeout(r, 300));
  }
  const baseline = await api<{ id: string }>('/api/v1/baselines', { label: 'B-GP3' });
  await api(`/api/v1/fat/sessions/${sessionId}/ready`, { baselineId: baseline.id });
  await api(`/api/v1/fat/sessions/${sessionId}/running`, {});
  await api(`/api/v1/fat/sessions/${sessionId}/results`, { stepId: '1.1', status: 'pass' });
  const exec = await api<{ jobId: string }>(
    `/api/v1/fat/sessions/${sessionId}/steps/1.3/execute`,
    {},
  );
  const execDeadline = Date.now() + 120_000;
  for (;;) {
    const body = await api<{ job: { state: string } }>(`/api/v1/jobs/${exec.jobId}/result`);
    if (body.job.state === 'done') break;
    if (Date.now() > execDeadline) throw new Error('execute GP3 không xong');
    await new Promise((r) => setTimeout(r, 300));
  }
  await api(`/api/v1/fat/sessions/${sessionId}/complete`, {});
});

test.afterAll(async () => {
  await srv.stop();
});

test('GP3 witness tablet: xem phiên → xác nhận → punch → ký; không sửa được gì khác', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${srv.base}/`);
  await setRole(page, witnessToken, 'witness-gp3');
  await page.goto(`${srv.base}/p/crusher-sequence/fat/witness/${sessionId}`);
  await expect(page.getByTestId('fat-witness')).toBeVisible();
  await expect(page.getByTestId('fat-witness-step-1.1')).toContainText('Kiểm tra CPU');
  await expect(page.getByTestId('fat-witness-coverage-1.1')).toContainText('Chưa');
  // Không có đường sửa: không nút chạy bước/ghi kết quả/tạo phiên.
  await expect(page.getByTestId('fat-execute-run')).toHaveCount(0);
  await expect(page.getByTestId('fat-result-record')).toHaveCount(0);
  await expect(page.getByTestId('fat-session-create')).toHaveCount(0);
  await shot(page, 'gp3-01-witness-tablet.png');

  // Xác nhận chứng kiến.
  await page.getByTestId('fat-witness-confirm-1.1').click();
  await expect(page.getByTestId('fat-witness-coverage-1.1')).toContainText('Đã chứng kiến', {
    timeout: 30_000,
  });

  // Tạo punch từ bước.
  await page.getByTestId('fat-witness-punch-title').fill('Tem CPU chưa rõ số serial');
  await page.getByTestId('fat-witness-punch-1.1').click();
  await expect(page.getByTestId('fat-witness-notice')).toContainText(/punch/i, {
    timeout: 30_000,
  });
  await expect(page.getByTestId('fat-witness-step-1.1')).toContainText('Tem CPU', {
    timeout: 30_000,
  });

  // API ghi kết quả bằng token witness phải bị từ chối 403.
  const writeRes = await fetch(`${srv.base}/api/v1/fat/sessions/${sessionId}/results`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${witnessToken}`,
    },
    body: JSON.stringify({ stepId: '1.1', status: 'fail' }),
  });
  expect(writeRes.status).toBe(403);

  // Ký witness (punch B mở không chặn cổng ký; punch A mới chặn).
  await expect(page.getByTestId('fat-gate-sign')).toContainText('ĐẠT');
  await page.getByTestId('fat-sign-name').fill('Lan Witness');
  await page.getByTestId('fat-sign-submit').click();
  await expect(page.getByTestId('fat-sign-notice')).toContainText('chờ', { timeout: 30_000 });
  await shot(page, 'gp3-02-witness-signed.png');
  await axeClean(page, 'GP3 witness tablet');
});
