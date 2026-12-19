import assert from 'node:assert/strict';
import {
  anchor,
  assertNoHorizontalOverflow,
  createTestSession,
  enterGuestMode,
  loginViaAuthGate,
  waitForSplashSettled,
  waitForToast,
} from './helpers.mjs';

export function buildTier3Tests() {
  return [
    {
      id: 'T3-01',
      title: 'Portal File/Text Intake -> Review Deck Proposal -> Confirm -> Timeline Node Insertion',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('portal-compass-hub').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-01 portal');

          await s.page.locator('input[aria-label="选择文件上传"], #input-intake-file').setInputFiles({
            name: 'phys_lab_notice.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('大学物理实验报告顺延至周六 20:00 截止', 'utf-8'),
          });
          await waitForToast(s.page, /已导入「phys_lab_notice\.txt」/);
          await s.page.getByTestId('portal-diff-stream').getByRole('link', { name: '待审阅' }).first().click();
          await s.page.getByTestId('front-review-card').waitFor({ state: 'visible' });
          assert.match(await s.page.getByTestId('front-review-card').innerText(), /phys_lab_notice\.txt/);
          await assertNoHorizontalOverflow(s.page, 'T3-01 review');

          await s.page.getByTestId('proposal-confirm-btn').click();
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-01 timeline');
          const spine = await s.page.getByTestId('meridian-spine').innerText();
          assert.match(spine, /phys_lab_notice\.txt/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T3-02',
      title: 'Darkroom Inline Calibration & Verify Sync -> Vault Snippet Update & Timeline Verification',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.goto('/#/reader/aura-mat-macro');
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-02 darkroom');

          await s.page.getByTestId('darkroom-calibrate-btn').click();
          const updated = '校准测试：周四 14:00 主楼 B102 闭卷考。';
          await s.page.getByLabel('编辑光学高亮段落').fill(updated);
          await s.page.getByRole('button', { name: '保存修订' }).click();
          await s.page.getByTestId('darkroom-sync-btn').click();
          await waitForToast(s.page, /已验证/);
          await s.page.getByRole('link', { name: '返回资料匣' }).click();
          await s.page.getByTestId('wallet-folio-fan').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-02 vault');
          assert.match(await s.page.getByTestId('wallet-folio-fan').innerText(), /校准测试：周四 14:00 主楼 B102 闭卷考。/);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-02 timeline');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T3-03',
      title: 'Timeline Conflict Self-Heal -> Solar Orbit Telemetry & Reload Persistence',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('heal-conflict-btn').click();
          assert.match(await s.page.getByTestId('course-load-ribbon').innerText(), /无冲突|0 冲突/);
          await assertNoHorizontalOverflow(s.page, 'T3-03 timeline-healed');
          await s.page.getByTestId('orbital-date-wheel').getByRole('button', { name: /周五/ }).click();
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /CS 204|算法导论/);
          await s.page.getByTestId('dock-tab-review').click();
          await s.page.getByTestId('solar-orbit-telemetry').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-03 review-orbit');
          assert.match(await s.page.getByTestId('solar-orbit-telemetry').innerText(), /轨道畅通|已平滑/);

          await s.page.reload();
          await waitForSplashSettled(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /冲突支线已愈合/);
          await s.page.getByTestId('orbital-date-wheel').getByRole('button', { name: /周五/ }).click();
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /算法导论/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T3-04',
      title: 'Portal Material Capture -> Task Ledger Completion -> Archive Confirm -> Feedback -> Restore',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, {
          baseUrl,
          mockOverrides: {
            parseCustomResult: {
              parse_result_id: 'pr-t304',
              document_id: 'doc-t304',
              status: '成功',
              fields: [
                { field_id: 'f1', field_name: '通知主题', value: '实验报告提交', value_type: 'string', confidence: 0.96, source_quote: '实验报告 12月12日 截止提交' },
                { field_id: 'f2', field_name: '截止日期', value: '2026-12-12', value_type: 'date', confidence: 0.95, source_quote: '12月12日' },
              ],
              notice: { summary: '实验报告 12月12日 截止提交', deadline: '2026-12-12' },
              warnings: [],
              errors: [],
            },
          },
        });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('portal-paste-text-btn').click();
          await s.page.locator('#input-intake-text').or(s.page.getByPlaceholder(/粘贴教务通知/)).first().fill('实验报告 12月12日 截止提交');
          await s.page.getByRole('button', { name: '解析并入库' }).click();
          await s.page.getByTestId('quick-toast').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-04 portal');

          await s.page.getByTestId('dock-tab-review').click();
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
          await s.page.getByText('😊').first().click();
          await s.page.locator('textarea[name="taskFeedbackComment"], #feedback-comment-input').fill('提前完成');
          await s.page.getByRole('button', { name: '保存反馈' }).click();
          await ledger.getByRole('tab', { name: /已归档/ }).click();
          assert.match(await ledger.innerText(), /提前完成/);
          await assertNoHorizontalOverflow(s.page, 'T3-04 task-archived');
          await ledger.getByRole('button', { name: '恢复事项' }).first().click();
          await ledger.getByRole('tab', { name: /已完成/ }).click();
          assert.match(await ledger.innerText(), /实验报告/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T3-05',
      title: 'Vault Folder CRUD + Move Material -> Open in Darkroom',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-vault').click();
          await s.page.getByTestId('create-folder-btn').click();
          await s.page.locator('input[name="folderName"], #input-folder-name').fill('期末复习');
          await s.page.getByRole('button', { name: /^(创建文件夹|保存)$/ }).click();
          await s.page.getByRole('button', { name: /^全部/ }).click();
          await s.page.getByRole('button', { name: /整理/ }).first().click();
          const select = s.page.locator('select[aria-label="选择目标文件夹"], #select-mat-folder');
          const folderOpt = await select.locator('option', { hasText: '期末复习' }).getAttribute('value');
          await select.selectOption(folderOpt);
          await s.page.getByRole('button', { name: /^(保存整理|移动并保存)$/ }).click();
          await s.page.getByRole('button', { name: /^期末复习/ }).click();
          await assertNoHorizontalOverflow(s.page, 'T3-05 vault-folder');
          await s.page.getByTestId('open-darkroom-btn').click();
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-05 darkroom');
          assert.match(await s.page.getByTestId('darkroom-sheet').innerText(), /宏观经济学/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T3-06',
      title: 'Auth Login -> Profile Customization -> Course Add -> Reload Persistence',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await loginViaAuthGate(s.page);
          await s.page.getByTestId('profile-trigger-btn').click();
          await s.page.getByRole('button', { name: /编辑资料/ }).click();
          await s.page.locator('input[name="displayName"]').fill('林致远');
          await s.page.locator('input[name="school"]').fill('复旦大学');
          await s.page.locator('input[name="signature"]').fill('Daily Focus');
          await s.page.getByRole('button', { name: /保存资料/ }).click();
          await s.page.getByTestId('profile-sheet').getByRole('switch').click();
          await assertNoHorizontalOverflow(s.page, 'T3-06 profile');
          await s.page.getByRole('button', { name: '关闭', exact: true }).click();

          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('add-course-btn').click();
          const dlg = s.page.getByRole('dialog');
          await dlg.locator('input[name="courseTitle"], input[name="title"]').fill('概率论');
          await dlg.locator('select[name="courseWeekday"], select[name="weekday"]').selectOption('4');
          await dlg.locator('input[name="courseStart"], input[name="start"]').fill('08:00');
          await dlg.locator('input[name="courseEnd"], input[name="end"]').fill('09:40');
          await dlg.getByRole('button', { name: '保存课程' }).click();
          await assertNoHorizontalOverflow(s.page, 'T3-06 timeline');

          await s.page.reload();
          await waitForSplashSettled(s.page);
          assert.equal(await s.page.getByTestId('auth-gate-modal').count(), 0);
          assert.match(await s.page.getByTestId('profile-trigger-btn').innerText(), /林致远/);
          assert.match(await s.page.getByTestId('meridian-spine').innerText(), /概率论/);
          await s.page.getByTestId('profile-trigger-btn').click();
          assert.equal(await s.page.getByTestId('profile-sheet').getByRole('switch').getAttribute('aria-checked'), 'false');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T3-07',
      title: 'Timeline Course Add for Today -> Live Notification Feed Modal & Course Detail',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-timeline').click();
          const todayWeekday = String(new Date().getDay() || 7);
          await s.page.getByTestId('add-course-btn').click();
          const dlg = s.page.getByRole('dialog');
          await dlg.locator('input[name="courseTitle"], input[name="title"]').fill('当代经济专题');
          await dlg.locator('select[name="courseWeekday"], select[name="weekday"]').selectOption(todayWeekday);
          await dlg.locator('input[name="courseStart"], input[name="start"]').fill('23:00');
          await dlg.locator('input[name="courseEnd"], input[name="end"]').fill('23:55');
          await dlg.getByRole('button', { name: '保存课程' }).click();

          await s.page.getByRole('button', { name: '打开课程与待办提醒动态' }).click();
          const feedDlg = s.page.getByRole('dialog');
          await feedDlg.getByText(/当代经济专题/).waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-07 notif-feed');
          await feedDlg.getByRole('button', { name: /查看课程详情/ }).first().click();
          await s.page.getByRole('dialog').getByText(/当代经济专题/).waitFor({ state: 'visible' });
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T3-08',
      title: 'Vault Materials -> AI Planner Draft Preview & Chat -> Timeline Notification Feed',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('dock-tab-portal').click();
          await s.page.getByTestId('planner-mode-tab').click();
          await s.page.locator('#planner-prompt-input').or(s.page.getByPlaceholder(/输入你想拆解的目标/)).first().fill('生成明天到期的复习任务');
          await s.page.getByRole('button', { name: '生成计划草稿' }).click();
          await s.page.getByText(/期中复习冲刺计划/).waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-08 portal-planner');

          await s.page.getByTestId('chat-mode-tab').click();
          await s.page.locator('#chat-input').or(s.page.getByPlaceholder(/针对已选资料提问/)).first().fill('期中复习重点？');
          await s.page.getByRole('button', { name: /发送问题|^发送$/ }).click();
          await s.page.getByText(/根据所选资料/).waitFor({ state: 'visible' });

          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByRole('button', { name: '打开课程与待办提醒动态' }).click();
          assert.match(await s.page.getByRole('dialog').innerText(), /待处理 ·/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T3-09',
      title: 'Deck Source Citation Link -> Darkroom Sheet -> Jump Back to Timeline',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await s.page.getByTestId('front-review-card').getByRole('link', { name: /依据：教务处第14周教学周历/ }).click();
          await s.page.getByTestId('darkroom-sheet').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-09 darkroom');
          assert.equal(await s.page.getByTestId('bottom-dock').count(), 0);
          await s.page.getByTestId('darkroom-inspector-tray').getByRole('link', { name: '跳转日程' }).click();
          await s.page.getByTestId('orbital-date-wheel').waitFor({ state: 'visible' });
          await s.page.getByTestId('bottom-dock').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-09 timeline');
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
    {
      id: 'T3-10',
      title: 'Deck Proposal Edit + Confirm -> Updates Target Day Node Time & Location',
      async run({ browser, baseUrl }) {
        const s = await createTestSession(browser, { baseUrl });
        try {
          await enterGuestMode(s.page);
          await anchor(s.page, 'proposal-edit-btn', s.page.getByRole('button', { name: /微调/ })).click();
          await s.page.getByLabel('修改时间').fill('15:00');
          await s.page.getByLabel('修改地点').fill('新主楼 C201');
          await s.page.getByRole('button', { name: '保存' }).click();
          await assertNoHorizontalOverflow(s.page, 'T3-10 review-edited');
          await s.page.getByTestId('proposal-confirm-btn').click();
          await s.page.getByTestId('dock-tab-timeline').click();
          await s.page.getByTestId('meridian-spine').waitFor({ state: 'visible' });
          await assertNoHorizontalOverflow(s.page, 'T3-10 timeline');
          const spineText = await s.page.getByTestId('meridian-spine').innerText();
          assert.match(spineText, /15:00/);
          assert.match(spineText, /新主楼 C201/);
          s.errors.assertClean();
        } finally {
          await s.close();
        }
      },
    },
  ];
}
