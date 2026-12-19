/**
 * Course import helpers.
 *
 * JSON/CSV/XLSX parsing and screenshot field extraction are pure functions so
 * they can be tested without a browser. Only `readCourseFile` touches the DOM.
 */

import { readSheet } from "read-excel-file/browser";

export type ImportedCourse = {
  title: string;
  teacher: string;
  room: string;
  weekday: number;
  start: string;
  end: string;
  weeks: string;
};

/** Standard Chinese university period-to-clock schedule fallback (1-12 节). */
const PERIOD_CLOCKS: Record<number, { start: string; end: string }> = {
  1: { start: "08:00", end: "08:45" },
  2: { start: "08:55", end: "09:40" },
  3: { start: "10:00", end: "10:45" },
  4: { start: "10:55", end: "11:40" },
  5: { start: "14:00", end: "14:45" },
  6: { start: "14:55", end: "15:40" },
  7: { start: "16:00", end: "16:45" },
  8: { start: "16:55", end: "17:40" },
  9: { start: "19:00", end: "19:45" },
  10: { start: "19:55", end: "20:40" },
  11: { start: "20:50", end: "21:35" },
  12: { start: "21:40", end: "22:20" },
};

/** Parse Chinese class periods like "1-2节", "第3至4节", "5,6节", or standalone "7-8" into HH:MM range. */
export function parsePeriodRange(value: unknown): { start: string; end: string } | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const withUnit = /(?:第\s*)?(\d{1,2})\s*(?:[-–—~～至到,，、]\s*(\d{1,2}))?\s*节/.exec(text);
  const standalone =
    !withUnit && !/[周月日:：]/.test(text)
      ? /^(\d{1,2})\s*(?:[-–—~～至到,，、]\s*(\d{1,2}))?$/.exec(text)
      : null;
  const match = withUnit ?? standalone;
  if (!match) return null;
  const p1 = Number(match[1]);
  const p2 = match[2] ? Number(match[2]) : p1;
  const startSlot = PERIOD_CLOCKS[p1];
  const endSlot = PERIOD_CLOCKS[Math.max(p1, p2)];
  if (!startSlot || !endSlot) return null;
  return { start: startSlot.start, end: endSlot.end };
}

/**
 * Deterministic parser for pasted Chinese university timetable lines.
 * Handles both explicit clocks ("高等数学 周一 08:00-09:40 教一101 1-16周")
 * and period notation ("算法导论 周三 第3-4节 计中302 陈老师 1-18周").
 */
