/**
 * UniX 100 轮自动化混合压力测试与内存泄漏回归脚本
 *
 * 在真实 Edge 浏览器（390×844 移动端视口 + 4× CPU 节流）下连续执行 100 轮混合交互：
 * - 5 个主 Tab 切换、课表视图/周次切换、深色/浅色/OLED 三模式切换、个人资料面板开关、资料库搜索
 * 每轮记录耗时、JS 堆内存、DOM 节点数、backdrop-filter 数、will-change 数与零错误校验。
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  installApiMocks,
  launchEdgeBrowser,
  startVitePreview,
} from './e2e/helpers.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const TOTAL_ROUNDS = 100;
const TAB_IDS = [
  'dock-tab-review',
  'dock-tab-timeline',
  'dock-tab-campus',
  'dock-tab-vault',
  'dock-tab-portal',
];

async function main() {
  const server = await startVitePreview(REPO_ROOT);
  const browser = await launchEdgeBrowser({ headed: false });

  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    await installApiMocks(context);

    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!/Failed to load resource: the server responded with a status of 401/.test(text)) {
          consoleErrors.push(text);
        }
      }
    });

    await page.goto(server.url, { waitUntil: 'domcontentloaded' });
    const guestBtn = page.getByTestId('guest-entry-btn');
    await guestBtn.waitFor({ state: 'visible', timeout: 10000 });
    await guestBtn.click();
    await page.getByTestId('bottom-dock').waitFor({ state: 'visible', timeout: 10000 });

    const roundMetrics = [];
    const startAll = Date.now();

    for (let round = 1; round <= TOTAL_ROUNDS; round += 1) {
      const r0 = performance.now();
      const tabId = TAB_IDS[(round - 1) % TAB_IDS.length];
      await page.getByTestId(tabId).click();

      // Rotate real user interactions across rounds
      if (tabId === 'dock-tab-timeline') {
        if (round % 10 === 2) {
          await page.getByTestId('view-mode-grid-btn').click();
        } else if (round % 10 === 7) {
          await page.getByTestId('view-mode-timeline-btn').click();
        }
      } else if (tabId === 'dock-tab-vault' && round % 15 === 4) {
        const search = page.getByTestId('vault-search-input');
        await search.fill('宏观');
        await search.fill('');
      }

      // Cycle Dark / Light / OLED every 12 rounds
      if (round % 12 === 0) {
        await page.getByTestId('quick-theme-toggle-btn').click();
      }

      // Open & close ProfileSheet every 20 rounds
      if (round % 20 === 0) {
        await page.getByTestId('profile-trigger-btn').click();
        await page.getByTestId('profile-sheet').waitFor({ state: 'visible', timeout: 5000 });
        await page.getByRole('button', { name: '关闭', exact: true }).click();
      }

      // Wait 2 rAFs for paint commit
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      );

      const durMs = Number((performance.now() - r0).toFixed(1));

      // Sample heap & DOM every 10 rounds (and round 1)
      if (round === 1 || round % 10 === 0) {
        const snap = await page.evaluate(() => {
          const all = document.querySelectorAll('*');
          let blurCount = 0;
          let willChangeCount = 0;
          for (const el of all) {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || cs.contentVisibility === 'hidden') {
              continue;
            }
            const bf = cs.backdropFilter || cs.webkitBackdropFilter || '';
            if (bf && bf !== 'none') blurCount += 1;
            if (cs.willChange && cs.willChange !== 'auto') willChangeCount += 1;
          }
          return {
            domNodes: all.length,
            blurCount,
            willChangeCount,
            overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
            heapMB: performance.memory
              ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2))
              : null,
          };
        });
        roundMetrics.push({ round, durMs, ...snap });
      } else {
        roundMetrics.push({ round, durMs });
      }
    }

    const totalSec = Number(((Date.now() - startAll) / 1000).toFixed(2));
    const durations = roundMetrics.map((m) => m.durMs).sort((a, b) => a - b);
    const p50 = durations[Math.floor(durations.length * 0.5)];
    const p95 = durations[Math.floor(durations.length * 0.95)];
    const avgMs = Number(
      (durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(1),
    );

    const sampled = roundMetrics.filter((m) => typeof m.heapMB === 'number');
    const firstHeap = sampled[0]?.heapMB ?? 0;
    const lastHeap = sampled[sampled.length - 1]?.heapMB ?? 0;
    const maxBlur = Math.max(...sampled.map((m) => m.blurCount ?? 0));
    const maxWillChange = Math.max(...sampled.map((m) => m.willChangeCount ?? 0));
    const anyOverflow = sampled.some((m) => m.overflow);

    const summary = {
      totalRounds: TOTAL_ROUNDS,
      totalSec,
      avgRoundMs: avgMs,
      p50RoundMs: p50,
      p95RoundMs: p95,
      firstHeapMB: firstHeap,
      lastHeapMB: lastHeap,
      heapDeltaMB: Number((lastHeap - firstHeap).toFixed(2)),
      maxVisibleBackdropBlur: maxBlur,
      maxVisibleWillChange: maxWillChange,
      anyHorizontalOverflow: anyOverflow,
      pageErrorCount: pageErrors.length,
      consoleErrorCount: consoleErrors.length,
      checkpoints: sampled,
    };

    console.log(JSON.stringify(summary, null, 2));

    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);
    assert.equal(anyOverflow, false, 'Horizontal overflow detected during 100-round soak test');
    assert.ok(maxBlur <= 4, `Too many visible backdrop-filter layers: ${maxBlur}`);
    assert.ok(lastHeap - firstHeap < 15, `Potential memory leak: heap grew by ${(lastHeap - firstHeap).toFixed(2)} MB`);
  } finally {
    await browser.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
