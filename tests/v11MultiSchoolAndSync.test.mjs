/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import {
  BUILTIN_SCHOOL_MANIFESTS,
  XIDIAN_SUMMER_BELL_SLOTS,
  XIDIAN_WINTER_BELL_SLOTS,
  XJTU_SUMMER_BELL_SLOTS,
  XJTU_WINTER_BELL_SLOTS,
  mergeRemoteSchoolRegistry,
  resolveSeasonalBellPreset,
} from '../src/config/schoolRegistry.ts';
import {
  buildSanitizedDiagnosticReport,
  mergeScopedCourses,
  orderWiseduExams,
  parseWiseduExamsPayload,
  parseWiseduGradesPayload,
  parseWiseduSchedulePayload,
  parseWiseduWeekBitmap,
} from '../src/services/wiseduParsers.ts';
import {
  buildWidgetTimetablePayload,
  expandWeeksList,
} from '../src/services/nativeWidgetBridge.ts';
import { mergeWorkspaceSnapshots } from '../src/services/localStore.ts';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('SchoolRegistry ships 5 built-in schools with accurate seasonal Xidian & XJTU bell presets', () => {
  const ids = BUILTIN_SCHOOL_MANIFESTS.map((s) => s.id);
  assert.deepEqual(ids, ['nwpu', 'buct', 'xidian', 'xjtu', 'generic']);

  const xidian = BUILTIN_SCHOOL_MANIFESTS.find((s) => s.id === 'xidian');
  const xjtu = BUILTIN_SCHOOL_MANIFESTS.find((s) => s.id === 'xjtu');

  // Winter (Nov 15) vs Summer (Jun 15)
  const xidianWinter = resolveSeasonalBellPreset(xidian, new Date(2026, 10, 15));
  const xidianSummer = resolveSeasonalBellPreset(xidian, new Date(2026, 5, 15));
  assert.equal(xidianWinter.slots[4].start, '14:00');
  assert.equal(xidianSummer.slots[4].start, '14:30');

  const xjtuWinter = resolveSeasonalBellPreset(xjtu, new Date(2026, 10, 15));
  const xjtuSummer = resolveSeasonalBellPreset(xjtu, new Date(2026, 5, 15));
  assert.equal(xjtuWinter.slots[0].start, '08:00');
  assert.equal(xjtuWinter.slots[0].end, '08:50'); // 50-minute XJTU period
  assert.equal(xjtuWinter.slots[4].start, '14:00');
  assert.equal(xjtuSummer.slots[4].start, '14:30');
});

test('mergeRemoteSchoolRegistry hot-updates semester dates, appends new Wisedu schools, and rejects unsafe URLs', () => {
  const merged = mergeRemoteSchoolRegistry(BUILTIN_SCHOOL_MANIFESTS, {
    schemaVersion: 1,
    updatedAt: '2026-12-23T00:00:00Z',
    schools: [
      { id: 'xidian', defaultSemesterStart: '2027-02-22' },
      {
        id: 'chd',
        schoolName: '长安大学',
        shortCode: 'CHD',
        city: '西安',
        dockLabel: '长大',
        portalType: 'wisedu',
        bellPresets: [
          {
            id: 'chd-std',
            label: '长大标准 08:00',
            shortLabel: '长大 08:00',
            periodBreaks: [5, 9],
            slots: XIDIAN_WINTER_BELL_SLOTS,
          },
        ],
        wisedu: {
          casLoginUrl: 'https://ids.chd.edu.cn/authserver/login',
          portalBaseUrl: 'https://ehall.chd.edu.cn',
          allowedHosts: ['ehall.chd.edu.cn', 'ids.chd.edu.cn'],
          timetablePaths: ['/jwapp/sys/wdkb/modules/xskcb/xskcb.do'],
          gradePaths: [],
          examPaths: [],
        },
      },
      {
        id: 'evil',
        schoolName: 'Unsafe',
        shortCode: 'BAD',
        portalType: 'wisedu',
        wisedu: {
          casLoginUrl: 'javascript:alert(1)',
          portalBaseUrl: 'https://evil.test',
          allowedHosts: ['evil.test'],
          timetablePaths: [],
          gradePaths: [],
          examPaths: [],
        },
      },
    ],
  });

  assert.equal(merged.find((s) => s.id === 'xidian')?.defaultSemesterStart, '2027-02-22');
  assert.equal(merged.find((s) => s.id === 'chd')?.schoolName, '长安大学');
  assert.equal(merged.find((s) => s.id === 'evil'), undefined);
});

