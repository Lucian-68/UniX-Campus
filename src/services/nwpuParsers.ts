/**
 * Pure Northwestern Polytechnical University (NWPU / 西北工业大学) parsers & bell schedules.
 * Zero Capacitor or DOM dependencies so every parser is directly unit-testable in Node.
 */

export interface NwpuSectionSlot {
  readonly section: number;
  readonly start: string;
  readonly end: string;
}

/** NWPU Chang'an Campus 13-section bell schedule (default). */
export const NWPU_CHANGAN_SECTIONS: readonly NwpuSectionSlot[] = [
  { section: 1, start: '08:30', end: '09:15' },
  { section: 2, start: '09:25', end: '10:10' },
  { section: 3, start: '10:30', end: '11:15' },
  { section: 4, start: '11:25', end: '12:10' },
  { section: 5, start: '12:20', end: '13:05' },
  { section: 6, start: '13:05', end: '13:50' },
  { section: 7, start: '14:00', end: '14:45' },
  { section: 8, start: '14:55', end: '15:40' },
  { section: 9, start: '16:00', end: '16:45' },
  { section: 10, start: '16:55', end: '17:40' },
  { section: 11, start: '19:00', end: '19:45' },
  { section: 12, start: '19:55', end: '20:40' },
  { section: 13, start: '20:40', end: '21:25' },
];

/** NWPU Youyi (Friendship) Campus summer schedule (May–September). */
export const NWPU_YOUYI_SUMMER_SECTIONS: readonly NwpuSectionSlot[] = [
  { section: 1, start: '08:00', end: '08:50' },
  { section: 2, start: '09:00', end: '09:50' },
  { section: 3, start: '10:10', end: '11:00' },
  { section: 4, start: '11:10', end: '12:00' },
  { section: 5, start: '12:20', end: '13:05' },
  { section: 6, start: '13:05', end: '13:50' },
  { section: 7, start: '14:30', end: '15:20' },
  { section: 8, start: '15:30', end: '16:20' },
  { section: 9, start: '16:40', end: '17:30' },
  { section: 10, start: '17:40', end: '18:30' },
  { section: 11, start: '19:30', end: '20:20' },
  { section: 12, start: '20:30', end: '21:20' },
  { section: 13, start: '21:30', end: '22:20' },
];

/** NWPU Youyi (Friendship) Campus winter schedule (October–April). */
export const NWPU_YOUYI_WINTER_SECTIONS: readonly NwpuSectionSlot[] = [
  { section: 1, start: '08:00', end: '08:50' },
  { section: 2, start: '09:00', end: '09:50' },
  { section: 3, start: '10:10', end: '11:00' },
  { section: 4, start: '11:10', end: '12:00' },
  { section: 5, start: '12:20', end: '13:05' },
  { section: 6, start: '13:05', end: '13:50' },
  { section: 7, start: '14:00', end: '14:50' },
  { section: 8, start: '15:00', end: '15:50' },
  { section: 9, start: '16:10', end: '17:00' },
  { section: 10, start: '17:10', end: '18:00' },
  { section: 11, start: '19:00', end: '19:50' },
  { section: 12, start: '20:00', end: '20:50' },
  { section: 13, start: '21:00', end: '21:50' },
];

export interface NwpuNormalizedCourse {
  title: string;
  teacher: string;
  room: string;
  weekday: number;
  start: string;
  end: string;
  weeks: string;
  courseCode?: string;
}

export interface NwpuGradeItem {
  id: string;
  courseId: string;
  name: string;
  credits: number;
  gp: number | null;
  score: string;
  numericScore: number | null;
  detail: string;
  classRank: string;
  semesterLabel: string;
}

export interface NwpuExamItem {
  id: string;
  name: string;
  type: string;
  date: string;
  startTime: string;
  endTime: string;
  originalTime?: string;
  location: string;
  seat?: string;
  finished: boolean;
}

export interface NwpuBusTrip {
  id: string;
  routeName: string;
  date: string;
  departTime: string;
  booked: number;
  capacity: number;
  remaining: number;
  open: boolean;
  note: string;
}

export interface NwpuBusReservation {
  id: string;
  routeName: string;
  date: string;
  departTime: string;
  status: string;
}

