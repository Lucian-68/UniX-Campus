import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import {
  compactWeekNumbers,
  computeWeightedAverage,
  mergeAxxtWeeklyItems,
  NWPU_CHANGAN_SECTIONS,
  NWPU_YOUYI_SUMMER_SECTIONS,
  parseNwpuBusData,
  parseNwpuElectricity,
  parseNwpuExamsRows,
  parseNwpuGradesBundle,
  parseNwpuPrintDataCourses,
  parseNwpuStudentProfile,
  resolveNwpuSectionTime,
} from "../src/services/nwpuParsers.ts";
import {
  compactRoomLabel,
  courseToSectionSpan,
  layoutDayGridBlocks,
  pickCoursePaletteIndex,
} from "../src/utils/timetableGrid.ts";

const readSrc = (rel) => readFile(new URL(`../${rel}`, import.meta.url), "utf8");

test("NWPU Chang'an and Youyi (summer/winter) 13-section bell schedules map accurately", () => {
  // Chang'an default starts 08:30
  assert.deepEqual(
    resolveNwpuSectionTime("长安校区 教西 D204", 1, 2, new Date("2026-10-15")),
    { start: "08:30", end: "10:10" },
  );
  // Youyi summer (May-Sep) afternoon 7-8 is 14:30-16:20
  assert.deepEqual(
    resolveNwpuSectionTime("友谊校区 航空楼 B208", 7, 8, new Date("2026-06-15")),
    { start: "14:30", end: "16:20" },
  );
  // Youyi winter (Oct-Apr) afternoon 7-8 is 14:00-15:50
  assert.deepEqual(
    resolveNwpuSectionTime("友谊校区 航空楼 B208", 7, 8, new Date("2026-11-15")),
    { start: "14:00", end: "15:50" },
  );
});

test("compactWeekNumbers compresses discontinuous weeks faithfully", () => {
  assert.equal(compactWeekNumbers([1, 2, 3, 5, 6, 11]), "1-3,5-6,11 周");
  assert.equal(compactWeekNumbers([4, 4, 2, 3]), "2-4 周");
});

test("computeWeightedAverage deduplicates retakes keeping highest score per course", () => {
  const res = computeWeightedAverage([
    {
      id: "g1",
      courseId: "1",
      name: "空气动力学 A",
      credits: 4,
      gp: 2.0,
      score: "70",
      numericScore: 70,
      detail: "",
      classRank: "",
      semesterLabel: "2024秋",
    },
    {
      id: "g2",
      courseId: "1",
      name: "空气动力学 A",
      credits: 4,
      gp: 4.0,
      score: "95",
      numericScore: 95,
      detail: "",
      classRank: "2/90",
      semesterLabel: "2025秋",
    },
    {
      id: "g3",
      courseId: "2",
      name: "自动控制原理",
      credits: 2,
      gp: 3.7,
      score: "89",
      numericScore: 89,
      detail: "",
      classRank: "",
      semesterLabel: "2025秋",
    },
  ]);
  assert.equal(res.uniqueCourseCount, 2);
  assert.equal(res.totalCredits, 6);
  // (4 * 95 + 2 * 89) / 6 = 93.0
  assert.equal(res.weightedAverage, 93);
});

test("parseNwpuPrintDataCourses parses jwxt activities with Chang'an/Youyi bell times and skips online courses", () => {
  const parsed = parseNwpuPrintDataCourses(
    { nameZh: "2026-2027 秋", startDate: "2026-09-07" },
    {
      studentTableVm: {
        activities: [
          {
            courseName: "飞行器结构力学",
            courseCode: "U01M1101",
            weekday: 1,
            startUnit: 1,
            endUnit: 2,
            weekIndexes: [1, 2, 3, 4],
            campus: "长安校区",
            building: "教西",
            room: "D204",
            teachers: [{ nameZh: "张明远" }],
          },
          {
            courseName: "线上通识网课",
            weekday: 2,
            startUnit: 1,
            endUnit: 2,
            weekIndexes: [1, 2],
            campus: "线上",
          },
        ],
      },
    },
    new Date("2026-10-15"),
  );
  assert.equal(parsed.semesterStart, "2026-09-07");
  assert.equal(parsed.courses.length, 1);
  assert.equal(parsed.courses[0].start, "08:30");
  assert.equal(parsed.courses[0].end, "10:10");
  assert.equal(parsed.courses[0].weeks, "1-4 周");
  assert.equal(parsed.courses[0].room, "长安校区 教西 D204");
});

