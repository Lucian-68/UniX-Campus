import assert from "node:assert/strict";
import test from "node:test";
import { buildNotificationSchedule, parseTaskDue } from "../src/services/notificationSchedule.ts";

test("task due dates reject impossible calendar dates and times", () => {
  assert.equal(parseTaskDue("2026-02-31"), null);
  assert.equal(parseTaskDue("2026-13-01T09:00"), null);
  assert.equal(parseTaskDue("2026-10-18T24:00"), null);
  assert.equal(parseTaskDue("2026年2月31日"), null);
  assert.equal(parseTaskDue("2026年10月18日 9时60分"), null);
  assert.equal(parseTaskDue("13月1日"), null);
});

test("task due dates retain valid local date and time values", () => {
  const isoDate = parseTaskDue("2026-10-18T09:35");
  assert.ok(isoDate);
  assert.equal(isoDate.getFullYear(), 2026);
  assert.equal(isoDate.getMonth(), 9);
  assert.equal(isoDate.getDate(), 18);
  assert.equal(isoDate.getHours(), 9);
  assert.equal(isoDate.getMinutes(), 35);

  const chineseDate = parseTaskDue("2026年10月18日 9时35分");
  assert.ok(chineseDate);
  assert.equal(chineseDate.getDate(), 18);
  assert.equal(chineseDate.getHours(), 9);
  assert.equal(chineseDate.getMinutes(), 35);
});

test("schedule reconciliation does not synthesize a new notification mid-class", () => {
  const schedule = buildNotificationSchedule(
    [{
      id: "course-1",
      title: "Software Engineering",
      room: "A101",
      weekday: 7,
      start: "09:00",
      end: "11:00",
      weeks: "1-20",
    }],
    [],
    "2026-10-12",
    new Date(2026, 9, 18, 10, 30),
  );

  assert.deepEqual(
    schedule.filter((item) => item.occurrenceDate === "2026-10-18"),
    [],
  );
});
