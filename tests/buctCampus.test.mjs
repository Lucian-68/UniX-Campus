import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  BUCT_SECTIONS,
  daysUntilDate,
  inferBuctSemesterStart,
  normalizeBuctDeadline,
  parseBuctExamsPayload,
  orderBuctExams,
  parseBuctGradesPayload,
  parseBuctMeolBundle,
  parseBuctSchedulePayload,
  parseZhengfangPeriod,
  resolveBuctSectionTime,
} from "../src/services/buctParsers.ts";
import {
  courseIsActiveOnDate,
  parseCourseWeeksSet,
} from "../src/services/notificationSchedule.ts";

const readSrc = (rel) => readFile(new URL(`../${rel}`, import.meta.url), "utf8");

test("BUCT 13-section bell schedule and Zhengfang period parser handle 0102 and range formats", () => {
  assert.equal(BUCT_SECTIONS.length, 13);
  assert.deepEqual(resolveBuctSectionTime(1, 2), { start: "08:00", end: "09:35" });
  assert.deepEqual(resolveBuctSectionTime(6, 7), { start: "13:00", end: "14:35" });
  assert.deepEqual(resolveBuctSectionTime(11, 13), { start: "18:00", end: "20:25" });

  assert.deepEqual(parseZhengfangPeriod("0102"), { startUnit: 1, endUnit: 2 });
  assert.deepEqual(parseZhengfangPeriod("060708"), { startUnit: 6, endUnit: 8 });
  assert.deepEqual(parseZhengfangPeriod("3-4节"), { startUnit: 3, endUnit: 4 });
  assert.deepEqual(parseZhengfangPeriod([11, 12]), { startUnit: 11, endUnit: 12 });
});

test("parseBuctSchedulePayload extracts Zhengfang kbList courses and xsxx student identity", () => {
  const parsed = parseBuctSchedulePayload(
    {
      xsxx: {
        XM: "林化北",
        XH: "2025160001",
        JGMC: "化学工程学院",
        ZYMC: "化学工程与工艺",
        BJMC: "化工2503",
        NJDM_ID: "2025",
      },
      kbList: [
        {
          kcmc: "化工原理 A",
          kch: "CHE20101T",
          xqj: "1",
          jc: "0102",
          zcd: "1-16周",
          xqmc: "昌平校区",
          cdmc: "教楼 A204",
          xm: "王建国",
        },
        {
          kcmc: "有机化学实验",
          kch: "CHM20112L",
          xqjmc: "星期四",
          jcs: "6-8",
          zcd: "3-15周",
          xqmc: "昌平校区",
          cdmc: "化实楼 208",
          xm: "周敏",
        },
      ],
    },
    "2026",
    "3",
  );

  assert.equal(parsed.profile.name, "林化北");
  assert.equal(parsed.profile.studentNo, "2025160001");
  assert.equal(parsed.profile.college, "化学工程学院");
  assert.equal(parsed.profile.campus, "昌平校区");
  assert.equal(parsed.courses.length, 2);
  assert.equal(parsed.courses[0].start, "08:00");
  assert.equal(parsed.courses[0].end, "09:35");
  assert.equal(parsed.courses[1].weekday, 4);
  assert.equal(parsed.courses[1].start, "13:00");
  assert.equal(parsed.courses[1].end, "15:30");
});

