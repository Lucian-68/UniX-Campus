import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { chromium } from 'playwright';

export const DEFAULT_VIEWPORT = { width: 390, height: 844 };
export const COMPACT_VIEWPORT = { width: 360, height: 740 };

export const MOCK_AUTH_USER = {
  id: 101,
  email: 'student@aura.edu',
  displayName: '林同学',
  school: '清华大学',
  major: '经济与计算机',
  signature: 'Stay Hungry',
  avatarDataUrl: '',
};

/**
 * Valid 1x1 PNG buffer (68 bytes) for image/avatar/screenshot upload tests.
 */
export function createTinyPngBuffer() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
}

export async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHttpOk(url, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const ok = await new Promise((resolve) => {
        const req = http.get(url, (res) => {
          res.resume();
          resolve(res.statusCode >= 200 && res.statusCode < 400);
        });
        req.on('error', () => resolve(false));
        req.setTimeout(1000, () => {
          req.destroy();
          resolve(false);
        });
      });
      if (ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

/**
 * Spawns `process.execPath` directly on Vite's JS CLI to avoid Windows `.cmd` wrapper issues.
 */
export async function startVitePreview(repoRoot) {
  const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) {
    throw new Error(`Vite binary not found at ${viteBin}`);
  }
  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );

  let logs = '';
  child.stdout?.on('data', (chunk) => {
    logs += chunk.toString();
  });
  child.stderr?.on('data', (chunk) => {
    logs += chunk.toString();
  });

  try {
    await waitForHttpOk(url, 15_000);
  } catch (err) {
    child.kill();
    throw new Error(`${err.message}\nVite preview logs:\n${logs}`);
  }

  return {
    url,
    close: async () => {
      if (!child.killed) {
        child.kill('SIGTERM');
        await new Promise((resolve) => {
          const timer = setTimeout(() => {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
            resolve();
          }, 2000);
          child.once('exit', () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
    },
  };
}

export async function launchEdgeBrowser({ headed = false } = {}) {
  return chromium.launch({
    channel: 'msedge',
    headless: !headed,
    args: ['--disable-gpu-sandbox'],
  });
}

/**
 * Attaches mandatory pageerror + console.error collector.
 * Allows expected HTTP status resource console logs only when explicitly registered by the mock router.
 */
export function attachErrorCollector(page, expectedHttpStatuses) {
  const pageErrors = [];
  const consoleErrors = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
  });

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Chromium emits "Failed to load resource: the server responded with a status of XXX ..."
    // or "Failed to load resource: net::ERR_FAILED" for mocked non-2xx/aborted API calls.
    const statusMatch = /Failed to load resource: the server responded with a status of (\d{3})/.exec(text);
    if (statusMatch && expectedHttpStatuses.has(Number(statusMatch[1]))) {
      return;
    }
    if (expectedHttpStatuses.has('ABORTED') && /net::ERR_FAILED|net::ERR_ABORTED/i.test(text)) {
      return;
    }
    consoleErrors.push(text);
  });

  return {
    pageErrors,
    consoleErrors,
    assertClean() {
      assert.deepEqual(pageErrors, [], `Unexpected pageerror(s): ${pageErrors.join(' | ')}`);
      assert.deepEqual(consoleErrors, [], `Unexpected console.error(s): ${consoleErrors.join(' | ')}`);
    },
  };
}

/**
 * Installs deterministic offline API mocks for /unix-auth/** and /zhixiaoyuan-ai/** (plus /api/v1/** fallback).
 */