export interface NwpuStudentProfile {
  name: string;
  studentNo: string;
  college: string;
  major: string;
  className: string;
  campus: '长安校区' | '友谊校区';
  gradeYear: string;
}

export function isYouyiCampus(location: string): boolean {
  return /友谊/.test(location || '');
}

export function getNwpuBellTable(location: string, date: Date = new Date()): readonly NwpuSectionSlot[] {
  if (isYouyiCampus(location)) {
    const month = date.getMonth() + 1;
    return month >= 5 && month <= 9 ? NWPU_YOUYI_SUMMER_SECTIONS : NWPU_YOUYI_WINTER_SECTIONS;
  }
  return NWPU_CHANGAN_SECTIONS;
}

export function resolveNwpuSectionTime(
  location: string,
  startUnit: number,
  endUnit: number,
  date: Date = new Date(),
): { start: string; end: string } | null {
  const table = getNwpuBellTable(location, date);
  const s = table.find((slot) => slot.section === startUnit);
  const e = table.find((slot) => slot.section === Math.max(startUnit, endUnit));
  if (!s || !e) return null;
  return { start: s.start, end: e.end };
}

export function compactWeekNumbers(weekValues: number[]): string {
  const sorted = Array.from(
    new Set(weekValues.filter((w) => Number.isInteger(w) && w >= 1 && w <= 30)),
  ).sort((a, b) => a - b);
  if (sorted.length === 0) return '1-16 周';
  const ranges: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    const start = sorted[i];
    let end = start;
    while (i + 1 < sorted.length && sorted[i + 1] === end + 1) {
      i += 1;
      end = sorted[i];
    }
    ranges.push(start === end ? String(start) : `${start}-${end}`);
    i += 1;
  }
  return `${ranges.join(',')} 周`;
}

function cleanLocation(...parts: Array<unknown>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const cleaned = String(raw ?? '')
      .replace(/(?:^|\s+)(?:null|undefined)(?=\s+|$)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out.join(' ');
}

function stripHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumericScore(score: string): number | null {
  const trimmed = String(score ?? '').trim();
  if (!trimmed) return null;
  const direct = Number(trimmed);
  if (Number.isFinite(direct) && direct >= 0 && direct <= 100) return direct;
  const gradeMap: Record<string, number> = {
    '优': 95,
    '优秀': 95,
    'A+': 98,
    A: 95,
    'A-': 90,
    '良': 85,
    '良好': 85,
    'B+': 86,
    B: 82,
    'B-': 78,
    '中': 75,
    '中等': 75,
    'C+': 75,
    C: 71,
    '及格': 65,
    '合格': 75,
    '不及格': 50,
    '不合格': 50,
  };
  return gradeMap[trimmed.toUpperCase()] ?? gradeMap[trimmed] ?? null;
}

/**
 * Deduplicate retakes by keeping the highest score per course name, then compute credit-weighted average.
 */
export function computeWeightedAverage(grades: readonly NwpuGradeItem[]): {
  weightedAverage: number | null;
  totalCredits: number;
  uniqueCourseCount: number;
} {
  const bestByName = new Map<string, NwpuGradeItem>();
  for (const g of grades) {
    const key = g.name.trim();
    if (!key) continue;
    const existing = bestByName.get(key);
    if (!existing) {
      bestByName.set(key, g);
      continue;
    }
    const prevScore = existing.numericScore ?? -1;
    const nextScore = g.numericScore ?? -1;
    if (nextScore > prevScore || (nextScore === prevScore && (g.gp ?? -1) > (existing.gp ?? -1))) {
      bestByName.set(key, g);
    }
  }

  let totalCredits = 0;
  let weightedSum = 0;
  let weightedCredits = 0;
  for (const item of bestByName.values()) {
    if (item.credits > 0) {
      totalCredits += item.credits;
      if (item.numericScore !== null && Number.isFinite(item.numericScore)) {
        weightedSum += item.credits * item.numericScore;
        weightedCredits += item.credits;
      }
    }
  }

  return {
    weightedAverage: weightedCredits > 0 ? Number((weightedSum / weightedCredits).toFixed(2)) : null,
    totalCredits: Number(totalCredits.toFixed(1)),
    uniqueCourseCount: bestByName.size,
  };
}

function isGpaKey(key: string): boolean {
  const norm = key.replace(/[\s_-]/g, '').toLowerCase();
  return (
    norm === 'gpa' ||
    norm === 'avggpa' ||
    norm === 'averagegpa' ||
    norm === 'studentgpa' ||
    norm === 'cumulativegpa' ||
    norm === 'gradepointaverage' ||
    norm === 'averagegradepoint' ||
    norm === '平均绩点' ||
    norm === '平均学分绩点' ||
    norm === '累计平均学分绩点'
  );
}

export function extractNwpuGpa(response: unknown, depth = 0): number | null {
  if (!response || depth > 6) return null;
  if (Array.isArray(response)) {
    for (const item of response) {
      const found = extractNwpuGpa(item, depth + 1);
      if (found !== null) return found;
    }
    return null;
  }
  if (typeof response === 'object') {
    const rec = response as Record<string, unknown>;
    if (rec.stdGpaRankDto) {
      const priority = extractNwpuGpa(rec.stdGpaRankDto, depth + 1);
      if (priority !== null) return priority;
    }
    for (const [k, v] of Object.entries(rec)) {
      if (isGpaKey(k) && v !== null && v !== undefined) {
        const m = /(\d(?:\.\d{1,4})?)/.exec(String(v));
        if (m) {
          const num = Number(m[1]);
          if (Number.isFinite(num) && num >= 0 && num <= 5) {
            return Number(num.toFixed(2));
          }
        }
      }
    }
    for (const v of Object.values(rec)) {
      const found = extractNwpuGpa(v, depth + 1);
      if (found !== null) return found;
    }
  }
  return null;
}

export function parseNwpuClassRanks(rankResponse: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!rankResponse || typeof rankResponse !== 'object') return out;
  const map = (rankResponse as { courseItemMap?: Record<string, unknown> }).courseItemMap;
  if (!map || typeof map !== 'object') return out;
  for (const [courseId, raw] of Object.entries(map)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { stdLessonRank?: unknown; stdCount?: unknown };
    const rank = Number(item.stdLessonRank);
    const count = Number(item.stdCount);
    if (Number.isInteger(rank) && Number.isInteger(count) && rank >= 1 && count >= 1) {
      out[courseId] = `${rank}/${count}`;
    }
  }
  return out;
}

