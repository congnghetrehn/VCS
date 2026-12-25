// Kiểm toán a11y toàn cục (P6.7.2, docs/plans/P6.7.2-gp-audit.md
// mục 6, docs/specs/M6-webapp-spec.md/§16): axe-core mọi màn chính
// route tồn tại thật trên crusher-sequence — 0 serious/critical từng
// màn; moderate/minor ghi annotation + console để tổng hợp OQ, không
// giấu. Bàn phím: drawer tablet Escape/focus-trap/trả focus và menu
// disabled focusable + aria-describedby + tương phản hiệu dụng ≥4.5
// (OQ-689). Ảnh docs/acceptance/M6/P6.7.2/a11y-*.png.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  shot,
  startGoldenServer,
  startGoldenWorkspaceServer,
  type GoldenServer,
} from './golden/helpers.js';

const PORT = 4221;
let srv: GoldenServer;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  srv = await startGoldenServer({ port: PORT, example: 'crusher-sequence' });
});

test.afterAll(async () => {
  await srv.stop();
});

const ROUTES: Array<{ name: string; path: string }> = [
  { name: 'projects', path: '/' },
  { name: 'dashboard', path: '/p/crusher-sequence/dashboard' },
  { name: 'data-io', path: '/p/crusher-sequence/data/io' },
  { name: 'data-sources', path: '/p/crusher-sequence/data/sources' },
  { name: 'controller', path: '/p/crusher-sequence/controller/code' },
  { name: 'run', path: '/p/crusher-sequence/run/overview' },
  { name: 'hmi', path: '/p/crusher-sequence/hmi/screens' },
  { name: 'twin', path: '/p/crusher-sequence/twin/viewer' },
  { name: 'verify', path: '/p/crusher-sequence/verify/dashboard' },
  { name: 'fat', path: '/p/crusher-sequence/fat/sessions' },
  { name: 'reports', path: '/p/crusher-sequence/reports' },
  { name: 'train', path: '/p/crusher-sequence/training' },
  { name: 'env', path: '/env' },
  { name: 'settings', path: '/settings' },
  { name: 'help', path: '/help' },
  { name: 'libraries', path: '/p/crusher-sequence/libraries' },
  { name: 'legacy', path: '/legacy/tags' },
];

test('audit a11y: axe 0 serious/critical ở 17 màn chính', async ({ page }) => {
  test.setTimeout(420_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const failures: string[] = [];
  const summary: Array<{ route: string; serious: number; moderate: number; minor: number; ids: string[] }> = [];
  for (const route of ROUTES) {
    await page.goto(`${srv.base}${route.path}`);
    await expect(page.getByTestId('shell')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(600);
    const axe = await new AxeBuilder({ page }).analyze();
    const by = (impact: string) => axe.violations.filter((v) => v.impact === impact);
    const serious = [...by('serious'), ...by('critical')];
    summary.push({
      route: route.name,
      serious: serious.length,
      moderate: by('moderate').length,
      minor: by('minor').length,
      ids: axe.violations.map((v) => `${v.id}(${v.impact ?? '?'},${String(v.nodes.length)})`),
    });
    for (const v of serious) {
      failures.push(
        `${route.name}: ${v.id} ${v.help} — ${v.nodes
          .slice(0, 2)
          .map((n) => n.html.slice(0, 140))
          .join(' | ')}`,
      );
    }
  }
  console.log(`A11Y-AUDIT ${JSON.stringify(summary)}`);
  test.info().annotations.push({
    type: 'a11y-audit',
    description: JSON.stringify(summary),
  });
  expect(failures, 'axe serious/critical theo màn').toEqual([]);
});

test('audit a11y bàn phím: drawer Escape/focus-trap/trả focus + menu disabled AA (OQ-689)', async ({
  page,
}) => {
  test.setTimeout(180_000);
  // Menu disabled khi chưa mở dự án (workspace trống riêng — server
  // dự án mẫu luôn có dự án đang mở nên không có mục disabled):
  // focusable, lý do describedby, opacity nhãn = 1 và tương phản
  // chữ/nền hiệu dụng ≥ 4.5:1.
  const ws = await startGoldenWorkspaceServer(4223);
  try {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${ws.base}/`);
  await expect(page.getByTestId('shell')).toBeVisible();
  const disabled = page.locator('[aria-disabled="true"][data-testid^="menu-"]').first();
  await expect(disabled).toBeVisible();
  await disabled.focus();
  await expect(disabled).toBeFocused();
  const describedBy = await disabled.getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  const reason = await page.locator(`#${describedBy as string}`).textContent();
  expect((reason ?? '').trim().length).toBeGreaterThan(0);
  const contrast = await disabled.evaluate((el) => {
    const parse = (value: string): [number, number, number] => {
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(value);
      if (m === null) return [0, 0, 0];
      return [Number(m[1]), Number(m[2]), Number(m[3])];
    };
    const lum = ([r, g, b]: [number, number, number]): number => {
      const f = (c: number): number => {
        const x = c / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const style = getComputedStyle(el);
    let bg = 'rgb(255, 255, 255)';
    let node: HTMLElement | null = el as HTMLElement;
    while (node !== null) {
      const value = getComputedStyle(node).backgroundColor;
      if (value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent') {
        bg = value;
        break;
      }
      node = node.parentElement;
    }
    const l1 = lum(parse(style.color));
    const l2 = lum(parse(bg));
    return {
      ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
      opacity: style.opacity,
      color: style.color,
      bg,
    };
  });
  console.log(`A11Y-DISABLED-CONTRAST ${JSON.stringify(contrast)}`);
  expect(contrast.opacity).toBe('1');
  expect(contrast.ratio).toBeGreaterThanOrEqual(4.5);
  } finally {
    await ws.stop();
  }

  // Drawer tablet: mở → focus nút đóng → Tab bẫy trong drawer →
  // Shift+Tab vòng → Escape đóng + trả focus nút mở.
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto(`${srv.base}/p/crusher-sequence/dashboard`);
  await expect(page.getByTestId('dashboard-view')).toBeVisible();
  await page.getByTestId('shell-drawer-open').click();
  await expect(page.getByTestId('shell-drawer')).toBeVisible();
  await expect(page.getByTestId('shell-drawer-close')).toBeFocused();
  await shot(page, 'a11y-01-drawer-tablet.png');
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => {
      const drawer = document.querySelector('[data-testid="shell-drawer"]');
      return drawer !== null && drawer.contains(document.activeElement);
    });
    expect(inside, `Tab lần ${String(i + 1)} thoát khỏi drawer`).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  const insideAfterShift = await page.evaluate(() => {
    const drawer = document.querySelector('[data-testid="shell-drawer"]');
    return drawer !== null && drawer.contains(document.activeElement);
  });
  expect(insideAfterShift).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shell-drawer')).toHaveCount(0);
  await expect(page.getByTestId('shell-drawer-open')).toBeFocused();
});
