import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  buctRows,
  parseBuctExamsPayload,
  parseBuctGradesPayload,
  parseBuctMeolBundle,
  parseBuctSchedulePayload,
  type BuctExamItem,
  type BuctGradeItem,
  type BuctHomeworkItem,
  type BuctNormalizedCourse,
  type BuctNoticeItem,
  type BuctStudentProfile,
} from './buctParsers';

export const BUCT_CAS_LOGIN_URL =
  'https://sidportal.buct.edu.cn/login?service=https%3A%2F%2Fjwglxt.buct.edu.cn%2Fsso%2Fjziotlogin';
export const BUCT_JWGLXT_URL = 'https://jwglxt.buct.edu.cn/jwglxt/xtgl/index_initMenu.html';
export const BUCT_MEOL_URL = 'https://course.buct.edu.cn/meol/index.do';
export const BUCT_MEOL_SSO_URL = 'https://course.buct.edu.cn/meol/homepage/common/sso_login.jsp';
export const BUCT_WEBVPN_URL = 'https://w.buct.edu.cn/';

export type BuctNetworkMode = 'direct' | 'webvpn';

interface BuctPortalPluginInterface {
  getSessionStatus(): Promise<{
    connected: boolean;
    hasWebCookie: boolean;
    username: string;
    networkMode: BuctNetworkMode;
    webVpnJwReady?: boolean;
    webVpnMeolReady?: boolean;
    lastAuthTs: number;
  }>;
  logout(): Promise<{ cleared: boolean }>;
  loginWithCredentials(opts: {
    username: string;
    password: string;
    networkMode: BuctNetworkMode;
  }): Promise<{
    closed: boolean;
    authenticated: boolean;
    jwReady?: boolean;
    lastUrl: string;
    networkMode: BuctNetworkMode;
  }>;
  openPortalWebView(opts: {
    url: string;
    title?: string;
    networkMode?: BuctNetworkMode;
    loginFlow?: boolean;
  }): Promise<{
    closed: boolean;
    authenticated?: boolean;
    lastUrl: string;
    networkMode?: BuctNetworkMode;
  }>;
  syncJwglxtBundle(opts?: { networkMode?: BuctNetworkMode; includeSchedule: boolean; includeAcademic: boolean }): Promise<{
    ok?: boolean;
    needsInteractiveLogin?: boolean;
    message?: string;
    xnm?: string;
    xqm?: string;
    currentWeek?: number | null;
    homeProfile?: Record<string, unknown>;
    officialGpa?: number | null;
    schedulePayload?: unknown;
    scheduleError?: string;
    gradesPayload?: unknown;
    examsPayload?: unknown;
    jwNotices?: unknown[];
  }>;
  syncMeolBundle(opts?: { networkMode?: BuctNetworkMode }): Promise<{
    ok?: boolean;
    needsInteractiveLogin?: boolean;
    serverMaintenance?: boolean;
    httpStatus?: number;
    message?: string;
    mobileTasks?: unknown;
    courses?: unknown[];
    webAssignments?: unknown[];
    notices?: unknown[];
  }>;
}

const BuctPortalNative = registerPlugin<BuctPortalPluginInterface>('BuctPortal');

export interface BuctCampusSnapshot {
  connected: boolean;
  demoMode: boolean;
  networkMode: BuctNetworkMode;
  lastSyncedAt: string;
  semesterName: string;
  semesterStart: string;
  syncedCourseCount: number;
  autoSchedule?: boolean;
  autoAcademic?: boolean;
  awaitingData?: boolean;
  owner?: string;
  scheduleMessage?: string;
  examMessage?: string;
  profile: BuctStudentProfile;
  officialGpa: number | null;
  weightedAverage: number | null;
  totalCredits: number;
  grades: BuctGradeItem[];
  exams: BuctExamItem[];
  homeworks: BuctHomeworkItem[];
  notices: BuctNoticeItem[];
  meolStatusMessage?: string;
}

const STORAGE_KEY = 'unix_buct_campus_snapshot_v1';

export function isBuctNativeAndroid(): boolean {
  return Capacitor.isNativePlatform();
}

