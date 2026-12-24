import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  computeDefaultEndTime,
  extractClockRangeFromText,
  healLegacyExamCourses,
  parseCalendarDate,
  resolveEventScheduleFromText,
  resolveSingleDateSchedule,
} from "../src/utils/singleEventSchedule.ts";

const readSrc = (rel) => readFile(new URL(`../${rel}`, import.meta.url), "utf8");

function matchesSingleWeek(weeksStr, semesterStart, date) {
  const m = String(weeksStr || "").trim().match(/^(\d{1,2})\s*周$/);
  if (!m) return false;
  const targetWeek = Number(m[1]);
  const res = resolveSingleDateSchedule(
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
    semesterStart,
  );
  return res.ok && res.week === targetWeek;
}

test("resolveSingleDateSchedule places 2026-12-25 exam strictly on Week 16 Friday only", () => {
  const res = resolveSingleDateSchedule("2026-12-25", "2026-09-07");
  assert.equal(res.ok, true);
  assert.equal(res.week, 16);
  assert.equal(res.weekday, 5);
  assert.equal(res.weeks, "16 周");

  // Active strictly on Week 16, inactive on Week 1, Week 15, Week 17
  assert.equal(matchesSingleWeek(res.weeks, "2026-09-07", new Date(2026, 11, 25)), true);
  assert.equal(matchesSingleWeek(res.weeks, "2026-09-07", new Date(2026, 11, 18)), false);
  assert.equal(matchesSingleWeek(res.weeks, "2026-09-07", new Date(2027, 0, 1)), false);
  assert.equal(matchesSingleWeek(res.weeks, "2026-09-07", new Date(2026, 8, 11)), false);
});

test("parseCalendarDate handles cross-year autumn semester dates and rejects impossible dates", () => {
  const janFull = resolveSingleDateSchedule("2027-01-05", "2026-09-07");
  assert.equal(janFull.ok, true);
  assert.equal(janFull.week, 18);
  assert.equal(janFull.weekday, 2);
  assert.equal(janFull.weeks, "18 周");

  const janShort = parseCalendarDate("1月5日", "2026-09-07");
  assert.ok(janShort);
  assert.equal(janShort.getFullYear(), 2027);
  assert.equal(janShort.getMonth(), 0);
  assert.equal(janShort.getDate(), 5);

  const invalid = resolveSingleDateSchedule("2026-02-30", "2026-09-07");
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, "invalid_date");

  const outOfRange = resolveSingleDateSchedule("2027-06-01", "2026-09-07");
  assert.equal(outOfRange.ok, false);
  assert.equal(outOfRange.reason, "out_of_range");
});

test("computeDefaultEndTime and extractClockRangeFromText handle ranges and single clocks", () => {
  assert.equal(computeDefaultEndTime("18:30", 120), "20:30");
  assert.equal(computeDefaultEndTime("23:00", 120), "23:55");
  assert.deepEqual(extractClockRangeFromText("12月25日 18:30-20:30 软件工程期末考试"), {
    start: "18:30",
    end: "20:30",
  });
  assert.deepEqual(extractClockRangeFromText("14：00 期中测验"), {
    start: "14:00",
    end: "15:40",
  });
});

test("resolveEventScheduleFromText maps exam/event notices to a single week and never 1-20 周", () => {
  const dated = resolveEventScheduleFromText({
    text: "12月25日 18:30-20:30 软件工程期末考试",
    semesterStart: "2026-09-07",
    fallbackWeekOffset: 0,
  });
  assert.equal(dated.weeks, "16 周");
  assert.equal(dated.week, 16);
  assert.equal(dated.weekday, 5);

  const byWeekNum = resolveEventScheduleFromText({
    text: "第14周周四 14:00 宏观经济学 期中考试",
    semesterStart: "2026-09-07",
    fallbackWeekOffset: 0,
    fallbackWeekday: 4,
  });
  assert.equal(byWeekNum.weeks, "14 周");
  assert.equal(byWeekNum.weekday, 4);

  const undatedExam = resolveEventScheduleFromText({
    text: "软件工程考试",
    semesterStart: "2026-09-07",
    fallbackWeekOffset: 15,
    fallbackWeekday: 5,
  });
  assert.equal(undatedExam.weeks, "16 周");
  assert.notEqual(undatedExam.weeks, "1-20 周");

  const recurringCourse = resolveEventScheduleFromText({
    text: "高等数学主干课",
    semesterStart: "2026-09-07",
    fallbackWeekOffset: 0,
    fallbackWeekday: 1,
  });
  assert.equal(recurringCourse.weeks, "1-20 周");
});

