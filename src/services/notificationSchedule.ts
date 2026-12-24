/**
 * Pure local-time helpers used by the native notification adapter.
 * No Capacitor imports live here, so the same schedule can be inspected in the
 * web preview and tested without an Android runtime.
 */

export type ScheduledCourse = {
  id: string;
  title: string;
  room: string;
  weekday: number;
  start: string;
  end: string;
  weeks: string;
};

export type ScheduledTaskNode = {
  id: string;
  label: string;
  due: string;
  completed: boolean;
};

export type ScheduledTask = {
  id: string;
  title: string;
  nodes: ScheduledTaskNode[];
  archived: boolean;
};

export type NotificationKind = "course" | "task";
export type CoursePhase = "before" | "ongoing";

export type CourseScheduleItem = {
  kind: "course";
  phase: CoursePhase;
  id: number;
  key: string;
  courseId: string;
  occurrenceDate: string;
  at: Date;
  endsAt: Date;
  title: string;
  body: string;
};

export type TaskScheduleItem = {
  kind: "task";
  id: number;
  key: string;
  taskId: string;
  nodeId: string;
  at: Date;
  dueAt: Date;
  title: string;
  body: string;
  inboxList: string[];
};

export type NotificationScheduleItem = CourseScheduleItem | TaskScheduleItem;

const DAY_MS = 86_400_000;
const COURSE_HORIZON_WEEKS = 20;

export function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseClock(value: string): { hours: number; minutes: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
}

function localDateTime(date: Date, clock: { hours: number; minutes: number }): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    clock.hours,
    clock.minutes,
    0,
    0,
  );
}

function validatedLocalDateTime(
  year: number,
  month: number,
  day: number,
  hours: number,
  minutes: number,
): Date | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  const date = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hours ||
    date.getMinutes() !== minutes
  ) {
    return null;
  }
  return date;
}

/** Parse date-only and naive local ISO values without UTC date shifting. */
export function parseTaskDue(value: string, dateOnlyHour = 9): Date | null {
  const normalized = value.trim();
  if (!normalized || /^待确认|未知|无$/i.test(normalized)) return null;
  const full = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{1,2}):(\d{2}))?/.exec(normalized);
  if (full) {
    const year = Number(full[1]);
    const month = Number(full[2]);
    const day = Number(full[3]);
    const hours = full[4] === undefined ? dateOnlyHour : Number(full[4]);
    const minutes = full[5] === undefined ? 0 : Number(full[5]);
    return validatedLocalDateTime(year, month, day, hours, minutes);
  }
  const chinese =
    /(\d{4})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})(?:\s*[日号])?(?:\s*(\d{1,2})\s*[时点:]\s*(\d{2})\s*分?)?/.exec(
      normalized,
    );
  if (chinese) {
    const hours = chinese[4] === undefined ? dateOnlyHour : Number(chinese[4]);
    const minutes = chinese[5] === undefined ? 0 : Number(chinese[5]);
    return validatedLocalDateTime(
      Number(chinese[1]),
      Number(chinese[2]),
      Number(chinese[3]),
      hours,
      minutes,
    );
  }
  const short = /(\d{1,2})\s*[月./-]\s*(\d{1,2})(?:\s*日)?/.exec(normalized);
  if (!short) return null;
  return validatedLocalDateTime(
    new Date().getFullYear(),
    Number(short[1]),
    Number(short[2]),
    dateOnlyHour,
    0,
  );
}

function calendarDay(value: Date) {
  return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / DAY_MS;
}

export function semesterWeekForDate(semesterStart: string, date: Date): number | null {
  const start = parseLocalDate(semesterStart);
  if (!start) return null;
  return Math.floor((calendarDay(date) - calendarDay(start)) / 7) + 1;
}