export async function installApiMocks(context, initialOverrides = {}) {
  const state = {
    authMeStatus: 401,
    currentUser: { ...MOCK_AUTH_USER },
    loginMode: 'ok',
    sendCodeMode: 'ok',
    registerMode: 'ok',
    logoutMode: 'ok',
    patchMeMode: 'ok',
    parseMode: 'ok',
    parseDelayMs: 0,
    parseCustomResult: null,
    timetableMode: 'ok',
    planMode: 'ok',
    planCustomResult: null,
    chatMode: 'ok',
    chatReplyText: '根据所选资料，建议优先完成第14周周四期中考试准备。',
    ...initialOverrides,
  };

  const requests = {
    authMe: [],
    sendCode: [],
    register: [],
    login: [],
    logout: [],
    patchMe: [],
    parse: [],
    parseTimetable: [],
    plan: [],
    chat: [],
  };

  // Statuses intentionally returned by our mock backend so Chromium's resource-load console notice is ignored.
  const expectedHttpStatuses = new Set([401]);

  const corsHeadersFor = (route) => {
    const origin = route.request().headers()['origin'];
    return origin
      ? {
          'access-control-allow-origin': origin,
          'access-control-allow-credentials': 'true',
          vary: 'Origin',
        }
      : {};
  };

  const json = (route, status, body) => {
    if (status >= 400) expectedHttpStatuses.add(status);
    return route.fulfill({
      status,
      contentType: 'application/json; charset=utf-8',
      headers: corsHeadersFor(route),
      body: JSON.stringify(body),
    });
  };

  await context.route(/\/(unix-auth|zhixiaoyuan-ai|api\/v1)\//, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method().toUpperCase();
    const postDataRaw = req.postData() || '';
    let body = null;
    if (postDataRaw && (req.headers()['content-type'] || '').includes('application/json')) {
      try {
        body = JSON.parse(postDataRaw);
      } catch {
        body = postDataRaw;
      }
    }

    // --- Auth Endpoints ---
    if (pathname.endsWith('/api/v1/auth/me') && method === 'GET') {
      requests.authMe.push({ pathname, method });
      if (state.authMeStatus === 200) {
        return json(route, 200, { user: state.currentUser });
      }
      return json(route, state.authMeStatus, { code: 'UNAUTHORIZED', message: '未登录' });
    }

    if (pathname.endsWith('/api/v1/auth/send-code') && method === 'POST') {
      requests.sendCode.push(body);
      if (state.sendCodeMode === '429') {
        return json(route, 429, { message: '发送过于频繁，请稍后再试' });
      }
      if (state.sendCodeMode === '500') {
        return json(route, 500, { message: 'Internal Server Error' });
      }
      return json(route, 200, { expiresIn: 60 });
    }

    if (pathname.endsWith('/api/v1/auth/register') && method === 'POST') {
      requests.register.push(body);
      if (state.registerMode === '400-otp' || (body && body.code !== '123456')) {
        return json(route, 400, { message: '验证码错误或已过期' });
      }
      state.currentUser = {
        ...state.currentUser,
        email: body?.email || state.currentUser.email,
        displayName: body?.displayName || state.currentUser.displayName,
      };
      state.authMeStatus = 200;
      return json(route, 200, { user: state.currentUser });
    }

    if (pathname.endsWith('/api/v1/auth/login') && method === 'POST') {
      requests.login.push(body);
      if (state.loginMode === '500-npe') {
        return json(route, 500, { message: 'java.lang.NullPointerException' });
      }
      if (state.loginMode === '401' || (body && body.password !== 'password123')) {
        return json(route, 401, { message: '邮箱或密码错误' });
      }
      state.currentUser = {
        ...state.currentUser,
        email: body?.email || state.currentUser.email,
      };
      state.authMeStatus = 200;
      return json(route, 200, { user: state.currentUser });
    }

    if (pathname.endsWith('/api/v1/auth/logout') && method === 'POST') {
      requests.logout.push({});
      state.authMeStatus = 401;
      if (state.logoutMode === '500') {
        return json(route, 500, { message: 'Logout error' });
      }
      return json(route, 200, { ok: true });
    }

    if (pathname.endsWith('/api/v1/auth/me') && method === 'PATCH') {
      requests.patchMe.push(body);
      if (state.patchMeMode === '500') {
        return json(route, 500, { message: 'Internal Server Error' });
      }
      if (state.patchMeMode === 'omit-optional') {
        const coreUser = {
          id: state.currentUser.id,
          email: state.currentUser.email,
          displayName: body?.displayName ?? state.currentUser.displayName,
          school: body?.school ?? state.currentUser.school,
          major: body?.major ?? state.currentUser.major,
        };
        state.currentUser = { ...state.currentUser, ...coreUser };
        return json(route, 200, { user: coreUser });
      }
      state.currentUser = { ...state.currentUser, ...(body || {}) };
      return json(route, 200, { user: state.currentUser });
    }

    // --- AI / Parse Endpoints ---
    if (pathname.endsWith('/api/v1/parse') && method === 'POST') {
      const contentType = req.headers()['content-type'] || '';
      const rawText = postDataRaw;
      const isText =
        /name="input_type"[\r\n]+text/.test(rawText) ||
        rawText.includes('input_type=text') ||
        rawText.includes('"text"');
      requests.parse.push({ contentType, isText, rawSnippet: rawText.slice(0, 600) });

      if (state.parseDelayMs > 0) {
        await new Promise((r) => setTimeout(r, state.parseDelayMs));
      }
      if (state.parseMode === 'abort') {
        expectedHttpStatuses.add('ABORTED');
        return route.abort('failed');
      }
      if (state.parseMode === '500') {
        return json(route, 500, { code: 'PARSE_FAILED', message: '解析云函数异常', retryable: true });
      }
      if (state.parseCustomResult) {
        return json(route, 200, state.parseCustomResult);
      }
      return json(route, 200, {
        parse_result_id: `pr-${Date.now()}`,
        document_id: `doc-${Date.now()}`,
        status: '成功',
        fields: [
          {
            field_id: 'f-title',
            field_name: '通知主题',
            value: '高等数学期中测验与作业安排',
            value_type: 'string',
            confidence: 0.96,
            source_quote: '高数作业第5章于2026-12-10前提交至学堂在线',
            location: '第1段',
            page: 1,
            needs_confirmation: true,
            conflict: null,
            evidence_kind: 'explicit',
          },
          {
            field_id: 'f-deadline',
            field_name: '截止日期',
            value: '2026-12-10',
            value_type: 'date',
            confidence: 0.94,
            source_quote: '2026-12-10前提交至学堂在线',
            location: '第1段',
            page: 1,
            needs_confirmation: true,
            conflict: null,
            evidence_kind: 'explicit',
          },
        ],
        course_assessment: null,
        notice: { summary: '高数作业第5章于2026-12-10前提交至学堂在线', deadline: '2026-12-10' },
        warnings: [],
        errors: [],
      });
    }

    if (pathname.endsWith('/api/v1/parse-timetable') && method === 'POST') {
      requests.parseTimetable.push({ rawSnippet: postDataRaw.slice(0, 300) });
      if (state.timetableMode === '500') {
        return json(route, 500, { message: '课表解析服务异常' });
      }
      if (state.timetableMode === 'empty') {
        return json(route, 200, {
          document_id: `sched-${Date.now()}`,
          status: '失败',
          courses: [],
          warnings: ['没有识别出课程，请换一张更清晰的截图'],
          errors: [],
        });
      }
      return json(route, 200, {
        document_id: `sched-${Date.now()}`,
        status: '成功',
        courses: [
          {
            title: '机器学习导论',
            weekday: 3,
            start: '14:00',
            end: '15:40',
            room: 'FIT 1-312',
            teacher: '李教授',
            weeks: '1-16 周',
          },
        ],
        warnings: [],
        errors: [],
      });
    }

    if (pathname.endsWith('/api/v1/plan') && method === 'POST') {
      requests.plan.push(body);
      if (state.planMode === '500') {
        return json(route, 500, { message: '规划服务暂时不可用' });
      }
      if (state.planCustomResult) {
        return json(route, 200, state.planCustomResult);
      }
      if (state.planMode === 'empty-nodes') {
        return json(route, 200, {
          schema_version: 'plan_preview.v1',
          preview_id: `plan-${Date.now()}`,
          status: 'draft',
          title: '空计划',
          source_refs: [],
          nodes: [],
          warnings: ['未提取到可执行节点'],
        });
      }
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const docIds = Array.isArray(body?.documents)
        ? body.documents.map((d) => ({ document_id: d.document_id }))
        : [{ document_id: 'macro-syllabus' }];
      return json(route, 200, {
        schema_version: 'plan_preview.v1',
        preview_id: `plan-${Date.now()}`,
        status: 'draft',
        title: '期中复习冲刺计划',
        source_refs: docIds,
        nodes: [
          {
            node_id: 'pn-1',
            name: '梳理 IS-LM 曲线核心推导',
            due: tomorrow,
            needs_confirmation: false,
            completed: false,
            conflict: null,
            source_refs: docIds,
          },
          {
            node_id: 'pn-2',
            name: '完成历年期中真题演练',
            due: tomorrow,
            needs_confirmation: false,
            completed: false,
            conflict: null,
            source_refs: docIds,
          },
          ...(state.planMode === 'three-nodes'
            ? [
                {
                  node_id: 'pn-3',
                  name: '整理错题与公式速查卡',
                  due: tomorrow,
                  needs_confirmation: false,
                  completed: false,
                  conflict: null,
                  source_refs: docIds,
                },
              ]
            : []),
        ],
        warnings: [],
      });
    }

    if (pathname.endsWith('/api/v1/schools/registry') && method === 'GET') {
      return route.fulfill({
        status: 304,
        headers: corsHeadersFor(route),
        body: '',
      });
    }

    if (pathname.endsWith('/api/v1/workspace')) {
      if (method === 'OPTIONS') {
        return route.fulfill({
          status: 204,
          headers: {
            ...corsHeadersFor(route),
            'access-control-allow-methods': 'GET, PUT, OPTIONS',
            'access-control-allow-headers': 'content-type, if-none-match, authorization',
          },
          body: '',
        });
      }
      if (method === 'GET') {
        return route.fulfill({
          status: 304,
          headers: corsHeadersFor(route),
          body: '',
        });
      }
      if (method === 'PUT') {
        const rev = Number(body?.baseRevision ?? 0) + 1;
        return json(route, 200, {
          snapshot: {
            revision: rev,
            updatedAt: new Date().toISOString(),
            workspace: body?.workspace ?? {},
          },
        });
      }
    }

    if (pathname.endsWith('/api/v1/chat') && method === 'POST') {
      requests.chat.push(body);
      if (state.chatMode === '500') {
        return json(route, 500, { message: '模型响应超时' });
      }
      return json(route, 200, {
        request_id: body?.request_id || `chat-${Date.now()}`,
        answer: state.chatReplyText,
      });
    }

    return route.continue();
  });

  return { state, requests, expectedHttpStatuses };
}