export function parseNwpuGradesBundle(
  gradeResponses: unknown[],
  gpaResponse: unknown,
  rankResponse: unknown,
): {
  grades: NwpuGradeItem[];
  officialGpa: number | null;
  weightedAverage: number | null;
  totalCredits: number;
} {
  const ranks = parseNwpuClassRanks(rankResponse);
  const grades: NwpuGradeItem[] = [];
  let seq = 0;

  for (const res of Array.isArray(gradeResponses) ? gradeResponses : []) {
    if (!res || typeof res !== 'object') continue;
    const semMap = (res as { semesterId2studentGrades?: Record<string, unknown[]> })
      .semesterId2studentGrades;
    if (!semMap || typeof semMap !== 'object') continue;
    for (const [semId, list] of Object.entries(semMap)) {
      if (!Array.isArray(list)) continue;
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        const g = raw as Record<string, unknown>;
        if (g.published === false) continue;
        const course = (g.course && typeof g.course === 'object'
          ? (g.course as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        const name = String(course.nameZh ?? g.lessonNameZh ?? '').trim();
        if (!name) continue;
        const courseId = String(course.id ?? '');
        const credits = Number(course.credits ?? 0) || 0;
        const gpRaw = g.gp;
        const gp =
          gpRaw !== null && gpRaw !== undefined && Number.isFinite(Number(gpRaw))
            ? Number(gpRaw)
            : null;
        const score = g.gaGrade !== null && g.gaGrade !== undefined ? String(g.gaGrade).trim() : '';
        const detail = stripHtml(String(g.gradeDetail ?? ''));
        const semObj = (g.semester && typeof g.semester === 'object'
          ? (g.semester as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        const semesterLabel = String(semObj.nameZh ?? semObj.code ?? `学期 ${semId}`);

        seq += 1;
        grades.push({
          id: `nwpu-grade-${courseId || seq}-${seq}`,
          courseId,
          name,
          credits,
          gp,
          score: score || (gp !== null ? gp.toFixed(1) : '--'),
          numericScore: parseNumericScore(score),
          detail,
          classRank: courseId && ranks[courseId] ? ranks[courseId] : '',
          semesterLabel,
        });
      }
    }
  }

  const officialGpa = extractNwpuGpa(gpaResponse);
  const stats = computeWeightedAverage(grades);
  return {
    grades,
    officialGpa,
    weightedAverage: stats.weightedAverage,
    totalCredits: stats.totalCredits,
  };
}

/**
 * Parse NWPU jwxt print-data JSON (`studentTableVm.activities`) into UniX courses
 * using Chang'an / Youyi campus bell schedules automatically.
 */
export function parseNwpuPrintDataCourses(
  semester: Record<string, unknown> | null,
  printData: Record<string, unknown> | null,
  referenceDate: Date = new Date(),
): { semesterName: string; semesterStart: string; courses: NwpuNormalizedCourse[] } {
  const vm = printData?.studentTableVm as Record<string, unknown> | undefined;
  const activities = Array.isArray(vm?.activities)
    ? vm.activities
    : Array.isArray(printData?.activities)
      ? printData.activities
      : [];

  const semesterName = String(
    semester?.nameZh ?? semester?.name ?? semester?.code ?? '当前学期',
  ).trim();
  const semesterStart = /^\d{4}-\d{2}-\d{2}$/.test(String(semester?.startDate ?? ''))
    ? String(semester?.startDate)
    : '';

  const seen = new Set<string>();
  const courses: NwpuNormalizedCourse[] = [];

  for (const raw of activities) {
    if (!raw || typeof raw !== 'object') continue;
    const act = raw as Record<string, unknown>;
    const title = String(act.courseName ?? '').trim();
    const weekday = Number(act.weekday ?? 0);
    const startUnit = Number(act.startUnit ?? 0);
    const endUnit = Number(act.endUnit ?? 0);
    if (!title || weekday < 1 || weekday > 7 || startUnit < 1 || endUnit < startUnit) continue;

    const room = cleanLocation(act.campus, act.building, act.room);
    if (/网课|线上|在线/.test(title) || /网课|线上|在线/.test(room)) continue;

    const slot = resolveNwpuSectionTime(room, startUnit, endUnit, referenceDate);
    if (!slot) continue;

    const rawTeachers = Array.isArray(act.teachers) ? act.teachers : [];
    const teacher = Array.from(
      new Set(
        rawTeachers
          .map((t) =>
            t && typeof t === 'object'
              ? String(
                  (t as Record<string, unknown>).nameZh ??
                    (t as Record<string, unknown>).name ??
                    (t as Record<string, unknown>).teacherName ??
                    '',
                ).trim()
              : String(t ?? '').trim(),
          )
          .filter(Boolean),
      ),
    ).join('、');

    const weekIndexes = Array.isArray(act.weekIndexes)
      ? act.weekIndexes.map((w) => Number(w))
      : [];
    const weeks = compactWeekNumbers(weekIndexes);
    const courseCode = String(act.courseCode ?? '').trim() || undefined;

    const key = `${title}|${weekday}|${slot.start}|${slot.end}|${room}|${weeks}`;
    if (seen.has(key)) continue;
    seen.add(key);

    courses.push({
      title,
      teacher,
      room,
      weekday,
      start: slot.start,
      end: slot.end,
      weeks,
      courseCode,
    });
  }

  return { semesterName, semesterStart, courses };
}

/**
 * Merge weekly items from `axxt.nwpu.edu.cn/third-api/v1/learn-space/my/course-schedule`
 * into compact semester courses with exact week spans.
 */
export function mergeAxxtWeeklyItems(
  weeklyItems: unknown[],
  referenceDate: Date = new Date(),
): NwpuNormalizedCourse[] {
  const buckets = new Map<
    string,
    { course: Omit<NwpuNormalizedCourse, 'weeks'>; weeks: number[] }
  >();

  for (const raw of Array.isArray(weeklyItems) ? weeklyItems : []) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const title = String(item.course_name ?? item.courseName ?? item.name ?? '').trim();
    const beginRaw = String(item.course_begin ?? item.courseBegin ?? '').trim().replace('T', ' ');
    const endRaw = String(item.course_end ?? item.courseEnd ?? '').trim().replace('T', ' ');
    if (!title || beginRaw.length < 16 || endRaw.length < 16) continue;

    const datePart = beginRaw.slice(0, 10);
    const parsedDate = new Date(`${datePart}T00:00:00`);
    if (Number.isNaN(parsedDate.getTime())) continue;
    const weekday = parsedDate.getDay() === 0 ? 7 : parsedDate.getDay();

    const room = cleanLocation(item.area, item.room, item.location);
    let start = beginRaw.slice(11, 16);
    let end = endRaw.slice(11, 16);

    // If section range is explicitly provided, normalize to NWPU Chang'an/Youyi bell slots
    const secNums = String(item.section ?? '').match(/\d+/g)?.map(Number) ?? [];
    if (secNums.length > 0) {
      const resolved = resolveNwpuSectionTime(
        room,
        secNums[0],
        secNums[secNums.length - 1],
        parsedDate || referenceDate,
      );
      if (resolved) {
        start = resolved.start;
        end = resolved.end;
      }
    }

    const rawTeacher = item.teacher;
    const teacher = Array.isArray(rawTeacher)
      ? rawTeacher
          .map((t) =>
            t && typeof t === 'object'
              ? String((t as Record<string, unknown>).nameZh ?? (t as Record<string, unknown>).name ?? '').trim()
              : String(t ?? '').trim(),
          )
          .filter(Boolean)
          .join('、')
      : String(rawTeacher ?? '').trim();

    const courseCode =
      String(item.course_number ?? item.courseCode ?? item.course_code ?? '').trim() || undefined;
    const wk = Number(item._week ?? item.week ?? 1);

    const bucketKey = `${title}|${weekday}|${start}|${end}|${room}`;
    const existing = buckets.get(bucketKey);
    if (existing) {
      if (Number.isInteger(wk) && wk >= 1) existing.weeks.push(wk);
    } else {
      buckets.set(bucketKey, {
        course: { title, teacher, room, weekday, start, end, courseCode },
        weeks: Number.isInteger(wk) && wk >= 1 ? [wk] : [1],
      });
    }
  }

  return Array.from(buckets.values()).map(({ course, weeks }) => ({
    ...course,
    weeks: compactWeekNumbers(weeks),
  }));
}

export function parseNwpuElectricity(
  showData: unknown,
  meta?: Record<string, unknown> | null,
  pageText?: string,
): {
  kwh: number | null;
  roomLabel: string;
} {
  let kwh: number | null = null;
  const roomParts: string[] = [];

  if (showData && typeof showData === 'object') {
    const rec = showData as Record<string, unknown>;
    const keys = ['当前剩余电量', '剩余电量', '电费余额', '剩余电费'];
    for (const key of keys) {
      if (rec[key] !== undefined && rec[key] !== null) {
        const cleaned = String(rec[key]).replace(/[^0-9.-]/g, '');
        const val = Number(cleaned);
        if (cleaned && Number.isFinite(val) && val >= 0 && val < 100000) {
          kwh = Number(val.toFixed(1));
          break;
        }
      }
    }
    for (const [k, v] of Object.entries(rec)) {
      if (v === null || v === undefined) continue;
      if (/剩余电量|电费|金额|状态|提示/.test(k)) continue;
      if (/校区|区域|园区|楼|栋|座|房|室|寝|舍|宿舍|地址|room|build|area|campus|dorm/i.test(k)) {
        const txt = String(v).trim();
        if (txt && txt.length <= 36) roomParts.push(txt);
      }
    }
  }

  if (roomParts.length === 0 && meta && typeof meta === 'object') {
    for (const [k, v] of Object.entries(meta)) {
      if (v === null || v === undefined) continue;
      if (/(?:id|code|index|flag|status)$/i.test(k) && !/roomNo|roomName|buildName/i.test(k)) {
        continue;
      }
      if (/room|build|area|campus|dorm|addr|楼|栋|座|房|室|舍|苑/i.test(k)) {
        const txt = String(v).trim();
        const isPureNumber = /^[\d.]+$/.test(txt);
        const isValidRoomNumber = /^\d{2,4}$/.test(txt) && /room|房|室|寝/i.test(k);
        if (
          txt &&
          txt.length <= 36 &&
          (!isPureNumber || isValidRoomNumber) &&
          !/^(true|false|null|undefined)$/i.test(txt)
        ) {
          roomParts.push(txt);
        }
      }
    }
  }

  let roomLabel = cleanLocation(...roomParts);
  if (!roomLabel && pageText) {
    const nwpuDormMatch =
      /(?:(?:星天苑|海天苑|云天苑|启翔苑|旺园|北苑|南苑|东馆|西馆|学生公寓|研[一二三四五六七八九十\d]+)[A-Za-z0-9\-座栋号楼层\u4e00-\u9fa5]{1,16})/.exec(
        pageText.replace(/\s+/g, ' '),
      );
    if (nwpuDormMatch) {
      roomLabel = nwpuDormMatch[0].trim();
    }
  }

  return { kwh, roomLabel };
}

export function parseNwpuBusData(
  reservationsRaw: unknown[],
  tripGroupsRaw: unknown[],
): { reservations: NwpuBusReservation[]; trips: NwpuBusTrip[] } {
  const reservations: NwpuBusReservation[] = (Array.isArray(reservationsRaw) ? reservationsRaw : [])
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r, idx) => ({
      id: `bus-res-${idx + 1}`,
      routeName: String(r.xlmc ?? r.routeName ?? r.Name ?? '校园通勤车').trim(),
      date: String(r.rq ?? r.date ?? '').trim(),
      departTime: String(r.fcsj ?? r.departTime ?? '').trim(),
      status: String(r.yyzt ?? r.status ?? '待核验').trim(),
    }));

  const trips: NwpuBusTrip[] = [];
  for (const grp of Array.isArray(tripGroupsRaw) ? tripGroupsRaw : []) {
    if (!grp || typeof grp !== 'object') continue;
    const g = grp as Record<string, unknown>;
    const routeName = String(g.routeName ?? '长安 ↔ 友谊通勤车').trim();
    const date = String(g.date ?? '').trim();
    const items = Array.isArray(g.items) ? g.items : [];
    items.forEach((raw, idx) => {
      if (!raw || typeof raw !== 'object') return;
      const item = raw as Record<string, unknown>;
      const booked = Number(item.yyrs ?? 0) || 0;
      const capacity = Number(item.kyyrs ?? 0) || 0;
      const remaining = Math.max(0, capacity - booked);
      trips.push({
        id: `bus-trip-${date}-${routeName}-${idx}`,
        routeName,
        date,
        departTime: String(item.fcsj ?? '').trim(),
        booked,
        capacity,
        remaining,
        open: item.sfkyy !== false && String(item.sfkyy).toLowerCase() !== 'false',
        note: String(item.bcms ?? item.yyjzxx ?? '').trim(),
      });
    });
  }

  return { reservations, trips };
}