export function coursesFromPastedText(rawText: string): CourseImportResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const courses: ImportedCourse[] = [];
  const warnings: string[] = [];

  for (const line of lines) {
    const weekdayMatch = /(?:星期|周|礼拜)\s*[一二三四五六日天1-7]/.exec(line);
    const weekday = weekdayMatch ? parseWeekday(weekdayMatch[0]) : null;
    const clockRange = parseTimeRange(line) ?? parsePeriodRange(line);
    if (!weekday || !clockRange) continue;

    const weeksMatch = /(?:第?\s*\d{1,2}\s*[-–—~～至到]\s*\d{1,2}\s*周(?:\s*[（(]?[单双]周?[)）])?|\d{1,2}(?:,\d{1,2})+\s*周)/.exec(line);
    const weeks = weeksMatch ? parseWeeks(weeksMatch[0]) : "1-16 周";

    const teacherMatch = /([\u4e00-\u9fa5]{2,4})(?:老师|教授|讲师|副教授)/.exec(line);
    const teacher = teacherMatch ? teacherMatch[0] : "";

    // Strip extracted metadata to isolate title and room cleanly
    let remainder = line
      .replace(weekdayMatch?.[0] ?? "", " ")
      .replace(/(\d{1,2}\s*[:：]\s*\d{2})\s*(?:-|–|—|~|～|至|到)\s*(\d{1,2}\s*[:：]\s*\d{2})/g, " ")
      .replace(/(?:第\s*)?\d{1,2}\s*(?:[-–—~～至到,，、]\s*\d{1,2})?\s*节/g, " ")
      .replace(weeksMatch?.[0] ?? "", " ")
      .replace(teacher, " ")
      .replace(/[()（）【】[\]|｜,，;；\t]+/g, " ")
      .trim();

    const roomMatch = /((?:主楼|教[一二三四五六七八九十\d]+|一教|二教|三教|四教|教学楼|阶梯|实验[楼中心室]*|计中|外文楼|理教|综[合楼]*|逸夫[楼馆]*|图书馆|线上|腾讯会议)[A-Za-z0-9\-\u4e00-\u9fa5]{0,8}|[A-Z]{1,3}[- ]?\d{2,4})/.exec(
      remainder,
    );
    const room = roomMatch ? roomMatch[0].trim() : "";
    if (room) {
      remainder = remainder.replace(room, " ").trim();
    }

    const tokens = remainder.split(/\s+/).filter(Boolean);
    const title = tokens.join(" ").trim();
    if (!title) continue;

    const startMinutes = Number(clockRange.start.slice(0, 2)) * 60 + Number(clockRange.start.slice(3));
    const endMinutes = Number(clockRange.end.slice(0, 2)) * 60 + Number(clockRange.end.slice(3));
    if (endMinutes <= startMinutes) continue;

    courses.push({
      title,
      teacher,
      room,
      weekday,
      start: clockRange.start,
      end: clockRange.end,
      weeks,
    });
  }

  if (lines.length > 0 && courses.length === 0) {
    warnings.push("未识别到有效课程，请确认每行包含课程名、星期和时段（如：高等数学 周一 1-2节 教一101）");
  } else if (courses.length < lines.length) {
    warnings.push(`已跳过 ${lines.length - courses.length} 行非课表或缺少时间的文本`);
  }

  return { courses, warnings };
}

export type CourseImportResult = {
  courses: ImportedCourse[];
  warnings: string[];
};

const WEEKDAY_ALIASES: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7,
  "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
  mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5, sat: 6, saturday: 6, sun: 7, sunday: 7,
};

const TITLE_KEYS = ["课程名称", "课程名", "课程", "名称", "title", "name", "course", "coursename", "course_name"];
const TEACHER_KEYS = ["教师", "老师", "任课教师", "teacher", "instructor"];
const ROOM_KEYS = ["地点", "教室", "上课地点", "location", "room", "classroom", "place"];
const WEEKDAY_KEYS = ["星期", "周几", "星期几", "weekday", "day", "week"];
const START_KEYS = ["开始时间", "开始", "上课时间", "start", "starttime", "start_time"];
const END_KEYS = ["结束时间", "结束", "下课时间", "end", "endtime", "end_time"];
const TIME_KEYS = ["时间", "time", "timerange", "time_range"];
const PERIOD_KEYS = ["节次", "课节", "第几节", "periods", "period", "section", "sections"];
const WEEKS_KEYS = ["周次", "上课周次", "weeks", "weekrange", "week_range"];

function normalizeKey(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_\-:：()（）]/g, "");
}

function matchesKey(key: string, aliases: string[]) {
  return aliases.some((alias) => key === normalizeKey(alias));
}

function isBlank(value: unknown) {
  return value === null || value === undefined || String(value).trim() === "";
}


/** Accept 周一/星期一/礼拜一/1/Mon and return 1–7, or null. */
export function parseWeekday(value: unknown): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const chinese = /(?:周|星期|礼拜)\s*([一二三四五六日天1-7])/.exec(text);
  if (chinese) return WEEKDAY_ALIASES[chinese[1]] ?? null;
  const normalized = text.toLowerCase().replace(/\s/g, "");
  if (WEEKDAY_ALIASES[normalized]) return WEEKDAY_ALIASES[normalized];
  const number = /^([1-7])$/.exec(normalized);
  return number ? Number(number[1]) : null;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