export async function createTestSession(browser, options = {}) {
  const {
    baseUrl,
    viewport = DEFAULT_VIEWPORT,
    reducedMotion,
    mockOverrides = {},
  } = options;

  const context = await browser.newContext({
    baseURL: baseUrl,
    viewport,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    ...(reducedMotion ? { reducedMotion } : {}),
  });

  const mocks = await installApiMocks(context, mockOverrides);
  const page = await context.newPage();
  const errors = attachErrorCollector(page, mocks.expectedHttpStatuses);

  return {
    context,
    page,
    mocks,
    errors,
    async close() {
      await context.close();
    },
  };
}

export function anchor(page, testId, fallbackLocator) {
  const primary = page.getByTestId(testId);
  return fallbackLocator ? primary.or(fallbackLocator).first() : primary;
}

export function getDockPendingDot(page) {
  return page.locator('[data-testid="dock-pending-dot"], [aria-label$="项待审"]');
}

export async function assertNoHorizontalOverflow(page, label = '') {
  const expectedWidth = page.viewportSize()?.width ?? 390;
  const metrics = await page.evaluate((expW) => {
    const offenders = [];
    const elements = document.querySelectorAll('body *');
    for (const el of elements) {
      if (el.closest('.no-scrollbar, .overflow-x-auto, [data-allow-horizontal-scroll]')) continue;
      if (el.matches('.specular-sweep, .laser-sweep, .photon-beam, .radar-spin, .eq-bar')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      if (el.tagName === 'DIALOG' && !el.hasAttribute('open')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.right > expW + 2) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          id: el.id || undefined,
          testId: el.getAttribute('data-testid') || undefined,
          right: Math.round(rect.right * 10) / 10,
          width: Math.round(rect.width * 10) / 10,
        });
        if (offenders.length >= 5) break;
      }
    }
    return {
      expectedWidth: expW,
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body ? document.body.scrollWidth : 0,
      innerWidth: window.innerWidth,
      offenders,
    };
  }, expectedWidth);

  assert.ok(
    metrics.innerWidth <= expectedWidth,
    `Viewport expanded beyond target width${label ? ` (${label})` : ''}: innerWidth=${metrics.innerWidth} > expectedWidth=${expectedWidth}`,
  );
  assert.ok(
    metrics.scrollWidth <= expectedWidth,
    `Horizontal overflow detected${label ? ` (${label})` : ''}: scrollWidth=${metrics.scrollWidth} > expectedWidth=${expectedWidth}`,
  );
  assert.deepEqual(
    metrics.offenders,
    [],
    `Clipped or overflowing element(s) exceed viewport width ${expectedWidth}${label ? ` (${label})` : ''}: ${JSON.stringify(metrics.offenders)}`,
  );
  return metrics;
}

