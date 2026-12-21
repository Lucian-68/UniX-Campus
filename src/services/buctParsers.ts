/**
 * Pure Beijing University of Chemical Technology (BUCT / 北京化工大学) parsers & bell schedules.
 * Covers Zhengfang V9 (jwglxt.buct.edu.cn/jwglxt/) and MEOL/THEOL (course.buct.edu.cn/meol/).
 * Zero Capacitor or DOM dependencies so every parser is directly unit-testable in Node.
 */

export interface BuctSectionSlot {
  readonly section: number;
  readonly start: string;
  readonly end: string;
}

/** BUCT Chaoyang & Changping unified 13-section undergraduate bell schedule. */
export const BUCT_SECTIONS: readonly BuctSectionSlot[] = [
  { section: 1, start: '08:00', end: '08:45' },
  { section: 2, start: '08:50', end: '09:35' },
  { section: 3, start: '09:50', end: '10:35' },
  { section: 4, start: '10:45', end: '11:30' },
  { section: 5, start: '11:35', end: '12:20' },
  { section: 6, start: '13:00', end: '13:45' },
  { section: 7, start: '13:50', end: '14:35' },
  { section: 8, start: '14:45', end: '15:30' },
  { section: 9, start: '15:40', end: '16:25' },
  { section: 10, start: '16:30', end: '17:15' },
  { section: 11, start: '18:00', end: '18:45' },
  { section: 12, start: '18:50', end: '19:35' },
  { section: 13, start: '19:40', end: '20:25' },
];

export interface BuctStudentProfile {
  name: string;
  studentNo: string;
  college: string;
  major: string;
  className: string;
  gradeYear: string;
  campus: string;
}

export interface BuctNormalizedCourse {
  title: string;
  teacher: string;
  room: string;
  weekday: number;
  start: string;
  end: string;
  weeks: string;
  courseCode?: string;
}

export interface BuctGradeItem {
  id: string;
  courseId: string;
  name: string;
  credits: number;
  gp: number | null;
  score: string;
  numericScore: number | null;
  nature: string;
  teacher: string;
  semesterLabel: string;
}

export interface BuctExamItem {
  id: string;
  name: string;
  type: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  seatNo: string;
  finished: boolean;
  originalTime?: string;
}

export interface BuctHomeworkItem {
  id: string;
  courseId: string;
  courseName: string;
  title: string;
  deadline: string;
  kind: 'assignment' | 'online-test';
  status: 'pending' | 'submitted';
  sourceUrl: string;
}

export interface BuctNoticeItem {
  id: string;
  title: string;
  courseName: string;
  date: string;
  source: 'meol' | 'jwglxt';
  url: string;
}

export function resolveBuctSectionTime(
  startUnit: number,
  endUnit: number,
): { start: string; end: string } | null {
  const safeStart = Math.max(1, Math.min(13, startUnit));
  const safeEnd = Math.max(safeStart, Math.min(13, endUnit));
  const s = BUCT_SECTIONS.find((slot) => slot.section === safeStart);
  const e = BUCT_SECTIONS.find((slot) => slot.section === safeEnd);
  if (!s || !e) return null;
  return { start: s.start, end: e.end };
}

/**
 * Parses Zhengfang V9 section notations:
 * - `"1-2"`, `"3-4节"`, `"7-8"`
 * - Compact 2-digit pairs used by BUCT direct endpoint: `"0102"` -> `[1, 2]`, `"060708"` -> `[6, 8]`
 * - Array form: `[1, 2]`
 */
