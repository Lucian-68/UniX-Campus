import assert from 'node:assert/strict';
import {
  anchor,
  assertActiveAnimation,
  assertNoHorizontalOverflow,
  captureScreenshot,
  createTestSession,
  createTinyPngBuffer,
  enterGuestMode,
  getDockPendingDot,
  performHorizontalDrag,
  waitForSplashSettled,
  waitForToast,
} from './helpers.mjs';

export function buildTier4Tests() {
  return [
    {
      id: 'T4-01',
      title: 'Workload 1 — New Semester Onboarding, Guest-to-Auth & Syllabus Upload',
      async run({ browser, baseUrl, screenshotsDir }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await s.page.goto('/#/', { waitUntil: 'domcontentloaded' });
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('auth-gate-modal').waitFor({ state: 'visible' });
          await captureScreenshot(s.page, screenshotsDir, '01_auth_gate.png');
          await assertNoHorizontalOverflow(s.page, 'T4-01 auth-gate');

          // Explore Guest mode, then exit guest to register real account
          await s.page.getByTestId('guest-entry-btn').click();
          await s.page.getByTestId('spatial-topbar').waitFor({ state: 'visible' });
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /退出访客|退出登录/ }).click();

          await anchor(s.page, 'auth-register-tab', s.page.getByRole('button', { name: /注册新账号|注册账号/ })).click();
          await s.page.locator('input[name="displayName"]').fill('新生张同学');
          await s.page.locator('input[name="email"]').fill('zhang@aura.edu');
          await s.page.getByRole('button', { name: '发送验证码' }).click();
          await s.page.getByRole('button', { name: /\d+s/ }).waitFor({ state: 'visible' });
          await s.page.locator('input[name="verificationCode"]').fill('123456');
          await s.page.locator('input[name="password"]').fill('password123');
          await s.page.getByRole('button', { name: /注册并进入|注册并登录/ }).click();
          await s.page.getByTestId('spatial-topbar').waitFor({ state: 'visible' });

          // Set Semester Week 1 Start Date
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('semester-settings-btn').click();
          await s.page.getByRole('dialog').getByRole('button', { name: '7', exact: true }).click();
          await s.page.getByRole('button', { name: '保存设置' }).click();

          // Upload syllabus via Portal
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.locator('input[aria-label="选择文件上传"], #input-intake-file').setInputFiles({
            name: '2026_fall_syllabus.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('高等数学教学大纲 2026-12-10 期中提交', 'utf-8'),
          });
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });

          // Create folder in Vault and organize uploaded syllabus
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByTestId('create-folder-btn').click();
          await s.page.locator('input[name="folderName"], #input-folder-name').fill('2026秋大纲');
          await s.page.getByRole('button', { name: /^(创建文件夹|保存)$/ }).click();
          await s.page.getByRole('button', { name: /^全部/ }).click();
          await s.page.getByRole('button', { name: /整理/ }).first().click();
          const sel = s.page.locator('select[aria-label="选择目标文件夹"], #select-mat-folder');
          const optVal = await sel.locator('option', { hasText: '2026秋大纲' }).getAttribute('value');
          await sel.selectOption(optVal);
          await s.page.getByRole('button', { name: /^(保存整理|移动并保存)$/ }).click();

          // Confirm extracted proposal onto Timeline
          await s.page.getByTestId('dock-tab-review').click();
          await s.page.getByTestId('proposal-confirm-btn').click();
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T4-01 timeline');

          // Reload and verify persistence
          await s.page.reload();
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByRole('button', { name: /^2026秋大纲/ }).click();
          assert.match(await s.page.getByTestId('wallet-folio-fan').innerText(), /2026_fall_syllabus\.txt|高等数学期中测验与作业安排/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T4-02',
      title: 'Workload 2 — Schedule Conflict Resolution, CSV Timetable Import & Course CRUD',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          assert.match(await s.page.getByTestId('course-load-ribbon').innerText(), /1 处冲突|1 冲突/);
          await s.page.getByTestId('heal-conflict-btn').click();
          assert.match(await s.page.getByTestId('course-load-ribbon').innerText(), /无冲突|0 冲突/);
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /冲突支线已愈合/);

          // Verify Friday gains parallel lab slot
          await s.page.getByTestId('orbital-date-wheel').getByRole('button', { name: /周五/ }).click();
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /算法导论|CS 204/);

          // Import 3 courses via CSV
          await s.page.getByTestId('import-schedule-btn').click();
          await s.page.locator('input[name="course-file"]').setInputFiles({
            name: 'three_courses.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(
              '课程名称,星期,开始时间,结束时间,地点\n数据结构,周一,08:00,09:40,一教102\n离散数学,周三,10:00,11:40,二教305\n大学英语,周三,14:00,15:40,外文楼201\n',
              'utf-8',
            ),
          });
          await s.page.getByText(/数据结构/).waitFor({ state: 'visible' });
          await s.page.getByRole('button', { name: '确认导入' }).click();

          // Manually add elective course
          await s.page.getByTestId('add-course-btn').click();
          const dlg = s.page.getByRole('dialog');
          await dlg.locator('input[name="courseTitle"], input[name="title"]').fill('美学导论');
          await dlg.locator('select[name="courseWeekday"], select[name="weekday"]').selectOption('3');
          await dlg.locator('input[name="courseStart"], input[name="start"]').fill('16:00');
          await dlg.locator('input[name="courseEnd"], input[name="end"]').fill('17:40');
          await dlg.getByRole('button', { name: '保存课程' }).click();

          // Switch to Wednesday, delete imported course '大学英语'
          await s.page.getByTestId('orbital-date-wheel').getByRole('button', { name: /周三/ }).click();
          await s.page.getByTestId('meridian-spine').getByText('大学英语').click();
          await s.page.getByRole('dialog').getByRole('button', { name: '删除课程' }).click();
          assert.equal(await s.page.getByTestId('meridian-spine').getByText('大学英语').count(), 0);
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /美学导论/);

          // Switch weeks 1..14
          await s.page.getByLabel('选择周次').selectOption({ label: '第 1 周' });
          await s.page.getByLabel('选择周次').selectOption({ label: '第 14 周' });
          await assertNoHorizontalOverflow(s.page, 'T4-02');

          await s.page.reload();
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('orbital-date-wheel').getByRole('button', { name: /周三/ }).click();
          assert.equal(await s.page.getByTestId('meridian-spine').getByText('大学英语').count(), 0);
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /美学导论/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T4-03',
      title: 'Workload 3 — Midterm Syllabus Darkroom Calibration, Highlight Sync & Grading Audit',
      async run({ browser, baseUrl, screenshotsDir }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.keyboard.press('Control+k');
          await s.page.getByTestId('vault-search-input').fill('IS-LM');
          assert.match(await s.page.getByTestId('wallet-folio-fan').innerText(), /ECON 302/);
          await s.page.getByTestId('vault-search-input').fill('');
          await s.page.getByRole('button', { name: 'CS 204', exact: true }).click();
          await s.page.getByRole('button', { name: /^全部/ }).click();

          await s.page.getByTestId('ocr-quick-jump').getByRole('link', { name: /ECON 302|IS-LM 曲线/ }).first().click();
          const sheet = s.page.getByTestId('darkroom-sheet');
          await sheet.waitFor({ state: 'visible' });
          assert.equal(await s.page.getByTestId('bottom-dock').count(), 0);
          assert.equal(await sheet.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(250, 248, 244)');
          assert.ok((await s.page.getByTestId('darkroom-highlight').locator('.laser-sweep').count()) > 0);
          await s.page.getByTestId('quick-toast').waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined);
          await captureScreenshot(s.page, screenshotsDir, '05_view4_darkroom_reader.png');

          await s.page.getByTestId('darkroom-zoom-btn').click();
          assert.match(await s.page.getByTestId('darkroom-zoom-btn').innerText(), /100%/);
          const sheetText = await sheet.innerText();
          assert.match(sheetText, /25%|20%/);
          assert.match(sheetText, /35%/);
          assert.match(sheetText, /40%|45%/);

          await s.page.getByTestId('darkroom-calibrate-btn').click();
          await s.page.getByLabel('编辑光学高亮段落').fill('考场校准：周四 14:00 主楼 B102，可携带无编程科学计算器。');
          await s.page.getByRole('button', { name: '保存修订' }).click();
          await s.page.getByTestId('darkroom-sync-btn').click();
          await waitForToast(s.page, /已验证/);

          await s.page.getByRole('link', { name: '返回资料匣' }).click();
          await s.page.getByTestId('bottom-dock').waitFor({ state: 'visible' });
          await s.page.getByTestId('wallet-folio-fan').getByText(/ECON 302/).first().click();
          assert.match(await s.page.getByTestId('wallet-folio-fan').innerText(), /可携带无编程科学计算器/);
          await s.page.getByTestId('dock-tab-timeline').click();
          await assertNoHorizontalOverflow(s.page, 'T4-03');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T4-04',
      title: 'Workload 4 — AI Exam Prep Planning, Multi-Turn Chat & Task Ledger Lifecycle',
      async run({ browser, baseUrl, screenshotsDir }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { planMode: 'three-nodes' },
        });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('planner-mode-tab').click();

          // Open context picker & ensure 2 documents cited
          await s.page.getByRole('button', { name: /引用卷宗/ }).click();
          await s.page.locator('#planner-prompt-input').or(s.page.getByPlaceholder(/输入你想拆解的目标/)).first().fill('生成期末三步冲刺计划');
          await s.page.getByRole('button', { name: '生成计划草稿' }).click();
          await s.page.getByText(/期中复习冲刺计划/).waitFor({ state: 'visible' });
          await s.page.getByText(/整理错题与公式速查卡/).waitFor({ state: 'visible' });
          assert.equal(s.mocks.requests.plan[0].documents.length, 2);

          // Multi-turn Chat
          await s.page.getByTestId('chat-mode-tab').click();
          const chatInput = s.page.locator('#chat-input').or(s.page.getByPlaceholder(/针对已选资料提问/)).first();
          const sendBtn = s.page.getByRole('button', { name: /发送问题|^发送$/ });
          await chatInput.fill('第一轮提问：期中重点是什么？');
          await sendBtn.click();
          await s.page.getByText(/根据所选资料/).first().waitFor({ state: 'visible' });
          await chatInput.fill('第二轮提问：带计算器有要求吗？');
          await sendBtn.click();
          assert.equal(s.mocks.requests.chat.length, 2);
          assert.equal(s.mocks.requests.chat[0].documents.length, 2);
          await s.page.evaluate(() => window.scrollTo(0, 0));
          await s.page.getByTestId('quick-toast').waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined);
          await captureScreenshot(s.page, screenshotsDir, '06_view5_portal_audit.png');

          // Complete first task -> archive -> feedback -> verify archived -> excluded from notifications
          await s.page.getByTestId('dock-tab-review').click();
          await s.page.getByTestId('task-ledger-toggle').click();
          const ledger = s.page.locator('[aria-label="待办事项账本"]');
          const firstArticle = ledger.locator('article').first();
          await firstArticle.waitFor({ state: 'visible' });
          const archivedTitle = (await firstArticle.locator('h3, strong').first().innerText()).trim();
          const labels = firstArticle.locator('label');
          const n = await labels.count();
          for (let i = 0; i < n; i += 1) {
            const cb = labels.nth(i).locator('input[type="checkbox"]');
            if (!(await cb.isChecked())) {
              await labels.nth(i).click();
            }
          }
          await s.page.getByRole('button', { name: '归档并写反馈' }).click();
          await s.page.getByText('😊').first().click();
          await s.page.locator('textarea[name="taskFeedbackComment"], #feedback-comment-input').fill('三步复习全部完成');
          await s.page.getByRole('button', { name: '保存反馈' }).click();
          await ledger.getByRole('tab', { name: /已归档/ }).click();
          assert.match(await ledger.innerText(), /三步复习全部完成/);

          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByRole('button', { name: '打开课程与待办提醒动态' }).click();
          assert.equal(await s.page.getByRole('dialog').getByText(archivedTitle).count(), 0);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T4-05',
      title: 'Workload 5 — Full Academic Day Walkthrough, Deck Triage & Profile Customization',
      async run({ browser, baseUrl, screenshotsDir }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('quick-toast').waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined);
          await captureScreenshot(s.page, screenshotsDir, '02_view1_review_deck.png');

          // Profile customization
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /编辑资料/ }).click();
          await s.page.locator('input[name="avatar"]').setInputFiles({
            name: 'avatar.png',
            mimeType: 'image/png',
            buffer: createTinyPngBuffer(),
          });
          await s.page.getByTestId('profile-sheet').locator('img[src^="data:image/"]').waitFor({ state: 'visible', timeout: 5_000 });
          await s.page.locator('input[name="school"]').fill('清华大学');
          await s.page.locator('input[name="major"]').fill('智能工程');
          await s.page.locator('input[name="signature"]').fill('Day Check-In');
          await s.page.getByRole('button', { name: /保存资料/ }).click();
          await s.page.getByTestId('quick-toast').waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined);
          await captureScreenshot(s.page, screenshotsDir, '07_profile_sheet.png');
          await s.page.getByRole('button', { name: '关闭', exact: true }).click();

          // Triage all 4 proposals: edit 1, drag right, drag left, confirm final
          await s.page.getByTestId('proposal-edit-btn').click();
          await s.page.getByLabel('修改时间').fill('14:15');
          await s.page.getByRole('button', { name: '保存' }).click();
          await performHorizontalDrag(s.page, s.page.getByTestId('front-review-card'), 140);
          await performHorizontalDrag(s.page, s.page.getByTestId('front-review-card'), -140);
          await s.page.getByTestId('proposal-confirm-btn').click();
          await s.page.getByTestId('proposal-confirm-btn').click();
          await s.page.getByText('所有空间变更已对齐').first().waitFor({ state: 'visible' });

          // Timeline -> AI Orb -> Portal quick capture -> Vault Constellation
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          assert.equal(await getDockPendingDot(s.page).count(), 0);
          await s.page.getByTestId('quick-toast').waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined);
          await captureScreenshot(s.page, screenshotsDir, '03_view2_meridian_timeline.png');
          await assertNoHorizontalOverflow(s.page, 'T4-05 timeline');

          await s.page.getByTestId('dock-ai-orb').click();
          await s.page.getByTestId('quick-ai-drawer').waitFor({ state: 'visible' });
          await s.page.getByTestId('quick-ai-goto-portal').click();
          await s.page.getByTestId('portal-compass-hub').waitFor({ state: 'visible' });
          await s.page.locator('input[aria-label="选择文件上传"], #input-intake-file').setInputFiles({
            name: 'phys_capture.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('PHYS 112 物理实验报告顺延', 'utf-8'),
          });
          await waitForToast(s.page, /已导入/);
          assert.ok((await getDockPendingDot(s.page).count()) > 0);

          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByTestId('wallet-folio-fan').waitFor({ state: 'visible' });
          await s.page.getByTestId('quick-toast').waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined);
          await captureScreenshot(s.page, screenshotsDir, '04_view3_wallet_vault.png');
          assert.match(await s.page.getByTestId('constellation-map').innerText(), /[45] 卷宗/);

          // Verify all 6 GPU micro-motion classes are actively animating across views
          await s.page.getByTestId('dock-tab-review').click();
          await s.page.getByTestId('front-review-card').waitFor({ state: 'visible' });
          await assertActiveAnimation(s.page, '.specular-sweep');
          await assertActiveAnimation(s.page, '.marching-dash');

          await s.page.goto('/#/reader/aura-mat-macro');
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          await assertActiveAnimation(s.page, '.laser-sweep');

          await s.page.goto('/#/portal');
          await s.page.getByTestId('portal-compass-hub').waitFor({ state: 'visible' });
          await assertActiveAnimation(s.page, '.radar-spin');
          await assertActiveAnimation(s.page, '.eq-bar');
          await assertActiveAnimation(s.page, '.photon-beam');
          await assertNoHorizontalOverflow(s.page, 'T4-05 portal');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T4-06',
      title: 'Workload 6 — Offline-Resilient Capture & Error Recovery Journey',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: { parseMode: '500' },
        });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('portal-paste-text-btn').click();
          await s.page.locator('#input-intake-text').or(s.page.getByPlaceholder(/粘贴教务通知/)).first().fill('离线保存教务通知：下周二调课');
          await s.page.getByRole('button', { name: '解析并入库' }).click();
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });

          // Recover from malformed CSV with valid JSON import
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('import-schedule-btn').click();
          const dlg = s.page.getByRole('dialog');
          const fileInput = dlg.locator('input[name="course-file"]');
          await fileInput.setInputFiles({
            name: 'broken.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from('课程名,星期,开始,结束\n', 'utf-8'),
          });
          await dlg.getByRole('alert').waitFor({ state: 'visible' });
          await fileInput.setInputFiles({
            name: 'valid.json',
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify([
              { title: '离散数学', weekday: 2, start: '10:00', end: '11:40', room: '二教202' },
            ]), 'utf-8'),
          });
          await dlg.getByRole('button', { name: '确认导入' }).click();

          // Deep-link missing reader ID cleanly
          await s.page.goto('/#/reader/missing-id');
          await s.page.getByTestId('darkroom-not-found').or(s.page.getByTestId('darkroom-sheet')).first().waitFor({ state: 'visible' });

          // Reload and verify raw notice + JSON imported course intact
          await s.page.goto('/#/vault');
          await s.page.reload();
          await waitForSplashSettled(s.page);
          assert.match(await s.page.getByTestId('wallet-folio-fan').innerText(), /离线保存教务通知/);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('orbital-date-wheel').getByRole('button', { name: /周二/ }).click();
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /离散数学/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
  ];
}
