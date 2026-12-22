/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

/**
 * Clean-Room Generic Wisedu (金智教育 EHall) Academic Data Parsers & Privacy-Safe Diagnostics.
 *
 * Designed to support Xidian University (西安电子科技大学), Xi'an Jiaotong University (西安交通大学),
 * and any future Wisedu EHall campus using pure TypeScript with zero DOM or Capacitor dependencies.
 */

import type { SchoolSectionSlot, WiseduFieldHints } from '../config/schoolRegistry';

export interface WiseduNormalizedCourse {
  readonly title: string;
  readonly teacher: string;
  readonly room: string;
  readonly weekday: number;
  readonly start: string;
  readonly end: string;
  readonly weeks: string;
  readonly startSection: number;
  readonly endSection: number;
  readonly courseCode?: string;
}

export interface WiseduGradeItem {
  readonly id: string;
  readonly courseCode: string;
  readonly name: string;
  readonly term: string;
  readonly credits: number;
  readonly scoreText: string;
  readonly gpa: number | null;
  readonly category: string;
}

export interface WiseduExamItem {
  readonly id: string;
  readonly courseName: string;
  readonly date: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly examTime: string;
  readonly room: string;
  readonly seatNo: string;
  readonly term: string;
  readonly finished: boolean;
  readonly originalTime?: string;
}

export interface ScopedCourseInput {
  readonly title: string;
  readonly teacher: string;
  readonly room: string;
  readonly weekday: number;
  readonly start: string;
  readonly end: string;
  readonly weeks: string;
  readonly courseCode?: string;
}

export interface ScopedStoredCourse extends ScopedCourseInput {
  readonly id: string;
  readonly tone: 'ink' | 'soft';
}

export interface WiseduCaptureSample {
  readonly url: string;
  readonly status?: number;
  readonly payload: unknown;
}

export interface WiseduSanitizedEndpointDiagnostic {
  readonly path: string;
  readonly status: number;
  readonly rootKeys: readonly string[];
  readonly rowCount: number;
  readonly sampleRowSchema: Record<string, string>;
}

export interface WiseduSanitizedDiagnosticReport {
  readonly schemaVersion: 1;
  readonly schoolId: string;
  readonly generatedAt: string;
  readonly privacyNote: 'All personal identifiers, names, tokens, cookies, and course titles stripped.';
  readonly endpoints: readonly WiseduSanitizedEndpointDiagnostic[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickFirstValue(row: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (key in row && row[key] !== null && row[key] !== undefined && String(row[key]).trim() !== '') {
      return row[key];
    }
  }
  // Case-insensitive fallback
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.toLowerCase(), v);
  }
  for (const key of keys) {
    const val = lowerMap.get(key.toLowerCase());
    if (val !== null && val !== undefined && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
}

function pickFirstText(row: Record<string, unknown>, keys: readonly string[], fallback = ''): string {
  const val = pickFirstValue(row, keys);
  if (val === undefined || val === null) return fallback;
  return String(val).replace(/\s+/g, ' ').trim() || fallback;
}

function parseWeekday(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 7) {
    return value;
  }
  const text = String(value ?? '').trim();
  const num = Number.parseInt(text, 10);
  if (Number.isInteger(num) && num >= 1 && num <= 7) return num;
  const cnMap: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    日: 7,
    天: 7,
  };
  for (const [ch, day] of Object.entries(cnMap)) {
    if (text.includes(ch)) return day;
  }
  return null;
}

function parseSectionRange(
  row: Record<string, unknown>,
  startKeys: readonly string[],
  endKeys: readonly string[],
): { startSection: number; endSection: number } | null {
  const rawStart = pickFirstValue(row, startKeys);
  const rawEnd = pickFirstValue(row, endKeys);
  const s = Number.parseInt(String(rawStart ?? ''), 10);
  const e = Number.parseInt(String(rawEnd ?? ''), 10);
  if (Number.isInteger(s) && s >= 1 && s <= 16) {
    const clampedEnd = Number.isInteger(e) && e >= s && e <= 16 ? e : s;
    return { startSection: s, endSection: clampedEnd };
  }

  // Handle combined forms like "1-2", "第3-4节", "0304"
  const combined = pickFirstText(row, ['JCS', 'JC', 'SKJC', 'jc', 'jcs']);
  const dashMatch = combined.match(/(\d{1,2})\s*[-~至]\s*(\d{1,2})/);
  if (dashMatch) {
    const a = Number.parseInt(dashMatch[1], 10);
    const b = Number.parseInt(dashMatch[2], 10);
    if (a >= 1 && b >= a && b <= 16) {
      return { startSection: a, endSection: b };
    }
  }
  if (/^\d{4}$/.test(combined)) {
    const a = Number.parseInt(combined.slice(0, 2), 10);
    const b = Number.parseInt(combined.slice(2, 4), 10);
    if (a >= 1 && b >= a && b <= 16) {
      return { startSection: a, endSection: b };
    }
  }
  return null;
}