export function parseCourseWeeksSet(weeks: string): Set<number> | null {
  const raw = String(weeks || "").trim();
  if (!raw || /全周|每周/.test(raw)) return null;

  const segments = raw
    .split(/[,，;；、]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const result = new Set<number>();
  for (const seg of segments) {
    const isOdd = /单/.test(seg) && !/双/.test(seg);
    const isEven = /双/.test(seg) && !/单/.test(seg);
    const rangeRe = /(\d{1,2})\s*(?:-|~|—|至|到)\s*(\d{1,2})/g;
    let matchedRange = false;
    let m: RegExpExecArray | null;
    while ((m = rangeRe.exec(seg)) !== null) {
      matchedRange = true;
      const a = Math.max(1, Math.min(30, Number(m[1])));
      const b = Math.max(a, Math.min(30, Number(m[2])));
      for (let w = a; w <= b; w += 1) {
        if (isOdd && w % 2 === 0) continue;
        if (isEven && w % 2 === 1) continue;
        result.add(w);
      }
    }
    if (!matchedRange) {
      const singles = seg.match(/\d{1,2}/g) ?? [];
      for (const token of singles) {
        const w = Number(token);
        if (w >= 1 && w <= 30) {
          if (isOdd && w % 2 === 0) continue;
          if (isEven && w % 2 === 1) continue;
          result.add(w);
        }
      }
    }
  }
  return result.size > 0 ? result : null;
}

export function courseWeekRange(weeks: string) {
  const set = parseCourseWeeksSet(weeks);
  if (set && set.size > 0) {
    let min = Infinity;
    let max = -Infinity;
    for (const w of set) {
      if (w < min) min = w;
      if (w > max) max = w;
    }
    return { start: min, end: max };
  }
  return { start: 1, end: 20 };
}

export function courseIsActiveOnDate(
  course: Pick<ScheduledCourse, "weekday" | "weeks">,
  semesterStart: string,
  date: Date,
) {
  const weekday = date.getDay() === 0 ? 7 : date.getDay();
  if (course.weekday !== weekday) return false;
  const week = semesterWeekForDate(semesterStart, date);
  if (week === null) return true;
  const weekSet = parseCourseWeeksSet(course.weeks);
  if (!weekSet) return true;
  return weekSet.has(week);
}

export function formatLocalDate(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function notificationId(key: string): number {
  // FNV-1a produces stable IDs and the mask keeps them valid Android int IDs.
  let hash = 2_166_136_261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  const id = hash & 0x7fffffff;
  return id === 0 ? 1 : id;
}

export function nextIncompleteTaskNode(task: ScheduledTask) {
  return task.nodes
    .filter((node) => !node.completed)
    .map((node) => ({ node, dueAt: parseTaskDue(node.due) }))
    .filter((item): item is { node: ScheduledTaskNode; dueAt: Date } =>
      item.dueAt !== null,
    )
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0] ?? null;
}

function courseDateForWeek(
  semesterStart: string,
  weekIndex: number,
  weekday: number,
) {
  const start = parseLocalDate(semesterStart);
  if (!start || weekday < 1 || weekday > 7) return null;
  const date = new Date(start);
  date.setDate(start.getDate() + weekIndex * 7 + weekday - 1);
  return date;
}

export function buildNotificationSchedule(
  courses: ScheduledCourse[],
  tasks: ScheduledTask[],
  semesterStart: string,
  now = new Date(),
  horizonWeeks = COURSE_HORIZON_WEEKS,
): NotificationScheduleItem[] {
  const items: NotificationScheduleItem[] = [];
  for (const course of courses) {
    const clockStart = parseClock(course.start);
    const clockEnd = parseClock(course.end);
    if (!clockStart || !clockEnd) continue;
    const range = courseWeekRange(course.weeks);
    const firstWeek = Math.max(1, range.start) - 1;
    const lastWeek = Math.min(horizonWeeks, range.end) - 1;
    for (let weekIndex = firstWeek; weekIndex <= lastWeek; weekIndex += 1) {
      const date = courseDateForWeek(semesterStart, weekIndex, course.weekday);
      if (!date || !courseIsActiveOnDate(course, semesterStart, date)) continue;
      const startAt = localDateTime(date, clockStart);
      const endAt = localDateTime(date, clockEnd);
      if (endAt.getTime() <= startAt.getTime()) continue;
      if (endAt.getTime() <= now.getTime()) continue;
      const occurrenceDate = formatLocalDate(date);
      const beforeAt = new Date(startAt.getTime() - 60 * 60 * 1000);
      const base = `course:${course.id}:${occurrenceDate}`;
      if (beforeAt.getTime() > now.getTime()) {
        const key = `${base}:before`;
        items.push({
          kind: "course",
          phase: "before",
          id: notificationId(key),
          key,
          courseId: course.id,
          occurrenceDate,
          at: beforeAt,
          endsAt: endAt,
          title: `即将上课 · ${course.title}`,
          body: `${course.start} · ${course.room || "地点待确认"}`,
        });
      }
      // Only schedule the ongoing card for the class start. Do not synthesize a
      // now+1s notification for an already-running class: a dismissed card must
      // stay dismissed when the app reconciles its schedule.
      if (startAt.getTime() > now.getTime()) {
        const key = `${base}:ongoing`;
        items.push({
          kind: "course",
          phase: "ongoing",
          id: notificationId(key),
          key,
          courseId: course.id,
          occurrenceDate,
          at: startAt.getTime() > now.getTime() ? startAt : new Date(now.getTime() + 1000),
          endsAt: endAt,
          title: `上课中 · ${course.title}`,
          body: `${course.start}–${course.end} · ${course.room || "地点待确认"}`,
        });
      }
    }
  }

  for (const task of tasks) {
    if (task.archived) continue;
    const next = nextIncompleteTaskNode(task);
    if (!next) continue;
    const reminderAt = new Date(next.dueAt.getTime() - DAY_MS);
    if (reminderAt.getTime() <= now.getTime()) continue;
    const key = `task:${task.id}`;
    items.push({
      kind: "task",
      id: notificationId(key),
      key,
      taskId: task.id,
      nodeId: next.node.id,
      at: reminderAt,
      dueAt: next.dueAt,
      title: task.title,
      body: `${next.node.label} · 截止 ${formatLocalDate(next.dueAt)}`,
      inboxList: task.nodes
        .filter((node) => !node.completed)
        .map((node) => `${node.label} · ${node.due}`)
        .slice(0, 5),
    });
  }
  return items.sort((a, b) => a.at.getTime() - b.at.getTime());
}
