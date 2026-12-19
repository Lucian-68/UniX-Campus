import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  compactWeekNumbers,
  computeWeightedAverage,
  mergeAxxtWeeklyItems,
  NWPU_CHANGAN_SECTIONS,
  NWPU_YOUYI_SUMMER_SECTIONS,
  parseNwpuBusData,
  parseNwpuElectricity,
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
  const [aiProvider, mainActivity, nwpuJava] = await Promise.all([
    readSrc("src/services/aiProvider.ts"),
    readSrc("android/app/src/main/java/com/zhixiaoyuan/stage3/MainActivity.java"),
    readSrc("android/app/src/main/java/com/zhixiaoyuan/stage3/NwpuPortalPlugin.java"),
  ]);

  assert.doesNotMatch(aiProvider, /当前所选 DeepSeek 纯文本模型不支持识别图片/);
  assert.match(aiProvider, /visionModel:\s*"deepseekv4\.1flash"/);
  assert.match(mainActivity, /registerPlugin\(NwpuPortalPlugin\.class\)/);
  assert.match(nwpuJava, /@CapacitorPlugin\(name = "NwpuPortal"\)/);
  assert.match(nwpuJava, /token\.nwpu\.edu\.cn/);
  assert.match(nwpuJava, /axxt\.nwpu\.edu\.cn/);
  assert.match(nwpuJava, /jwxt\.nwpu\.edu\.cn/);
  assert.match(nwpuJava, /UUID\.randomUUID\(\)/);
  assert.match(nwpuJava, /validateAndSaveToken/);
  assert.match(nwpuJava, /syncNetworkFee/);
  assert.match(nwpuJava, /get-account-login-info/);
  assert.match(nwpuJava, /student-info\/info\//);
  assert.match(nwpuJava, /zizhu\.nwpu\.edu\.cn:8900\/home/);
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
  const [campusPage, timelinePage] = await Promise.all([
    readSrc("src/pages/NwpuCampusPage.tsx"),
    readSrc("src/pages/MeridianTimelinePage.tsx"),
  ]);
  const elecIdx = campusPage.indexOf("宿舍剩余电量");
  const netfeeIdx = campusPage.indexOf('data-testid="nwpu-netfee-row"');
  const nextExamIdx = campusPage.indexOf('data-testid="nwpu-next-exam-card"');
  assert.ok(elecIdx > 0 && netfeeIdx > elecIdx && netfeeIdx < nextExamIdx);

  assert.match(timelinePage, /(?:data-testid|testId)="timetable-view-switcher"/);
  assert.match(timelinePage, /(?:data-testid=|testId:\s*)['"]view-mode-timeline-btn['"]/);
  assert.match(timelinePage, /(?:data-testid=|testId:\s*)['"]view-mode-grid-btn['"]/);
  assert.match(timelinePage, /<TimetableWeekGrid/);
});
