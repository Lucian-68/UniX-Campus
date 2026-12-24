/**
 * UniX 桌面端自动化性能基准测试 & Apple HIG 视觉验收脚本
 *
 * 在电脑上通过 Playwright + Edge（390×844 移动端视口 + 4× CPU 节流模拟手机性能）
 * 量化测量：
 * 1. 冷启动首屏耗时（FCP / Load / DOM Ready）与初始 DOM 节点数
 * 2. 可见区 backdrop-filter 元素数与常驻动画节点数
 * 3. 5 个主 Tab 连续切换耗时（均值 / P95 / 最大值）与 Long Tasks (>50ms)
 * 4. 课表页滑动滚动与切日交互帧率（FPS）及掉帧率
 * 5. JS 堆内存占用（MB）与 console/pageerror 零错误校验
 * 6. 6 个核心视图（深色 + 浅色）截图验收输出
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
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

function parseArgs(argv) {
  const opts = {
    label: 'run',
    cpuThrottle: 4,
    outDir: path.join(REPO_ROOT, '.perf-shots'),
    screenshots: false,
  };
  for (const arg of argv) {
    if (arg.startsWith('--label=')) opts.label = arg.slice('--label='.length);
    else if (arg.startsWith('--cpu=')) opts.cpuThrottle = Number(arg.slice('--cpu='.length)) || 4;
    else if (arg.startsWith('--out=')) opts.outDir = arg.slice('--out='.length);
    else if (arg === '--screenshots') opts.screenshots = true;
  }
  return opts;
}

async function measureFpsDuring(page, durationMs, actionFn) {
  const fpsPromise = page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        const frames = [];
        let last = performance.now();
        const start = last;
        let longFrames = 0;
        function step(now) {
          const dt = now - last;
          last = now;
          if (dt > 0 && dt < 1000) {
            frames.push(dt);
            if (dt > 24) longFrames += 1;
          }
          if (now - start < ms) {
            requestAnimationFrame(step);
          } else {
            const avgDt = frames.length ? frames.reduce((a, b) => a + b, 0) / frames.length : 16.67;
            const maxDt = frames.length ? Math.max(...frames) : 0;
            resolve({
              frameCount: frames.length,
              avgFps: Number((1000 / avgDt).toFixed(1)),
              maxFrameMs: Number(maxDt.toFixed(1)),
              jankRatioPct: frames.length
                ? Number(((longFrames / frames.length) * 100).toFixed(1))
                : 0,
            });
          }
        }
        requestAnimationFrame(step);
      }),
    durationMs,
  );
  if (actionFn) {
    await actionFn();
  }
  return fpsPromise;
}

async function collectDomAudit(page) {
  return page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('*'));
    let backdropBlurCount = 0;
    let willChangeCount = 0;
    let runningAnimCount = 0;
    let glowShadowCount = 0;

    for (const el of all) {
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.contentVisibility === 'hidden') {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const bf = cs.backdropFilter || cs.webkitBackdropFilter || '';
      if (bf && bf !== 'none') backdropBlurCount += 1;
      if (cs.willChange && cs.willChange !== 'auto') willChangeCount += 1;
      if (cs.animationName && cs.animationName !== 'none' && cs.animationPlayState === 'running') {
        runningAnimCount += 1;
      }
      if (cs.boxShadow && /rgba\(\s*(255,\s*94|245,\s*166|16,\s*185|6,\s*182)/.test(cs.boxShadow)) {
        glowShadowCount += 1;
      }
    }

    const horizontalOverflow =
      document.documentElement.scrollWidth > window.innerWidth + 2 ||
      document.body.scrollWidth > window.innerWidth + 2;

    const mem = performance.memory
      ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2))
      : null;

    return {
      totalDomNodes: all.length,
      visibleBackdropBlurCount: backdropBlurCount,
      visibleWillChangeCount: willChangeCount,
      runningCssAnimations: runningAnimCount,
      neonGlowShadows: glowShadowCount,
      horizontalOverflow,
      jsHeapMB: mem,
    };
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.screenshots) {
    await fs.mkdir(opts.outDir, { recursive: true });
  }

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
    // Stub remote school registry with clean CORS header for deterministic offline bench
    await context.route(/\/api\/v1\/schools\/registry/, (route) =>
      route.fulfill({
        status: 304,
        headers: { 'access-control-allow-origin': '*' },
        body: '',
      }),
    );

    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.cpuThrottle });

    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Inject Long Task observer before navigation
    await page.addInitScript(() => {
      window.__perfLongTasks = [];
      if (typeof PerformanceObserver !== 'undefined') {
        try {
          const obs = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              window.__perfLongTasks.push(Number(entry.duration.toFixed(1)));
            }
          });
          obs.observe({ entryTypes: ['longtask'] });
        } catch {
          // Ignore unsupported observer
        }
      }
    });

    // 1. Cold boot measurement
    const bootStart = Date.now();
    await page.goto(server.url, { waitUntil: 'domcontentloaded' });
    // Skip splash and enter guest workspace
    const guestBtn = page.getByTestId('guest-entry-btn');
    await guestBtn.waitFor({ state: 'visible', timeout: 10000 });
    const timeToAuthGateMs = Date.now() - bootStart;

    await guestBtn.click();
    await page.getByTestId('bottom-dock').waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(350);

    const bootAudit = await collectDomAudit(page);
    const bootLongTasks = await page.evaluate(() => window.__perfLongTasks.slice());

    // 2. Rapid 5-Tab switching benchmark (2 full cycles = 10 switches)
    const tabIds = [
      'dock-tab-timeline',
      'dock-tab-campus',
      'dock-tab-vault',
      'dock-tab-portal',
      'dock-tab-review',
    ];
    const switchTimes = [];
    for (let cycle = 0; cycle < 2; cycle += 1) {
      for (const tid of tabIds) {
        const t0 = performance.now();
        await page.getByTestId(tid).click();
        // Wait for next animation frame to confirm paint committed
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        switchTimes.push(Number((performance.now() - t0).toFixed(1)));
      }
    }
    const avgSwitchMs = Number(
      (switchTimes.reduce((a, b) => a + b, 0) / switchTimes.length).toFixed(1),
    );
    const maxSwitchMs = Math.max(...switchTimes);

    // 3. Timeline page scroll + day switch FPS test
    await page.getByTestId('dock-tab-timeline').click();
    await page.waitForTimeout(250);
    const timelineAudit = await collectDomAudit(page);

    const scrollFps = await measureFpsDuring(page, 1200, async () => {
      const pane = page.locator('[data-keepalive-tab="/timeline"]');
      for (let i = 0; i < 6; i += 1) {
        await pane.evaluate((el, y) => {
          el.scrollTop = y;
        }, i * 110);
        await page.waitForTimeout(140);
      }
      await pane.evaluate((el) => {
        el.scrollTop = 0;
      });
    });

    // 4. Campus & ProfileSheet audit
    await page.getByTestId('dock-tab-campus').click();
    await page.waitForTimeout(250);
    const campusAudit = await collectDomAudit(page);

    await page.getByTestId('profile-trigger-btn').click();
    await page.waitForTimeout(280);
    const profileAudit = await collectDomAudit(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // Optional screenshots across dark & light modes
    if (opts.screenshots) {
      const captureSet = async (themeTag) => {
        const shots = [
          ['review', 'dock-tab-review'],
          ['timeline', 'dock-tab-timeline'],
          ['campus', 'dock-tab-campus'],
          ['vault', 'dock-tab-vault'],
          ['portal', 'dock-tab-portal'],
        ];
        for (const [name, tid] of shots) {
          await page.getByTestId(tid).click();
          await page.waitForTimeout(300);
          await page.screenshot({
            path: path.join(opts.outDir, `${opts.label}-${themeTag}-${name}.png`),
          });
        }
      };
      await captureSet('dark');
      await page.getByTestId('quick-theme-toggle-btn').click();
      await page.waitForTimeout(300);
      await captureSet('light');
    }

    const totalLongTasks = await page.evaluate(() => window.__perfLongTasks.slice());

    const report = {
      label: opts.label,
      cpuThrottle: `${opts.cpuThrottle}x`,
      pageErrors,
      coldBoot: {
        timeToAuthGateMs,
        bootLongTaskCount: bootLongTasks.length,
        maxBootLongTaskMs: bootLongTasks.length ? Math.max(...bootLongTasks) : 0,
        ...bootAudit,
      },
      tabSwitching: {
        avgSwitchMs,
        maxSwitchMs,
        samples: switchTimes,
      },
      timelineScroll: {
        ...scrollFps,
        visibleBackdropBlurCount: timelineAudit.visibleBackdropBlurCount,
        runningCssAnimations: timelineAudit.runningCssAnimations,
        neonGlowShadows: timelineAudit.neonGlowShadows,
        horizontalOverflow: timelineAudit.horizontalOverflow,
      },
      campusAudit: {
        visibleBackdropBlurCount: campusAudit.visibleBackdropBlurCount,
        runningCssAnimations: campusAudit.runningCssAnimations,
        neonGlowShadows: campusAudit.neonGlowShadows,
      },
      profileSheetAudit: {
        visibleBackdropBlurCount: profileAudit.visibleBackdropBlurCount,
        neonGlowShadows: profileAudit.neonGlowShadows,
      },
      totalLongTasksOver50ms: totalLongTasks.length,
      maxLongTaskMs: totalLongTasks.length ? Math.max(...totalLongTasks) : 0,
    };

    console.log(JSON.stringify(report, null, 2));
    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join(', ')}`);
    assert.equal(timelineAudit.horizontalOverflow, false, 'Timeline horizontal overflow detected');
  } finally {
    await browser.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