/** Clean native snapshot on Android APK — zero hardcoded demo bleed. */
export function createNativeEmptyBuctSnapshot(): BuctCampusSnapshot {
  return {
    connected: false,
    demoMode: false,
    networkMode: 'direct',
    lastSyncedAt: '',
    semesterName: '当前学期',
    semesterStart: '',
    syncedCourseCount: 0,
    profile: {
      name: '',
      studentNo: '',
      college: '北京化工大学',
      major: '正方教务 + 北化在线',
      className: '',
      gradeYear: '',
      campus: '昌平 / 朝阳校区',
    },
    officialGpa: null,
    weightedAverage: null,
    totalCredits: 0,
    grades: [],
    exams: [],
    homeworks: [],
    notices: [],
  };
}

/** Web preview demo snapshot (never used on real Android APK). */
export function createStarterBuctSnapshot(): BuctCampusSnapshot {
  if (isBuctNativeAndroid()) {
    return createNativeEmptyBuctSnapshot();
  }
  return {
    connected: false,
    demoMode: true,
    networkMode: 'direct',
    lastSyncedAt: '',
    semesterName: '2026-2027 秋（第1学期）',
    semesterStart: '2026-08-31',
    syncedCourseCount: 0,
    profile: {
      name: '北化同学（未绑定认证）',
      studentNo: '请登录统一认证',
      college: '北京化工大学',
      major: '支持正方教务 + 北化在线 MEOL',
      className: '',
      gradeYear: '2025',
      campus: '昌平校区',
    },
    officialGpa: 3.79,
    weightedAverage: 89.4,
    totalCredits: 58.5,
    grades: [
      {
        id: 'buct-demo-g1',
        courseId: 'CHE20101T',
        name: '化工原理 A',
        credits: 4.5,
        gp: 4.0,
        score: '94',
        numericScore: 94,
        nature: '专业核心',
        teacher: '王建国',
        semesterLabel: '2025-秋',
      },
      {
        id: 'buct-demo-g2',
        courseId: 'CHM20204C',
        name: '物理化学（上）',
        credits: 4.0,
        gp: 3.8,
        score: '90',
        numericScore: 90,
        nature: '学科基础',
        teacher: '李清照',
        semesterLabel: '2025-秋',
      },
      {
        id: 'buct-demo-g3',
        courseId: 'CST20402T',
        name: '数据结构与算法',
        credits: 3.5,
        gp: 3.7,
        score: '88',
        numericScore: 88,
        nature: '专业必修',
        teacher: '赵明辉',
        semesterLabel: '2025-秋',
      },
    ],
    exams: [
      {
        id: 'buct-demo-e1',
        name: '物理化学（上）',
        type: '期末考试',
        date: '2026-12-16',
        startTime: '08:30',
        endTime: '10:30',
        location: '昌平校区 教学楼 A302',
        seatNo: '24',
        finished: false,
      },
      {
        id: 'buct-demo-e2',
        name: '化工原理 A',
        type: '期末考试',
        date: '2026-12-21',
        startTime: '14:00',
        endTime: '16:00',
        location: '昌平校区 教学楼 B108',
        seatNo: '11',
        finished: false,
      },
    ],
    homeworks: [
      {
        id: 'buct-demo-hw1',
        courseId: '10421',
        courseName: '物理化学（上）',
        title: '第六章 相平衡计算作业（附手写推导 PDF）',
        deadline: '2026-12-12 23:55',
        kind: 'assignment',
        status: 'pending',
        sourceUrl: BUCT_MEOL_URL,
      },
      {
        id: 'buct-demo-hw2',
        courseId: '10488',
        courseName: '数据结构与算法',
        title: '实验三：最短路径与最小生成树源码提交',
        deadline: '2026-12-14 22:00',
        kind: 'assignment',
        status: 'pending',
        sourceUrl: BUCT_MEOL_URL,
      },
      {
        id: 'buct-demo-hw3',
        courseId: '10390',
        courseName: '化工原理 A',
        title: '传热单元操作阶段在线测验',
        deadline: '2026-12-15 20:00',
        kind: 'online-test',
        status: 'pending',
        sourceUrl: BUCT_MEOL_URL,
      },
    ],
    notices: [
      {
        id: 'buct-demo-n1',
        title: '关于本周四《物理化学》习题课调至教楼 C201 的通知',
        courseName: '物理化学（上）',
        date: '2026-12-09',
        source: 'meol',
        url: BUCT_MEOL_URL,
      },
      {
        id: 'buct-demo-n2',
        title: '2026-2027学年秋季学期期末考试缓考与考场安排通知',
        courseName: '北化教务处',
        date: '2026-12-08',
        source: 'jwglxt',
        url: BUCT_JWGLXT_URL,
      },
    ],
  };
}