/**
 * Converts a Wisedu binary week bitmap (e.g. "1111111100000000" or "10101010")
 * into compact human-readable Chinese week notation ("1-8周", "1-7周(单)").
 */
export function parseWiseduWeekBitmap(bitmap: string): string {
  const clean = String(bitmap || '').trim();
  if (!/^[01]{4,30}$/.test(clean)) return '';

  const weeks: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    if (clean[i] === '1') weeks.push(i + 1);
  }
  if (weeks.length === 0) return '';
  if (weeks.length === 1) return `${weeks[0]}周`;

  // Detect uniform odd/even stride across all weeks
  const allOdd = weeks.every((w) => w % 2 === 1);
  const allEven = weeks.every((w) => w % 2 === 0);
  const isUniformStep2 =
    weeks.length >= 3 &&
    (allOdd || allEven) &&
    weeks.every((w, idx) => idx === 0 || w - weeks[idx - 1] === 2);

  if (isUniformStep2) {
    return `${weeks[0]}-${weeks[weeks.length - 1]}周(${allOdd ? '单' : '双'})`;
  }

  // Group contiguous runs
  const runs: string[] = [];
  let start = weeks[0];
  let prev = weeks[0];
  for (let i = 1; i < weeks.length; i += 1) {
    const cur = weeks[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      runs.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  runs.push(start === prev ? `${start}` : `${start}-${prev}`);
  return `${runs.join(',')}周`;
}

export function normalizeWiseduWeekLabel(rawText: string, rawBitmap = ''): string {
  const fromBitmap = parseWiseduWeekBitmap(rawBitmap);
  if (fromBitmap) return fromBitmap;

  const text = String(rawText || '')
    .replace(/第/g, '')
    .replace(/\s+/g, '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .trim();
  if (!text) return '1-16周';
  if (/^[01]{4,30}$/.test(text)) {
    return parseWiseduWeekBitmap(text) || '1-16周';
  }
  return text.includes('周') ? text : `${text}周`;
}

/**
 * Locates the primary array of rows inside any standard Wisedu EHall JSON envelope.
 */
export function extractWiseduRows(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter(isRecord);
  }
  if (!isRecord(payload)) return [];

  // Standard Wisedu envelope: { code: "0", datas: { <actionName>: { rows: [...] } } }
  if (isRecord(payload.datas)) {
    const datas = payload.datas;
    if (Array.isArray(datas.rows)) {
      return datas.rows.filter(isRecord);
    }
    for (const value of Object.values(datas)) {
      if (isRecord(value) && Array.isArray(value.rows)) {
        return value.rows.filter(isRecord);
      }
      if (Array.isArray(value) && value.some(isRecord)) {
        return value.filter(isRecord);
      }
    }
  }

  // Alternative envelopes: { rows: [...] }, { data: { rows/list: [...] } }, { items: [...] }
  if (Array.isArray(payload.rows)) return payload.rows.filter(isRecord);
  if (Array.isArray(payload.list)) return payload.list.filter(isRecord);
  if (Array.isArray(payload.items)) return payload.items.filter(isRecord);
  if (isRecord(payload.data)) {
    if (Array.isArray(payload.data.rows)) return payload.data.rows.filter(isRecord);
    if (Array.isArray(payload.data.list)) return payload.data.list.filter(isRecord);
    if (Array.isArray(payload.data.courses)) return payload.data.courses.filter(isRecord);
  }

  return [];
}

function resolveClockRange(
  startSection: number,
  endSection: number,
  bellSlots: readonly SchoolSectionSlot[],
): { start: string; end: string } {
  const startSlot = bellSlots.find((s) => s.section === startSection) ?? bellSlots[0];
  const endSlot =
    bellSlots.find((s) => s.section === endSection) ??
    bellSlots[Math.min(bellSlots.length - 1, Math.max(0, endSection - 1))];
  return {
    start: startSlot?.start ?? '08:30',
    end: endSlot?.end ?? '10:05',
  };
}

export function parseWiseduSchedulePayload(
  payload: unknown,
  bellSlots: readonly SchoolSectionSlot[],
  hints?: WiseduFieldHints,
): WiseduNormalizedCourse[] {
  const rows = extractWiseduRows(payload);
  if (rows.length === 0) return [];

  const titleKeys = [...(hints?.courseNameKeys ?? []), 'KCM', 'KCMC', 'kcmc', 'courseName', 'title'];
  const teacherKeys = [...(hints?.teacherKeys ?? []), 'SKJS', 'JSMC_JS', 'JSXM', 'jsxm', 'teacher'];
  const roomKeys = [...(hints?.roomKeys ?? []), 'JASMC', 'SKDD', 'JXDD', 'JXCDMC', 'room', 'location'];
  const weekdayKeys = [...(hints?.weekdayKeys ?? []), 'SKXQ', 'XQ', 'skxq', 'weekday'];
  const startKeys = [...(hints?.startSectionKeys ?? []), 'KSJC', 'KSJCDM', 'ksjc', 'startSection'];
  const endKeys = [...(hints?.endSectionKeys ?? []), 'JSJC', 'JSJCDM', 'jsjc', 'endSection'];
  const bitmapKeys = [...(hints?.weekBitmapKeys ?? []), 'SKZC', 'ZCBH', 'skzc'];
  const weekLabelKeys = [...(hints?.weekLabelKeys ?? []), 'ZCMC', 'QSZCMC', 'weeks', 'zc'];

  const dedup = new Set<string>();
  const courses: WiseduNormalizedCourse[] = [];

  for (const row of rows) {
    const title = pickFirstText(row, titleKeys);
    const weekday = parseWeekday(pickFirstValue(row, weekdayKeys));
    const sections = parseSectionRange(row, startKeys, endKeys);
    if (!title || !weekday || !sections) continue;

    const teacher = pickFirstText(row, teacherKeys, '待定教师');
    const room = pickFirstText(row, roomKeys, '待定教室');
    const rawBitmap = pickFirstText(row, bitmapKeys);
    const rawWeekLabel = pickFirstText(row, weekLabelKeys);
    const weeks = normalizeWiseduWeekLabel(rawWeekLabel, rawBitmap);
    const courseCode = pickFirstText(row, ['KCH', 'JXBID', 'KXH', 'courseCode']) || undefined;
    const { start, end } = resolveClockRange(sections.startSection, sections.endSection, bellSlots);

    const fingerprint = `${title}|${weekday}|${start}|${end}|${room}|${weeks}`;
    if (dedup.has(fingerprint)) continue;
    dedup.add(fingerprint);

    courses.push({
      title,
      teacher,
      room,
      weekday,
      start,
      end,
      weeks,
      startSection: sections.startSection,
      endSection: sections.endSection,
      courseCode,
    });
  }

  return courses.sort(
    (a, b) => a.weekday - b.weekday || a.startSection - b.startSection || a.title.localeCompare(b.title, 'zh-CN'),
  );
}

export function parseWiseduGradesPayload(payload: unknown): {
  readonly items: readonly WiseduGradeItem[];
  readonly totalCredits: number;
  readonly weightedGpa: number | null;
} {
  const rows = extractWiseduRows(payload);
  const items: WiseduGradeItem[] = [];
  let creditSum = 0;
  let weightedSum = 0;
  let gpaCredits = 0;

  rows.forEach((row, idx) => {
    const name = pickFirstText(row, ['KCM', 'KCMC', 'kcmc', 'courseName']);
    if (!name) return;
    const courseCode = pickFirstText(row, ['KCH', 'kch', 'courseCode'], `WSD-${idx + 1}`);
    const term = pickFirstText(row, ['XNXQDM_DISPLAY', 'XNXQDM', 'xnxqdm', 'term'], '当前学期');
    const creditsRaw = Number.parseFloat(pickFirstText(row, ['XF', 'xf', 'credits'], '0'));
    const credits = Number.isFinite(creditsRaw) && creditsRaw >= 0 ? creditsRaw : 0;
    const scoreText = pickFirstText(row, ['XSZCJMC', 'ZCJ', 'CJ', 'score'], '--');
    const gpaRaw = Number.parseFloat(pickFirstText(row, ['XFJD', 'JD', 'jd', 'gpa'], ''));
    const gpa = Number.isFinite(gpaRaw) && gpaRaw >= 0 && gpaRaw <= 5 ? Number(gpaRaw.toFixed(2)) : null;
    const category = pickFirstText(row, ['KCXZDM_DISPLAY', 'KCLBDM_DISPLAY', 'category'], '必修/选修');

    creditSum += credits;
    if (gpa !== null && credits > 0) {
      weightedSum += gpa * credits;
      gpaCredits += credits;
    }

    items.push({
      id: `${term}:${courseCode}:${idx}`,
      courseCode,
      name,
      term,
      credits,
      scoreText,
      gpa,
      category,
    });
  });

  return {
    items,
    totalCredits: Number(creditSum.toFixed(1)),
    weightedGpa: gpaCredits > 0 ? Number((weightedSum / gpaCredits).toFixed(3)) : null,
  };
}

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Strict exam date/time extractor adapted from PR #1's battle-tested normalizer:
 * handles full-width colons, Chinese date separators, optional seconds without
 * misreading mm:ss as hh:mm, rejects impossible calendar dates (e.g. 2026-02-30),
 * and preserves raw text verbatim whenever parsing is incomplete.
 */
export function readWiseduExamTime(row: Record<string, unknown>): {
  date: string;
  startTime: string;
  endTime: string;
  originalTime: string;
} {
  const clean = (...keys: string[]) =>
    pickFirstText(row, keys)
      .normalize('NFKC')
      .replace(/<[^>]+>|&nbsp;/gi, ' ')
      .replace(/\s*:\s*/g, ':')
      .trim();

  const raw = clean('KSSJ', 'kssj', 'examTime', '考试时间', 'KSSJMS');
  const day = clean('KSRQ', 'ksrq', 'examDate', '考试日期');
  const from = clean('KSKSSJ', 'kskssj', 'startTime', '开始时间');
  const until = clean('KSJSSJ', 'ksjssj', 'JSSJ', 'endTime', '结束时间');

  const dateMatch = [day, raw, from, until]
    .join(' ')
    .match(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?!\d)/);
  let date = '';
  if (dateMatch) {
    const normalized = dateMatch.slice(1).map((n) => n.padStart(2, '0')).join('-');
    if (formatIsoDate(new Date(+dateMatch[1], +dateMatch[2] - 1, +dateMatch[3])) === normalized) {
      date = normalized;
    }
  }

  const clocks = (text: string) =>
    Array.from(
      text.matchAll(/(?:^|[^\d:])((?:[01]?\d|2[0-3]):[0-5]\d)(?::[0-5]\d)?(?![\d:])/g),
      (hit) => hit[1].padStart(5, '0'),
    );

  const range = clocks(raw);
  const startTime = clocks(from)[0] || range[0] || '';
  const endTime = clocks(until)[0] || range[1] || '';
  const validEnd = startTime && endTime > startTime ? endTime : '';
  const originalTime = !date || !validEnd ? [day, raw, from, until].filter(Boolean).join(' ').slice(0, 100) : '';
  return { date, startTime, endTime: validEnd, originalTime };
}