test("parseBuctGradesPayload and parseBuctExamsPayload compute deduplicated weighted stats and parse seats", () => {
  const gRes = parseBuctGradesPayload(
    {
      items: [
        { kcmc: "物理化学", kch: "CHM20204C", xf: "4.0", cj: "72", jd: "2.2", xnm: "2025", xqm: "3" },
        { kcmc: "物理化学", kch: "CHM20204C", xf: "4.0", cj: "92", jd: "3.9", xnm: "2025", xqm: "12" },
        { kcmc: "数据结构", kch: "CST20402T", xf: "2.0", cj: "86", jd: "3.6", xnm: "2025", xqm: "12" },
      ],
    },
    3.82,
  );
  assert.equal(gRes.officialGpa, 3.82);
  assert.equal(gRes.totalCredits, 6);
  // (4*92 + 2*86)/6 = 90.0
  assert.equal(gRes.weightedAverage, 90);

  const exams = parseBuctExamsPayload(
    {
      items: [
        {
          kcmc: "物理化学",
          ksmc: "期末考试",
          kssj: "2026-12-16(08:30-10:30)",
          cdxqmc: "昌平校区",
          cdmc: "教学楼 A302",
          zwh: "24",
        },
      ],
    },
    new Date("2026-12-10T00:00:00"),
  );
  assert.equal(exams.length, 1);
  assert.equal(exams[0].date, "2026-12-16");
  assert.equal(exams[0].startTime, "08:30");
  assert.equal(exams[0].seatNo, "24");
  assert.equal(exams[0].finished, false);
  assert.equal(daysUntilDate("2026-12-16", new Date("2026-12-10T00:00:00")), 6);
});

test("parseBuctMeolBundle parses BUCT Online mobile JSON assignments, online tests, and course notices", () => {
  const res = parseBuctMeolBundle({
    mobileTasks: {
      status: [1],
      datas: [
        {
          courseId: 10421,
          courseName: "物理化学（上）",
          reminderListHw: [
            { id: 8821, title: "第六章相平衡作业", deadline: "2026-12-12 23:55" },
          ],
          reminderListTest: [
            { id: 9901, title: "热力学线上测验", expiredTime: "2026-12-15 20:00" },
          ],
        },
      ],
    },
    notices: [
      { title: "本周四习题课换至教楼C201", courseName: "物理化学（上）", date: "2026-12-09" },
    ],
    jwNotices: [
      { title: "期末缓考申请通知", date: "2026-12-08" },
    ],
  });

  assert.equal(res.homeworks.length, 2);
  assert.equal(res.homeworks[0].kind, "assignment");
  assert.equal(res.homeworks[0].title, "第六章相平衡作业");
  assert.equal(res.homeworks[1].kind, "online-test");
  assert.equal(res.notices.length, 2);
  assert.equal(res.notices[1].source, "jwglxt");
});