export async function waitForSplashSettled(page) {
  const splash = page.getByTestId('splash-screen');
  // Wait briefly if splash is visible, then wait for auth gate, spatial topbar, or dock-free darkroom route
  await page.waitForFunction(
    () => {
      const sp = document.querySelector('[data-testid="splash-screen"]');
      const auth = document.querySelector('[data-testid="auth-gate-modal"], [role="dialog"]');
      const topbar = document.querySelector('[data-testid="spatial-topbar"]');
      const darkroom = document.querySelector('[data-testid="darkroom-sheet"], [data-testid="darkroom-not-found"]');
      return (!sp || getComputedStyle(sp).display === 'none') && Boolean(auth || topbar || darkroom);
    },
    null,
    { timeout: 10_000 },
  );
  if ((await splash.count()) > 0) {
    await splash.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
  }
}

export async function waitForToast(page, pattern, timeout = 5_000) {
  const toast = page.getByTestId('quick-toast').filter({ hasText: pattern }).first();
  await toast.waitFor({ state: 'visible', timeout });
  return toast.innerText();
}

export async function enterGuestMode(page) {
  await page.goto('/#/');
  await waitForSplashSettled(page);
  const guestBtn = anchor(page, 'guest-entry-btn', page.getByRole('button', { name: /免登本地体验/ }));
  await guestBtn.waitFor({ state: 'visible', timeout: 8_000 });
  await guestBtn.click();
  await page.getByTestId('spatial-topbar').waitFor({ state: 'visible', timeout: 8_000 });
}