export function parseZhengfangPeriod(raw: unknown): { startUnit: number; endUnit: number } | null {
  if (Array.isArray(raw)) {
    const nums = raw
      .map((n) => Number.parseInt(String(n), 10))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 16);
    if (nums.length > 0) {
      return { startUnit: Math.min(...nums), endUnit: Math.max(...nums) };
    }
    return null;
  }
  const text = String(raw ?? '').trim();
  if (!text) return null;

  // Compact 2-digit pair encoding e.g. "0102" or "060708"
  if (/^(?:\d{2}){2,8}$/.test(text)) {
    const pairs = text.match(/\d{2}/g)?.map(Number).filter((n) => n >= 1 && n <= 16) ?? [];
    if (pairs.length > 0) {
      return { startUnit: Math.min(...pairs), endUnit: Math.max(...pairs) };
    }
  }

  const rangeMatch = text.match(/(\d{1,2})\s*[-~至—]\s*(\d{1,2})/);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (a >= 1 && a <= 16 && b >= a && b <= 16) {
      return { startUnit: a, endUnit: b };
    }
  }

  // Comma / Chinese-comma separated section list e.g. "3,4,5" or "1、2节"
  const multiNums = (text.match(/\d{1,2}/g) ?? [])
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 16);
  if (multiNums.length >= 2) {
    return { startUnit: Math.min(...multiNums), endUnit: Math.max(...multiNums) };
  }

  if (multiNums.length === 1) {
    return { startUnit: multiNums[0], endUnit: multiNums[0] };
  }
  return null;
}

export function parseZhengfangWeekday(raw: unknown): number | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const num = Number(text);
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
  const m = text.match(/(?:周|星期)?\s*([一二三四五六日天])/);
  return m ? cnMap[m[1]] ?? null : null;
}

export function normalizeZhengfangWeeks(raw: unknown): string {
  const txt = String(raw ?? '').replace(/\s+/g, '').trim();
  if (!txt) return '1-16 周';
  if (/周$/.test(txt)) return txt.replace(/周$/, ' 周');
  return `${txt} 周`;
}

export function formatZhengfangTermLabel(xnm: string, xqm: string): string {
  const yr = Number(xnm);
  const yearLabel = Number.isFinite(yr) && yr >= 2000 ? `${yr}-${yr + 1}` : xnm || '当前学年';
  const termMap: Record<string, string> = {
    '3': '秋（第1学期）',
    '12': '春（第2学期）',
    '16': '夏（第3学期）',
    '1': '秋（第1学期）',
    '2': '春（第2学期）',
  };
  const sem = termMap[String(xqm)] || (xqm ? `第${xqm}学期` : '');
  return sem ? `${yearLabel} ${sem}` : yearLabel;
}

function pickStr(rec: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = rec[k];
    if (v !== undefined && v !== null) {
      const s = String(v).trim();
      if (s && s !== 'null' && s !== 'undefined') return s;
    }
  }
  return '';
}

function isInternalHexId(code: string): boolean {
  return /^[0-9A-F]{16,}$/i.test(code);
}

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function mondayOnOrAfter(year: number, monthIndex: number, day: number): Date {
  const d = new Date(year, monthIndex, day);
  const wd = d.getDay(); // 0=Sun..6=Sat
  const delta = wd === 1 ? 0 : wd === 0 ? 1 : 8 - wd;
  d.setDate(d.getDate() + delta);
  return d;
}

function mondayOfWeekContaining(year: number, monthIndex: number, day: number): Date {
  const d = new Date(year, monthIndex, day);
  const wd = d.getDay() === 0 ? 7 : d.getDay(); // 1=Mon..7=Sun
  d.setDate(d.getDate() - (wd - 1));
  return d;
}

/**
 * Infers BUCT Week-1 Monday (`YYYY-MM-DD`):
 *  1. Computes BUCT's term anchor Monday from `xnm` & `xqm`
 *     (Fall: Monday of week containing Sep 1, e.g. 2026-08-31; Spring: Monday on/after Feb 22).
 *  2. If Zhengfang reported a current teaching week (`1..24`) whose implied Monday falls within
 *     ±21 days of the term anchor, prefers that calibrated Monday; otherwise rejects bogus
 *     matches (such as a stray "第3周" yielding November Week 1) and returns the term anchor.
 */