function createWebPreviewBuctCourses(): BuctNormalizedCourse[] {
  return [
    {
      title: '化工原理 A',
      teacher: '王建国',
      room: '昌平校区 教楼 A204',
      weekday: 1,
      start: '08:00',
      end: '09:35',
      weeks: '1-16 周',
      courseCode: 'CHE20101T',
    },
    {
      title: '物理化学（上）',
      teacher: '李清照',
      room: '昌平校区 教楼 B306',
      weekday: 2,
      start: '09:50',
      end: '11:30',
      weeks: '1-16 周',
      courseCode: 'CHM20204C',
    },
    {
      title: '数据结构与算法',
      teacher: '赵明辉',
      room: '昌平校区 实验楼 C402',
      weekday: 3,
      start: '13:00',
      end: '14:35',
      weeks: '1-16 周',
      courseCode: 'CST20402T',
    },
    {
      title: '有机化学实验',
      teacher: '周敏',
      room: '昌平校区 化实楼 208',
      weekday: 4,
      start: '13:00',
      end: '15:30',
      weeks: '3-15 周',
      courseCode: 'CHM20112L',
    },
    {
      title: '大学物理（二）',
      teacher: '陈启明',
      room: '昌平校区 教楼 A108',
      weekday: 5,
      start: '08:00',
      end: '09:35',
      weeks: '1-16 周',
      courseCode: 'PHY10202C',
    },
  ];
}

type SnapshotListener = (snapshot: BuctCampusSnapshot) => void;
const snapshotListeners = new Set<SnapshotListener>();

type OpenLoginListener = () => void;
const openLoginListeners = new Set<OpenLoginListener>();

export function requestOpenBuctLogin(): void {
  openLoginListeners.forEach((fn) => fn());
}

export function subscribeOpenBuctLogin(fn: OpenLoginListener): () => void {
  openLoginListeners.add(fn);
  return () => openLoginListeners.delete(fn);
}

export function subscribeBuctSnapshot(fn: SnapshotListener): () => void {
  snapshotListeners.add(fn);
  return () => snapshotListeners.delete(fn);
}

export function loadBuctSnapshot(): BuctCampusSnapshot {
  if (typeof window === 'undefined') return createStarterBuctSnapshot();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createStarterBuctSnapshot();
    const parsed = JSON.parse(raw) as Partial<BuctCampusSnapshot>;
    const base = createStarterBuctSnapshot();
    const merged: BuctCampusSnapshot = {
      ...base,
      ...parsed,
      profile: { ...base.profile, ...(parsed.profile ?? {}) },
      grades: Array.isArray(parsed.grades) ? parsed.grades : base.grades,
      exams: Array.isArray(parsed.exams) ? parsed.exams : base.exams,
      homeworks: Array.isArray(parsed.homeworks) ? parsed.homeworks : base.homeworks,
      notices: Array.isArray(parsed.notices) ? parsed.notices : base.notices,
    };
    if (isBuctNativeAndroid()) {
      // 0.1.1 sometimes saved the student identity but aborted before setting
      // connected. Allow a silent recovery without claiming the login is valid.
      if (!merged.connected && !merged.demoMode && merged.profile.studentNo &&
          merged.awaitingData === undefined && !merged.owner) {
        merged.awaitingData = true;
        merged.owner = 'guest-local';
        merged.autoSchedule = true;
      }
      // Older builds only wrote examMessage after requesting academic data.
      merged.autoAcademic ??= !!merged.examMessage || merged.exams.length > 0 || merged.grades.length > 0;
      if (merged.profile.name.includes('未绑定')) merged.profile.name = '';
      if (merged.profile.studentNo.includes('请登录')) merged.profile.studentNo = '';
      if (/^2026-(?:10|11|12)-/.test(merged.semesterStart)) {
        merged.semesterStart = '2026-08-31';
      }
    }
    return merged;
  } catch {
    return createStarterBuctSnapshot();
  }
}