test("mergeAxxtWeeklyItems merges weekly occurrences into compact semester courses", () => {
  const courses = mergeAxxtWeeklyItems([
    {
      course_name: "计算流体力学",
      course_begin: "2026-09-07 08:30:00",
      course_end: "2026-09-07 10:10:00",
      section: "1-2",
      area: "长安校区 启翔楼 210",
      teacher: "周维新",
      _week: 1,
    },
    {
      course_name: "计算流体力学",
      course_begin: "2026-09-14 08:30:00",
      course_end: "2026-09-14 10:10:00",
      section: "1-2",
      area: "长安校区 启翔楼 210",
      teacher: "周维新",
      _week: 2,
    },
  ]);
  assert.equal(courses.length, 1);
  assert.equal(courses[0].weekday, 1);
  assert.equal(courses[0].weeks, "1-2 周");
  assert.equal(courses[0].start, "08:30");
});

test("parseNwpuGradesBundle, parseNwpuElectricity, parseNwpuBusData, and parseNwpuStudentProfile parse official payloads", () => {
  const grades = parseNwpuGradesBundle(
    [
      {
        semesterId2studentGrades: {
          "20251": [
            {
              published: true,
              course: { id: "C101", nameZh: "航空宇航概论", credits: 3.0 },
              gp: 4.0,
              gaGrade: "96",
              gradeDetail: "<span>平时:95</span> <span>期末:97</span>",
            },
          ],
        },
      },
    ],
    { stdGpaRankDto: { gpa: "3.91" } },
    { courseItemMap: { C101: { stdLessonRank: 2, stdCount: 84 } } },
  );
  assert.equal(grades.officialGpa, 3.91);
  assert.equal(grades.grades[0].classRank, "2/84");
  assert.equal(grades.grades[0].detail, "平时:95 期末:97");

  const elec = parseNwpuElectricity({ 当前剩余电量: "52.40度", 楼栋: "海天苑2号楼", 房间号: "412" });
  assert.equal(elec.kwh, 52.4);
  assert.match(elec.roomLabel, /海天苑2号楼/);

  const bus = parseNwpuBusData([], [
    {
      date: "2026-12-08",
      routeName: "长安→友谊",
      items: [{ fcsj: "12:15", yyrs: 30, kyyrs: 45, sfkyy: true }],
    },
  ]);
  assert.equal(bus.trips[0].remaining, 15);

  const profile = parseNwpuStudentProfile({
    student: {
      nameZh: "林知远",
      code: "2023301842",
      department: { nameZh: "航空学院" },
      major: { nameZh: "飞行器设计与工程" },
      campus: { nameZh: "长安校区" },
    },
  });
  assert.equal(profile?.name, "林知远");
  assert.equal(profile?.campus, "长安校区");
});