test('Wisedu parsers decode week bitmaps, Xidian/XJTU bell schedules, GPA, and strict exam times', () => {
  assert.equal(parseWiseduWeekBitmap('11111111111111110000'), '1-16周');
  assert.equal(parseWiseduWeekBitmap('1010101000000000'), '1-7周(单)');
  assert.equal(parseWiseduWeekBitmap('0101010100000000'), '2-8周(双)');
  assert.equal(parseWiseduWeekBitmap('1111001111000000'), '1-4,7-10周');

  const sampleSchedule = {
    code: '0',
    datas: {
      xskcb: {
        rows: [
          {
            KCM: '信号与系统',
            SKJS: '李教授',
            JASMC: '南校区B楼201',
            SKXQ: '2',
            KSJC: '5',
            JSJC: '6',
            SKZC: '1111111100000000',
            KCH: 'EE201',
          },
        ],
      },
    },
  };

  const xduCourses = parseWiseduSchedulePayload(sampleSchedule, XIDIAN_SUMMER_BELL_SLOTS);
  assert.equal(xduCourses.length, 1);
  assert.equal(xduCourses[0].start, '14:30');
  assert.equal(xduCourses[0].end, '16:05');
  assert.equal(xduCourses[0].weeks, '1-8周');

  const xjtuCourses = parseWiseduSchedulePayload(sampleSchedule, XJTU_WINTER_BELL_SLOTS);
  assert.equal(xjtuCourses[0].start, '14:00');
  assert.equal(xjtuCourses[0].end, '15:50');

  const grades = parseWiseduGradesPayload({
    datas: {
      xscjcx: {
        rows: [
          { KCM: '高等数学', XF: '5', ZCJ: '95', XFJD: '4.0', XNXQDM: '2026-2027-1' },
          { KCM: '大学英语', XF: '2', ZCJ: '88', XFJD: '3.7', XNXQDM: '2026-2027-1' },
        ],
      },
    },
  });
  assert.equal(grades.items.length, 2);
  assert.equal(grades.totalCredits, 7);
  assert.equal(grades.weightedGpa, 3.914);

  const exams = parseWiseduExamsPayload(
    {
      datas: {
        wdksap: {
          rows: [
            { KCM: '数字电路', KSSJ: '2026年12月26日 08:30:00-10:30:00', JASMC: '中二-1201', ZWH: '12' },
            { KCM: '非法日期测试', KSSJ: '2026-02-30 25:00-27:00', JASMC: '待定' },
          ],
        },
      },
    },
    new Date(2026, 11, 26, 10, 29),
  );
  assert.equal(exams[0].date, '2026-12-26');
  assert.equal(exams[0].startTime, '08:30');
  assert.equal(exams[0].endTime, '10:30');
  assert.equal(exams[0].finished, false);
  assert.equal(exams[1].date, '');
  assert.match(exams[1].originalTime || '', /2026-02-30/);

  const afterExam = orderWiseduExams(exams, new Date(2026, 11, 26, 10, 30));
  assert.equal(afterExam[0].finished, true);
});