export function inferBuctSemesterStart(
  xnm = '',
  xqm = '',
  currentWeek: number | null = null,
  now: Date = new Date(),
): string {
  const yr = Number(String(xnm || '').match(/^(\d{4})/)?.[1] ?? '');
  let anchorMonday: Date | null = null;
  if (Number.isFinite(yr) && yr >= 2020 && yr <= 2035) {
    const term = String(xqm || '').trim();
    if (term === '12' || term === '2') {
      anchorMonday = mondayOnOrAfter(yr + 1, 1, 22);
    } else if (term === '16') {
      anchorMonday = mondayOnOrAfter(yr + 1, 6, 1);
    } else {
      anchorMonday = mondayOfWeekContaining(yr, 8, 1);
    }
  }

  if (currentWeek !== null && Number.isInteger(currentWeek) && currentWeek >= 1 && currentWeek <= 24) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const wd = today.getDay() === 0 ? 7 : today.getDay();
    const candidate = new Date(today);
    candidate.setDate(today.getDate() - (wd - 1) - (currentWeek - 1) * 7);
    if (!anchorMonday || Math.abs(candidate.getTime() - anchorMonday.getTime()) <= 21 * 86_400_000) {
      return formatIsoDate(candidate);
    }
  }

  return anchorMonday ? formatIsoDate(anchorMonday) : '';
}

/** Prefer non-empty lists when the server supplies multiple containers. */
export function buctRows(payload: unknown, schedule = false): unknown[] | undefined {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return undefined;
  const o = payload as Record<string, unknown>;
  const nested = o.data && typeof o.data === 'object' ? o.data as Record<string, unknown> : {};
  const lists = [schedule && o.kbList, o.items, o.rows, o.data, schedule && nested.kbList,
    nested.items, nested.rows].filter(Array.isArray);
  return lists.find(list => list.length) ?? lists[0];
}

export function parseBuctSchedulePayload(
  payload: unknown,
  xnm = '',
  xqm = '',
  homeProfile?: Record<string, unknown> | null,
  fallbackName = '',
  fallbackStudentNo = '',
  currentWeek: number | null = null,
  now: Date = new Date(),
): {
  courses: BuctNormalizedCourse[];
  profile: BuctStudentProfile;
  semesterName: string;
  semesterStart: string;
} {
  const rec = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const data = (rec.data && typeof rec.data === 'object' ? rec.data : {}) as Record<string, unknown>;
  const xsxx = (rec.xsxx && typeof rec.xsxx === 'object' ? rec.xsxx : data.xsxx || {}) as Record<string, unknown>;
  const home = (homeProfile && typeof homeProfile === 'object' ? homeProfile : {}) as Record<
    string,
    unknown
  >;

  const name =
    pickStr(xsxx, 'XM', 'xm', 'name') ||
    pickStr(home, 'name') ||
    fallbackName.trim();
  const studentNo =
    pickStr(xsxx, 'XH', 'xh', 'XH_ID', 'xh_id') ||
    pickStr(home, 'studentId') ||
    fallbackStudentNo.trim();
  const college =
    pickStr(xsxx, 'JGMC', 'jgmc', 'XYMC', 'xymc') || '北京化工大学';
  const major = pickStr(xsxx, 'ZYMC', 'zymc', 'majorName') || '本科 / 研究生专业';
  const className = pickStr(xsxx, 'BJMC', 'bjmc', 'className');
  const gradeYear = pickStr(xsxx, 'NJDM_ID', 'njdm_id', 'grade');

  const primaryList = buctRows(payload, true) ?? [];
  const extraSjkList = Array.isArray(rec.sjkList) ? rec.sjkList : Array.isArray(data.sjkList) ? data.sjkList : [];
  const rawList = [...primaryList, ...extraSjkList];

  const courses: BuctNormalizedCourse[] = [];
  const seen = new Set<string>();
  let changpingHits = 0;
  let chaoyangHits = 0;

  for (const row of rawList) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const title = pickStr(item, 'kcmc', 'KCMC', 'courseName', 'title', '课程名称');
    if (!title) continue;
    const weekdayRaw = pickStr(item, 'xqj', 'XQJ', 'xqjmc', 'weekday', 'weekDay', 'dayOfWeek');
    const weekday = parseZhengfangWeekday(weekdayRaw);
    const periodRaw =
      pickStr(item, 'jcs', 'JCS', 'jc', 'jcor', 'period', 'classTime') ||
      (Array.isArray(item.sessions) ? item.sessions : '');
    const period = parseZhengfangPeriod(periodRaw);
    if (!weekday || !period || period.endUnit > BUCT_SECTIONS.length) continue;
    const time = resolveBuctSectionTime(period.startUnit, period.endUnit);
    if (!time) continue;

    const campusPart = pickStr(item, 'xqmc', 'campus');
    const roomPart = pickStr(item, 'cdmc', 'room', 'place', '教室');
    const room =
      campusPart && roomPart && !roomPart.includes(campusPart)
        ? `${campusPart} ${roomPart}`
        : roomPart || campusPart || '教室待定';

    if (/昌平|北区/.test(room)) changpingHits += 1;
    if (/朝阳|东校区/.test(room)) chaoyangHits += 1;

    const teacher = pickStr(item, 'xm', 'jsxm', 'teacher', '教师');
    const weeks = normalizeZhengfangWeeks(
      pickStr(item, 'zcd', 'ZCD', 'weeks', 'list_weeks', '周次') || '1-16周',
    );
    const rawCode = pickStr(item, 'kch', 'courseCode', 'kch_id');
    const courseCode = rawCode && !isInternalHexId(rawCode) ? rawCode : undefined;

    const key = `${title}|${weekday}|${time.start}|${time.end}|${weeks}|${room}`;
    if (seen.has(key)) continue;
    seen.add(key);

    courses.push({
      title,
      teacher,
      room,
      weekday,
      start: time.start,
      end: time.end,
      weeks,
      courseCode,
    });
  }

  const campus =
    changpingHits > chaoyangHits
      ? '昌平校区'
      : chaoyangHits > 0
        ? '朝阳校区'
        : '昌平 / 朝阳校区';

  const resolvedXnm = pickStr(xsxx, 'XNMC', 'xnm') || xnm;
  const semesterName = formatZhengfangTermLabel(resolvedXnm, xqm);
  const rawWeekFromPayload = Number(rec.djz ?? rec.zc ?? xsxx.DJZ ?? xsxx.djz);
  const effectiveWeek =
    currentWeek !== null && Number.isInteger(currentWeek)
      ? currentWeek
      : Number.isInteger(rawWeekFromPayload) && rawWeekFromPayload >= 1 && rawWeekFromPayload <= 24
        ? rawWeekFromPayload
        : null;
  const semesterStart = inferBuctSemesterStart(xnm || resolvedXnm, xqm, effectiveWeek, now);

  return {
    courses,
    profile: {
      name,
      studentNo,
      college,
      major,
      className,
      gradeYear,
      campus,
    },
    semesterName,
    semesterStart,
  };
}

