import assert from 'node:assert/strict';
import {
  COMPACT_VIEWPORT,
  anchor,
  assertNoHorizontalOverflow,
  assertReducedMotionPaused,
  createTestSession,
  createTinyPngBuffer,
  enterGuestMode,
  loginViaAuthGate,
  performHorizontalDrag,
  waitForSplashSettled,
  waitForToast,
} from './helpers.mjs';

export function buildTier2Tests() {
  return [
    // ======================== AREA A: Auth & Guest Boundaries ========================
    {
      id: 'T2-A01',
      title: 'Empty & malformed email rejected client-side without API call',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          await waitForSplashSettled(s.page);
          for (const bad of ['', 'plainaddress', 'user@']) {
            await s.page.locator('input[name="email"]').fill(bad);
            await s.page.locator('input[name="password"]').fill('password123');
            await s.page.getByRole('button', { name: /^(登录空间工作台|登录)$/ }).click();
            assert.match(await s.page.getByRole('alert').innerText(), /请先?输入有效的邮箱地址/);
          }
          await anchor(s.page, 'auth-register-tab', s.page.getByRole('button', { name: /注册新账号|注册账号/ })).click();
          await s.page.locator('input[name="email"]').fill('bad-email');
          await s.page.getByRole('button', { name: '发送验证码' }).click();
          assert.match(await s.page.getByRole('alert').innerText(), /请先?输入有效的邮箱地址/);
          assert.equal(s.mocks.requests.login.length, 0);
          assert.equal(s.mocks.requests.sendCode.length, 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-A02',
      title: 'Short password (7 chars) rejected client-side on both Login & Register',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          await waitForSplashSettled(s.page);
          await s.page.locator('input[name="email"]').fill('a@b.com');
          await s.page.locator('input[name="password"]').fill('1234567');
          await s.page.getByRole('button', { name: /^(登录空间工作台|登录)$/ }).click();
          assert.match(await s.page.getByRole('alert').innerText(), /密码至少需要 8 位/);
          await anchor(s.page, 'auth-register-tab', s.page.getByRole('button', { name: /注册新账号|注册账号/ })).click();
          await s.page.locator('input[name="displayName"]').fill('测试');
          await s.page.locator('input[name="email"]').fill('a@b.com');
          await s.page.locator('input[name="verificationCode"]').fill('123456');
          await s.page.locator('input[name="password"]').fill('1234567');
          await s.page.getByRole('button', { name: /注册并进入|注册并登录/ }).click();
          assert.match(await s.page.getByRole('alert').innerText(), /密码至少需要 8 位/);
          assert.equal(s.mocks.requests.login.length, 0);
          assert.equal(s.mocks.requests.register.length, 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-A03',
      title: 'Register with empty displayName or invalid OTP strips non-digits and blocks submit',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          await waitForSplashSettled(s.page);
          await anchor(s.page, 'auth-register-tab', s.page.getByRole('button', { name: /注册新账号|注册账号/ })).click();
          await s.page.locator('input[name="email"]').fill('a@b.com');
          await s.page.locator('input[name="password"]').fill('password123');
          await s.page.getByRole('button', { name: /注册并进入|注册并登录/ }).click();
          assert.match(await s.page.getByRole('alert').innerText(), /请填写显示名称/);
          await s.page.locator('input[name="displayName"]').fill('林同学');
          const otp = s.page.locator('input[name="verificationCode"]');
          await otp.fill('12a34b');
          assert.equal(await otp.inputValue(), '1234');
          await s.page.getByRole('button', { name: /注册并进入|注册并登录/ }).click();
          assert.match(await s.page.getByRole('alert').innerText(), /请输入 6 位邮箱验证码/);
          assert.equal(s.mocks.requests.register.length, 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-A04',
      title: 'Backend 500 NullPointerException sanitized by friendlyAuthMessage',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { loginMode: '500-npe' },
        });
        try {
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          await waitForSplashSettled(s.page);
          await s.page.locator('input[name="email"]').fill('student@aura.edu');
          await s.page.locator('input[name="password"]').fill('password123');
          await s.page.getByRole('button', { name: /^(登录空间工作台|登录)$/ }).click();
          const alertText = await s.page.getByRole('alert').innerText();
          assert.equal(alertText.includes('NullPointerException'), false);
          assert.match(alertText, /认证服务暂时不可用，请稍后重试；如果验证码已过期，请重新发送。/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-A05',
      title: 'Invalid/corrupt localStorage envelope (version 99, wrong userId, bad JSON) recovers cleanly',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { authMeStatus: 200 },
        });
        try {
          await s.page.addInitScript(() => {
            localStorage.setItem('unix.local.v1:101', '{bad_json');
          });
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('spatial-topbar').waitFor({ state: 'visible' });

          await s.page.evaluate(() => {
            localStorage.setItem('unix.local.v1:101', JSON.stringify({
              version: 99,
              userId: '101',
              hydrated: true,
              data: { courses: [], materials: [], folders: [], tasks: [], semesterStart: '2026-09-07', notificationOn: true },
            }));
          });
          await s.page.reload();
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('swipe-deck-3d').waitFor({ state: 'visible' });

          await s.page.evaluate(() => {
            localStorage.setItem('unix.local.v1:101', JSON.stringify({
              version: 2,
              userId: '999',
              hydrated: true,
              data: { courses: [], materials: [], folders: [], tasks: [], semesterStart: '2026-09-07', notificationOn: true },
            }));
          });
          await s.page.reload();
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('swipe-deck-3d').waitFor({ state: 'visible' });
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-A06',
      title: 'v1 workspace migration strips legacy demo seed IDs while preserving user-created courses',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { authMeStatus: 200 },
        });
        try {
          await s.page.addInitScript(() => {
            localStorage.setItem('unix.local.v1:101', JSON.stringify({
              version: 1,
              userId: '101',
              savedAt: '2026-09-01T00:00:00Z',
              hydrated: true,
              data: {
                courses: [
                  { id: 'course-1', title: '旧版演示课程', teacher: 'X', room: 'R', weekday: 4, start: '08:00', end: '09:40', weeks: '1-16 周', tone: 'ink' },
                  { id: 'course-custom-1', title: '我的选修课', teacher: '王老师', room: 'C101', weekday: 4, start: '10:00', end: '11:40', weeks: '1-20 周', tone: 'soft' },
                ],
                materials: [],
                folders: [],
                tasks: [],
                semesterStart: '2026-09-07',
                notificationOn: true,
              },
            }));
          });
          await s.page.goto('/#/timeline');
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          const spineText = await s.page.getByTestId('meridian-spine').innerText();
          assert.equal(spineText.includes('旧版演示课程'), false);
          assert.match(spineText, /我的选修课/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA B: Profile & Notification Boundaries ========================
    {
      id: 'T2-B01',
      title: 'Saving Profile with whitespace-only displayName is blocked',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await loginViaAuthGate(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /编辑资料/ }).click();
          await s.page.locator('input[name="displayName"]').fill('   ');
          await s.page.getByRole('button', { name: /保存资料/ }).click();
          assert.match(await s.page.getByTestId('profile-sheet').getByRole('alert').innerText(), /请填写显示名称/);
          assert.equal(s.mocks.requests.patchMe.length, 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-B02',
      title: 'Uploading non-image file or >8MB file as Avatar is rejected',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await loginViaAuthGate(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /编辑资料/ }).click();
          await s.page.locator('input[name="avatar"]').setInputFiles({
            name: 'notes.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('hello'),
          });
          assert.match(await s.page.getByTestId('profile-sheet').getByRole('alert').innerText(), /头像必须是图片文件/);
          await s.page.locator('input[name="avatar"]').setInputFiles({
            name: 'huge.png',
            mimeType: 'image/png',
            buffer: Buffer.alloc(8 * 1024 * 1024 + 64, 1),
          });
          assert.match(await s.page.getByTestId('profile-sheet').getByRole('alert').innerText(), /图片不能超过 8MB/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-B03',
      title: 'Signature maxLength=120 caps long input and wraps cleanly at 390x844',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /编辑资料/ }).click();
          const sigInput = s.page.locator('input[name="signature"]');
          await sigInput.fill('A'.repeat(150));
          const val = await sigInput.inputValue();
          assert.ok(val.length <= 120);
          await s.page.getByRole('button', { name: /保存资料/ }).click();
          await assertNoHorizontalOverflow(s.page, 'T2-B03');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-B04',
      title: 'PATCH /auth/me omitting optional avatarDataUrl/signature preserves local edits',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { patchMeMode: 'omit-optional' },
        });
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
          await s.page.locator('input[name="signature"]').fill('Local Keep Signature');
          await s.page.getByRole('button', { name: /保存资料/ }).click();
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });
          const sheet = s.page.getByTestId('profile-sheet');
          assert.match(await sheet.innerText(), /Local Keep Signature/);
          assert.ok((await sheet.locator('img').first().getAttribute('src')).startsWith('data:image/'));
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-B05',
      title: 'Profile 500 error keeps edit modal open and retains user draft',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { patchMeMode: '500' },
        });
        try {
          await loginViaAuthGate(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /编辑资料/ }).click();
          await s.page.locator('input[name="displayName"]').fill('DraftUser');
          await s.page.getByRole('button', { name: /保存资料/ }).click();
          await s.page.getByTestId('profile-sheet').getByRole('alert').waitFor({ state: 'visible' });
          assert.equal(await s.page.locator('input[name="displayName"]').inputValue(), 'DraftUser');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA C: Review Deck & Task Ledger Boundaries ========================
    {
      id: 'T2-C01',
      title: 'Confirming/Dismissing all 4 proposals triggers Empty Queue State & Reset restores queue',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          for (let i = 0; i < 4; i++) {
            await s.page.getByTestId('proposal-confirm-btn').click();
          }
          await s.page.getByText('所有空间变更已对齐').first().waitFor({ state: 'visible' });
          await s.page.getByRole('button', { name: '重演示队列' }).click();
          await waitForToast(s.page, /已重置待审变更队列/);
          assert.match(await s.page.getByTestId('dynamic-island').innerText(), /待审 1 \/ 4/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-C02',
      title: 'Sub-threshold drag (+40px) snaps front card back without confirming or dismissing',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await performHorizontalDrag(s.page, s.page.getByTestId('front-review-card'), 40);
          assert.match(await s.page.getByTestId('dynamic-island').innerText(), /待审 1 \/ 4/);
          assert.match(await s.page.getByTestId('front-review-card').innerText(), /ECON 302/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-C03',
      title: 'Inline Editor saved with empty time/location preserves original proposal values',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('proposal-edit-btn').click();
          await s.page.getByLabel('修改时间').fill('');
          await s.page.getByLabel('修改地点').fill('');
          await s.page.getByRole('button', { name: '保存' }).click();
          const cardText = await s.page.getByTestId('front-review-card').innerText();
          assert.match(cardText, /14:00/);
          assert.match(cardText, /主楼阶梯 B102/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-C04',
      title: 'Attempting to archive a Task with incomplete nodes is blocked',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('task-ledger-toggle').click();
          const ledger = s.page.locator('[aria-label="待办事项账本"]');
          const firstArticle = ledger.locator('article').first();
          await firstArticle.waitFor({ state: 'visible' });
          await firstArticle.locator('label').first().click();
          assert.equal(await s.page.getByRole('dialog').count(), 0);
          assert.equal(await firstArticle.getByRole('button', { name: /归档并写反馈/ }).count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-C05',
      title: 'Task Feedback Modal disables Save when both emoji and comment are empty',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('task-ledger-toggle').click();
          const ledger = s.page.locator('[aria-label="待办事项账本"]');
          const firstArticle = ledger.locator('article').first();
          await firstArticle.waitFor({ state: 'visible' });
          const labels = firstArticle.locator('label');
          const count = await labels.count();
          for (let i = 0; i < count; i += 1) {
            const cb = labels.nth(i).locator('input[type="checkbox"]');
            if (!(await cb.isChecked())) {
              await labels.nth(i).click();
            }
          }
          await s.page.getByRole('button', { name: '归档并写反馈' }).click();
          const saveBtn = s.page.getByRole('button', { name: '保存反馈' });
          await saveBtn.waitFor({ state: 'visible' });
          assert.equal(await saveBtn.isDisabled(), true);
          await s.page.locator('textarea[name="taskFeedbackComment"], #feedback-comment-input').fill('   ');
          assert.equal(await saveBtn.isDisabled(), true);
          await s.page.getByRole('button', { name: '稍后填写' }).click();
          assert.equal(await s.page.getByRole('dialog').count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-C06',
      title: 'Restoring an Archived Task moves it back to open',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('task-ledger-toggle').click();
          const ledger = s.page.locator('[aria-label="待办事项账本"]');
          const firstArticle = ledger.locator('article').first();
          await firstArticle.waitFor({ state: 'visible' });
          const taskTitle = (await firstArticle.locator('h3, strong').first().innerText()).trim();
          const labels = firstArticle.locator('label');
          const count = await labels.count();
          for (let i = 0; i < count; i += 1) {
            const cb = labels.nth(i).locator('input[type="checkbox"]');
            if (!(await cb.isChecked())) {
              await labels.nth(i).click();
            }
          }
          await s.page.getByRole('button', { name: '归档并写反馈' }).click();
          await s.page.getByRole('button', { name: '稍后填写' }).click();
          await ledger.getByRole('tab', { name: /已归档/ }).click();
          await ledger.getByRole('button', { name: '恢复事项' }).first().click();
          await ledger.getByRole('tab', { name: /已完成/ }).click();
          assert.ok((await ledger.getByText(taskTitle).count()) > 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA D: Timeline, Course CRUD & Import Boundaries ========================
    {
      id: 'T2-D01',
      title: 'Manual Add Course rejects empty title & end <= start',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('add-course-btn').click();
          const dlg = s.page.getByRole('dialog');
          await dlg.getByRole('button', { name: '保存课程' }).click();
          assert.match(await dlg.getByRole('alert').innerText(), /请填写课程名称/);
          await dlg.locator('input[name="courseTitle"], input[name="title"]').fill('物理');
          await dlg.locator('input[name="courseStart"], input[name="start"]').fill('14:00');
          await dlg.locator('input[name="courseEnd"], input[name="end"]').fill('14:00');
          await dlg.getByRole('button', { name: '保存课程' }).click();
          assert.match(await dlg.getByRole('alert').innerText(), /结束时间(必须|需要)晚于开始时间/);
          assert.equal(await dlg.count(), 1);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-D02',
      title: 'Importing invalid JSON syntax or unsupported .txt file shows graceful warning',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('import-schedule-btn').click();
          const dlg = s.page.getByRole('dialog');
          const fileInput = dlg.locator('input[name="course-file"]');
          await fileInput.setInputFiles({
            name: 'bad.json',
            mimeType: 'application/json',
            buffer: Buffer.from('{invalid', 'utf-8'),
          });
          assert.match(await dlg.getByRole('alert').innerText(), /JSON 文件格式不正确/);
          await fileInput.setInputFiles({
            name: 'schedule.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('hello', 'utf-8'),
          });
          assert.match(await dlg.getByRole('alert').innerText(), /暂不支持该文件类型，请选择 JSON、CSV 或 XLSX/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-D03',
      title: 'Importing CSV with header-only or invalid end <= start rows skips bad rows',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('import-schedule-btn').click();
          const dlg = s.page.getByRole('dialog');
          const fileInput = dlg.locator('input[name="course-file"]');
          await fileInput.setInputFiles({
            name: 'empty.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from('课程名,星期,开始,结束\n', 'utf-8'),
          });
          assert.match(await dlg.getByRole('alert').innerText(), /表格至少需要一行表头和一行课程/);
          await fileInput.setInputFiles({
            name: 'mixed.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from('课程名,星期,开始,结束,地点\n数据结构,周一,08:00,09:40,二教\n坏课,周一,10:00,09:00,二教\n', 'utf-8'),
          });
          await dlg.getByText(/数据结构/).waitFor({ state: 'visible' });
          const dlgText = await dlg.innerText();
          assert.match(dlgText, /1 行缺少课程名、星期或时间，已跳过/);
          assert.match(dlgText, /数据结构/);
          assert.equal(dlgText.includes('坏课'), false);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-D04',
      title: 'Screenshot Timetable Parse failure (0 courses) shows recoverable error',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { timetableMode: 'empty' },
        });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('import-schedule-btn').click();
          const dlg = s.page.getByRole('dialog');
          await dlg.locator('input[name="course-screenshot"]').setInputFiles({
            name: 'timetable.png',
            mimeType: 'image/png',
            buffer: createTinyPngBuffer(),
          });
          assert.match(await dlg.getByRole('alert').innerText(), /没有识别出课程，请换一张更清晰的截图/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-D05',
      title: 'Non-Monday Semester Start Date displays warning without blocking save',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('semester-settings-btn').click();
          const dlg = s.page.getByRole('dialog');
          await dlg.getByRole('button', { name: '9', exact: true }).click();
          await dlg.getByText(/2026-09-09 不是周一/).waitFor({ state: 'visible' });
          await dlg.getByRole('button', { name: '保存设置' }).click();
          await waitForToast(s.page, /已更新学期起始日：2026-09-09|学期第 1 周起始日已保存/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-D06',
      title: '20-Week Switcher clamps at Week 1 and Week 20',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          const weekSel = s.page.getByLabel('选择周次');
          await weekSel.selectOption({ label: '第 1 周' });
          assert.equal(await s.page.getByRole('button', { name: '上一周' }).isDisabled(), true);
          await weekSel.selectOption({ label: '第 20 周' });
          assert.equal(await s.page.getByRole('button', { name: '下一周' }).isDisabled(), true);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA E: Vault Search, Filter & Folder Boundaries ========================
    {
      id: 'T2-E01',
      title: 'Vault Search with zero matches renders Empty State without crash',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByTestId('vault-search-input').fill('NO_SUCH_COURSE_XYZ_999');
          assert.match(await s.page.getByTestId('wallet-folio-fan').innerText(), /未匹配到符合条件的课程卷宗/);
          await assertNoHorizontalOverflow(s.page, 'T2-E01');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-E02',
      title: 'Course Orb filter + non-matching search narrows to 0, clearing restores',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByRole('button', { name: 'STAT 211', exact: true }).click();
          await s.page.getByTestId('vault-search-input').fill('宏观经济学');
          assert.match(await s.page.getByTestId('wallet-folio-fan').innerText(), /未匹配到符合条件的课程卷宗/);
          await s.page.getByTestId('vault-search-input').fill('');
          assert.match(await s.page.getByTestId('wallet-folio-fan').innerText(), /STAT 211/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-E03',
      title: 'Folder creation with whitespace-only name disables Save',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByTestId('create-folder-btn').click();
          await s.page.locator('input[name="folderName"], #input-folder-name').fill('   ');
          assert.equal(await s.page.getByRole('button', { name: /^(创建文件夹|保存名称|保存)$/ }).isDisabled(), true);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-E04',
      title: 'Deleting a folder containing materials moves them to Unfiled instead of deleting',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByRole('button', { name: /^删除(文件夹)? 核心大纲与讲义$/ }).click();
          await s.page.getByRole('button', { name: '确认删除' }).click();
          await s.page.getByRole('button', { name: /^未归档|^未归类/ }).click();
          assert.ok((await s.page.getByTestId('wallet-folio-fan').getByText(/宏观经济学/).count()) > 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-E05',
      title: 'Deleting a material cleanly removes it and associated task references without orphans',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByRole('button', { name: /整理/ }).first().click();
          await s.page.getByRole('button', { name: '删除资料' }).click();
          const confirmDel = s.page.getByRole('button', { name: '确认永久删除' });
          if ((await confirmDel.count()) > 0) {
            await confirmDel.click();
          }
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });
          assert.match(await s.page.getByTestId('quick-toast').innerText(), /已删除资料/);
          assert.equal(await s.page.getByTestId('wallet-folio-fan').getByText(/宏观经济学/).count(), 0);
          const cleanRefs = await s.page.evaluate(() => {
            const k = Object.keys(localStorage).find((x) => x.startsWith('unix.local.v1:'));
            const d = JSON.parse(localStorage.getItem(k)).data;
            const matExists = d.materials.some((m) => m.id === 'aura-mat-macro');
            const danglingTask = d.tasks.some((t) => t.materialId === 'aura-mat-macro');
            return !matExists && !danglingTask;
          });
          assert.equal(cleanRefs, true);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA F: Darkroom Reader Boundaries ========================
    {
      id: 'T2-F01',
      title: 'Non-existent /#/reader/unknown-folio-404 renders safely without white screen or crash',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/unknown-folio-404');
          await s.page.getByTestId('darkroom-not-found').or(s.page.getByTestId('darkroom-sheet')).first().waitFor({ state: 'visible' });
          assert.ok((await s.page.getByRole('link', { name: '返回资料匣' }).count()) > 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-F02',
      title: 'Canceling inline calibration or saving blank text preserves original highlighted paragraph',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/aura-mat-macro');
          await s.page.getByTestId('darkroom-highlight').waitFor({ state: 'visible' });
          const orig = await s.page.getByTestId('darkroom-highlight').locator('p').first().innerText();
          await s.page.getByTestId('darkroom-calibrate-btn').click();
          await s.page.getByLabel('编辑光学高亮段落').fill('   ');
          await s.page.getByRole('button', { name: '保存修订' }).click();
          assert.equal(await s.page.getByTestId('darkroom-highlight').locator('p').first().innerText(), orig);
          await s.page.getByTestId('darkroom-calibrate-btn').click();
          await s.page.getByLabel('编辑光学高亮段落').fill('Temp Override');
          await s.page.getByRole('button', { name: '取消' }).click();
          assert.equal(await s.page.getByTestId('darkroom-highlight').locator('p').first().innerText(), orig);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-F03',
      title: 'Extremely long paragraph calibration wraps cleanly at 390x844 without horizontal overflow',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/aura-mat-macro');
          await s.page.getByTestId('darkroom-calibrate-btn').click();
          await s.page.getByLabel('编辑光学高亮段落').fill('LONGTOKEN_'.repeat(40));
          await s.page.getByRole('button', { name: '保存修订' }).click();
          await assertNoHorizontalOverflow(s.page, 'T2-F03');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-F04',
      title: 'Darkroom inspector tray overlap maintains clickable action buttons on 390x844',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/aura-mat-macro');
          const syncBtn = s.page.getByTestId('darkroom-sync-btn');
          await syncBtn.waitFor({ state: 'visible' });
          const jumpLink = s.page.getByRole('link', { name: '跳转日程' });
          const box1 = await syncBtn.boundingBox();
          const box2 = await jumpLink.boundingBox();
          assert.ok(box1 && box1.x >= 0 && box1.x + box1.width <= 390);
          assert.ok(box2 && box2.x >= 0 && box2.x + box2.width <= 390);
          await syncBtn.click();
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });
          await jumpLink.click();
          assert.match(s.page.url(), /#\/timeline/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-F05',
      title: 'Navigating back from Darkroom via page.goBack() restores Vault with Dock',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByTestId('open-darkroom-btn').click();
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          await s.page.goBack();
          await s.page.getByTestId('bottom-dock').waitFor({ state: 'visible' });
          assert.match(s.page.url(), /#\/vault/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA G: Portal Intake & AI Console Boundaries ========================
    {
      id: 'T2-G01',
      title: 'Submitting Portal Quick Intake with empty text disables submit without API call',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('portal-paste-text-btn').click();
          const submitBtn = s.page.getByRole('button', { name: '解析并入库' });
          assert.equal(await submitBtn.isDisabled(), true);
          assert.equal(s.mocks.requests.parse.length, 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-G02',
      title: 'Selecting unsupported file (malware.exe) never hits /api/v1/parse and stays crash-free',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.locator('input[aria-label="选择文件上传"], #input-intake-file').setInputFiles({
            name: 'malware.exe',
            mimeType: 'application/octet-stream',
            buffer: Buffer.from('MZ'),
          });
          await s.page.waitForTimeout(100);
          assert.equal(s.mocks.requests.parse.length, 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-G03',
      title: '/api/v1/parse 500 error preserves raw text locally as 待确认 without data loss',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { parseMode: '500' },
        });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('portal-paste-text-btn').click();
          await s.page.locator('#input-intake-text').or(s.page.getByPlaceholder(/粘贴教务通知/)).first().fill('教务通知：下周调课');
          await s.page.getByRole('button', { name: '解析并入库' }).click();
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });
          const saved = await s.page.evaluate(() => {
            const k = Object.keys(localStorage).find((x) => x.startsWith('unix.local.v1:'));
            return JSON.parse(localStorage.getItem(k)).data.materials.find((m) => m.rawText === '教务通知：下周调课');
          });
          assert.ok(saved && saved.status === '待确认');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-G04',
      title: 'Aborting in-flight /api/v1/parse request leaves no stale state update',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { parseDelayMs: 600 },
        });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('portal-paste-text-btn').click();
          await s.page.locator('#input-intake-text').or(s.page.getByPlaceholder(/粘贴教务通知/)).first().fill('临时测试文本');
          await s.page.getByRole('button', { name: '解析并入库' }).click();
          const cancelBtn = s.page.getByRole('button', { name: '取消', exact: true });
          await cancelBtn.waitFor({ state: 'visible' });
          await cancelBtn.click();
          await s.page.waitForTimeout(750);
          assert.equal(
            await s.page.getByTestId('quick-toast').filter({ hasText: /已导入/ }).count(),
            0,
          );
          await s.page.getByText('已取消本次光学/云端解析请求').waitFor({ state: 'visible' });
          const stored = await s.page.evaluate(() => {
            const k = Object.keys(localStorage).find((x) => x.startsWith('unix.local.v1:'));
            return JSON.parse(localStorage.getItem(k)).data.materials.some((m) => m.rawText === '临时测试文本');
          });
          assert.equal(stored, false);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-G05',
      title: 'AI Planner with empty prompt disables Generate; Chat 500 shows error bubble',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { chatMode: '500' },
        });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('planner-mode-tab').click();
          await s.page.locator('#planner-prompt-input').or(s.page.getByPlaceholder(/输入你想拆解的目标/)).first().fill('   ');
          assert.equal(await s.page.getByRole('button', { name: '生成计划草稿' }).isDisabled(), true);
          await s.page.getByTestId('chat-mode-tab').click();
          await s.page.locator('#chat-input').or(s.page.getByPlaceholder(/针对已选资料提问/)).first().fill('测试');
          await s.page.getByRole('button', { name: /发送问题|^发送$/ }).click();
          await s.page.getByText(/无法完成回答：|暂时无法回答：/).first().waitFor({ state: 'visible' });
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },

    // ======================== AREA H: Rapid Navigation & Viewport Boundaries ========================
    {
      id: 'T2-H01',
      title: 'Rapidly clicking all 4 Dock tabs across 3 cycles leaves clean final route',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          const tabs = ['dock-tab-timeline', 'dock-tab-vault', 'dock-tab-portal', 'dock-tab-review'];
          for (let cycle = 0; cycle < 3; cycle++) {
            for (const tid of tabs) {
              await s.page.getByTestId(tid).click();
              await s.page.waitForTimeout(30);
            }
          }
          await s.page.getByTestId('swipe-deck-3d').waitFor({ state: 'visible' });
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-H02',
      title: '390x844 Horizontal Overflow Audit with Open Modals/Sheets across all views',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await assertNoHorizontalOverflow(s.page, 'profile-sheet');
          await s.page.getByRole('button', { name: '关闭', exact: true }).click();

          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('add-course-btn').click();
          await assertNoHorizontalOverflow(s.page, 'add-course');
          await s.page.getByRole('button', { name: '取消' }).click();

          await s.page.getByTestId('semester-settings-btn').click();
          await assertNoHorizontalOverflow(s.page, 'semester-settings');
          await s.page.getByRole('button', { name: '取消' }).click();

          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByTestId('create-folder-btn').click();
          await assertNoHorizontalOverflow(s.page, 'create-folder');
          await s.page.getByRole('button', { name: '取消' }).click();

          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.locator('input[aria-label="选择文件上传"], #input-intake-file').setInputFiles({
            name: 'overflow_scan.png',
            mimeType: 'image/png',
            buffer: createTinyPngBuffer(),
          });
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByTestId('open-darkroom-btn').click();
          await s.page.getByRole('button', { name: /打开原始附件大图|放大查验|打开原始图片/ }).first().click();
          await assertNoHorizontalOverflow(s.page, 'darkroom-lightbox');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-H03',
      title: 'Deep-link direct hash load on every route',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { authMeStatus: 200 },
        });
        try {
          const checks = [
            ['/#/timeline', 'orbital-date-wheel'],
            ['/#/vault', 'wallet-folio-fan'],
            ['/#/reader/unknown-id', 'darkroom-not-found'],
            ['/#/portal', 'portal-compass-hub'],
          ];
          for (const [hash, testId] of checks) {
            await s.page.goto(hash);
            await waitForSplashSettled(s.page);
            await s.page.getByTestId(testId).waitFor({ state: 'visible' });
          }
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-H04',
      title: 'Unknown hash route (#/non-existent-route) handles gracefully without blank screen',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { authMeStatus: 200 },
        });
        try {
          await s.page.goto('/#/non-existent-route');
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('spatial-topbar').waitFor({ state: 'visible' });
          const textLen = (await s.page.locator('body').innerText()).trim().length;
          assert.ok(textLen > 0, 'Page content must not be blank on unknown route');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-H05',
      title: 'Compact mobile viewport (360x740) preserves readability & zero overflow',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          viewport: COMPACT_VIEWPORT,
        });
        try {
          await enterGuestMode(s.page);
          await assertNoHorizontalOverflow(s.page, '360x740 review');
          await s.page.getByTestId('proposal-confirm-btn').waitFor({ state: 'visible' });
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, '360x740 timeline');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T2-H06',
      title: 'prefers-reduced-motion: reduce pauses all 6 micro-motion classes & keeps controls functional',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          reducedMotion: 'reduce',
        });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('front-review-card').waitFor({ state: 'visible' });
          await assertReducedMotionPaused(s.page, '.specular-sweep');
          await assertReducedMotionPaused(s.page, '.marching-dash');

          await s.page.getByTestId('proposal-confirm-btn').click();
          assert.match(await s.page.getByTestId('dynamic-island').innerText(), /待审 2 \/ 4/);

          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          await assertReducedMotionPaused(s.page, '.photon-beam');
          await assertReducedMotionPaused(s.page, '.marching-dash');

          await s.page.goto('/#/reader/aura-mat-macro');
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          await assertReducedMotionPaused(s.page, '.laser-sweep');

          await s.page.goto('/#/portal');
          await s.page.getByTestId('portal-compass-hub').waitFor({ state: 'visible' });
          await assertReducedMotionPaused(s.page, '.radar-spin');
          await assertReducedMotionPaused(s.page, '.eq-bar');
          await assertReducedMotionPaused(s.page, '.photon-beam');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
  ];
}