export function saveBuctSnapshot(next: BuctCampusSnapshot): BuctCampusSnapshot {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  snapshotListeners.forEach((fn) => fn(next));
  return next;
}

// Discard late results after logout, account changes or a change of network.
let sessionGeneration = 0;
let syncSerial = 0;
let lastAttempt = 0;
let loginInProgress = false;

export function canAutoSyncBuct(owner: string, startup: boolean): boolean {
  const state = loadBuctSnapshot();
  return !loginInProgress && (state.connected || !!state.awaitingData) && !state.demoMode && state.autoSchedule === true &&
    state.owner === owner && ((startup && lastAttempt === 0) || Date.now() - lastAttempt >= 5 * 60_000);
}

function beginLogin() {
  sessionGeneration++;
  loginInProgress = true;

}

export function setBuctNetworkMode(mode: BuctNetworkMode): BuctCampusSnapshot {
  const cur = loadBuctSnapshot();
  if (cur.networkMode !== mode) sessionGeneration++;
  return saveBuctSnapshot({ ...cur, networkMode: mode });
}

export async function loginBuctWithCredentials(params: {
  username: string;
  password: string;
  networkMode: BuctNetworkMode;
}): Promise<{ authenticated: boolean; networkMode: BuctNetworkMode }> {
  const cleanUser = params.username.trim();
  if (!cleanUser || !params.password) {
    throw new Error('请输入北化学号与统一身份认证密码');
  }
  if (!isBuctNativeAndroid()) {
    const cur = loadBuctSnapshot();
    saveBuctSnapshot({
      ...cur,
      connected: true,
      demoMode: true,
      networkMode: params.networkMode,
      profile: {
        ...cur.profile,
        name: '林化北',
        studentNo: cleanUser,
        college: '化学工程学院',
        major: '化学工程与工艺',
        className: '化工2503',
        campus: '昌平校区',
      },
    });
    return { authenticated: true, networkMode: params.networkMode };
  }

  beginLogin();
  try {
    const res = await BuctPortalNative.loginWithCredentials({ ...params, username: cleanUser });
    if (!res.authenticated) throw new Error('未完成教务认证，请进入教务首页后点「完成并同步」');
    if (loadBuctSnapshot().profile.studentNo !== cleanUser) {
      const fresh = createNativeEmptyBuctSnapshot();
      fresh.profile.studentNo = cleanUser;
      saveBuctSnapshot({ ...fresh, networkMode: params.networkMode });
    }
    return { authenticated: true, networkMode: params.networkMode };
  } finally {
    loginInProgress = false;
  }
}