test("BuctPortalPlugin is wired in MainActivity and build.gradle supports isolated BUCT applicationId", async () => {
  const [mainActivity, buctJava, buildGradle] = await Promise.all([
    readSrc("android/app/src/main/java/com/zhixiaoyuan/stage3/MainActivity.java"),
    readSrc("android/app/src/main/java/com/zhixiaoyuan/stage3/BuctPortalPlugin.java"),
    readSrc("android/app/build.gradle"),
  ]);

  assert.match(mainActivity, /registerPlugin\(BuctPortalPlugin\.class\)/);
  assert.match(buctJava, /@CapacitorPlugin\(name = "BuctPortal"\)/);
  assert.match(buctJava, /sidportal\.buct\.edu\.cn/);
  assert.match(buctJava, /jwglxt\.buct\.edu\.cn\/jwglxt\//);
  assert.match(buctJava, /course\.buct\.edu\.cn\/meol\//);
  assert.match(buctJava, /w\.buct\.edu\.cn/);
  assert.match(buctJava, /stuUnDoTaskList\.do/);
  assert.match(buildGradle, /com\.zhixiaoyuan\.buct/);
});

test("multi-segment Chinese week expressions, odd/even weeks, empty-string fallbacks, and BUCT week calibration work", () => {
  // Multi-segment holiday-split weeks must stay active in Week 14!
  const splitSet = parseCourseWeeksSet("1-4周,6-16周");
  assert.ok(splitSet?.has(1) && splitSet?.has(4));
  assert.ok(!splitSet?.has(5));
  assert.ok(splitSet?.has(14) && splitSet?.has(16));

  // Odd/even parity weeks
  const oddSet = parseCourseWeeksSet("1-15周(单)");
  assert.ok(oddSet?.has(13) && !oddSet?.has(14));
  const evenSet = parseCourseWeeksSet("2-16周(双)");
  assert.ok(evenSet?.has(14) && !evenSet?.has(13));

  // Active-on-date check for Week 14 (2026-12-10 Thu when semesterStart=2026-09-07)
  assert.equal(
    courseIsActiveOnDate({ weekday: 4, weeks: "1-4周,6-16周" }, "2026-09-07", new Date(2026, 11, 10)),
    true,
  );
  assert.equal(
    courseIsActiveOnDate({ weekday: 4, weeks: "1-15周(单)" }, "2026-09-07", new Date(2026, 11, 10)),
    false,
  );

  // Empty-string jcs/xqj fallback + comma period "3,4,5"
  assert.deepEqual(parseZhengfangPeriod("3,4,5"), { startUnit: 3, endUnit: 5 });
  const parsed = parseBuctSchedulePayload(
    {
      kbList: [
        {
          kcmc: "生物化学",
          xqj: "",
          xqjmc: "星期五",
          jcs: "",
          jc: "3-5节",
          zcd: "1-4周,6-16周",
          cdmc: "北区一教 204",
        },
      ],
    },
    "2026",
    "3",
    null,
    "",
    "",
    14,
    new Date(2026, 11, 10),
  );
  assert.equal(parsed.courses.length, 1);
  assert.equal(parsed.courses[0].weekday, 5);
  assert.equal(parsed.courses[0].start, "09:50");
  assert.equal(parsed.courses[0].end, "12:20");
  assert.equal(parsed.semesterStart, "2026-09-07");
  assert.equal(inferBuctSemesterStart("2025", "12", null), "2026-02-23");
  assert.equal(inferBuctSemesterStart("2026", "12", null), "2027-02-22");
  assert.equal(inferBuctSemesterStart("2025", "3", null), "2025-09-01");
  assert.equal(inferBuctSemesterStart("2026", "3", null), "2026-08-31");
  // Reject bogus mid-term currentWeek (e.g. stray "第3周" -> Nov 23) and fall back to BUCT 2026-08-31
  assert.equal(inferBuctSemesterStart("2026", "3", 3, new Date(2026, 11, 10)), "2026-08-31");
  assert.equal(inferBuctSemesterStart("2026", "3", 15, new Date(2026, 11, 10)), "2026-08-31");
});

test("MEOL Chinese deadline normalization, webAssignments sourceUrl preservation, and GBK collector script syntax", async () => {
  assert.equal(normalizeBuctDeadline("2026年12月15日 23:59:59"), "2026-12-15 23:59");
  assert.equal(normalizeBuctDeadline("2026年5月8日 9:05"), "2026-05-08 09:05");
  assert.equal(normalizeBuctDeadline("不限"), "不限");
  assert.equal(daysUntilDate("2026年12月15日 23:59", new Date("2026-12-10T00:00:00")), 5);

  const meolRes = parseBuctMeolBundle({
    webAssignments: [
      {
        hwtid: "99001",
        courseId: "55102",
        courseName: "生物化学",
        title: "第十章 核酸代谢作业",
        deadline: "2026年12月20日 23:59:00",
        kind: "assignment",
        sourceUrl: "https://course.buct.edu.cn/meol/common/hw/student/hwtask.enter.jsp?hwtid=99001",
      },
    ],
    notices: [
      {
        title: "有机化学(I) · 有未读课程通知",
        courseName: "有机化学(I)",
        date: "",
        url: "https://course.buct.edu.cn/meol/jpk/course/layout/newpage/index.jsp?courseId=101",
      },
    ],
  });
  assert.equal(meolRes.homeworks.length, 1);
  assert.equal(meolRes.homeworks[0].id, "buct-web-hw-99001");
  assert.equal(meolRes.homeworks[0].deadline, "2026-12-20 23:59");
  assert.match(meolRes.homeworks[0].sourceUrl, /hwtask\.enter\.jsp\?hwtid=99001/);
  assert.equal(meolRes.notices.length, 1);

  // Extract buildBuctMeolCollectorScript JS from Java and verify valid JS syntax + GBK/reminder guards
  const buctJava = await readSrc("android/app/src/main/java/com/zhixiaoyuan/stage3/BuctPortalPlugin.java");
  const startIdx = buctJava.indexOf("private String buildBuctMeolCollectorScript");
  assert.ok(startIdx > 0);
  const methodBody = buctJava.slice(startIdx);
  const retIdx = methodBody.indexOf('return "');
  const endIdx = methodBody.indexOf('})();";', retIdx);
  assert.ok(retIdx > 0 && endIdx > retIdx);
  const javaExpr = methodBody.slice(retIdx + 7, endIdx + 6);
  // Reconstruct the JS string by evaluating Java string concatenation parts
  const jsSource = javaExpr
    .replace(/\+\s*JSONObject\.quote\(meolBaseHint\)\s*\+/g, '+ "\'https://course.buct.edu.cn/meol/\'" +')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("//"))
    .map((line) => {
      const parts = [];
      const re = /"((?:[^"\\]|\\.)*)"/g;
      let hit;
      while ((hit = re.exec(line)) !== null) parts.push(JSON.parse(`"${hit[1]}"`));
      return parts.join("");
    })
    .join("\n");

  // Must parse cleanly as valid JavaScript!
  assert.doesNotThrow(() => new Function(jsSource));
  assert.match(jsSource, /TextDecoder\('gb18030'\)/);
  assert.match(jsSource, /fatal:\s*true/);
  assert.match(jsSource, /\[?&\]t=hw/);
  assert.match(jsSource, /course_column_preview_transfer\.jsp/);
  assert.match(jsSource, /hwtask_blended\.jsp/);
});