test("DeepSeek vision block is removed and NwpuPortalPlugin is wired into Android MainActivity", async () => {
  const [aiProvider, mainActivity, nwpuJava, nwpuAsset] = await Promise.all([
    readSrc("src/services/aiProvider.ts"),
    readSrc("android/app/src/main/java/com/zhixiaoyuan/stage3/MainActivity.java"),
    readSrc("android/app/src/main/java/com/zhixiaoyuan/stage3/NwpuPortalPlugin.java"),
    readSrc("android/app/src/main/assets/nwpu-jwxt.js"),
  ]);

  assert.doesNotMatch(aiProvider, /当前所选 DeepSeek 纯文本模型不支持识别图片/);
  assert.match(aiProvider, /visionModel:\s*"deepseekv4\.1flash"/);
  assert.match(mainActivity, /registerPlugin\(NwpuPortalPlugin\.class\)/);
  assert.match(nwpuJava, /@CapacitorPlugin\(name = "NwpuPortal"\)/);
  assert.match(nwpuJava, /token\.nwpu\.edu\.cn/);
  assert.match(nwpuJava, /axxt\.nwpu\.edu\.cn/);
  assert.match(nwpuJava, /jwxt\.nwpu\.edu\.cn\/student\/sso-login/);
  assert.match(nwpuJava, /x-id-token/);
  assert.match(nwpuJava, /nwpu-jwxt\.js/);
  assert.match(nwpuJava, /handleOnDestroy/);
  assert.match(nwpuJava, /UUID\.randomUUID\(\)/);
  assert.match(nwpuJava, /validateAndSaveToken/);
  assert.match(nwpuJava, /syncNetworkFee/);
  assert.match(nwpuJava, /zizhu\.nwpu\.edu\.cn:8900\/home/);
  assert.match(nwpuAsset, /get-account-login-info/);
  assert.match(nwpuAsset, /student-info\/info\//);
  assert.match(nwpuAsset, /examFetchOk/);
  // syncSchedule must never clear the freshly acquired 30-day idToken on axxt failure
  const syncScheduleBlock =
    nwpuJava.match(/public void syncSchedule\(PluginCall call\)[\s\S]*?public void syncJwxtBundle/)?.[0] ?? "";
  assert.ok(syncScheduleBlock.length > 0, "syncSchedule method must exist");
  assert.doesNotMatch(syncScheduleBlock, /clearToken\(prefs\)/);
});

test("parseNwpuExamsRows handles diverse formats, pending exams, invalid dates, dedup, and dynamic completion", () => {
  const rows = parseNwpuExamsRows(
    [
      { name: "空气动力学 A", type: "期末", date: "2026-12-28", startTime: "14:00", endTime: "16:00", location: "教西 D204", finished: false },
      { name: "飞行器结构力学", type: "期末", originalTime: "2026年12月25日（周五） 08：30:00至10：30:00", location: "启真楼 302" },
      { name: "自动控制原理", type: "补考", originalTime: "2026/12/29 19:00-20:40", location: "老图 108" },
      { name: "毕业设计答辩", type: "答辩", originalTime: "时间待定", location: "" },
      { name: "非法日期考试", type: "考试", originalTime: "2026-02-30 08:00~10:00", location: "待定" },
      { name: "空气动力学 A", type: "期末", date: "2026-12-28", startTime: "14:00", endTime: "16:00", location: "考场待定" },
    ],
    new Date(2026, 11, 25, 10, 30),
  );

  // Deduplicated from 6 down to 5 (air dynamics merged, pending & invalid date kept safely without crashing)
  assert.equal(rows.length, 5);
  // Upcoming scheduled come first
  assert.equal(rows[0].name, "空气动力学 A");
  assert.equal(rows[0].location, "教西 D204");
  assert.equal(rows[0].finished, false);
  assert.equal(rows[1].name, "自动控制原理");
  assert.equal(rows[1].date, "2026-12-29");
  assert.equal(rows[1].startTime, "19:00");
  assert.equal(rows[1].endTime, "20:40");
  // Unscheduled / invalid date stay unscheduled & unfinished
  const pending = rows.find((r) => r.name === "毕业设计答辩");
  assert.ok(pending);
  assert.equal(pending.date, "");
  assert.equal(pending.finished, false);
  const invalidDate = rows.find((r) => r.name === "非法日期考试");
  assert.ok(invalidDate);
  assert.equal(invalidDate.date, "");
  assert.equal(invalidDate.finished, false);
  // Ended at exact minute 10:30
  const ended = rows.find((r) => r.name === "飞行器结构力学");
  assert.ok(ended);
  assert.equal(ended.date, "2026-12-25");
  assert.equal(ended.finished, true);
});

test("assets/nwpu-jwxt.js harvests 5+ exams across formats & alternate tables in VM under poisoned Array.prototype", async () => {
  const code = await readSrc("android/app/src/main/assets/nwpu-jwxt.js");
  const seenHeaders = [];

  class FakeEl {
    constructor(text = "", cls = "", map = {}) {
      this.textContent = text;
      this.className = cls;
      this.classList = { contains: (c) => cls.split(/\s+/).includes(c) };
      this._map = map;
      this.parentElement = null;
    }
    querySelector(sel) {
      return this._map[sel] ?? null;
    }
    querySelectorAll(sel) {
      const val = this._map[sel];
      return Array.isArray(val) ? val : val ? [val] : [];
    }
  }

  function makeExamRow({ name, type, time, loc, finished = false, useSpan = true }) {
    const timeEl = new FakeEl(time, "time");
    const locSpan = new FakeEl(loc);
    const parent = new FakeEl("", "", { "div:not(.time) span": [locSpan] });
    timeEl.parentElement = parent;
    const tagEl = new FakeEl(type, "tag-span");
    const nameTd = new FakeEl(useSpan ? `${name} ${type}` : `${name} ${type}`, "", {
      "span:not(.tag-span):not(.badge):not(.exam-type)": useSpan ? new FakeEl(name) : null,
      ".tag-span, .badge, .exam-type": tagEl,
    });
    const idxTd = new FakeEl("1");
    const locTd = new FakeEl(loc);
    const tr = new FakeEl(`${name} ${type} ${time} ${loc}${finished ? " 已结束" : ""}`, finished ? "finished" : "", {
      ".time": timeEl,
      ".tag-span, .badge, .exam-type": tagEl,
      td: [idxTd, nameTd, locTd],
    });
    return tr;
  }

  const defaultExamRows = [
    makeExamRow({ name: "空气动力学 A", type: "期末", time: "2026-12-28 14:00 ~ 16:00", loc: "教西 D204" }),
    makeExamRow({ name: "飞行器结构力学", type: "期末", time: "2026-12-30 08:30 ~ 10:30", loc: "启真楼 302" }),
  ];
  const semExamRows = [
    makeExamRow({ name: "自动控制原理", type: "期末", time: "2027-01-04 09:00-11:00", loc: "教东 A105", useSpan: false }),
    makeExamRow({ name: "微积分（下）", type: "期中", time: "2027年01月06日 14:00至16:00", loc: "长安 教西 B101" }),
    makeExamRow({ name: "航空实验考核", type: "考查", time: "时间待定", loc: "航空楼 102" }),
  ];

  const fakeFetch = async (url, init) => {
    seenHeaders.push({ url, headers: init?.headers || {} });
    if (url.includes("/grade/sheet/")) {
      return {
        ok: true,
        status: 200,
        url,
        text: async () => `<input id="studentId" value="12345" />`,
        json: async () => ({}),
      };
    }
    if (url.includes("/student/for-std/course-table/semester/")) {
      return { ok: true, status: 200, url, json: async () => ({ studentTableVm: { activities: [] } }), text: async () => "" };
    }
    if (url.includes("/student/for-std/course-table")) {
      const sems = JSON.stringify([{ id: 42, startDate: "2026-09-07", endDate: "2027-01-20" }]).replace(/"/g, '\\"');
      return {
        ok: true,
        status: 200,
        url,
        text: async () => `var semesters = JSON.parse('${sems}');`,
        json: async () => ({}),
      };
    }
    if (url.includes("/exam-arrange/info/12345?semester=42")) {
      return { ok: true, status: 200, url, text: async () => "SEM_EXAMS", json: async () => ({}) };
    }
    if (url.includes("/exam-arrange/info/12345")) {
      return { ok: true, status: 200, url, text: async () => "DEFAULT_EXAMS", json: async () => ({}) };
    }
    return { ok: true, status: 200, url, json: async () => ({}), text: async () => "" };
  };

  class FakeDOMParser {
    parseFromString(html) {
      return {
        querySelectorAll(sel) {
          if (html === "DEFAULT_EXAMS" && sel === "#exams tbody tr") return defaultExamRows;
          if (html === "SEM_EXAMS" && sel === "table tbody tr") return semExamRows;
          return [];
        },
      };
    }
  }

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

  const result = await vm.runInNewContext(`${poison}(${code}\n)({ token: "test-token" });`, {
    fetch: fakeFetch,
    DOMParser: FakeDOMParser,
    AbortController,
    setTimeout,
    clearTimeout,
    URLSearchParams,
    encodeURIComponent,
  });

  assert.equal(result.phase, "done");
  assert.equal(result.examFetchOk, true);
  assert.equal(result.examRows.length, 5);
  assert.ok(seenHeaders.every((h) => h.headers["x-id-token"] === "test-token" && h.headers["x-cas-token"] === "test-token"));
});

test("multi-source parseNwpuStudentProfile merges accountInfo, studentInfoKv, and schedulePrintData when stdInfo lacks name", () => {
  const profile = parseNwpuStudentProfile({
    stdInfo: { student: { campus: { nameZh: "长安校区" } } },
    accountInfo: { user: { nameZh: "张星辰", username: "2025309999" } },
    studentInfoKv: { 院系: "软件学院", 专业: "软件工程", 班级: "DL012501" },
    schedulePrintData: { studentTableVm: { code: "2025309999", department: "软件学院" } },
  });
  assert.equal(profile?.name, "张星辰");
  assert.equal(profile?.studentNo, "2025309999");
  assert.equal(profile?.college, "软件学院");
  assert.equal(profile?.major, "软件工程");
  assert.equal(profile?.className, "DL012501");
  assert.equal(profile?.campus, "长安校区");
});

test("parseNwpuElectricity extracts real NWPU dorm room from meta and pageText", () => {
  const fromPageText = parseNwpuElectricity(
    { 剩余电量: "152.60" },
    {},
    "西北工业大学一卡通电费缴纳 当前绑定房间：星天苑A101 剩余电量 152.60 度",
  );
  assert.equal(fromPageText.kwh, 152.6);
  assert.equal(fromPageText.roomLabel, "星天苑A101");

  const fromMeta = parseNwpuElectricity(
    { 当前剩余电量: "88.5度" },
    { areaName: "星天苑", buildingName: "A座", roomName: "101" },
    "",
  );
  assert.equal(fromMeta.kwh, 88.5);
  assert.match(fromMeta.roomLabel, /星天苑/);
  assert.match(fromMeta.roomLabel, /101/);
});

test("TimetableWeekGrid helpers map NWPU sections accurately, split conflicting lanes, and compact room labels", () => {
  assert.deepEqual(courseToSectionSpan("08:30", "10:10", NWPU_CHANGAN_SECTIONS), {
    startSection: 1,
    endSection: 2,
  });
  assert.deepEqual(courseToSectionSpan("14:30", "16:20", NWPU_YOUYI_SUMMER_SECTIONS), {
    startSection: 7,
    endSection: 8,
  });
  assert.deepEqual(courseToSectionSpan("19:00", "21:25", NWPU_CHANGAN_SECTIONS), {
    startSection: 11,
    endSection: 13,
  });

  // Conflicting courses split cleanly into 2 lanes
  const placed = layoutDayGridBlocks([
    {
      id: "c1",
      title: "分布式系统导论",
      room: "长安校区 教学西楼 D座 204",
      start: "14:00",
      end: "15:40",
      weekday: 4,
    },
    {
      id: "c2",
      title: "人工智能导论",
      room: "长安校区 启真楼 302",
      start: "14:00",
      end: "15:40",
      weekday: 4,
    },
    {
      id: "c3",
      title: "软件工程",
      room: "长安校区 启翔楼 210",
      start: "08:30",
      end: "10:10",
      weekday: 4,
    },
  ]);
  assert.equal(placed.length, 3);
  const morning = placed.find((b) => b.id === "c3");
  const conflictA = placed.find((b) => b.id === "c1");
  const conflictB = placed.find((b) => b.id === "c2");
  assert.equal(morning?.laneCount, 1);
  assert.equal(morning?.hasConflict, false);
  assert.equal(conflictA?.laneCount, 2);
  assert.equal(conflictB?.laneCount, 2);
  assert.notEqual(conflictA?.laneIndex, conflictB?.laneIndex);
  assert.equal(conflictA?.hasConflict, true);

  // Room label compaction & deterministic palette hashing
  assert.equal(compactRoomLabel("长安校区 教学西楼 D座 204"), "教西D204");
  assert.equal(compactRoomLabel("友谊校区 航空楼 B208"), "友谊·航空B208");
  assert.equal(
    pickCoursePaletteIndex("空气动力学 A（双语）"),
    pickCoursePaletteIndex("空气动力学 A"),
  );
});

test("NwpuCampusPage puts network fee inside utilities card below electricity, and MeridianTimelinePage includes view switcher", async () => {
  const [campusPage, timelinePage, weekGrid] = await Promise.all([
    readSrc("src/pages/NwpuCampusPage.tsx"),
    readSrc("src/pages/MeridianTimelinePage.tsx"),
    readSrc("src/components/TimetableWeekGrid.tsx"),
  ]);
  const elecIdx = campusPage.indexOf("宿舍剩余电量");
  const netfeeIdx = campusPage.indexOf('data-testid="nwpu-netfee-row"');
  const nextExamIdx = campusPage.indexOf('data-testid="nwpu-next-exam-card"');
  assert.ok(elecIdx > 0 && netfeeIdx > elecIdx && netfeeIdx < nextExamIdx);

  assert.match(timelinePage, /(?:data-testid|testId)="timetable-view-switcher"/);
  assert.match(timelinePage, /(?:data-testid=|testId:\s*)['"]view-mode-timeline-btn['"]/);
  assert.match(timelinePage, /(?:data-testid=|testId:\s*)['"]view-mode-grid-btn['"]/);
  assert.match(timelinePage, /<TimetableWeekGrid/);
  assert.match(timelinePage, /weekAnimRef/);
  assert.match(timelinePage, /overflow-x-clip/);
  assert.match(timelinePage, /showWeekend=\{gridShowWeekend\}/);

  assert.match(weekGrid, /memo\(function TimetableWeekGrid/);
  assert.doesNotMatch(weekGrid, /backdrop-blur-sm/);
  assert.doesNotMatch(weekGrid, /className="mt-2 space-y-2"/);
});