function parseNumericScore(rawScore: string): number | null {
  const direct = Number(rawScore);
  if (rawScore !== '' && Number.isFinite(direct) && direct >= 0 && direct <= 100) {
    return direct;
  }
  const map: Record<string, number> = {
    优秀: 95,
    优: 95,
    良好: 85,
    良: 85,
    中等: 75,
    中: 75,
    及格: 65,
    合格: 75,
    通过: 75,
    不及格: 50,
  };
  return map[rawScore.trim()] ?? null;
}

export function parseBuctGradesPayload(
  payload: unknown,
  officialGpaFromPage: number | null = null,
): {
  grades: BuctGradeItem[];
  officialGpa: number | null;
  weightedAverage: number | null;
  totalCredits: number;
} {
  const rec = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const rawList = buctRows(payload) ?? [];

  const grades: BuctGradeItem[] = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const row = rawList[i];
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const name = pickStr(item, 'kcmc', 'courseName', 'title');
    if (!name) continue;
    const rawCode = pickStr(item, 'kch', 'courseCode', 'kch_id');
    const courseId = rawCode && !isInternalHexId(rawCode) ? rawCode : `C${i + 1}`;
    const credits = Number(item.xf ?? item.credits ?? 0);
    const score = pickStr(item, 'cj', 'score', 'grade') || '--';
    const numericScore = parseNumericScore(score);
    const rawGp = Number(item.jd ?? item.point ?? item.grade_point);
    const gp = Number.isFinite(rawGp) ? Number(rawGp.toFixed(2)) : null;
    const xnm = pickStr(item, 'xnm', 'xnmmc');
    const xqm = pickStr(item, 'xqmmc', 'xqm');
    const semesterLabel = xnm
      ? `${xnm}${xqm ? `-${xqm === '3' ? '秋' : xqm === '12' ? '春' : xqm}` : ''}`
      : '已公布';

    grades.push({
      id: `buct-g-${i + 1}-${courseId}`,
      courseId,
      name,
      credits: Number.isFinite(credits) ? credits : 0,
      gp,
      score,
      numericScore,
      nature: pickStr(item, 'kcxzmc', 'kclbmc', 'nature'),
      teacher: pickStr(item, 'jsxm', 'teacher'),
      semesterLabel,
    });
  }

  // Deduplicate retakes keeping highest numeric score / GP per course
  const bestByCourse = new Map<string, BuctGradeItem>();
  for (const g of grades) {
    const key = g.name;
    const prev = bestByCourse.get(key);
    if (!prev || (g.numericScore ?? -1) > (prev.numericScore ?? -1)) {
      bestByCourse.set(key, g);
    }
  }

  let totalCredits = 0;
  let scoreWeightSum = 0;
  let scoreCreditSum = 0;
  let gpWeightSum = 0;
  let gpCreditSum = 0;

  for (const g of bestByCourse.values()) {
    if (g.credits > 0) {
      totalCredits += g.credits;
      if (g.numericScore !== null) {
        scoreWeightSum += g.numericScore * g.credits;
        scoreCreditSum += g.credits;
      }
      if (g.gp !== null) {
        gpWeightSum += g.gp * g.credits;
        gpCreditSum += g.credits;
      }
    }
  }

  const computedGpa =
    gpCreditSum > 0 ? Number((gpWeightSum / gpCreditSum).toFixed(2)) : null;
  const officialGpa =
    officialGpaFromPage !== null && Number.isFinite(officialGpaFromPage)
      ? Number(officialGpaFromPage.toFixed(2))
      : computedGpa;
  const weightedAverage =
    scoreCreditSum > 0 ? Number((scoreWeightSum / scoreCreditSum).toFixed(2)) : null;

  return {
    grades,
    officialGpa,
    weightedAverage,
    totalCredits: Number(totalCredits.toFixed(1)),
  };
}