function pickFirstString(...candidates: Array<unknown>): string {
  for (const c of candidates) {
    if (c === null || c === undefined) continue;
    if (typeof c === 'object') {
      const rec = c as Record<string, unknown>;
      const nested = pickFirstString(rec.nameZh, rec.name, rec.title, rec.label);
      if (nested) return nested;
      continue;
    }
    const text = String(c).trim();
    if (text && !/^(null|undefined)$/i.test(text)) return text;
  }
  return '';
}

export function parseNwpuStudentProfile(
  sources: {
    stdInfo?: unknown;
    accountInfo?: unknown;
    studentInfoKv?: Record<string, string> | null;
    schedulePrintData?: Record<string, unknown> | null;
    fallbackStudentNo?: string;
    fallbackName?: string;
  } | unknown,
  legacyFallbackStudentNo = '',
): NwpuStudentProfile | null {
  // Support both new multi-source object and legacy (stdInfo, fallbackStudentNo) signature
  const isMulti =
    Boolean(sources && typeof sources === 'object') &&
    ('stdInfo' in (sources as Record<string, unknown>) ||
      'accountInfo' in (sources as Record<string, unknown>) ||
      'studentInfoKv' in (sources as Record<string, unknown>) ||
      'schedulePrintData' in (sources as Record<string, unknown>));

  const bag = isMulti
    ? (sources as {
        stdInfo?: unknown;
        accountInfo?: unknown;
        studentInfoKv?: Record<string, string> | null;
        schedulePrintData?: Record<string, unknown> | null;
        fallbackStudentNo?: string;
        fallbackName?: string;
      })
    : { stdInfo: sources, fallbackStudentNo: legacyFallbackStudentNo };

  const stdRoot = (bag.stdInfo && typeof bag.stdInfo === 'object'
    ? (bag.stdInfo as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const std = (stdRoot.student && typeof stdRoot.student === 'object'
    ? (stdRoot.student as Record<string, unknown>)
    : stdRoot) as Record<string, unknown>;
  const person = (std.person && typeof std.person === 'object'
    ? (std.person as Record<string, unknown>)
    : stdRoot.person && typeof stdRoot.person === 'object'
      ? (stdRoot.person as Record<string, unknown>)
      : {}) as Record<string, unknown>;

  const accRoot = (bag.accountInfo && typeof bag.accountInfo === 'object'
    ? (bag.accountInfo as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const acc = (accRoot.data && typeof accRoot.data === 'object'
    ? (accRoot.data as Record<string, unknown>)
    : accRoot.user && typeof accRoot.user === 'object'
      ? (accRoot.user as Record<string, unknown>)
      : accRoot) as Record<string, unknown>;

  const kv = bag.studentInfoKv ?? {};
  const vm = ((bag.schedulePrintData?.studentTableVm as Record<string, unknown> | undefined) ??
    {}) as Record<string, unknown>;

  const name = pickFirstString(
    kv['姓名'],
    std.nameZh,
    std.name,
    std.studentName,
    person.nameZh,
    person.name,
    vm.name,
    vm.studentName,
    acc.nameZh,
    acc.realName,
    acc.userName,
    acc.name,
    bag.fallbackName,
  );

  const studentNo = pickFirstString(
    kv['学号'],
    std.code,
    std.studentCode,
    std.xh,
    vm.code,
    vm.studentCode,
    acc.code,
    acc.username,
    acc.account,
    acc.loginName,
    bag.fallbackStudentNo,
  );

  const college = pickFirstString(
    kv['院系'],
    kv['学院'],
    kv['所在院系'],
    std.department,
    std.departmentName,
    std.college,
    vm.department,
    acc.department,
    acc.departmentName,
  );

  const major = pickFirstString(
    kv['专业'],
    std.major,
    std.majorName,
    vm.major,
    acc.major,
  );

  const className = pickFirstString(
    kv['行政班'],
    kv['班级'],
    std.adminclass,
    std.className,
    vm.adminclass,
  );

  const campusText = pickFirstString(
    kv['校区'],
    std.campus,
    std.campusName,
    vm.campus,
  );

  const gradeYear = pickFirstString(
    kv['年级'],
    std.grade,
    vm.grade,
  );

  if (!name && !studentNo) return null;
  return {
    name: name || (studentNo ? `西工大 ${studentNo}` : '西工大同学'),
    studentNo,
    college: college || '西北工业大学',
    major: major || '已同步教务档案',
    className,
    campus: isYouyiCampus(campusText) ? '友谊校区' : '长安校区',
    gradeYear,
  };
}

export function daysUntilExam(dateStr: string, now: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const examUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((examUtc - todayUtc) / 86_400_000);
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

function normalizeExamClock(raw: string): string {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(raw.trim().replace(/：/g, ':'));
  if (!m) return '';
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function parseNwpuExamTimeParts(rawDate: string, rawStart: string, rawEnd: string, originalTime: string): {
  date: string;
  startTime: string;
  endTime: string;
  originalTime: string;
} {
  const combined = String(originalTime || `${rawDate} ${rawStart}${rawEnd ? `~${rawEnd}` : ''}`)
    .trim()
    .replace(/：/g, ':')
    .replace(/[（(]周[一二三四五六日天][)）]/g, ' ')
    .replace(/\s+/g, ' ');

  let date = '';
  const dateSource = `${String(rawDate || '').trim()} ${combined}`;
  const dm = /(\d{4})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})\s*日?/.exec(dateSource);
  if (dm) {
    const y = Number(dm[1]);
    const mo = Number(dm[2]);
    const d = Number(dm[3]);
    if (isValidCalendarDate(y, mo, d)) {
      date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  let startTime = normalizeExamClock(String(rawStart || ''));
  let endTime = normalizeExamClock(String(rawEnd || ''));

  if (!startTime || !endTime) {
    const rangeMatch = /(\d{1,2}:\d{2})(?::\d{2})?\s*(?:~|～|-|–|—|至)\s*(\d{1,2}:\d{2})(?::\d{2})?/.exec(combined);
    if (rangeMatch) {
      startTime = startTime || normalizeExamClock(rangeMatch[1]);
      endTime = endTime || normalizeExamClock(rangeMatch[2]);
    } else if (!startTime) {
      const singleMatch = /(?:^|\s)(\d{1,2}:\d{2})(?::\d{2})?(?:\s|$)/.exec(combined);
      if (singleMatch) {
        startTime = normalizeExamClock(singleMatch[1]);
      }
    }
  }

  return {
    date,
    startTime,
    endTime,
    originalTime: combined || (date ? `${date}${startTime ? ` ${startTime}` : ''}` : '时间待定'),
  };
}

function isExamEnded(item: { date: string; startTime: string; endTime: string; finished: boolean }, now: Date): boolean {
  if (!item.date) return false;
  const endClock = item.endTime || item.startTime || '23:59';
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(item.date);
  const cm = /^(\d{2}):(\d{2})$/.exec(endClock);
  if (!dm || !cm) return Boolean(item.finished);
  const endMs = new Date(
    Number(dm[1]),
    Number(dm[2]) - 1,
    Number(dm[3]),
    Number(cm[1]),
    Number(cm[2]),
  ).getTime();
  return Number.isFinite(endMs) && endMs <= now.getTime();
}

/**
 * Normalizes, deduplicates, and sorts NWPU exam rows (compatible with ~, -, 至,
 * full-width colons, seconds, unscheduled/pending rows, and impossible-date guards).
 */
export function parseNwpuExamsRows(
  rawRows: readonly unknown[],
  now: Date = new Date(),
): NwpuExamItem[] {
  const byKey = new Map<string, NwpuExamItem>();

  for (const raw of Array.isArray(rawRows) ? rawRows : []) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const name = String(row.name ?? row.courseName ?? '').trim();
    if (!name) continue;

    const type = String(row.type ?? row.examType ?? '考试').trim() || '考试';
    const rawDate = String(row.date ?? '');
    const rawStart = String(row.startTime ?? '');
    const rawEnd = String(row.endTime ?? '');
    const rawOrig = String(row.originalTime ?? row.rawTime ?? '');
    const time = parseNwpuExamTimeParts(rawDate, rawStart, rawEnd, rawOrig);

    const location = String(row.location ?? '').replace(/\s+/g, ' ').trim();
    const seat = String(row.seat ?? '').trim();
    const finished = time.date
      ? isExamEnded(
          { date: time.date, startTime: time.startTime, endTime: time.endTime, finished: Boolean(row.finished) },
          now,
        )
      : false;

    const dedupKey = `${name}|${type}|${time.date || time.originalTime}|${time.startTime}`.toLowerCase();
    const existing = byKey.get(dedupKey);
    const candidate: NwpuExamItem = {
      id: `nwpu-exam-${byKey.size + 1}-${time.date || 'pending'}`,
      name,
      type,
      date: time.date,
      startTime: time.startTime,
      endTime: time.endTime,
      originalTime: time.originalTime,
      location: location || '考场待定',
      ...(seat ? { seat } : {}),
      finished,
    };

    if (!existing) {
      byKey.set(dedupKey, candidate);
    } else {
      // Keep richer row when duplicate appears across default + semester endpoints
      const betterLoc =
        existing.location === '考场待定' && candidate.location !== '考场待定'
          ? candidate.location
          : existing.location;
      byKey.set(dedupKey, {
        ...existing,
        date: existing.date || candidate.date,
        startTime: existing.startTime || candidate.startTime,
        endTime: existing.endTime || candidate.endTime,
        location: betterLoc,
        seat: existing.seat || candidate.seat,
        finished: existing.date ? existing.finished : candidate.finished,
      });
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? 1 : -1;
      const aSched = Boolean(a.date);
      const bSched = Boolean(b.date);
      if (!a.finished && aSched !== bSched) return aSched ? -1 : 1;
      if (aSched && bSched) {
        const cmp = `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`);
        return a.finished ? -cmp : cmp;
      }
      return a.name.localeCompare(b.name, 'zh-CN');
    })
    .map((item, idx) => ({
      ...item,
      id: `nwpu-exam-${idx + 1}-${item.date || 'pending'}`,
    }));
}