export function orderWiseduExams(
  exams: readonly WiseduExamItem[],
  now: Date = new Date(),
): WiseduExamItem[] {
  const today = formatIsoDate(now);
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const sortKey = (e: WiseduExamItem) => `${e.date || '9999-12-31'} ${e.startTime || '99:99'}`;
  return exams
    .map((e) => ({
      ...e,
      finished: Boolean(e.date && (e.date < today || (e.date === today && e.endTime && e.endTime <= clock))),
    }))
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

export function parseWiseduExamsPayload(
  payload: unknown,
  now: Date = new Date(),
): readonly WiseduExamItem[] {
  const rows = extractWiseduRows(payload);
  const items: WiseduExamItem[] = [];

  rows.forEach((row, idx) => {
    const courseName = pickFirstText(row, ['KCM', 'KCMC', 'kcmc', 'courseName']);
    if (!courseName) return;
    const { date, startTime, endTime, originalTime } = readWiseduExamTime(row);
    const examTime =
      date && startTime && endTime
        ? `${date} ${startTime}–${endTime}`
        : originalTime || pickFirstText(row, ['KSSJ', 'KSRQ', 'examTime'], '时间待公布');
    const room = pickFirstText(row, ['JASMC', 'KSDD', 'KC', 'room'], '考场待公布');
    const seatNo = pickFirstText(row, ['ZWH', 'KSZWH', 'seatNo'], '');
    const term = pickFirstText(row, ['XNXQDM', 'term'], '');

    items.push({
      id: `wisedu-exam-${idx}-${date || idx}-${courseName}`,
      courseName,
      date,
      startTime,
      endTime,
      examTime,
      room,
      seatNo,
      term,
      finished: false,
      ...(originalTime ? { originalTime } : {}),
    });
  });

  return orderWiseduExams(items, now);
}

/**
 * Source-scoped course merger: refreshes ONLY courses owned by `scopePrefix`
 * (plus starter demo seeds), preserving all user-added manual courses and one-off exams.
 */
export function mergeScopedCourses<T extends ScopedStoredCourse>(
  previous: readonly T[],
  incoming: readonly ScopedCourseInput[],
  scopePrefix: string,
  replaceAll = false,
): T[] {
  if (!incoming.length) return [...previous];
  const kept = replaceAll
    ? []
    : previous.filter(
        (c) => !c.id.startsWith(scopePrefix) && !/^aura-course-(math|econ|cs|stat)$/.test(c.id),
      );
  const fingerprint = (c: ScopedCourseInput) =>
    [c.title, c.weekday, c.start, c.end, c.weeks, c.room].join('|');
  const seen = new Set(kept.map(fingerprint));
  const next: T[] = [...kept];
  for (const c of incoming) {
    const fp = fingerprint(c);
    if (seen.has(fp)) continue;
    seen.add(fp);
    next.push({
      ...c,
      id: `${scopePrefix}${fp}`,
      tone: next.length % 2 ? 'soft' : 'ink',
    } as T);
  }
  return next;
}

// ---------------------------------------------------------------------------
// Privacy-Sanitized Structural Diagnostic Builder
// ---------------------------------------------------------------------------

function sanitizeEndpointPath(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    // Strip all query params & fragments so no tickets/tokens ever leak
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return String(rawUrl || 'unknown').split('?')[0].slice(0, 120);
  }
}

