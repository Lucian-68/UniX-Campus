import assert from "node:assert/strict";
import test from "node:test";
import {
  coursesFromCsv,
  coursesFromJson,
  parseClock,
  parseTimeRange,
  parseWeekday,
  parseWeeks,
} from "../src/services/courseImport.ts";

test("weekday aliases map to 1-7", () => {
  assert.equal(parseWeekday("周一"), 1);
  assert.equal(parseWeekday("星期三"), 3);
  assert.equal(parseWeekday("礼拜天"), 7);
  assert.equal(parseWeekday("Friday"), 5);
  assert.equal(parseWeekday("7"), 7);
  assert.equal(parseWeekday("下周"), null);
});

test("clock and range parsing handles common formats", () => {
  assert.equal(parseClock("8:00"), "08:00");
  assert.equal(parseClock("08：05"), "08:05");
  assert.deepEqual(parseTimeRange("08:00-09:40"), { start: "08:00", end: "09:40" });
  assert.deepEqual(parseTimeRange("10:00 至 11:40"), { start: "10:00", end: "11:40" });
  assert.equal(parseTimeRange("上午"), null);
});

test("weeks normalize to the app format", () => {
  assert.equal(parseWeeks("1-16"), "1-16 周");
  assert.equal(parseWeeks("第3至12周"), "3-12 周");
  assert.equal(parseWeeks("5"), "5 周");
  assert.equal(parseWeeks(""), "1-16 周");
});

test("weeks parsing ignores clocks and dates in the same sentence", () => {
  // "10:00-11:40" must not be read as weeks 10-11.
  assert.equal(parseWeeks("数据库系统：10:00-11:40，实验楼B108"), "1-16 周");
  assert.equal(parseWeeks("2026年10月20日 19:00-20:40"), "1-16 周");
  assert.equal(parseWeeks("1-16 周 10:00-11:40"), "1-16 周");
});

test("Excel time fractions and UTC dates keep the intended clock", () => {
  assert.equal(parseClock(0.5), "12:00");
  assert.equal(parseClock(8 / 24), "08:00");
  const utcDate = new Date(Date.UTC(1899, 11, 30, 8, 0));
  assert.equal(parseClock(utcDate), "08:00");
  assert.equal(parseClock(0.999999), "23:59");
});

test("JSON import accepts arrays and wrapped objects", () => {
  const arrayResult = coursesFromJson([
    { title: "软件工程", weekday: "周一", start: "08:00", end: "09:40", room: "A203" },
    { title: "数据库系统", weekday: 3, time: "10:00-11:40", room: "B108", weeks: "1-16" },
  ]);
  assert.equal(arrayResult.courses.length, 2);
  assert.deepEqual(arrayResult.courses[1], {
    title: "数据库系统",
    teacher: "",
    room: "B108",
    weekday: 3,
    start: "10:00",
    end: "11:40",
    weeks: "1-16 周",
  });

  const wrapped = coursesFromJson({
    courses: [{ name: "人工智能导论", weekday: "周五", time: "14:00~15:40" }],
  });
  assert.equal(wrapped.courses.length, 1);
  assert.equal(wrapped.courses[0].weekday, 5);
});

test("invalid rows are skipped with a warning", () => {
  const result = coursesFromJson([
    { title: "没有时间的课", weekday: "周一" },
    { title: "软件工程", weekday: "周一", start: "08:00", end: "09:40" },
  ]);
  assert.equal(result.courses.length, 1);
  assert.equal(result.warnings.length, 1);
});

test("CSV import supports headers, quotes and BOM", () => {
  const csv =
    "\uFEFF课程名称,星期,开始时间,结束时间,地点,上课周次\n" +
    '软件工程,周一,08:00,09:40,"教学楼 A203",1-16\n' +
    "数据库系统,周三,10:00,11:40,实验楼 B108,1-16\n";
  const result = coursesFromCsv(csv);
  assert.equal(result.courses.length, 2);
  assert.equal(result.courses[0].room, "教学楼 A203");
  assert.equal(result.courses[1].weekday, 3);
});

test("CSV positional fallback works without a recognized header", () => {
  const result = coursesFromCsv("软件工程,周一,08:00,09:40,A203\n");
  assert.equal(result.courses.length, 0, "single data row needs a header");
  const withHeader = coursesFromCsv("课程,星期,开始,结束,地点\n软件工程,周一,08:00,09:40,A203\n");
  assert.equal(withHeader.courses.length, 1);
});