test('buildSanitizedDiagnosticReport strips all personal info, course names, and query tokens', () => {
  const report = buildSanitizedDiagnosticReport('xidian', [
    {
      url: 'https://ehall.xidian.edu.cn/jwapp/sys/wdkb/modules/xskcb/xskcb.do?ticket=SECRET_TOKEN_999',
      status: 200,
      payload: {
        datas: {
          xskcb: {
            rows: [
              {
                XH: '2025999999',
                XM: '张三隐私姓名',
                KCM: '绝密课程标题',
                SKZC: '1111111100000000',
                SKXQ: '3',
              },
            ],
          },
        },
      },
    },
  ]);

  const json = JSON.stringify(report);
  assert.doesNotMatch(json, /SECRET_TOKEN_999|2025999999|张三隐私姓名|绝密课程标题/);
  assert.equal(report.endpoints[0].path, 'ehall.xidian.edu.cn/jwapp/sys/wdkb/modules/xskcb/xskcb.do');
  assert.equal(report.endpoints[0].sampleRowSchema.SKZC, 'bitmap(len=16)');
  assert.equal(report.endpoints[0].sampleRowSchema.SKXQ, 'small_int');
});

test('assets/wisedu-ehall.js runs cleanly in VM under poisoned Array.prototype and separates auth expiry from 5xx', async () => {
  const code = read('android/app/src/main/assets/wisedu-ehall.js');

  async function runCollector(mode) {
    let result;
    const document = {
      querySelectorAll: () => [],
    };
    const fetch = async (url) => {
      if (mode === 'expired') {
        return new Response('<html><title>统一身份认证</title><input type="password"></html>', { status: 200 });
      }
      if (mode === 'down') {
        return new Response('<html>502 Bad Gateway</html>', { status: 502 });
      }
      if (url.includes('xskcb')) {
        return Response.json({
          code: '0',
          datas: { xskcb: { rows: [{ KCM: '模拟课程', SKXQ: '1', KSJC: '1', JSJC: '2', SKZC: '11111111' }] } },
        });
      }
      if (url.includes('xscjcx')) {
        if (mode === 'gradeDown') throw new Error('offline');
        return Response.json({ datas: { xscjcx: { rows: [{ KCM: '模拟成绩', XF: '3', ZCJ: '92', JD: '3.9' }] } } });
      }
      return Response.json({ datas: { wdksap: { rows: [] } } });
    };

    const poison = `
      Array.prototype.filter = function(fn) {
        const out = [];
        for (let i = 0; i < this.length; i++) if (fn(i, this[i], this)) out.push(this[i]);
        return out;
      };
      Array.prototype.some = function(fn) {
        for (let i = 0; i < this.length; i++) if (fn(i, this[i], this)) return true;
        return false;
      };
    `;

    const cfg = {
      portalBaseUrl: 'https://ehall.xjtu.edu.cn',
      includeSchedule: true,
      includeAcademic: true,
      timetablePaths: ['/jwapp/sys/wdkb/modules/xskcb/xskcb.do'],
      gradePaths: ['/jwapp/sys/cjcx/modules/cjcx/xscjcx.do'],
      examPaths: ['/jwapp/sys/kwgl/modules/wdksap/wdksap.do'],
    };

    await vm.runInNewContext(`${poison}(${code}\n)(${JSON.stringify(cfg)});`, {
      document,
      location: { href: 'https://ehall.xjtu.edu.cn/new/index.html', origin: 'https://ehall.xjtu.edu.cn' },
      UnixWiseduBridge: {
        postResult: (s) => {
          result = JSON.parse(s);
        },
        postError: (m) => {
          throw new Error(m);
        },
      },
      URLSearchParams,
      AbortController,
      setTimeout,
      clearTimeout,
      fetch,
    });
    return result;
  }

  const ok = await runCollector('normal');
  assert.equal(ok.ok, true);
  assert.equal(ok.captures.some((c) => c.kind === 'timetable'), true);

  const partial = await runCollector('gradeDown');
  assert.equal(partial.ok, true);
  assert.equal(partial.captures.some((c) => c.kind === 'timetable'), true);

  const expired = await runCollector('expired');
  assert.equal(expired.ok, false);
  assert.equal(expired.needsInteractiveLogin, true);

  const down = await runCollector('down');
  assert.equal(down.ok, false);
  assert.equal(down.needsInteractiveLogin, false);
  assert.match(down.scheduleError, /HTTP 502/);
});