export async function openOfficialBuctWebView(
  url = BUCT_CAS_LOGIN_URL,
  title = '北京化工大学 · 统一身份认证',
  networkMode: BuctNetworkMode = 'direct',
  loginFlow = false,
): Promise<{ closed: boolean; lastUrl: string; authenticated?: boolean }> {
  if (isBuctNativeAndroid()) {
    if (loginFlow) beginLogin();
    try {
      const res = await BuctPortalNative.openPortalWebView({ url, title, networkMode, loginFlow });
      if (loginFlow && !res.authenticated) throw new Error('未完成登录，请在网页中进入教务系统后再同步');
      return res;
    } finally {
      if (loginFlow) loginInProgress = false;
    }
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return { closed: true, lastUrl: url };
}

export async function logoutBuctPortal(): Promise<void> {
  sessionGeneration++;
  if (isBuctNativeAndroid()) {
    await BuctPortalNative.logout().catch(() => undefined);
  }
  saveBuctSnapshot(createStarterBuctSnapshot());
}

export interface BuctFullSyncResult {
  snapshot: BuctCampusSnapshot;
  courses: BuctNormalizedCourse[];
  semesterStart: string;
  warnings: string[];
  needsInteractiveLogin?: boolean;
}

export async function syncAllBuctData(options: {
  includeSchedule?: boolean;
  includeAcademic?: boolean;
  includeMeol?: boolean;
  networkMode?: BuctNetworkMode;
  fallbackName?: string;
  owner?: string;
  autoSchedule?: boolean;
  officialLogin?: boolean;
} = {}): Promise<BuctFullSyncResult> {
  const cur = loadBuctSnapshot();
  const {
    includeSchedule = true,
    includeAcademic = true,
    includeMeol = true,
    networkMode = cur.networkMode,
    fallbackName = '',
  } = options;
  const warnings: string[] = [];
  const generation = sessionGeneration;
  const serial = includeSchedule || includeAcademic ? ++syncSerial : null;
  if (includeSchedule) lastAttempt = Date.now();
  function checkSession() {
    if (generation !== sessionGeneration || (serial !== null && serial !== syncSerial)) {
      throw new Error('本次同步已取消');
    }
  }

  if (!isBuctNativeAndroid()) {
    const courses = includeSchedule ? createWebPreviewBuctCourses() : [];
    const nowLabel = new Date().toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const next = saveBuctSnapshot({
      ...cur,
      connected: true,
      demoMode: true,
      networkMode,
      lastSyncedAt: `今天 ${nowLabel}`,
      syncedCourseCount: courses.length || cur.syncedCourseCount,
      profile: {
        ...cur.profile,
        name: cur.profile.name.includes('未绑定') ? '北化同学' : cur.profile.name,
        studentNo: cur.profile.studentNo.includes('请登录') ? '2025160000' : cur.profile.studentNo,
        college: cur.profile.college === '北京化工大学' ? '化学工程学院' : cur.profile.college,
        major: cur.profile.major.includes('MEOL') ? '化学工程与工艺' : cur.profile.major,
      },
    });
    return {
      snapshot: next,
      courses,
      semesterStart: next.semesterStart,
      warnings: ['当前为 Web 预览演示同步；Android 真机直连北化正方教务与北化在线 MEOL'],
    };
  }

  let next: BuctCampusSnapshot = {
    ...cur,
    demoMode: false,
    networkMode,
  };
  // These options describe the user's choice after pressing Done. Keep them
  // even if the first data request fails so that a retry does not require login.
  if (options.owner) next.owner = options.owner;
  if (options.autoSchedule !== undefined) Object.assign(next, {autoSchedule: options.autoSchedule, autoAcademic: includeAcademic});
  if (options.owner && !next.connected) next.awaitingData = true;
  let courses: BuctNormalizedCourse[] = [];
  let needsInteractiveLogin = false;
  let jwReceived = false;
  let jwNotices: unknown[] = [];

  // 1. Zhengfang V9 (jwglxt.buct.edu.cn/jwglxt/)
  if (includeSchedule || includeAcademic) {
    try {
      const jw = await BuctPortalNative.syncJwglxtBundle({ networkMode, includeSchedule, includeAcademic });
      checkSession();
      if (jw.needsInteractiveLogin) {
        needsInteractiveLogin = true;
        next.connected = false;
        next.awaitingData = false;
        warnings.push(jw.message || '正方教务需要完成统一身份认证');
      } else {
        if (jw.ok !== true || !(jw.schedulePayload || jw.gradesPayload || jw.examsPayload)) {
          throw new Error(jw.message || '未能读取教务数据，已保留上次结果');
        }
        jwReceived = true;
        if (options.officialLogin) {
          const id = parseBuctSchedulePayload(jw.schedulePayload, '', '', jw.homeProfile).profile.studentNo;
          if (id && id !== cur.profile.studentNo) next = { ...createNativeEmptyBuctSnapshot(), networkMode };
        }
        if (options.owner) next.owner = options.owner;
        if (options.autoSchedule !== undefined) Object.assign(next, {autoSchedule: options.autoSchedule, autoAcademic: includeAcademic});
        if (includeSchedule && jw.schedulePayload) {
          const parsedSch = parseBuctSchedulePayload(
            jw.schedulePayload,
            jw.xnm || '',
            jw.xqm || '',
            jw.homeProfile,
            next.profile.name || fallbackName,
            next.profile.studentNo,
            typeof jw.currentWeek === 'number' ? jw.currentWeek : null,
          );
          if (parsedSch.courses.length > 0) {
            courses = parsedSch.courses;
            next.syncedCourseCount = parsedSch.courses.length;
          }
          if (parsedSch.courses.length || parsedSch.profile.studentNo) next.profile = {
            ...next.profile,
            ...parsedSch.profile,
            name: parsedSch.profile.name || next.profile.name,
            studentNo: parsedSch.profile.studentNo || next.profile.studentNo,
          };
          if (courses.length && parsedSch.semesterName) next.semesterName = parsedSch.semesterName;
          if (courses.length && parsedSch.semesterStart) next.semesterStart = parsedSch.semesterStart;
        }
        if (includeSchedule && !courses.length) {
          warnings.push(jw.scheduleError ? '课表未更新（' + jw.scheduleError + '），原课表已保留' : '未读取到有效课表，原课表已保留');
        }
        if (includeAcademic && !jw.gradesPayload) warnings.push('成绩读取失败，已保留上次结果');
        if (includeAcademic && jw.gradesPayload) {
          const parsedGrades = parseBuctGradesPayload(
            jw.gradesPayload,
            jw.officialGpa ?? null,
          );
          if (parsedGrades.grades.length > 0) {
            next.grades = parsedGrades.grades;
            next.weightedAverage = parsedGrades.weightedAverage;
            next.totalCredits = parsedGrades.totalCredits;
          }
          if (parsedGrades.officialGpa !== null) {
            next.officialGpa = parsedGrades.officialGpa;
          }
        }
        if (includeAcademic) {
          const payload = jw.examsPayload;
          const rows = buctRows(payload);
          const exams = parseBuctExamsPayload(payload);
          if (Array.isArray(rows) && (!rows.length || exams.length)) {
            next.exams = exams;
            next.examMessage = exams.length < rows.length ? '部分考试记录格式不完整，请在教务系统核对' : '';
          } else {
            next.examMessage = '考试安排读取失败，已保留上次结果';
            warnings.push(next.examMessage);
          }
        }
        if (Array.isArray(jw.jwNotices)) {
          jwNotices = jw.jwNotices;
        }
        next.connected = true;
        next.awaitingData = false;
      }
    } catch (err) {
      checkSession();
      warnings.push(err instanceof Error ? `北化教务同步：${err.message}` : '北化教务同步暂未完成');
    }
  }

  if (includeSchedule) next.scheduleMessage = courses.length ? '' : warnings[0];
  if (includeAcademic && !jwReceived && warnings.length) next.examMessage = warnings[0];

  // 2. BUCT Online / MEOL (course.buct.edu.cn/meol/)
  if (includeMeol) {
    try {
      const meol = await BuctPortalNative.syncMeolBundle({ networkMode });
      if (meol.serverMaintenance || (meol.ok === false && !meol.needsInteractiveLogin)) {
        const msg =
          meol.message ||
          '北化在线（course.buct.edu.cn）服务端当前返回 HTTP 500 维护/故障，稍后点作业卡片刷新即可';
        next.meolStatusMessage = msg;
        warnings.push(msg);
      } else if (meol.needsInteractiveLogin) {
        next.meolStatusMessage = '北化在线会话未就绪，可点上方「北化在线」登录一次后刷新作业';
        warnings.push(next.meolStatusMessage);
      } else {
        const parsedMeol = parseBuctMeolBundle({
          mobileTasks: meol.mobileTasks,
          webAssignments: meol.webAssignments,
          notices: meol.notices,
          jwNotices,
        });
        next.homeworks = parsedMeol.homeworks;
        next.notices = parsedMeol.notices;
        next.meolStatusMessage = '';
      }
    } catch (err) {
      const msg = err instanceof Error ? `北化在线同步：${err.message}` : '北化在线作业同步暂未完成';
      next.meolStatusMessage = msg;
      warnings.push(msg);
    }
  } else if (jwNotices.length > 0) {
    const parsedOnlyJw = parseBuctMeolBundle({ jwNotices });
    next.notices = [...parsedOnlyJw.notices, ...next.notices.filter(n => n.source !== 'jwglxt')];
  }

  const nowStr = new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  checkSession();
  const latest = loadBuctSnapshot();
  if (serial === null) {
    next = { ...latest, meolStatusMessage: next.meolStatusMessage, homeworks: next.homeworks,
      notices: [...latest.notices.filter(n => n.source === 'jwglxt'), ...next.notices.filter(n => n.source !== 'jwglxt')] };
  } else if (!includeMeol && next.profile.studentNo === latest.profile.studentNo) {
    next.homeworks = latest.homeworks;
    next.meolStatusMessage = latest.meolStatusMessage;
    next.notices = [...next.notices.filter(n => n.source === 'jwglxt'), ...latest.notices.filter(n => n.source !== 'jwglxt')];
  }
  if (courses.length || (serial !== null && !warnings.length)) next.lastSyncedAt = `今天 ${nowStr}`;
  next = saveBuctSnapshot(next);

  return {
    snapshot: next,
    courses,
    semesterStart: next.semesterStart,
    warnings,
    needsInteractiveLogin,
  };
}

// MEOL runs independently so it never holds up importing the schedule.
export function syncBuctHomeworkInBackground() {
  void syncAllBuctData({includeSchedule: false, includeAcademic: false, includeMeol: true})
    .catch(() => undefined);
}

export async function refreshBuctMeolOnly(): Promise<{
  homeworkCount: number;
  noticeCount: number;
  message: string;
}> {
  const cur = loadBuctSnapshot();
  if (!isBuctNativeAndroid()) {
    const nowStr = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    saveBuctSnapshot({ ...cur, lastSyncedAt: `今天 ${nowStr}` });
    return {
      homeworkCount: cur.homeworks.length,
      noticeCount: cur.notices.length,
      message: `Web 预览已刷新 ${cur.homeworks.length} 项待交作业（Android 真机直连北化在线）`,
    };
  }
  const generation = sessionGeneration;
  const current = () => {
    if (generation !== sessionGeneration) throw new Error('会话已变更，请重新刷新');
    return loadBuctSnapshot();
  };
  const meol = await BuctPortalNative.syncMeolBundle({ networkMode: cur.networkMode });
  current();
  if (meol.serverMaintenance || (meol.ok === false && !meol.needsInteractiveLogin)) {
    const msg =
      meol.message ||
      '北化在线（course.buct.edu.cn）服务端当前返回 HTTP 500 维护中，请待学校系统恢复后再刷新';
    saveBuctSnapshot({ ...current(), meolStatusMessage: msg });
    throw new Error(msg);
  }
  if (meol.needsInteractiveLogin) {
    const msg = '北化在线会话已过期。需要作业时请点「北化在线」完成认证。';
    saveBuctSnapshot({ ...current(), meolStatusMessage: msg });
    throw new Error(msg);
  }
  const prevJwNotices = current().notices
    .filter((n) => n.source === 'jwglxt')
    .map((n) => ({ title: n.title, courseName: n.courseName, date: n.date, url: n.url }));
  const parsed = parseBuctMeolBundle({
    mobileTasks: meol.mobileTasks,
    webAssignments: meol.webAssignments,
    notices: meol.notices,
    jwNotices: prevJwNotices,
  });
  saveBuctSnapshot({
    ...current(),
    homeworks: parsed.homeworks,
    notices: parsed.notices,
    meolStatusMessage: '',
  });
  return {
    homeworkCount: parsed.homeworks.length,
    noticeCount: parsed.notices.length,
    message: `北化在线已更新：${parsed.homeworks.length} 项待交作业，${parsed.notices.length} 条通知`,
  };
}