export async function loginViaAuthGate(page, email = 'student@aura.edu', password = 'password123') {
  await page.goto('/#/');
  await waitForSplashSettled(page);
  const authModal = page.getByTestId('auth-gate-modal');
  await authModal.waitFor({ state: 'visible', timeout: 8_000 });
  const loginTab = anchor(page, 'auth-login-tab', page.getByRole('button', { name: /登录/ }).first());
  if ((await loginTab.count()) > 0) {
    await loginTab.click();
  }
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await authModal.locator('button[type="submit"]').click();
  await page.getByTestId('spatial-topbar').waitFor({ state: 'visible', timeout: 8_000 });
}

export async function captureScreenshot(page, screenshotsDir, filename) {
  if (!screenshotsDir) return null;
  fs.mkdirSync(screenshotsDir, { recursive: true });
  await page.evaluate(() => document.fonts?.ready).catch(() => undefined);
  await page.waitForTimeout(450);
  const target = path.join(screenshotsDir, filename);
  await page.screenshot({ path: target, fullPage: false });
  return target;
}

export async function performHorizontalDrag(page, locator, deltaX, steps = 16) {
  await locator.waitFor({ state: 'visible' });
  await page.waitForTimeout(320);
  const box = await locator.boundingBox();
  assert.ok(box, 'Target element for drag must have a valid boundingBox');
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  for (let i = 1; i <= steps; i += 1) {
    await page.mouse.move(startX + (deltaX * i) / steps, startY);
    await new Promise((r) => setTimeout(r, 12));
  }
  await page.mouse.up();
  await page.waitForTimeout(320);
}

export async function getComputedAnimationNames(page, selector) {
  return page.evaluate((sel) => {
    const els = Array.from(document.querySelectorAll(sel));
    return els.map((el) => {
      const cs = getComputedStyle(el);
      return {
        animationName: cs.animationName,
        animationDuration: cs.animationDuration,
        animationPlayState: cs.animationPlayState,
        backdropFilter:
          cs.backdropFilter && cs.backdropFilter !== 'none'
            ? cs.backdropFilter
            : cs.webkitBackdropFilter || '',
        backgroundColor: cs.backgroundColor,
        color: cs.color,
      };
    });
  }, selector);
}

export async function assertActiveAnimation(page, selector) {
  const list = await getComputedAnimationNames(page, selector);
  assert.ok(
    list.length > 0 && list.some((x) => x.animationName && x.animationName !== 'none'),
    `Expected active animation on ${selector}, got ${JSON.stringify(list)}`,
  );
  return list;
}

export async function assertReducedMotionPaused(page, selector) {
  const list = await getComputedAnimationNames(page, selector);
  assert.ok(list.length > 0, `Expected element matching ${selector} under reduced-motion`);
  const allPausedOrDisabled = list.every(
    (x) =>
      x.animationPlayState === 'paused' ||
      x.animationName === 'none' ||
      x.animationDuration === '0s' ||
      x.animationDuration === '0.001s',
  );
  assert.ok(
    allPausedOrDisabled,
    `Expected ${selector} animations to pause/disable under prefers-reduced-motion: reduce, got ${JSON.stringify(list)}`,
  );
  return list;
}