/** Normalize "8:00", "08：00", Excel day fractions and Date cells to HH:MM. */
export function parseClock(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // read-excel-file builds dates in UTC, so local getters would shift a
    // time-only cell by the machine's UTC offset.
    return `${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}`;
  }
  if (typeof value === "number" && value >= 0 && value < 1) {
    // Excel stores times as a fraction of a day. Round to the nearest minute
    // and reject the 24:00 edge that rounding can produce.
    const minutes = Math.min(23 * 60 + 59, Math.round(value * 24 * 60));
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }
  const match = /(\d{1,2})\s*[:：]\s*(\d{2})/.exec(String(value ?? ""));
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${pad(hours)}:${pad(minutes)}`;
}

/** Parse "08:00-09:40", "8:00~9:40" or "08:00 至 09:40". */
export function parseTimeRange(value: unknown): { start: string; end: string } | null {
  const text = String(value ?? "");
  const match = /(\d{1,2}\s*[:：]\s*\d{2})\s*(?:-|–|—|~|～|至|到)\s*(\d{1,2}\s*[:：]\s*\d{2})/.exec(text);
  if (!match) return null;
  const start = parseClock(match[1]);
  const end = parseClock(match[2]);
  return start && end ? { start, end } : null;
}

/** Normalize "1-16" / "第1至16周" / "1,3,5" to the app's weeks string. */
export function parseWeeks(value: unknown): string {
  // Clocks and full dates in the same sentence are not week numbers.
  const text = String(value ?? "")
    .replace(/\d{4}\s*[-年./]\s*\d{1,2}\s*[-月./]\s*\d{1,2}\s*日?/g, " ")
    .replace(/\d{1,2}\s*[:：]\s*\d{2}/g, " ")
    .trim();
  if (!text) return "1-16 周";
  const range = /(?:^|\D)(\d{1,2})\s*(?:-|–|—|~|～|至|到)\s*(\d{1,2})(?:\D|$)/.exec(text);
  if (range) {
    const start = Number(range[1]);
    const end = Number(range[2]);
    if (start >= 1 && end <= 30 && start < end) return `${start}-${end} 周`;
  }
  const numbers = text
    .split(/\D+/)
    .filter((token) => token.length > 0 && token.length <= 2)
    .map(Number)
    .filter((week) => week >= 1 && week <= 30);
  if (numbers.length === 1) return `${numbers[0]} 周`;
  if (numbers.length > 1) return `${numbers.join(",")} 周`;
  return "1-16 周";
}

function buildCourse(values: Record<string, unknown>): ImportedCourse | null {
  const title = String(values.title ?? "").trim();
  if (!title) return null;
  const weekday = parseWeekday(values.weekday);
  const start = parseClock(values.start);
  const end = parseClock(values.end);
  const range =
    parseTimeRange(values.time) ??
    (start && end ? { start, end } : null) ??
    parsePeriodRange(values.time) ??
    parsePeriodRange(values.periods);
  if (!weekday || !range) return null;
  // Compare as minutes: "09:40" < "10:00" is false lexicographically for
  // different hour widths, and end must be strictly after start.
  const startMinutes = Number(range.start.slice(0, 2)) * 60 + Number(range.start.slice(3));
  const endMinutes = Number(range.end.slice(0, 2)) * 60 + Number(range.end.slice(3));
  if (endMinutes <= startMinutes) return null;
  return {
    title,
    teacher: String(values.teacher ?? "").trim(),
    room: String(values.room ?? "").trim(),
    weekday,
    start: range.start,
    end: range.end,
    weeks: parseWeeks(values.weeks),
  };
}

/** Map one spreadsheet/CSV/JSON row using header aliases. */
export function courseFromRow(row: Record<string, unknown>): ImportedCourse | null {
  const values: Record<string, unknown> = {};
  for (const [rawKey, rawValue] of Object.entries(row)) {
    const key = normalizeKey(rawKey);
    if (isBlank(rawValue)) continue;
    if (matchesKey(key, TITLE_KEYS)) values.title = rawValue;
    else if (matchesKey(key, TEACHER_KEYS)) values.teacher = rawValue;
    else if (matchesKey(key, ROOM_KEYS)) values.room = rawValue;
    else if (matchesKey(key, WEEKDAY_KEYS)) values.weekday = rawValue;
    else if (matchesKey(key, START_KEYS)) values.start = rawValue;
    else if (matchesKey(key, END_KEYS)) values.end = rawValue;
    else if (matchesKey(key, TIME_KEYS)) values.time = rawValue;
    else if (matchesKey(key, PERIOD_KEYS)) values.periods = rawValue;
    else if (matchesKey(key, WEEKS_KEYS)) values.weeks = rawValue;
  }
  // Positional fallback: title, weekday, start, end, room, teacher, weeks.
  if (!values.title) {
    const positional = Object.values(row);
    values.title = positional[0];
    values.weekday ??= positional[1];
    values.start ??= positional[2];
    values.end ??= positional[3];
    values.room ??= positional[4];
    values.teacher ??= positional[5];
    values.weeks ??= positional[6];
  }
  return buildCourse(values);
}

/** Parse a JSON array, a `{ courses: [...] }` object, or a single course object. */
export function coursesFromJson(input: unknown): CourseImportResult {
  const warnings: string[] = [];
  const rows = Array.isArray(input)
    ? input
    : input && typeof input === "object" && Array.isArray((input as { courses?: unknown }).courses)
      ? (input as { courses: unknown[] }).courses
      : input && typeof input === "object"
        ? [input]
        : [];
  const courses = rows
    .map((row) => (row && typeof row === "object" ? courseFromRow(row as Record<string, unknown>) : null))
    .filter((course): course is ImportedCourse => course !== null);
  if (courses.length < rows.length) {
    warnings.push(`${rows.length - courses.length} 行缺少课程名、星期或时间，已跳过`);
  }
  return { courses, warnings };
}

/** Minimal RFC 4180 parser: quoted cells, escaped quotes, CRLF, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

/** Build courses from a header row plus data rows. */
export function coursesFromTable(rows: unknown[][]): CourseImportResult {
  const warnings: string[] = [];
  if (rows.length < 2) {
    return { courses: [], warnings: ["表格至少需要一行表头和一行课程"] };
  }
  const header = rows[0].map((cell) => String(cell ?? "").trim());
  const knownHeader = header.some((cell) => {
    const key = normalizeKey(cell);
    return [...TITLE_KEYS, ...WEEKDAY_KEYS, ...TIME_KEYS, ...PERIOD_KEYS, ...START_KEYS].some((alias) =>
      matchesKey(key, [alias]),
    );
  });
  if (!knownHeader) {
    warnings.push("未识别到表头，按“课程名、星期、开始、结束、地点”的列顺序解析");
  }
  const courses: ImportedCourse[] = [];
  for (const row of rows.slice(1)) {
    const record: Record<string, unknown> = {};
    header.forEach((key, index) => {
      record[key || `column_${index}`] = row[index];
    });
    const course = courseFromRow(record);
    if (course) courses.push(course);
  }
  if (courses.length < rows.length - 1) {
    warnings.push(`${rows.length - 1 - courses.length} 行缺少课程名、星期或时间，已跳过`);
  }
  return { courses, warnings };
}

export function coursesFromCsv(text: string): CourseImportResult {
  return coursesFromTable(parseCsv(text));
}

/** Read a .json/.csv/.xlsx file chosen in the browser. */
export async function readCourseFile(file: File): Promise<CourseImportResult> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (extension === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return { courses: [], warnings: ["JSON 文件格式不正确"] };
    }
    return coursesFromJson(parsed);
  }
  if (extension === "csv") {
    return coursesFromCsv(await file.text());
  }
  if (extension === "xlsx" || extension === "xls") {
    try {
      const rows = (await readSheet(file)) as unknown[][];
      return coursesFromTable(rows);
    } catch {
      return { courses: [], warnings: ["无法读取这个 Excel 文件，请另存为 .xlsx 后重试"] };
    }
  }
  return { courses: [], warnings: ["暂不支持该文件类型，请选择 JSON、CSV 或 XLSX"] };
}

