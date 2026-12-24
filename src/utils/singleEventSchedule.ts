/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

/**
 * Pure date & schedule resolution helpers for one-off exams and calendar events.
 * Ensures dated/one-off items are placed strictly on their single target week and day
 * instead of defaulting to `1-20 周`.
 */

const ONE_OFF_EVENT_PATTERN =
  /考试|测验|答辩|期末|期中|补考|缓考|截止|作业|提交|通知|讲座|宣讲|报告|面试|考核|事件|活动/i;

function isValidYmd(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

function toUtcDayIndex(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

function parseIsoAnchor(raw?: string): Date | null {
  if (!raw) return null;
  const m = String(raw)
    .trim()
    .match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return isValidYmd(y, mo, d) ? new Date(y, mo - 1, d) : null;
}

export function parseCalendarDate(raw: string, semesterStart?: string): Date | null {
  const text = String(raw || '').trim();
  if (!text) return null;

  const fullMatch = text.match(/(\d{4})\s*(?:[-/.]|年)\s*(\d{1,2})\s*(?:[-/.]|月)\s*(\d{1,2})(?:\s*日)?/);
  if (fullMatch) {
    const y = Number(fullMatch[1]);
    const mo = Number(fullMatch[2]);
    const d = Number(fullMatch[3]);
    return isValidYmd(y, mo, d) ? new Date(y, mo - 1, d) : null;
  }

  const mdMatch = text.match(/(?<!\d)(\d{1,2})\s*(?:月|\/)\s*(\d{1,2})(?:\s*日)?(?!\d)/);
  if (mdMatch) {
    const mo = Number(mdMatch[1]);
    const d = Number(mdMatch[2]);
    const anchor = parseIsoAnchor(semesterStart);
    const baseYear = anchor ? anchor.getFullYear() : new Date().getFullYear();

    // Pick baseYear or baseYear + 1 so Jan/Feb dates of an autumn semester map to next calendar year
    if (anchor) {
      const sameYearOk = isValidYmd(baseYear, mo, d);
      const nextYearOk = isValidYmd(baseYear + 1, mo, d);
      const sameYearDate = sameYearOk ? new Date(baseYear, mo - 1, d) : null;
      const nextYearDate = nextYearOk ? new Date(baseYear + 1, mo - 1, d) : null;

      if (sameYearDate && toUtcDayIndex(sameYearDate) >= toUtcDayIndex(anchor) - 7) {
        return sameYearDate;
      }
      if (nextYearDate) {
        const diffDays = toUtcDayIndex(nextYearDate) - toUtcDayIndex(anchor);
        if (diffDays >= -7 && diffDays <= 240) {
          return nextYearDate;
        }
      }
      return sameYearDate ?? nextYearDate;
    }

    return isValidYmd(baseYear, mo, d) ? new Date(baseYear, mo - 1, d) : null;
  }

  return null;
}

export function computeSemesterWeek(semesterStart: string, date: Date): number | null {
  const start = parseIsoAnchor(semesterStart);
  if (!start || Number.isNaN(date.getTime())) return null;
  return Math.floor((toUtcDayIndex(date) - toUtcDayIndex(start)) / 7) + 1;
}

export function computeDefaultEndTime(startTime: string, durationMins = 120): string {
  const m = String(startTime || '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return '10:30';
  const startMins = Number(m[1]) * 60 + Number(m[2]);
  const endMins = Math.min(23 * 60 + 55, startMins + Math.max(15, durationMins));
  const h = Math.floor(endMins / 60);
  const min = endMins % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export type SingleDateScheduleResult =
  | {
      readonly ok: true;
      readonly date: Date;
      readonly week: number;
      readonly weekday: number;
      readonly weeks: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'invalid_date' | 'out_of_range';
      readonly week: number | null;
    };

export function resolveSingleDateSchedule(
  dateStr: string,
  semesterStart: string,
  maxWeeks = 20,
): SingleDateScheduleResult {
  const parsed = parseCalendarDate(dateStr, semesterStart);
  if (!parsed) {
    return { ok: false, reason: 'invalid_date', week: null };
  }
  const week = computeSemesterWeek(semesterStart, parsed);
  if (week === null || !Number.isInteger(week) || week < 1 || week > maxWeeks) {
    return { ok: false, reason: 'out_of_range', week };
  }
  const weekday = parsed.getDay() === 0 ? 7 : parsed.getDay();
  return {
    ok: true,
    date: parsed,
    week,
    weekday,
    weeks: `${week} 周`,
  };
}

export function extractClockRangeFromText(text: string): { start?: string; end?: string } {
  const normalized = String(text || '').replace(/：/g, ':');
  const rangeMatch = normalized.match(
    /(?<!\d)([01]?\d|2[0-3]):([0-5]\d)\s*(?:-|~|—|–|至|到)\s*([01]?\d|2[0-3]):([0-5]\d)(?!\d)/,
  );
  if (rangeMatch) {
    const start = `${rangeMatch[1].padStart(2, '0')}:${rangeMatch[2]}`;
    const end = `${rangeMatch[3].padStart(2, '0')}:${rangeMatch[4]}`;
    return { start, end };
  }

  const singleMatch = normalized.match(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/);
  if (singleMatch) {
    const start = `${singleMatch[1].padStart(2, '0')}:${singleMatch[2]}`;
    return { start, end: computeDefaultEndTime(start, 100) };
  }

  return {};
}

function isDefaultFullSemesterWeeks(weeks?: string): boolean {
  const trimmed = String(weeks || '').trim().replace(/\s+/g, '');
  return !trimmed || trimmed === '1-20周';
}

export interface ResolveEventScheduleParams {
  readonly date?: string;
  readonly text?: string;
  readonly weeks?: string;
  readonly semesterStart: string;
  readonly fallbackWeekOffset?: number;
  readonly fallbackWeekday?: number;
  readonly maxWeeks?: number;
}

export function resolveEventScheduleFromText(params: ResolveEventScheduleParams): {
  readonly weeks: string;
  readonly weekday: number;
  readonly week: number | null;
} {
  const maxWeeks = params.maxWeeks ?? 20;
  const fallbackWeek = Math.max(1, Math.min(maxWeeks, (params.fallbackWeekOffset ?? 0) + 1));
  const fallbackWeekday =
    params.fallbackWeekday && params.fallbackWeekday >= 1 && params.fallbackWeekday <= 7
      ? params.fallbackWeekday
      : 5;

  // 1. Explicit non-default weeks
  if (params.weeks && !isDefaultFullSemesterWeeks(params.weeks)) {
    const singleM = params.weeks.trim().match(/^(\d{1,2})\s*周?$/);
    return {
      weeks: params.weeks.trim(),
      weekday: fallbackWeekday,
      week: singleM ? Number(singleM[1]) : null,
    };
  }

  // 2. Explicit date field
  if (params.date) {
    const byDate = resolveSingleDateSchedule(params.date, params.semesterStart, maxWeeks);
    if (byDate.ok) {
      return {
        weeks: byDate.weeks,
        weekday: byDate.weekday,
        week: byDate.week,
      };
    }
  }

  const text = String(params.text || '');

  // 3. Explicit week number mention ("第14周")
  const weekMention = text.match(/第\s*(\d{1,2})\s*周/);
  if (weekMention) {
    const w = Number(weekMention[1]);
    if (Number.isInteger(w) && w >= 1 && w <= maxWeeks) {
      return {
        weeks: `${w} 周`,
        weekday: fallbackWeekday,
        week: w,
      };
    }
  }

  // 4. Calendar date inside text (YYYY-MM-DD / YYYY/M/D / M月D日 / M/D)
  const dateCandidates = text.match(
    /(?:\d{4}\s*(?:[-/.]|年)\s*\d{1,2}\s*(?:[-/.]|月)\s*\d{1,2}(?:\s*日)?)|(?<!\d)\d{1,2}\s*(?:月|\/)\s*\d{1,2}(?:\s*日)?(?!\d)/g,
  );
  if (dateCandidates) {
    for (const candidate of dateCandidates) {
      const byTextDate = resolveSingleDateSchedule(candidate, params.semesterStart, maxWeeks);
      if (byTextDate.ok) {
        return {
          weeks: byTextDate.weeks,
          weekday: byTextDate.weekday,
          week: byTextDate.week,
        };
      }
    }
  }

  // 5. One-off event heuristic: never expand to 1-20 周
  if (ONE_OFF_EVENT_PATTERN.test(text)) {
    return {
      weeks: `${fallbackWeek} 周`,
      weekday: fallbackWeekday,
      week: fallbackWeek,
    };
  }

  // 6. Undated recurring course fallback
  return {
    weeks: '1-20 周',
    weekday: fallbackWeekday,
    week: null,
  };
}

export interface KnownExamLike {
  readonly name: string;
  readonly date: string;
  readonly startTime?: string;
  readonly endTime?: string;
  readonly type?: string;
  readonly location?: string;
}

export function normalizeExamName(title: string): string {
  return String(title || '')
    .trim()
    .replace(/^(?:【[^】]*】|\[[^\]]*\])\s*/g, '')
    .replace(/\s*(?:期末考试|期中考试|补考|缓考|考查|期末|期中|考试)\s*$/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function isExamCourseRecord(course: {
  title?: string;
  courseCode?: string;
  teacher?: string;
}): boolean {
  if (String(course.courseCode || '').toUpperCase() === 'EXAM') return true;
  const teacher = String(course.teacher || '');
  if (teacher === '教务考试安排' || teacher.includes('教务考务')) return true;
  return /^【[^】]*(?:考|测|答辩|期末|期中|补考|缓考)[^】]*】/.test(String(course.title || '').trim());
}

export function isBroadFullSemesterWeeks(weeks?: string): boolean {
  const trimmed = String(weeks || '').trim();
  if (!trimmed || /全周|每周/.test(trimmed)) return true;
  return /^\s*1\s*(?:-|~|—|–|至|到)\s*(?:1[6-9]|2\d)\s*周?\s*$/.test(trimmed);
}

export function matchesLegacyExamCourse(
  course: { title?: string; courseCode?: string; teacher?: string },
  examName: string,
): boolean {
  if (!isExamCourseRecord(course)) return false;
  const target = normalizeExamName(examName);
  if (!target) return false;
  return normalizeExamName(course.title || '') === target;
}

function isDeterministicExamId(id: string): boolean {
  return id.startsWith('nwpu-exam|') || id.startsWith('buct-exam|') || id.startsWith('wisedu-exam|');
}

export function healLegacyExamCourses<
  T extends {
    id: string;
    title: string;
    teacher: string;
    room: string;
    weekday: number;
    start: string;
    end: string;
    weeks: string;
    courseCode?: string;
  },
>(
  courses: readonly T[],
  semesterStart: string,
  knownExams: readonly KnownExamLike[] = [],
): { courses: T[]; changed: boolean } {
  let changed = false;

  // Pass 1: find exam names that already have a valid single-week record
  const hasSingleWeekByName = new Set<string>();
  for (const c of courses) {
    if (!isExamCourseRecord(c)) continue;
    if (!isBroadFullSemesterWeeks(c.weeks)) {
      const norm = normalizeExamName(c.title);
      if (norm) hasSingleWeekByName.add(norm);
    }
  }

  // Pass 2: drop/rewrite broad 1-20 周 legacy exam records
  const healed: T[] = [];
  for (const c of courses) {
    if (!isExamCourseRecord(c) || !isBroadFullSemesterWeeks(c.weeks)) {
      healed.push(c);
      continue;
    }

    const norm = normalizeExamName(c.title);
    if (norm && hasSingleWeekByName.has(norm)) {
      changed = true;
      continue;
    }

    const matchedExam = norm
      ? knownExams.find(
          (exam) =>
            normalizeExamName(exam.name) === norm &&
            Boolean(exam.date) &&
            resolveSingleDateSchedule(exam.date, semesterStart).ok,
        )
      : undefined;

    if (matchedExam) {
      const resolved = resolveSingleDateSchedule(matchedExam.date, semesterStart);
      if (resolved.ok) {
        const nextStart = matchedExam.startTime || c.start;
        const nextEnd =
          matchedExam.endTime ||
          (matchedExam.startTime ? computeDefaultEndTime(matchedExam.startTime, 120) : c.end);
        healed.push({
          ...c,
          weekday: resolved.weekday,
          weeks: resolved.weeks,
          start: nextStart,
          end: nextEnd,
        });
        if (norm) hasSingleWeekByName.add(norm);
        changed = true;
        continue;
      }
    }

    const textSchedule = resolveEventScheduleFromText({
      text: `${c.title} ${c.teacher} ${c.room}`,
      weeks: c.weeks,
      semesterStart,
      fallbackWeekday: c.weekday,
    });
    if (!isBroadFullSemesterWeeks(textSchedule.weeks) && textSchedule.week !== null) {
      healed.push({
        ...c,
        weekday: textSchedule.weekday,
        weeks: textSchedule.weeks,
      });
      if (norm) hasSingleWeekByName.add(norm);
      changed = true;
      continue;
    }

    healed.push(c);
  }

  // Pass 3: deduplicate identical single-week exam entries, preferring deterministic IDs
  const examSlotIndex = new Map<string, number>();
  const deduped: T[] = [];
  for (const c of healed) {
    if (!isExamCourseRecord(c) || isBroadFullSemesterWeeks(c.weeks)) {
      deduped.push(c);
      continue;
    }
    const norm = normalizeExamName(c.title);
    const key = `${norm}|${c.weeks.trim()}|${c.weekday}|${c.start}`;
    const existingIdx = examSlotIndex.get(key);
    if (existingIdx === undefined) {
      examSlotIndex.set(key, deduped.length);
      deduped.push(c);
      continue;
    }
    changed = true;
    const prev = deduped[existingIdx];
    if (!isDeterministicExamId(prev.id) && isDeterministicExamId(c.id)) {
      deduped[existingIdx] = c;
    }
  }

  return { courses: deduped, changed };
}
