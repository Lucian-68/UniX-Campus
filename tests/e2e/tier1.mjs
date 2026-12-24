import assert from 'node:assert/strict';
import {
  anchor,
  assertActiveAnimation,
  assertNoHorizontalOverflow,
  createTestSession,
  createTinyPngBuffer,
  enterGuestMode,
  getComputedAnimationNames,
  getDockPendingDot,
  loginViaAuthGate,
  performHorizontalDrag,
  waitForSplashSettled,
  waitForToast,
} from './helpers.mjs';

export function buildTier1Tests() {
  return [
    // ======================== AREA A: Boot Splash, Auth Gate & Guest Mode ========================
    {
      id: 'T1-A01',
      title: 'Boot Splash displays #07090F obsidian canvas and resolves to Auth Gate when unauthenticated',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          const splash = s.page.getByTestId('splash-screen');
          await splash.waitFor({ state: 'visible', timeout: 3_000 });
          const bg = await splash.evaluate((el) => getComputedStyle(el).backgroundColor);
          assert.equal(bg, 'rgb(7, 9, 15)');
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('auth-gate-modal').waitFor({ state: 'visible', timeout: 5_000 });
          assert.equal(await splash.count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-A02',
      title: '1-Tap Guest Mode enters Spatial Workbench without network auth',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          assert.equal(await s.page.getByTestId('auth-gate-modal').count(), 0);
          await s.page.getByTestId('spatial-topbar').waitFor({ state: 'visible' });
          await s.page.getByTestId('dynamic-island').waitFor({ state: 'visible' });
          await s.page.getByTestId('swipe-deck-3d').waitFor({ state: 'visible' });
          await s.page.getByTestId('bottom-dock').waitFor({ state: 'visible' });
          assert.equal(s.mocks.requests.login.length, 0);
          assert.equal(s.mocks.requests.register.length, 0);
          await assertNoHorizontalOverflow(s.page, 'T1-A02');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-A03',
      title: 'Email + Password Login authenticates and enters / workbench',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await loginViaAuthGate(s.page, 'student@aura.edu', 'password123');
          assert.equal(s.mocks.requests.login.length, 1);
          assert.deepEqual(s.mocks.requests.login[0], { email: 'student@aura.edu', password: 'password123' });
          assert.equal(await s.page.getByTestId('auth-gate-modal').count(), 0);
          const triggerText = await s.page.getByTestId('profile-trigger-btn').innerText();
          assert.match(triggerText, /林同学/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-A04',
      title: 'Password visibility toggle switches type="password" to type="text" and back',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          await waitForSplashSettled(s.page);
          const pwd = s.page.locator('input[name="password"]');
          await pwd.fill('secret1234');
          assert.equal(await pwd.getAttribute('type'), 'password');
          await s.page.getByRole('button', { name: '显示密码' }).click();
          assert.equal(await pwd.getAttribute('type'), 'text');
          assert.equal(await pwd.inputValue(), 'secret1234');
          await s.page.getByRole('button', { name: '隐藏密码' }).click();
          assert.equal(await pwd.getAttribute('type'), 'password');
          assert.equal(await pwd.inputValue(), 'secret1234');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-A05',
      title: 'Registration tab requests 60s OTP countdown and registers new account',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          await waitForSplashSettled(s.page);
          await anchor(s.page, 'auth-register-tab', s.page.getByRole('button', { name: /注册新账号|注册账号/ })).click();
          await s.page.locator('input[name="displayName"]').fill('林同学');
          await s.page.locator('input[name="email"]').fill('lin@aura.edu');
          await s.page.getByRole('button', { name: '发送验证码' }).click();
          const countdownBtn = s.page.getByRole('button', { name: /\d+s/ });
          await countdownBtn.waitFor({ state: 'visible' });
          assert.equal(await countdownBtn.isDisabled(), true);
          await s.page.locator('input[name="verificationCode"]').fill('123456');
          await s.page.locator('input[name="password"]').fill('password123');
          await s.page.getByRole('button', { name: /注册并进入|注册并登录/ }).click();
          await s.page.getByTestId('spatial-topbar').waitFor({ state: 'visible' });
          assert.equal(s.mocks.requests.register.length, 1);
          const regPayload = s.mocks.requests.register[0];
          assert.equal(regPayload.email, 'lin@aura.edu');
          assert.equal(regPayload.displayName, '林同学');
          assert.equal(regPayload.code, '123456');
          assert.equal(regPayload.password, 'password123');
          if (regPayload.schoolId !== undefined) {
            assert.equal(typeof regPayload.schoolId, 'string');
          }
          assert.equal(await s.page.getByTestId('auth-gate-modal').count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-A06',
      title: 'Session restoration skips Auth Gate when /auth/me returns 200',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { authMeStatus: 200 },
        });
        try {
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          await waitForSplashSettled(s.page);
          assert.equal(await s.page.getByTestId('auth-gate-modal').count(), 0);
          await s.page.getByTestId('spatial-topbar').waitFor({ state: 'visible' });
          await s.page.getByTestId('swipe-deck-3d').waitFor({ state: 'visible' });
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA B: Profile Cockpit & Native Notifications ========================
    {
      id: 'T1-B01',
      title: 'Open Profile Cockpit sheet from SpatialTopBar capsule',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          const sheet = s.page.getByTestId('profile-sheet');
          await sheet.waitFor({ state: 'visible' });
          const text = await sheet.innerText();
          assert.match(text, /本地访客/);
          assert.ok(await sheet.getByRole('switch').count() > 0);
          await assertNoHorizontalOverflow(s.page, 'T1-B01');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-B02',
      title: 'Edit Profile fields (displayName, school, major, signature) and save',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await loginViaAuthGate(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /编辑资料/ }).click();
          await s.page.locator('input[name="displayName"]').fill('陈星辰');
          await s.page.locator('input[name="school"]').fill('清华大学');
          await s.page.locator('input[name="major"]').fill('计算机科学');
          await s.page.locator('input[name="signature"]').fill('Stay Hungry');
          await s.page.getByRole('button', { name: /保存资料/ }).click();
          await waitForToast(s.page, /个人资料已同步至云端|个人资料已更新/);
          const sheetText = await s.page.getByTestId('profile-sheet').innerText();
          assert.match(sheetText, /陈星辰/);
          assert.match(sheetText, /清华大学/);
          assert.match(sheetText, /计算机科学/);
          assert.match(sheetText, /Stay Hungry/);
          await assertNoHorizontalOverflow(s.page, 'T1-B02');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-B03',
      title: 'Upload valid PNG avatar compresses to data:image/jpeg and updates trigger thumbnail',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await loginViaAuthGate(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /编辑资料/ }).click();
          await s.page.locator('input[name="avatar"]').setInputFiles({
            name: 'avatar.png',
            mimeType: 'image/png',
            buffer: createTinyPngBuffer(),
          });
          await s.page.getByTestId('profile-sheet').locator('img[src^="data:image/"]').waitFor({ state: 'visible', timeout: 5_000 });
          await s.page.getByRole('button', { name: /保存资料/ }).click();
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });
          assert.equal(s.mocks.requests.patchMe.length, 1);
          assert.ok(s.mocks.requests.patchMe[0].avatarDataUrl.startsWith('data:image/'));
          const imgSrc = await s.page.getByTestId('profile-sheet').locator('img').first().getAttribute('src');
          assert.ok(imgSrc && imgSrc.startsWith('data:image/'));
          const topbarImg = await s.page.getByTestId('profile-trigger-btn').locator('img').getAttribute('src');
          assert.ok(topbarImg && topbarImg.startsWith('data:image/'));
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-B04',
      title: 'Toggle Campus Notifications ON/OFF persists in workspace',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          const sw = s.page.getByTestId('profile-sheet').getByRole('switch');
          await sw.click();
          assert.equal(await sw.getAttribute('aria-checked'), 'false');
          await waitForToast(s.page, /已暂停静音提醒同步/);
          const storedOff = await s.page.evaluate(() => {
            const k = Object.keys(localStorage).find((x) => x.startsWith('unix.local.v1:'));
            return k ? JSON.parse(localStorage.getItem(k)).data.notificationOn : null;
          });
          assert.equal(storedOff, false);
          await sw.click();
          assert.equal(await sw.getAttribute('aria-checked'), 'true');
          await waitForToast(s.page, /已开启静音课程与DDL提醒/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-B05',
      title: 'System Notification Settings button shows safe Web fallback prompt',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /系统设置/ }).click();
          await waitForToast(s.page, /请在系统设置 → 应用通知中开启 UniX 提醒权限|请在系统设置中打开 UniX 通知权限/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-B06',
      title: 'Logout clears session and returns to Auth Gate',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await loginViaAuthGate(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /退出登录/ }).click();
          await s.page.getByTestId('auth-gate-modal').waitFor({ state: 'visible' });
          assert.equal(s.mocks.requests.logout.length, 1);
          assert.equal(await s.page.getByTestId('spatial-topbar').count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA C: View 1 — DeckReviewPage ========================
    {
      id: 'T1-C01',
      title: 'Initial Deck renders DynamicIslandStatus, 3D stacked cards, and 24H Solar Orbit Telemetry',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          const islandText = await s.page.getByTestId('dynamic-island').innerText();
          assert.match(islandText, /待审 1 \/ 4/);
          assert.match(islandText, /AI 98%/);
          const card = s.page.getByTestId('front-review-card');
          const cardText = await card.innerText();
          assert.match(cardText, /ECON 302/);
          assert.match(cardText, /19:00/);
          assert.match(cardText, /-5h/);
          assert.match(cardText, /14:00/);
          assert.match(cardText, /主楼阶梯 B102/);
          assert.ok((await card.locator('.marching-dash').count()) > 0);
          const orbitText = await s.page.getByTestId('solar-orbit-telemetry').innerText();
          for (const tick of ['08:00', '14:00', '19:00', '22:00']) {
            assert.ok(orbitText.includes(tick), `Missing ${tick} in solar orbit`);
          }
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-C02',
      title: 'Confirm front proposal via button advances deck and writes node to Timeline',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await anchor(s.page, 'proposal-confirm-btn', s.page.getByRole('button', { name: /确认更改/ })).click();
          await waitForToast(s.page, /已核准.*并写入时光轨/);
          assert.match(await s.page.getByTestId('dynamic-island').innerText(), /待审 2 \/ 4/);
          assert.match(await s.page.getByTestId('front-review-card').innerText(), /MATH 108/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-C03',
      title: 'Dismiss front proposal via button removes card without adding to Timeline',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await anchor(s.page, 'proposal-dismiss-btn', s.page.getByRole('button', { name: /忽略/ })).click();
          await waitForToast(s.page, /已暂缓「ECON 302」变更建议/);
          assert.match(await s.page.getByTestId('dynamic-island').innerText(), /待审 2 \/ 4/);
          assert.match(await s.page.getByTestId('front-review-card').innerText(), /MATH 108/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-C04',
      title: '3D Touch/Pointer Drag gesture right (+140px) confirms card; left (-140px) dismisses card',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await performHorizontalDrag(s.page, s.page.getByTestId('front-review-card'), 140);
          await waitForToast(s.page, /已核准/);
          assert.match(await s.page.getByTestId('dynamic-island').innerText(), /待审 2 \/ 4/);
          await performHorizontalDrag(s.page, s.page.getByTestId('front-review-card'), -140);
          await waitForToast(s.page, /已暂缓/);
          assert.match(await s.page.getByTestId('dynamic-island').innerText(), /待审 3 \/ 4/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-C05',
      title: 'Inline Time & Location Micro-Adjustment updates front card before confirmation',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await anchor(s.page, 'proposal-edit-btn', s.page.getByRole('button', { name: /微调/ })).click();
          await s.page.getByLabel('修改时间').fill('15:30');
          await s.page.getByLabel('修改地点').fill('主楼 A101');
          await s.page.getByRole('button', { name: '保存' }).click();
          await waitForToast(s.page, /已微调待审时段至 15:30/);
          const cardText = await s.page.getByTestId('front-review-card').innerText();
          assert.match(cardText, /15:30/);
          assert.match(cardText, /主楼 A101/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-C06',
      title: 'Pending Task Ledger toggle displays open/done/archived tasks and allows checking a node',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('task-ledger-toggle').click();
          const ledger = s.page.locator('[aria-label="待办事项账本"]');
          const firstLabel = ledger.locator('article label').first();
          await firstLabel.waitFor({ state: 'visible' });
          await firstLabel.click();
          assert.equal(await firstLabel.locator('input[type="checkbox"]').isChecked(), true);
          const persisted = await s.page.evaluate(() => {
            const k = Object.keys(localStorage).find((x) => x.startsWith('unix.local.v1:'));
            return k ? JSON.parse(localStorage.getItem(k)).data.tasks : [];
          });
          assert.ok(persisted.some((t) => !t.archived && t.nodes.some((n) => n.completed)));
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA D: View 2 — MeridianTimelinePage ========================
    {
      id: 'T1-D01',
      title: 'Orbital Date Wheel switches active day and updates Load Ribbon & Meridian Spine',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          const wheel = s.page.getByTestId('orbital-date-wheel');
          await wheel.waitFor({ state: 'visible' });
          const friBtn = wheel.getByRole('button', { name: /周五/ });
          await friBtn.click();
          assert.match((await friBtn.getAttribute('class')) || '', /bg-emerald-aurora\/15/);
          assert.match(await s.page.locator('body').innerText(), /周五 · (今日脉络|日程已校准|明日预演)/);
          assert.match(await s.page.getByTestId('course-load-ribbon').innerText(), /无冲突|0 冲突/);
          const spineText = await s.page.getByTestId('meridian-spine').innerText();
          assert.match(spineText, /随机过程|STAT 211/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-D02',
      title: '20-Week Switcher updates active semester week',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          const weekSel = s.page.getByLabel('选择周次');
          await weekSel.selectOption({ label: '第 15 周' });
          const selectedLabel = await weekSel.evaluate((el) => el.options[el.selectedIndex]?.text || '');
          assert.match(selectedLabel, /第 15 周/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-D03',
      title: 'Conflict Self-Heal resolves S-curve conflict and moves node to Friday',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          assert.match(await s.page.getByTestId('course-load-ribbon').innerText(), /1 处冲突|1 冲突/);
          await anchor(s.page, 'heal-conflict-btn', s.page.getByRole('button', { name: /一键挪至周五 10:00/ })).click();
          await waitForToast(s.page, /冲突支线已愈合 · 已顺延至 周五 10:00/);
          const ribbon = await s.page.getByTestId('course-load-ribbon').innerText();
          assert.match(ribbon, /无冲突|0 冲突/);
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /冲突支线已愈合/);
          await s.page.getByTestId('orbital-date-wheel').getByRole('button', { name: /周五/ }).click();
          const spine = await s.page.getByTestId('meridian-spine').innerText();
          assert.match(spine, /10:00 - 11:40/);
          assert.match(spine, /算法导论|CS 204/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-D04',
      title: 'Manual Add Course renders new course in Meridian Spine & Detail Modal allows Delete',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await anchor(s.page, 'add-course-btn', s.page.getByRole('button', { name: /添课|添加课程/ })).click();
          const dlg = s.page.getByRole('dialog');
          await dlg.locator('input[name="courseTitle"], input[name="title"]').fill('软件工程');
          await dlg.locator('input[name="courseTeacher"], input[name="teacher"]').fill('张教授');
          await dlg.locator('input[name="courseRoom"], input[name="room"]').fill('A203');
          await dlg.locator('select[name="courseWeekday"], select[name="weekday"]').selectOption('4');
          await dlg.locator('input[name="courseStart"], input[name="start"]').fill('16:30');
          await dlg.locator('input[name="courseEnd"], input[name="end"]').fill('18:00');
          await dlg.locator('input[name="courseWeeks"], input[name="weeks"]').fill('1-16 周');
          await dlg.getByRole('button', { name: '保存课程' }).click();
          const node = s.page.getByTestId('meridian-spine').getByText('软件工程');
          await node.waitFor({ state: 'visible' });
          await node.click();
          const detailDlg = s.page.getByRole('dialog');
          const detailText = await detailDlg.innerText();
          assert.match(detailText, /张教授/);
          assert.match(detailText, /A203/);
          assert.match(detailText, /1-16 周/);
          await detailDlg.getByRole('button', { name: '删除课程' }).click();
          assert.equal(await s.page.getByTestId('meridian-spine').getByText('软件工程').count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-D05',
      title: 'Import Courses from .csv shows Confirmation Preview before commit',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('import-schedule-btn').click();
          await s.page.locator('input[name="course-file"]').setInputFiles({
            name: 'courses.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from('课程名称,星期,开始时间,结束时间,地点\n线性代数,周二,08:00,09:40,一教101\n', 'utf-8'),
          });
          const dlg = s.page.getByRole('dialog');
          await dlg.getByText(/线性代数/).waitFor({ state: 'visible' });
          const beforeConfirm = await s.page.evaluate(() => {
            const k = Object.keys(localStorage).find((x) => x.startsWith('unix.local.v1:'));
            return k ? JSON.parse(localStorage.getItem(k)).data.courses.some((c) => c.title === '线性代数') : false;
          });
          assert.equal(beforeConfirm, false);
          await dlg.getByRole('button', { name: '确认导入' }).click();
          await s.page.getByTestId('orbital-date-wheel').getByRole('button', { name: /周二/ }).click();
          await s.page.getByTestId('meridian-spine').getByText('线性代数').waitFor({ state: 'visible' });
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-D06',
      title: 'Semester Calendar Picker updates Semester Week 1 Start Date',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await anchor(s.page, 'semester-settings-btn', s.page.getByRole('button', { name: /学期/ })).click();
          const dlg = s.page.getByRole('dialog');
          await dlg.getByRole('button', { name: '14', exact: true }).click();
          await dlg.getByText(/2026-09-14.*周一/).waitFor({ state: 'visible' });
          await dlg.getByRole('button', { name: '保存设置' }).click();
          await waitForToast(s.page, /已更新学期起始日：2026-09-14|学期第 1 周起始日已保存/);
          const savedStart = await s.page.evaluate(() => {
            const k = Object.keys(localStorage).find((x) => x.startsWith('unix.local.v1:'));
            return k ? JSON.parse(localStorage.getItem(k)).data.semesterStart : null;
          });
          assert.equal(savedStart, '2026-09-14');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA E: View 3 — WalletVaultPage ========================
    {
      id: 'T1-E01',
      title: '3D Folio Fan promotes clicked background folio to foreground',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          const fan = s.page.getByTestId('wallet-folio-fan');
          await fan.getByText(/STAT 211/).click();
          const fanText = await fan.innerText();
          assert.equal(await fan.locator('[data-folio-front="true"]').count(), 1);
          assert.match(fanText, /STAT 211/);
          assert.match(fanText, /STAT211_Ch04_Markov链讲义\.pdf/);
          assert.match(fanText, /P\.\d+/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-E02',
      title: 'Course Filter Orbs filter the 3D Folio Fan',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByRole('button', { name: 'CS 204', exact: true }).click();
          const fan = s.page.getByTestId('wallet-folio-fan');
          const filteredText = await fan.innerText();
          assert.equal(await fan.locator('[data-folio-front="true"]').count(), 1);
          assert.match(filteredText, /CS 204/);
          assert.equal(await fan.getByText(/ECON 302/).count(), 0);
          await s.page.getByRole('button', { name: /^全部/ }).click();
          assert.ok((await fan.getByText(/ECON 302/).count()) > 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-E03',
      title: 'Spotlight Search filters by keyword & Cmd/Ctrl+K focuses search input',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          const searchInput = s.page.getByTestId('vault-search-input');
          await searchInput.waitFor({ state: 'visible' });
          await s.page.keyboard.press('Control+k');
          const isFocused = await searchInput.evaluate((el) => document.activeElement === el);
          assert.equal(isFocused, true);
          await searchInput.fill('Markov');
          const fanText = await s.page.getByTestId('wallet-folio-fan').innerText();
          assert.match(fanText, /STAT211_Ch04_Markov链讲义\.pdf/);
          assert.equal(await s.page.getByTestId('wallet-folio-fan').getByText(/宏观经济学/).count(), 0);
          await searchInput.fill('');
          assert.ok((await s.page.getByTestId('wallet-folio-fan').getByText(/宏观经济学/).count()) > 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-E04',
      title: 'Knowledge Constellation & OCR Quick-Jump navigates directly to /reader/:id',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          assert.match(await s.page.getByTestId('constellation-map').innerText(), /4 卷宗 · \d+ 日程已锚定/);
          await s.page.getByTestId('ocr-quick-jump').getByRole('link', { name: /ECON 302|IS-LM 曲线/ }).first().click();
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          assert.match(s.page.url(), /#\/reader\//);
          assert.match(await s.page.getByTestId('darkroom-sheet').innerText(), /宏观经济学/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-E05',
      title: 'Folder Create, Rename & Delete preserves materials in Unfiled',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await anchor(s.page, 'create-folder-btn', s.page.getByRole('button', { name: /新建/ })).click();
          await s.page.locator('input[name="folderName"], #input-folder-name').fill('期中冲刺');
          await s.page.getByRole('button', { name: /^(创建文件夹|保存)$/ }).click();
          await s.page.getByRole('button', { name: /^期中冲刺/ }).waitFor({ state: 'visible' });
          await s.page.getByRole('button', { name: /^重命名(文件夹)? 期中冲刺$/ }).click();
          await s.page.locator('input[name="folderName"], #input-folder-name').fill('期末冲刺');
          await s.page.getByRole('button', { name: /^(保存名称|保存)$/ }).click();
          await s.page.getByRole('button', { name: /^期末冲刺/ }).waitFor({ state: 'visible' });
          await s.page.getByRole('button', { name: /^删除(文件夹)? 期末冲刺$/ }).click();
          await s.page.getByRole('button', { name: '确认删除' }).click();
          assert.equal(await s.page.getByRole('button', { name: /^期末冲刺/ }).count(), 0);
          assert.ok((await s.page.getByTestId('wallet-folio-fan').getByText(/宏观经济学/).count()) > 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-E06',
      title: 'Foreground open-darkroom-btn CTA opens active folio in Darkroom without Dock',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await anchor(s.page, 'open-darkroom-btn', s.page.getByRole('link', { name: /在暗房精读中打开/ })).click();
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          assert.match(s.page.url(), /#\/reader\//);
          assert.equal(await s.page.getByTestId('bottom-dock').count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA F: View 4 — DarkroomReaderPage ========================
    {
      id: 'T1-F01',
      title: 'Darkroom renders #FAF8F4 archival ivory paper sheet without Bottom Dock',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/aura-mat-macro');
          const sheet = s.page.getByTestId('darkroom-sheet');
          await sheet.waitFor({ state: 'visible' });
          const styles = await sheet.evaluate((el) => {
            const cs = getComputedStyle(el);
            return { bg: cs.backgroundColor, color: cs.color };
          });
          assert.equal(styles.bg, 'rgb(250, 248, 244)');
          assert.equal(styles.color, 'rgb(24, 26, 32)');
          assert.equal(await s.page.getByTestId('bottom-dock').count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-F02',
      title: 'Zoom toggle switches typography scale between 125% and 100%',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/aura-mat-macro');
          const zoomBtn = s.page.getByTestId('darkroom-zoom-btn');
          await zoomBtn.waitFor({ state: 'visible' });
          assert.match(await zoomBtn.innerText(), /125%/);
          const para = s.page.getByTestId('darkroom-highlight').locator('p').first();
          const fsBefore = await para.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
          await zoomBtn.click();
          assert.match(await zoomBtn.innerText(), /100%/);
          const fsAfter = await para.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
          assert.ok(fsBefore > fsAfter, `Expected 125% (${fsBefore}px) > 100% (${fsAfter}px)`);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-F03',
      title: 'Laser Highlight Block renders .laser-sweep, AI provenance pill, grading table & TA note',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/aura-mat-macro');
          const hl = s.page.getByTestId('darkroom-highlight');
          await hl.waitFor({ state: 'visible' });
          assert.ok((await hl.locator('.laser-sweep').count()) > 0);
          assert.match(await hl.innerText(), /AI 溯源 · \d+%/);
          const sheetText = await s.page.getByTestId('darkroom-sheet').innerText();
          assert.match(sheetText, /考核权重与进度表/);
          assert.match(sheetText, /25%|20%/);
          assert.match(sheetText, /35%/);
          assert.match(sheetText, /40%|45%/);
          assert.match(sheetText, /助教批注/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-F04',
      title: 'Inline Calibration edits highlighted paragraph and updates store',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/aura-mat-macro');
          await anchor(s.page, 'darkroom-calibrate-btn', s.page.getByRole('button', { name: /校准文字/ })).click();
          const updated = '修订：第14周周四 14:30 主楼 B102 期中测验（含计算器）。';
          await s.page.getByLabel('编辑光学高亮段落').fill(updated);
          await s.page.getByRole('button', { name: '保存修订' }).click();
          await waitForToast(s.page, /暗房原件光学高亮摘要已更新/);
          assert.match(await s.page.getByTestId('darkroom-highlight').innerText(), /14:30 主楼 B102/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-F05',
      title: 'Image Material Lightbox opens full-screen viewer and closes cleanly',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.locator('input[aria-label="选择文件上传"], #input-intake-file').setInputFiles({
            name: 'exam_scan.png',
            mimeType: 'image/png',
            buffer: createTinyPngBuffer(),
          });
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByTestId('open-darkroom-btn').click();
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          await s.page.getByRole('button', { name: /打开原始附件大图|放大查验|打开原始图片/ }).first().click();
          const dialog = s.page.getByRole('dialog', { name: /原始附件大图预览|原始图片预览/ });
          await dialog.waitFor({ state: 'visible' });
          assert.ok((await dialog.locator('img').count()) > 0);
          await assertNoHorizontalOverflow(s.page, 'T1-F05-lightbox');
          await s.page.getByRole('button', { name: /^关闭大图$|^关闭原始图片预览$/ }).click();
          await dialog.waitFor({ state: 'detached' });
          assert.equal(await dialog.count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-F06',
      title: 'Liquid-Glass Inspector Tray verifies citation & navigates back to Vault',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/aura-mat-macro');
          const tray = s.page.getByTestId('darkroom-inspector-tray');
          await tray.waitFor({ state: 'visible' });
          assert.match((await tray.getAttribute('class')) || '', /liquid-glass-strong/);
          await anchor(s.page, 'darkroom-sync-btn', s.page.getByRole('button', { name: /已验证 · 同步至时光轨/ })).click();
          await waitForToast(s.page, /已验证「ECON 302」溯源原件并锁定至时光轨/);
          await s.page.getByRole('link', { name: '返回资料匣' }).click();
          await s.page.getByTestId('wallet-folio-fan').waitFor({ state: 'visible' });
          assert.match(s.page.url(), /#\/vault/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA G: View 5 — PortalAuditPage ========================
    {
      id: 'T1-G01',
      title: 'Compass Hub renders .radar-spin, 18-ch .eq-bar spectrum & 3-node .photon-beam diff stream',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          const hub = s.page.getByTestId('portal-compass-hub');
          await hub.waitFor({ state: 'visible' });
          assert.ok((await hub.locator('.radar-spin').count()) > 0);
          const hubText = await hub.innerText();
          assert.match(hubText, /上传文件/);
          assert.match(hubText, /拍照扫描/);
          assert.match(hubText, /粘贴文本/);
          assert.equal(await s.page.getByTestId('portal-spectrum-18').locator('.eq-bar').count(), 18);
          const stream = s.page.getByTestId('portal-diff-stream');
          assert.ok((await stream.locator('.photon-beam').count()) > 0);
          assert.match(await stream.innerText(), /实变函数 · 期中教室变更|高数期中教室变更/);
          assert.match(await stream.innerText(), /随机过程作业 #4/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-G02',
      title: 'Upload File Intake parses file and pushes proposal to Review Deck',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.locator('input[aria-label="选择文件上传"], #input-intake-file').setInputFiles({
            name: 'syllabus.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('课程通知：期末报告截止 2026-12-20', 'utf-8'),
          });
          await waitForToast(s.page, /已导入「syllabus\.txt」并生成审阅与待办/);
          assert.match(await s.page.getByTestId('portal-diff-stream').innerText(), /syllabus\.txt/);
          assert.ok((await getDockPendingDot(s.page).count()) > 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-G03',
      title: 'Paste Text Intake parses notice text and creates Material + Task',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('portal-paste-text-btn').click();
          await s.page.locator('#input-intake-text').or(s.page.getByPlaceholder(/粘贴教务通知/)).first().fill('高数作业第5章于2026-12-10前提交至学堂在线');
          await s.page.getByRole('button', { name: '解析并入库' }).click();
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });
          assert.equal(s.mocks.requests.parse.length, 1);
          assert.equal(s.mocks.requests.parse[0].isText, true);
          const stored = await s.page.evaluate(() => {
            const k = Object.keys(localStorage).find((x) => x.startsWith('unix.local.v1:'));
            return k ? JSON.parse(localStorage.getItem(k)).data : null;
          });
          assert.ok(stored.tasks.some((t) => t.nodes.some((n) => n.due === '2026-12-10')));
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-G04',
      title: 'Optical/Text Intake triggers live reconciliation diff & review deck proposal immediately',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.locator('input[aria-label="选择文件上传"], #input-intake-file').setInputFiles({
            name: 'phys112_lab.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('PHYS 112 大学物理实验报告顺延至周六 20:00', 'utf-8'),
          });
          await s.page.getByTestId('quick-toast').filter({ hasText: /已导入「phys112_lab\.txt」/ }).waitFor({ state: 'visible' });
          assert.match(await s.page.getByTestId('portal-diff-stream').innerText(), /phys112_lab\.txt/);
          await s.page.getByTestId('dock-tab-review').click();
          assert.match(await s.page.getByTestId('front-review-card').innerText(), /phys112_lab\.txt/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-G05',
      title: 'AI Planner Mode generates Draft Plan preview with cited documents',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('planner-mode-tab').click();
          await s.page.locator('#planner-prompt-input').or(s.page.getByPlaceholder(/输入你想拆解的目标/)).first().fill('请按截止时间拆解复习任务');
          await s.page.getByRole('button', { name: '生成计划草稿' }).click();
          await s.page.getByText(/期中复习冲刺计划/).waitFor({ state: 'visible' });
          await s.page.getByText(/DRAFT · 2 节点|状态：草稿/).waitFor({ state: 'visible' });
          await s.page.getByText(/梳理 IS-LM 曲线核心推导/).waitFor({ state: 'visible' });
          assert.equal(s.mocks.requests.plan.length, 1);
          assert.ok(Array.isArray(s.mocks.requests.plan[0].documents) && s.mocks.requests.plan[0].documents.length > 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-G06',
      title: 'AI Chat Mode exchanges multi-turn Q&A with cited materials',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('chat-mode-tab').click();
          await s.page.locator('#chat-input').or(s.page.getByPlaceholder(/针对已选资料提问/)).first().fill('期中考试允许带计算器吗？');
          await s.page.getByRole('button', { name: /发送问题|^发送$/ }).click();
          await s.page.getByText(/根据所选资料/).waitFor({ state: 'visible' });
          assert.equal(s.mocks.requests.chat.length, 1);
          assert.equal(s.mocks.requests.chat[0].request_type, 'chat');
          assert.ok(Array.isArray(s.mocks.requests.chat[0].documents) && s.mocks.requests.chat[0].documents.length > 0);
          await s.page.getByText(/期中考试允许带计算器吗/).waitFor({ state: 'visible' });
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA H: Spatial Motion, Theme & Geometry ========================
    {
      id: 'T1-H01',
      title: 'Global #07090F Obsidian Canvas, Liquid Glass & Typography Tokens applied',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          const bodyStyles = await s.page.evaluate(() => {
            const cs = getComputedStyle(document.body);
            return { bg: cs.backgroundColor, color: cs.color };
          });
          assert.equal(bodyStyles.bg, 'rgb(7, 9, 15)');
          assert.equal(bodyStyles.color, 'rgb(248, 250, 252)');
          const glass = await getComputedAnimationNames(s.page, '.liquid-glass');
          assert.ok(glass.length > 0);
          assert.match(glass[0].backdropFilter, /blur\(/);
          assert.equal(glass[0].backgroundColor, 'rgba(17, 22, 34, 0.72)');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-H02',
      title: 'AmbientAurora shifts radial palette mood per spatial route',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          const backgrounds = [];
          for (const [hash, anchorId] of [
            ['/#/', 'swipe-deck-3d'],
            ['/#/timeline', 'meridian-spine'],
            ['/#/vault', 'wallet-folio-fan'],
            ['/#/portal', 'portal-compass-hub'],
          ]) {
            await s.page.goto(hash);
            await s.page.getByTestId(anchorId).waitFor({ state: 'visible' });
            const info = await s.page.getByTestId('ambient-aurora').evaluate((el) => {
              const layers = [el, ...Array.from(el.children)];
              const bgs = layers
                .map((n) => getComputedStyle(n).backgroundImage)
                .filter((bg) => bg && bg !== 'none');
              return {
                ariaHidden: el.getAttribute('aria-hidden'),
                pe: getComputedStyle(el).pointerEvents,
                bg: bgs.join(' || '),
              };
            });
            assert.equal(info.ariaHidden, 'true');
            assert.equal(info.pe, 'none');
            assert.ok(info.bg.length > 0, `Expected non-empty aurora gradient on ${hash}`);
            backgrounds.push(info.bg);
          }
          assert.equal(new Set(backgrounds).size, 4);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-H03',
      title: 'BottomDock maintains uniform width across routes & floating AI Orb opens in-page QuickAiDrawer',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          assert.equal(await s.page.getByTestId('dock-ai-orb').count(), 0);
          const reviewNavBox = await s.page.locator('nav[aria-label="UniX 底部导航"]').boundingBox();
          assert.ok(reviewNavBox && reviewNavBox.width > 300);

          await s.page.getByTestId('dock-tab-timeline').click();
          const orb = s.page.getByTestId('dock-ai-orb');
          await orb.waitFor({ state: 'visible' });
          assert.ok((await getDockPendingDot(s.page).count()) > 0);

          // Uniform width check: <nav> width must NOT jump when floating AI Orb mounts on /timeline
          const timelineNavBox = await s.page.locator('nav[aria-label="UniX 底部导航"]').boundingBox();
          assert.ok(timelineNavBox);
          assert.ok(
            Math.abs(reviewNavBox.width - timelineNavBox.width) < 0.5,
            `Expected uniform dock width, got /=${reviewNavBox.width}px vs /timeline=${timelineNavBox.width}px`,
          );

          // Clicking floating AI Orb opens in-page QuickAiDrawer without leaving /timeline
          await orb.click();
          await s.page.getByTestId('quick-ai-drawer').waitFor({ state: 'visible' });
          assert.match(s.page.url(), /#\/timeline/);
          await assertNoHorizontalOverflow(s.page, 'T1-H03 quick-ai-drawer');

          // Drawer header link cleanly transitions to full Portal Hub when requested
          await s.page.getByTestId('quick-ai-goto-portal').click();
          assert.match(s.page.url(), /#\/portal/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-H04',
      title: 'All 6 Perpetual GPU Micro-Motion classes present across the 5 spatial views',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('front-review-card').waitFor({ state: 'visible' });
          await assertActiveAnimation(s.page, '.specular-sweep');
          await assertActiveAnimation(s.page, '.marching-dash');

          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          await assertActiveAnimation(s.page, '.photon-beam');
          await assertActiveAnimation(s.page, '.marching-dash');

          await s.page.goto('/#/reader/aura-mat-macro');
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          await assertActiveAnimation(s.page, '.laser-sweep');

          await s.page.goto('/#/portal');
          await s.page.getByTestId('portal-compass-hub').waitFor({ state: 'visible' });
          await assertActiveAnimation(s.page, '.radar-spin');
          await assertActiveAnimation(s.page, '.eq-bar');
          await assertActiveAnimation(s.page, '.photon-beam');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-H05',
      title: 'QuickToast auto-dismisses after ~3.2s without blocking pointer events',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('proposal-confirm-btn').click();
          const toast = s.page.getByTestId('quick-toast');
          await toast.waitFor({ state: 'visible' });
          const pe = await toast.locator('xpath=..').evaluate((el) => getComputedStyle(el).pointerEvents);
          assert.equal(pe, 'none');
          await toast.waitFor({ state: 'detached', timeout: 5_000 });
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T1-H06',
      title: 'Zero horizontal overflow (scrollWidth <= 390) on all 5 primary routes at 390x844',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          for (const [hash, anchorId] of [
            ['/#/', 'swipe-deck-3d'],
            ['/#/timeline', 'meridian-spine'],
            ['/#/vault', 'wallet-folio-fan'],
            ['/#/reader/aura-mat-macro', 'darkroom-sheet'],
            ['/#/portal', 'portal-compass-hub'],
          ]) {
            await s.page.goto(hash);
            await s.page.getByTestId(anchorId).waitFor({ state: 'visible' });
            await assertNoHorizontalOverflow(s.page, `T1-H06 ${hash}`);
          }
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
  ];
}