function readExamTime(item: Record<string, unknown>) {
  const value = (...keys: string[]) => pickStr(item, ...keys).normalize('NFKC')
    .replace(/<[^>]+>|&nbsp;/gi, ' ').replace(/\s*:\s*/g, ':').trim();
  const raw = value('kssj','KSSJ','examTime','考试时间','kssjms','kssjsm');
  const day = value('ksrq','KSRQ','examDate','考试日期','rq');
  const from = value('kskssj','KSKSSJ','kssj1','startTime','开始时间');
  const until = value('ksjssj','KSJSSJ','jssj','JSSJ','kssj2','endTime','结束时间');
  const m = [day, raw, from, until].join(' ').match(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?!\d)/);
  let date = '';
  if (m) {
    const normalized = m.slice(1).map(n => n.padStart(2,'0')).join('-');
    if (formatIsoDate(new Date(+m[1], +m[2] - 1, +m[3])) === normalized) date = normalized;
  }
  // Match a complete clock including optional seconds. Never read mm:ss as hh:mm.
  const clocks = (text: string) => Array.from(
    text.matchAll(/(?:^|[^\d:])((?:[01]?\d|2[0-3]):[0-5]\d)(?::[0-5]\d)?(?![\d:])/g),
    hit => hit[1].padStart(5, '0'),
  );
  const range = clocks(raw);
  const startTime = clocks(from)[0] || range[0] || '';
  const endTime = clocks(until)[0] || range[1] || '';
  const end = startTime && endTime > startTime ? endTime : '';
  const originalTime = !date || !end ? [day, raw, from, until].filter(Boolean).join(' ').slice(0, 100) : '';
  return { date, startTime, endTime: end, originalTime };
}

export function orderBuctExams(exams: BuctExamItem[], now = new Date()): BuctExamItem[] {
  const today = formatIsoDate(now);
  const clock = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  const key = (e: BuctExamItem) => (e.date || '9999-12-31') + ' ' + (e.startTime || '99:99');
  return exams.map(e => ({
    ...e,
    finished: !!e.date && (e.date < today || (e.date === today && !!e.endTime && e.endTime <= clock)),
  })).sort((a,b) => key(a).localeCompare(key(b)));
}