test("healLegacyExamCourses collapses multiple legacy 1-20 周 exam duplicates into exact single week", () => {
  const courses = [
    {
      id: "nwpu-se-1",
      title: "软件工程",
      teacher: "王老师",
      room: "教西 D204",
      weekday: 1,
      start: "08:30",
      end: "10:10",
      weeks: "1-16 周",
    },
    {
      id: "aura-course-legacy-1",
      title: "【期末】软件工程",
      teacher: "教务考试安排",
      room: "教西 A101",
      weekday: 5,
      start: "18:30",
      end: "20:30",
      weeks: "1-20 周",
      courseCode: "EXAM",
    },
    {
      id: "aura-course-legacy-2",
      title: "【考试】软件工程",
      teacher: "教务考试安排",
      room: "教西 A101",
      weekday: 5,
      start: "18:30",
      end: "20:30",
      weeks: "1-20 周",
      courseCode: "EXAM",
    },
  ];
  const knownExams = [
    {
      name: "软件工程",
      type: "期末",
      date: "2026-12-25",
      startTime: "18:30",
      endTime: "20:30",
      location: "教西 A101",
    },
  ];
  const res = healLegacyExamCourses(courses, "2026-08-31", knownExams);
  assert.equal(res.changed, true);
  assert.equal(res.courses.length, 2);
  const regular = res.courses.find((c) => c.id === "nwpu-se-1");
  const exam = res.courses.find((c) => c.courseCode === "EXAM");
  assert.ok(regular);
  assert.equal(regular.weeks, "1-16 周");
  assert.ok(exam);
  assert.equal(exam.weeks, "17 周");
  assert.equal(exam.weekday, 5);
});

test("healLegacyExamCourses drops resurrected cloud 1-20 周 copy when deterministic single-week entry exists", () => {
  const courses = [
    {
      id: "nwpu-exam|软件工程|2026-12-25|18:30",
      title: "【期末】软件工程",
      teacher: "教务考试安排",
      room: "教西 A101",
      weekday: 5,
      start: "18:30",
      end: "20:30",
      weeks: "17 周",
      courseCode: "EXAM",
    },
    {
      id: "aura-course-resurrected",
      title: "【期末】软件工程",
      teacher: "教务考试安排",
      room: "教西 A101",
      weekday: 5,
      start: "18:30",
      end: "20:30",
      weeks: "1-20 周",
      courseCode: "EXAM",
    },
  ];
  const res = healLegacyExamCourses(courses, "2026-08-31", []);
  assert.equal(res.changed, true);
  assert.equal(res.courses.length, 1);
  assert.equal(res.courses[0].id, "nwpu-exam|软件工程|2026-12-25|18:30");
  assert.equal(res.courses[0].weeks, "17 周");
});

test("resolveSingleDateSchedule accepts unpadded, slash, and ISO timestamp semesterStart", () => {
  for (const start of ["2026-8-31", "2026/08/31", "2026-08-31T00:00:00"]) {
    const res = resolveSingleDateSchedule("2026-12-25", start);
    assert.equal(res.ok, true, `Expected ok for semesterStart=${start}`);
    assert.equal(res.week, 17);
    assert.equal(res.weekday, 5);
    assert.equal(res.weeks, "17 周");
  }
});

test("NWPU, BUCT, Wisedu, and proposal flows use atomic upsertExamCourse without hardcoded exam 1-20 周", async () => {
  const [nwpuPage, buctPage, campusHub, auraStore] = await Promise.all([
    readSrc("src/pages/NwpuCampusPage.tsx"),
    readSrc("src/pages/BuctCampusPage.tsx"),
    readSrc("src/pages/CampusHubPage.tsx"),
    readSrc("src/state/useAuraStore.tsx"),
  ]);

  assert.match(nwpuPage, /resolveSingleDateSchedule/);
  assert.match(nwpuPage, /actions\.upsertExamCourse/);
  assert.doesNotMatch(nwpuPage, /weeks:\s*['"]1-20 周['"]/);
  assert.match(buctPage, /resolveSingleDateSchedule/);
  assert.match(buctPage, /actions\.upsertExamCourse/);
  assert.match(campusHub, /resolveSingleDateSchedule/);
  assert.match(campusHub, /actions\.upsertExamCourse/);
  assert.match(auraStore, /resolveEventScheduleFromText/);
  assert.match(auraStore, /healLegacyExamCourses/);
});