test("BUCT normalizes exam dates, full-width ranges and seconds without treating minutes as hours", () => {
  const exams = parseBuctExamsPayload([
    { kcmc: 'A', kssj: '2026-9-1 9：00—11：00' },
    { kcmc: 'B', kssj: '2026年12月23日 08:30:00-10:30:00' },
    { kcmc: 'C', ksrq: '2026/12/24', kssj: '待定' },
  ], new Date(2026, 11, 21));
  assert.deepEqual(exams.map(e => [e.date, e.startTime, e.endTime, e.finished]), [
    ['2026-09-01', '09:00', '11:00', true],
    ['2026-12-23', '08:30', '10:30', false],
    ['2026-12-24', '', '', false],
  ]);
});

test('BUCT sorts same-day exams by time and updates already cached exam status at the end minute', () => {
  const exams = parseBuctExamsPayload({data:{rows:[
    { kcmc:'下午', kssj:'2026年12月26日 14:00:00-16:00:00' },
    { kcmc:'待定', kssj:'未安排' },
    { kcmc:'上午', ksrq:'2026/12/26', kskssj:'08：30', ksjssj:'10:30' },
    { kcmc:'缺时间', ksrq:'2026.12.26' }
  ]}}, new Date(2026,11,26,10,29));
  assert.deepEqual(exams.map(e=>[e.name,e.startTime,e.endTime]),[
    ['上午','08:30','10:30'],['下午','14:00','16:00'],['缺时间','',''],['待定','','']
  ]);
  assert.equal(exams[0].finished,false);
  const updated = orderBuctExams(exams,new Date(2026,11,26,10,30));
  assert.equal(updated[0].finished,true);
  assert.equal(updated.filter(e=>!e.finished)[0].name,'下午');
  assert.deepEqual(orderBuctExams(exams,new Date(2026,11,27)).map(e=>e.finished), [true,true,true,false]);
});

test('BUCT keeps unknown or invalid exam times unscheduled instead of inventing times', () => {
  const [e] = parseBuctExamsPayload([{KCMC:'测试',KSSJ:'2026-02-30 25:30:00-28:00:00'}]);
  assert.deepEqual([e.date,e.startTime,e.endTime],['','','']);
  const [f] = parseBuctExamsPayload([{kcmc:'测试',kssj:'2026-12-26 14:00:00',jssj:'2026-12-26 16:00:00'}]);
  assert.deepEqual([f.date,f.startTime,f.endTime],['2026-12-26','14:00','16:00']);
});