export function parseBuctExamsPayload(
  payload: unknown,
  now: Date = new Date(),
): BuctExamItem[] {
  const rawList = buctRows(payload) ?? [];
  const exams: BuctExamItem[] = [];

  for (let i = 0; i < rawList.length; i += 1) {
    const row = rawList[i];
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const name = pickStr(item, 'kcmc', 'KCMC', 'courseName', '课程名称');
    if (!name) continue;
    const { date, startTime, endTime, originalTime } = readExamTime(item);
    const campus = pickStr(item, 'cdxqmc', 'xqmc', 'CDXQMC');
    const place = pickStr(item, 'cdmc', 'CDMC', 'ksdd', 'location', '考试地点');
    const location =
      campus && place && !place.includes(campus)
        ? `${campus} ${place}`
        : place || campus || '考场待教务公布';
    const seatNo = pickStr(item, 'zwh', 'ZWH', 'seatNo', '座位号');
    const type = pickStr(item, 'ksmc', 'KSMC', 'examType') || '考试';

    exams.push({
      id: `buct-exam-${i + 1}-${date || i}`,
      name,
      type,
      date,
      startTime,
      endTime,
      location,
      seatNo,
      ...(originalTime ? {originalTime} : {}),
      finished: false,
    });
  }

  return orderBuctExams(exams, now);
}

/**
 * Normalizes BUCT MEOL deadline strings (including Chinese dates like `2026年12月15日 23:59:59`)
 * into sortable `YYYY-MM-DD HH:mm` format while preserving labels like `不限`.
 */
export function normalizeBuctDeadline(raw: string): string {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const m = s.match(
    /(\d{4})[年\-/.](\d{1,2})[月\-/.](\d{1,2})日?(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2})?)?/,
  );
  if (!m) return s;
  const yyyy = m[1];
  const mm = m[2].padStart(2, '0');
  const dd = m[3].padStart(2, '0');
  if (m[4] !== undefined && m[5] !== undefined) {
    return `${yyyy}-${mm}-${dd} ${m[4].padStart(2, '0')}:${m[5]}`;
  }
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Parses BUCT Online (MEOL / THEOL) mobile task list JSON (`/mobile/stuUnDoTaskList.do`),
 * web fallback assignments (`hwtask.jsp` / `hwtask_blended.jsp`), and course/academic notices.
 */