function summarizeValueShape(key: string, value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return 'bool';
  if (typeof value === 'number') return 'num';
  if (Array.isArray(value)) return `array(len=${value.length})`;
  if (typeof value === 'object') return `object(keys=${Object.keys(value as Record<string, unknown>).length})`;

  const text = String(value).trim();
  const upperKey = key.toUpperCase();
  if (/^[01]{6,30}$/.test(text)) return `bitmap(len=${text.length})`;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return 'iso_date';
  if (/^\d{1,2}:\d{2}/.test(text)) return 'clock_time';
  if (['SKXQ', 'XQ', 'KSJC', 'JSJC', 'KSJCDM', 'JSJCDM'].includes(upperKey) && /^\d{1,2}$/.test(text)) {
    return 'small_int';
  }
  return `str(len=${text.length})`;
}

/**
 * Strips all personal data, student IDs, names, cookies, tokens, and course titles,
 * outputting only structural JSON key-shapes so testers from Xidian / XJTU can safely
 * share adapter diagnostics without leaking any private information.
 */
export function buildSanitizedDiagnosticReport(
  schoolId: string,
  captures: readonly WiseduCaptureSample[],
): WiseduSanitizedDiagnosticReport {
  const endpoints: WiseduSanitizedEndpointDiagnostic[] = captures.map((sample) => {
    const rootKeys = isRecord(sample.payload) ? Object.keys(sample.payload).slice(0, 20) : [];
    const rows = extractWiseduRows(sample.payload);
    const firstRow = rows[0];
    const sampleRowSchema: Record<string, string> = {};
    if (firstRow) {
      for (const [k, v] of Object.entries(firstRow).slice(0, 40)) {
        sampleRowSchema[k] = summarizeValueShape(k, v);
      }
    }
    return {
      path: sanitizeEndpointPath(sample.url),
      status: typeof sample.status === 'number' ? sample.status : 200,
      rootKeys,
      rowCount: rows.length,
      sampleRowSchema,
    };
  });

  return {
    schemaVersion: 1,
    schoolId,
    generatedAt: new Date().toISOString(),
    privacyNote: 'All personal identifiers, names, tokens, cookies, and course titles stripped.',
    endpoints,
  };
}