test('mergeScopedCourses, expandWeeksList, native widget payload, and cloud snapshot merger work deterministically', () => {
  const prev = [
    { id: 'manual-1', title: '自习', teacher: '', room: '图书馆', weekday: 1, start: '08:00', end: '09:00', weeks: '1-16周', tone: 'ink' },
    { id: 'wisedu-xidian-old', title: '旧课', teacher: '张', room: 'A101', weekday: 2, start: '08:30', end: '10:05', weeks: '1-8周', tone: 'soft' },
  ];
  const next = mergeScopedCourses(
    prev,
    [{ title: '新课', teacher: '王', room: 'B202', weekday: 3, start: '10:25', end: '12:00', weeks: '1-16周' }],
    'wisedu-xidian-',
  );
  assert.equal(next.length, 2);
  assert.equal(next[0].id, 'manual-1');
  assert.ok(next[1].id.startsWith('wisedu-xidian-'));

  assert.deepEqual(expandWeeksList('1-5周(单)'), [1, 3, 5]);
  assert.deepEqual(expandWeeksList('2-6,10周(双)'), [2, 4, 6, 10]);

  const widgetPayload = buildWidgetTimetablePayload(
    next,
    '2026-09-07',
    { id: 'xidian', schoolName: '西安电子科技大学', shortCode: 'XDU' },
    new Date('2026-09-10T08:00:00Z'),
  );
  assert.equal(widgetPayload.shortCode, 'XDU');
  assert.equal(widgetPayload.courses.length, 2);
  assert.equal(widgetPayload.courses[0].activeWeeks.length, 16);

  const mergedWs = mergeWorkspaceSnapshots(
    {
      courses: [{ id: 'c1', title: 'Local Edit' }, { id: 'c2', title: 'Local Only' }],
      materials: [],
      folders: [],
      tasks: [],
      semesterStart: '2026-09-07',
      notificationOn: true,
    },
    {
      courses: [{ id: 'c1', title: 'Remote Old' }, { id: 'c3', title: 'Remote Only' }],
      materials: [],
      folders: [],
      tasks: [],
      semesterStart: '2026-09-01',
      notificationOn: false,
    },
  );
  assert.equal(mergedWs.courses.length, 3);
  assert.equal(mergedWs.courses.find((c) => c.id === 'c1')?.title, 'Local Edit');
  assert.equal(mergedWs.courses.find((c) => c.id === 'c3')?.title, 'Remote Only');
});

test('Android MainActivity and Manifest wire WiseduPortalPlugin, UniXWidgetPlugin, and UniXTimetableWidgetProvider', () => {
  const mainAct = read('android/app/src/main/java/com/zhixiaoyuan/stage3/MainActivity.java');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const wiseduJava = read('android/app/src/main/java/com/zhixiaoyuan/stage3/WiseduPortalPlugin.java');
  const widgetJava = read('android/app/src/main/java/com/zhixiaoyuan/stage3/widget/UniXTimetableWidgetProvider.java');
  const serverPy = read('auth-service/server.py');

  assert.match(mainAct, /registerPlugin\(WiseduPortalPlugin\.class\)/);
  assert.match(mainAct, /registerPlugin\(UniXWidgetPlugin\.class\)/);
  assert.match(mainAct, /applyPendingWidgetRoute\(1100\)/);
  assert.match(manifest, /UniXTimetableWidgetProvider/);
  assert.match(manifest, /unix_timetable_widget_info/);
  assert.match(wiseduJava, /pendingWisedu = webView/);
  assert.match(wiseduJava, /wisedu-ehall\.js/);
  assert.match(wiseduJava, /onPageCommitVisible/);
  assert.match(wiseduJava, /KeyEvent\.KEYCODE_BACK/);
  assert.match(widgetJava, /Math\.round\(/);
  assert.doesNotMatch(serverPy, /"Access-Control-Allow-Origin",\s*"same-origin"/);
  assert.match(serverPy, /isolation_level=None/);
  assert.match(serverPy, /def cors_origin/);
});