export function parseBuctMeolBundle(bundle: {
  mobileTasks?: unknown;
  webAssignments?: unknown[];
  notices?: unknown[];
  jwNotices?: unknown[];
}): {
  homeworks: BuctHomeworkItem[];
  notices: BuctNoticeItem[];
} {
  const homeworks: BuctHomeworkItem[] = [];
  const seenHw = new Set<string>();

  // 1. Mobile JSON payload: { status: 1 | [1], datas: [{ courseId, courseName, reminderList*: [...] }] }
  const mt =
    bundle.mobileTasks && typeof bundle.mobileTasks === 'object'
      ? (bundle.mobileTasks as Record<string, unknown>)
      : null;
  const rawStatus = Array.isArray(mt?.status) ? mt?.status[0] : mt?.status;
  if (mt && Number(rawStatus) === 1 && Array.isArray(mt.datas)) {
    for (const cItem of mt.datas) {
      if (!cItem || typeof cItem !== 'object') continue;
      const cRec = cItem as Record<string, unknown>;
      const courseId = String(cRec.courseId ?? '').trim();
      const courseName = String(cRec.courseName ?? '').trim() || `课程 ${courseId}`;
      for (const [k, v] of Object.entries(cRec)) {
        if (!/^reminderList/i.test(k) || !Array.isArray(v)) continue;
        for (const task of v) {
          if (!task || typeof task !== 'object') continue;
          const tRec = task as Record<string, unknown>;
          const tid = String(tRec.id ?? '').trim();
          const title = String(tRec.title ?? '').trim();
          if (!title) continue;
          const isTest = Object.prototype.hasOwnProperty.call(tRec, 'expiredTime') ||
            Object.prototype.hasOwnProperty.call(tRec, 'examType');
          const kind: 'assignment' | 'online-test' = isTest ? 'online-test' : 'assignment';
          const deadline = normalizeBuctDeadline(
            String(isTest ? tRec.expiredTime ?? '' : tRec.deadline ?? ''),
          );
          const dedup = `${courseName}|${title}|${deadline}`;
          if (seenHw.has(dedup)) continue;
          seenHw.add(dedup);
          homeworks.push({
            id: `buct-hw-${tid || homeworks.length + 1}`,
            courseId,
            courseName,
            title,
            deadline,
            kind,
            status: 'pending',
            sourceUrl: isTest
              ? `https://course.buct.edu.cn/meol/common/question/test/student/stu_qtest_navigate.jsp?testId=${encodeURIComponent(tid)}`
              : `https://course.buct.edu.cn/meol/common/hw/student/hwtask.view.jsp?hwtid=${encodeURIComponent(tid)}`,
          });
        }
      }
    }
  }

  // 2. Web HTML assignments (hwtask.jsp / hwtask_blended.jsp / test list.jsp)
  for (const row of bundle.webAssignments ?? []) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const title = pickStr(r, 'title');
    if (!title) continue;
    const courseName = pickStr(r, 'courseName') || '北化在线课程';
    const deadline = normalizeBuctDeadline(pickStr(r, 'deadline'));
    const hwtid = pickStr(r, 'hwtid', 'id');
    const dedup = hwtid ? `hwtid:${hwtid}` : `${courseName}|${title}|${deadline}`;
    if (seenHw.has(dedup)) continue;
    seenHw.add(dedup);
    const explicitKind = pickStr(r, 'kind');
    const kind: 'assignment' | 'online-test' =
      explicitKind === 'online-test' || /测验|测试|考试/.test(title) ? 'online-test' : 'assignment';
    homeworks.push({
      id: `buct-web-hw-${hwtid || homeworks.length + 1}`,
      courseId: pickStr(r, 'courseId'),
      courseName,
      title,
      deadline,
      kind,
      status: 'pending',
      sourceUrl: pickStr(r, 'sourceUrl', 'detailUrl') || 'https://course.buct.edu.cn/meol/index.do',
    });
  }

  // Sort homeworks: nearest deadline first
  homeworks.sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));

  // 3. Notices (MEOL + JWGLXT)
  const notices: BuctNoticeItem[] = [];
  const seenNotice = new Set<string>();
  const addNotices = (list: unknown[] | undefined, source: 'meol' | 'jwglxt') => {
    for (const row of list ?? []) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      const title = pickStr(r, 'title');
      if (!title || seenNotice.has(title)) continue;
      seenNotice.add(title);
      notices.push({
        id: `buct-notice-${source}-${notices.length + 1}`,
        title,
        courseName: pickStr(r, 'courseName') || (source === 'jwglxt' ? '北化教务处' : '北化在线'),
        date: pickStr(r, 'date'),
        source,
        url: pickStr(r, 'url') || (source === 'jwglxt'
          ? 'https://jwglxt.buct.edu.cn/jwglxt/'
          : 'https://course.buct.edu.cn/meol/index.do'),
      });
    }
  };
  addNotices(bundle.notices, 'meol');
  addNotices(bundle.jwNotices, 'jwglxt');

  return { homeworks, notices };
}

export function daysUntilDate(dateStr: string, now: Date = new Date()): number | null {
  const m = String(dateStr || '').match(/(\d{4})[年\-/.](\d{1,2})[月\-/.](\d{1,2})/);
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

type StoredCourse = BuctNormalizedCourse & { id: string; tone: 'ink' | 'soft' };

/** Refresh only records managed by the BUCT importer. Preserve local courses and one-off exams. */
export function mergeBuctCourses(previous: StoredCourse[], courses: BuctNormalizedCourse[], replace = false): StoredCourse[] {
  if (!courses.length) return previous;
  const kept = replace ? [] : previous.filter(c =>
    !c.id.startsWith('buct-jw-') && !/^aura-course-(math|econ|cs|stat)$/.test(c.id));
  const key = (c: BuctNormalizedCourse) => [c.title, c.weekday, c.start, c.end, c.weeks, c.room].join('|');
  const seen = new Set(kept.map(key));
  const next = [...kept];
  for (const c of courses) {
    const id = key(c);
    if (seen.has(id)) continue;
    seen.add(id);
    next.push({ ...c, id: 'buct-jw-' + id, tone: next.length % 2 ? 'soft' : 'ink' });
  }
  return next;
}
