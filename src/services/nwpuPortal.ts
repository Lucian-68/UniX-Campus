import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  computeWeightedAverage,
  mergeAxxtWeeklyItems,
  parseNwpuBusData,
  parseNwpuElectricity,
  parseNwpuExamsRows,
  parseNwpuGradesBundle,
  parseNwpuPrintDataCourses,
  parseNwpuStudentProfile,
  type NwpuBusReservation,
  type NwpuBusTrip,
  type NwpuExamItem,
  type NwpuGradeItem,
  type NwpuNormalizedCourse,
  type NwpuStudentProfile,
} from './nwpuParsers';

export const NWPU_PORTAL_URL = 'https://ecampus.nwpu.edu.cn/main.html#/Index';
export const NWPU_JWXT_LOGIN_URL = 'https://jwxt.nwpu.edu.cn/student/sso-login';
export const NWPU_NETFEE_URL = 'https://zizhu.nwpu.edu.cn:8900/home';

interface NwpuPortalPluginInterface {
  getSessionStatus(): Promise<{
    connected: boolean;
    hasLongToken: boolean;
    hasWebCookie: boolean;
    username: string;
    jwtName?: string;
    tokenExpiry: number;
  }>;
  loginStart(opts: { username: string; password: string }): Promise<{
    status: 'authenticated' | 'mfa_required';
    username?: string;
    jwtName?: string;
    tokenExpiry?: number;
    state?: string;
    gid?: string;
    securePhone?: string;
  }>;
  loginVerifySms(opts: {
    username: string;
    password: string;
    state: string;
    gid: string;
    code: string;
  }): Promise<{
    status: 'authenticated';
    username: string;
    jwtName?: string;
    tokenExpiry: number;
  }>;
  logout(): Promise<{ cleared: boolean }>;
  syncSchedule(): Promise<{
    semesterName: string;
    semesterStart: string;
    semesterEnd: string;
    weeklyItems: unknown[];
  }>;
  syncJwxtBundle(opts?: { preferWebCookie?: boolean }): Promise<{
    needsInteractiveLogin?: boolean;
    message?: string;
    studentId?: string;
    accountInfo?: unknown;
    stdInfo?: unknown;
    studentInfoKv?: Record<string, string>;
    gradeResponses?: unknown[];
    gpaResponse?: unknown;
    rankResponse?: unknown;
    examRows?: Array<Record<string, unknown>>;
    examFetchOk?: boolean;
    scheduleSemester?: Record<string, unknown> | null;
    schedulePrintData?: Record<string, unknown> | null;
  }>;
  syncElectricity(opts?: { preferWebCookie?: boolean }): Promise<{
    needsInteractiveLogin?: boolean;
    message?: string;
    showData?: Record<string, unknown>;
    meta?: Record<string, unknown>;
    pageText?: string;
  }>;
  syncBus(opts?: { studentNo?: string; preferWebCookie?: boolean }): Promise<{
    needsInteractiveLogin?: boolean;
    message?: string;
    reservations?: unknown[];
    tripGroups?: unknown[];
  }>;
  syncNetworkFee(): Promise<{
    ok: boolean;
    balance?: string;
    loginRequired?: boolean;
    message?: string;
  }>;
  openPortalWebView(opts: {
    url: string;
    title?: string;
    clearBeforeOpen?: boolean;
  }): Promise<{
    closed: boolean;
    lastUrl: string;
  }>;
}

const NwpuPortalNative = registerPlugin<NwpuPortalPluginInterface>('NwpuPortal');

export interface NwpuCampusSnapshot {
  connected: boolean;
  demoMode: boolean;
  authChannel?: 'token' | 'webview';
  tokenExpiry: number;
  lastSyncedAt: string;
  semesterName: string;
  semesterStart: string;
  syncedCourseCount: number;
  profile: NwpuStudentProfile;
  officialGpa: number | null;
  weightedAverage: number | null;
  totalCredits: number;
  electricityKwh: number | null;
  dormRoom: string;
  customDormRoom?: string;
  electricityUpdatedAt: string;
  networkFeeYuan: number | null;
  networkFeeUpdatedAt?: string;
  grades: NwpuGradeItem[];
  exams: NwpuExamItem[];
  busTrips: NwpuBusTrip[];
  busReservations: NwpuBusReservation[];
}

const STORAGE_KEY = 'unix_nwpu_campus_snapshot_v2';

// Concurrency generation & serial guards (mirrors PR #1 BUCT & Wisedu resilience model)
let nwpuSessionGeneration = 0;
let nwpuSyncSerial = 0;

export function isNwpuNativeAndroid(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * Clean real snapshot for Android native APK — zero hardcoded demo strings
 * (never leaks fake name "林知远", fake dorm "海天苑 2号楼 412", or fake netfee "¥42.0").
 */
export function createNativeEmptyNwpuSnapshot(): NwpuCampusSnapshot {
  return {
    connected: false,
    demoMode: false,
    tokenExpiry: 0,
    lastSyncedAt: '',
    semesterName: '当前学期',
    semesterStart: '',
    syncedCourseCount: 0,
    profile: {
      name: '',
      studentNo: '',
      college: '西北工业大学',
      major: '长安 / 友谊双校区',
      className: '',
      campus: '长安校区',
      gradeYear: '',
    },
    officialGpa: null,
    weightedAverage: null,
    totalCredits: 0,
    electricityKwh: null,
    dormRoom: '',
    customDormRoom: '',
    electricityUpdatedAt: '',
    networkFeeYuan: null,
    networkFeeUpdatedAt: '',
    grades: [],
    exams: [],
    busTrips: [],
    busReservations: [],
  };
}

/** Demo preview snapshot used ONLY on Web browser preview (never on Android APK). */
export function createStarterNwpuSnapshot(): NwpuCampusSnapshot {
  if (isNwpuNativeAndroid()) {
    return createNativeEmptyNwpuSnapshot();
  }
  const grades: NwpuGradeItem[] = [
    {
      id: 'nwpu-demo-g1',
      courseId: 'U01M1101',
      name: '飞行器结构力学',
      credits: 4.0,
      gp: 4.0,
      score: '95',
      numericScore: 95,
      detail: '平时 30% · 期中 20% · 期末 50%',
      classRank: '3/86',
      semesterLabel: '2025-2026 秋',
    },
    {
      id: 'nwpu-demo-g2',
      courseId: 'U01M1108',
      name: '空气动力学 A',
      credits: 3.5,
      gp: 3.9,
      score: '92',
      numericScore: 92,
      detail: '平时 25% · 实验 15% · 期末 60%',
      classRank: '5/92',
      semesterLabel: '2025-2026 秋',
    },
    {
      id: 'nwpu-demo-g3',
      courseId: 'U09M2104',
      name: '自动控制原理',
      credits: 4.0,
      gp: 3.8,
      score: '90',
      numericScore: 90,
      detail: '平时 30% · 期中 20% · 期末 50%',
      classRank: '8/110',
      semesterLabel: '2025-2026 秋',
    },
    {
      id: 'nwpu-demo-g4',
      courseId: 'U12M1102',
      name: '微积分（下）',
      credits: 5.0,
      gp: 3.7,
      score: '89',
      numericScore: 89,
      detail: '平时 20% · 期末 80%',
      classRank: '14/128',
      semesterLabel: '2024-2025 春',
    },
  ];
  const stats = computeWeightedAverage(grades);

  return {
    connected: false,
    demoMode: true,
    tokenExpiry: 0,
    lastSyncedAt: '',
    semesterName: '2026-2027 秋季学期',
    semesterStart: '2026-09-07',
    syncedCourseCount: 0,
    profile: {
      name: '西工大同学（未绑定翱翔）',
      studentNo: '请登录翱翔门户',
      college: '西北工业大学',
      major: '支持长安 / 友谊双校区作息',
      className: '',
      campus: '长安校区',
      gradeYear: '2025',
    },
    officialGpa: 3.86,
    weightedAverage: stats.weightedAverage,
    totalCredits: 118.5,
    electricityKwh: 48.6,
    dormRoom: '星天苑 A101（示例）',
    customDormRoom: '',
    electricityUpdatedAt: '',
    networkFeeYuan: 42.0,
    networkFeeUpdatedAt: '',
    grades,
    exams: [
      {
        id: 'nwpu-demo-e1',
        name: '空气动力学 A',
        type: '期末',
        date: '2026-12-14',
        startTime: '14:00',
        endTime: '16:00',
        location: '长安校区 教学西楼 D座 204',
        finished: false,
      },
      {
        id: 'nwpu-demo-e2',
        name: '飞行器结构力学',
        type: '期末',
        date: '2026-12-18',
        startTime: '08:30',
        endTime: '10:30',
        location: '长安校区 启真楼 302',
        finished: false,
      },
      {
        id: 'nwpu-demo-e3',
        name: '自动控制原理',
        type: '期中',
        date: '2026-11-12',
        startTime: '19:00',
        endTime: '20:40',
        location: '友谊校区 老图书馆 108',
        finished: true,
      },
    ],
    busTrips: [
      {
        id: 'nwpu-demo-b1',
        routeName: '长安校区 → 友谊校区',
        date: '今日',
        departTime: '12:15',
        booked: 31,
        capacity: 45,
        remaining: 14,
        open: true,
        note: '启翔楼北广场发车',
      },
      {
        id: 'nwpu-demo-b2',
        routeName: '友谊校区 → 长安校区',
        date: '今日',
        departTime: '18:10',
        booked: 42,
        capacity: 45,
        remaining: 3,
        open: true,
        note: '南门校车点发车 · 余位紧张',
      },
    ],
    busReservations: [],
  };
}

function createWebPreviewNwpuCourses(): NwpuNormalizedCourse[] {
  return [
    {
      title: '飞行器结构力学',
      teacher: '张明远',
      room: '长安校区 教西 D204',
      weekday: 1,
      start: '08:30',
      end: '10:10',
      weeks: '1-16 周',
      courseCode: 'U01M1101',
    },
    {
      title: '空气动力学 A',
      teacher: '李航',
      room: '长安校区 启真楼 302',
      weekday: 2,
      start: '10:30',
      end: '12:10',
      weeks: '1-16 周',
      courseCode: 'U01M1108',
    },
    {
      title: '自动控制原理',
      teacher: '王启明',
      room: '长安校区 教东 A105',
      weekday: 3,
      start: '14:00',
      end: '15:40',
      weeks: '1-16 周',
      courseCode: 'U09M2104',
    },
    {
      title: '飞行控制实验（友谊）',
      teacher: '陈致远',
      room: '友谊校区 航空楼 B208',
      weekday: 4,
      start: '14:00',
      end: '15:50',
      weeks: '4-15 周',
      courseCode: 'U01L2040',
    },
    {
      title: '计算流体力学导论',
      teacher: '周维新',
      room: '长安校区 启翔楼 210',
      weekday: 5,
      start: '08:30',
      end: '10:10',
      weeks: '1-16 周',
      courseCode: 'U01M3210',
    },
  ];
}

type SnapshotListener = (snapshot: NwpuCampusSnapshot) => void;
const snapshotListeners = new Set<SnapshotListener>();

type OpenLoginListener = () => void;
const openLoginListeners = new Set<OpenLoginListener>();

export function requestOpenNwpuLogin(): void {
  openLoginListeners.forEach((fn) => fn());
}

export function subscribeOpenNwpuLogin(fn: OpenLoginListener): () => void {
  openLoginListeners.add(fn);
  return () => openLoginListeners.delete(fn);
}

export function loadNwpuSnapshot(): NwpuCampusSnapshot {
  if (typeof window === 'undefined') return createStarterNwpuSnapshot();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createStarterNwpuSnapshot();
    const parsed = JSON.parse(raw) as Partial<NwpuCampusSnapshot>;
    const base = createStarterNwpuSnapshot();
    const merged: NwpuCampusSnapshot = {
      ...base,
      ...parsed,
      profile: { ...base.profile, ...(parsed.profile ?? {}) },
      grades: Array.isArray(parsed.grades) ? parsed.grades : base.grades,
      exams: Array.isArray(parsed.exams) ? parsed.exams : base.exams,
      busTrips: Array.isArray(parsed.busTrips) ? parsed.busTrips : base.busTrips,
      busReservations: Array.isArray(parsed.busReservations)
        ? parsed.busReservations
        : base.busReservations,
    };
    // Scrub any legacy demo artifacts if running on real Android native device
    if (isNwpuNativeAndroid()) {
      if (merged.dormRoom === '海天苑 2号楼 412') merged.dormRoom = '';
      if (merged.profile.name === '西工大同学（未绑定翱翔）') merged.profile.name = '';
      if (merged.profile.studentNo === '请登录翱翔门户') merged.profile.studentNo = '';
    }
    return merged;
  } catch {
    return createStarterNwpuSnapshot();
  }
}

export function saveNwpuSnapshot(next: NwpuCampusSnapshot): NwpuCampusSnapshot {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  snapshotListeners.forEach((fn) => fn(next));
  return next;
}

export function updateNwpuCustomDormRoom(room: string): NwpuCampusSnapshot {
  const cur = loadNwpuSnapshot();
  return saveNwpuSnapshot({
    ...cur,
    customDormRoom: room.trim(),
    dormRoom: room.trim() || cur.dormRoom,
  });
}

export function subscribeNwpuSnapshot(fn: SnapshotListener): () => void {
  snapshotListeners.add(fn);
  return () => snapshotListeners.delete(fn);
}

export interface NwpuLoginStartResult {
  status: 'authenticated' | 'mfa_required';
  username?: string;
  jwtName?: string;
  tokenExpiry?: number;
  state?: string;
  gid?: string;
  securePhone?: string;
  demoMode?: boolean;
}

export async function startNwpuLogin(
  username: string,
  password: string,
): Promise<NwpuLoginStartResult> {
  const cleanUser = username.trim();
  if (!cleanUser || !password) {
    throw new Error('请输入西工大学号与翱翔门户密码');
  }
  if (!isNwpuNativeAndroid()) {
    const cur = loadNwpuSnapshot();
    saveNwpuSnapshot({
      ...cur,
      connected: true,
      demoMode: true,
      authChannel: 'token',
      tokenExpiry: Math.floor(Date.now() / 1000) + 30 * 86400,
      profile: {
        ...cur.profile,
        name: '林知远',
        studentNo: cleanUser,
        college: '航空学院',
        major: '飞行器设计与工程',
        campus: '长安校区',
      },
    });
    return {
      status: 'authenticated',
      username: cleanUser,
      jwtName: '林知远',
      tokenExpiry: Math.floor(Date.now() / 1000) + 30 * 86400,
      demoMode: true,
    };
  }

  const res = await NwpuPortalNative.loginStart({ username: cleanUser, password });
  if (res.status === 'authenticated') {
    const fresh = createNativeEmptyNwpuSnapshot();
    saveNwpuSnapshot({
      ...fresh,
      connected: true,
      demoMode: false,
      authChannel: 'token',
      tokenExpiry: res.tokenExpiry ?? Math.floor(Date.now() / 1000) + 30 * 86400,
      profile: {
        ...fresh.profile,
        name: res.jwtName || '',
        studentNo: cleanUser,
      },
    });
  }
  return res;
}

export async function verifyNwpuSmsLogin(params: {
  username: string;
  password: string;
  state: string;
  gid: string;
  code: string;
}): Promise<NwpuLoginStartResult> {
  if (!isNwpuNativeAndroid()) {
    return startNwpuLogin(params.username, params.password);
  }
  const res = await NwpuPortalNative.loginVerifySms(params);
  const fresh = createNativeEmptyNwpuSnapshot();
  saveNwpuSnapshot({
    ...fresh,
    connected: true,
    demoMode: false,
    authChannel: 'token',
    tokenExpiry: res.tokenExpiry ?? Math.floor(Date.now() / 1000) + 30 * 86400,
    profile: {
      ...fresh.profile,
      name: res.jwtName || '',
      studentNo: params.username.trim(),
    },
  });
  return res;
}

export async function logoutNwpuPortal(): Promise<void> {
  nwpuSessionGeneration += 1;
  if (isNwpuNativeAndroid()) {
    await NwpuPortalNative.logout().catch(() => undefined);
  }
  saveNwpuSnapshot(createStarterNwpuSnapshot());
}

export async function openOfficialAoxiangWebView(
  url = NWPU_PORTAL_URL,
  title = '西北工业大学 · 翱翔门户',
  clearBeforeOpen = false,
): Promise<{ closed: boolean; lastUrl: string }> {
  if (isNwpuNativeAndroid()) {
    if (clearBeforeOpen) {
      saveNwpuSnapshot({
        ...createNativeEmptyNwpuSnapshot(),
        authChannel: 'webview',
      });
    }
    return NwpuPortalNative.openPortalWebView({ url, title, clearBeforeOpen });
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return { closed: true, lastUrl: url };
}

export interface NwpuFullSyncResult {
  snapshot: NwpuCampusSnapshot;
  courses: NwpuNormalizedCourse[];
  semesterStart: string;
  warnings: string[];
  needsInteractiveLogin?: boolean;
}

export async function syncAllNwpuData(options: {
  includeSchedule?: boolean;
  includeAcademic?: boolean;
  includeElectricity?: boolean;
  includeBus?: boolean;
  includeNetworkFee?: boolean;
  preferWebCookie?: boolean;
  fallbackName?: string;
} = {}): Promise<NwpuFullSyncResult> {
  const {
    includeSchedule = true,
    includeAcademic = true,
    includeElectricity = true,
    includeBus = true,
    includeNetworkFee = true,
    preferWebCookie,
    fallbackName = '',
  } = options;

  const cur = loadNwpuSnapshot();
  const useWebCookie = preferWebCookie ?? cur.authChannel === 'webview';
  const warnings: string[] = [];
  const generation = nwpuSessionGeneration;
  const serial = ++nwpuSyncSerial;
  const isFresh = () => generation === nwpuSessionGeneration && serial === nwpuSyncSerial;

  if (!isNwpuNativeAndroid()) {
    const courses = includeSchedule ? createWebPreviewNwpuCourses() : [];
    const nowLabel = new Date().toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const next: NwpuCampusSnapshot = saveNwpuSnapshot({
      ...cur,
      connected: true,
      demoMode: true,
      lastSyncedAt: `今天 ${nowLabel}`,
      syncedCourseCount: courses.length || cur.syncedCourseCount,
      electricityUpdatedAt: `今天 ${nowLabel}`,
      networkFeeUpdatedAt: `今天 ${nowLabel}`,
      profile: {
        ...cur.profile,
        name: cur.profile.name.includes('未绑定') ? '林知远' : cur.profile.name,
        studentNo: cur.profile.studentNo.includes('请登录') ? '2023301842' : cur.profile.studentNo,
        college: cur.profile.college === '西北工业大学' ? '航空学院' : cur.profile.college,
        major: cur.profile.major.includes('作息') ? '飞行器设计与工程' : cur.profile.major,
      },
    });
    return {
      snapshot: next,
      courses,
      semesterStart: next.semesterStart,
      warnings: ['当前为 Web 预览演示同步；安装 Android APK 后将直连西工大翱翔门户真实教务与一卡通数据'],
    };
  }

  let next: NwpuCampusSnapshot = {
    ...cur,
    demoMode: false,
    authChannel: useWebCookie ? 'webview' : cur.authChannel || 'token',
  };
  let courses: NwpuNormalizedCourse[] = [];
  let needsInteractiveLogin = false;

  // 1. Direct JSON Schedule from axxt.nwpu.edu.cn (only when logged in via token channel)
  if (includeSchedule && !useWebCookie) {
    try {
      const sch = await NwpuPortalNative.syncSchedule();
      const merged = mergeAxxtWeeklyItems(sch.weeklyItems ?? []);
      if (merged.length > 0) {
        courses = merged;
        next.syncedCourseCount = merged.length;
      }
      if (sch.semesterName) next.semesterName = sch.semesterName;
      if (/^\d{4}-\d{2}-\d{2}$/.test(sch.semesterStart || '')) {
        next.semesterStart = sch.semesterStart;
      }
      next.connected = true;
    } catch (err) {
      warnings.push(
        err instanceof Error ? `长期课表接口：${err.message}` : '长期课表接口暂不可用，将使用教务备份通道',
      );
    }
  }

  // 2. JWXT Bundle (Multi-Source Student Profile, Grades, Official GPA, Class Ranks, Exams, and print-data schedule)
  if (includeAcademic || (includeSchedule && courses.length === 0)) {
    try {
      const jwxt = await NwpuPortalNative.syncJwxtBundle({ preferWebCookie: useWebCookie });
      if (jwxt.needsInteractiveLogin) {
        needsInteractiveLogin = true;
        warnings.push(jwxt.message || '教务系统需要完成一次官方翱翔网页认证');
      } else {
        const parsedProfile = parseNwpuStudentProfile({
          stdInfo: jwxt.stdInfo,
          accountInfo: jwxt.accountInfo,
          studentInfoKv: jwxt.studentInfoKv,
          schedulePrintData: jwxt.schedulePrintData,
          fallbackStudentNo: next.profile.studentNo,
          fallbackName: next.profile.name || fallbackName,
        });
        if (parsedProfile) {
          next.profile = parsedProfile;
        }

        if (Array.isArray(jwxt.gradeResponses) && jwxt.gradeResponses.length > 0) {
          const gradeBundle = parseNwpuGradesBundle(
            jwxt.gradeResponses,
            jwxt.gpaResponse,
            jwxt.rankResponse,
          );
          if (gradeBundle.grades.length > 0) {
            next.grades = gradeBundle.grades;
            next.weightedAverage = gradeBundle.weightedAverage;
            next.totalCredits = gradeBundle.totalCredits;
          }
          if (gradeBundle.officialGpa !== null) {
            next.officialGpa = gradeBundle.officialGpa;
          }
        }

        if (Array.isArray(jwxt.examRows)) {
          const parsedExams = parseNwpuExamsRows(jwxt.examRows);
          // Only overwrite cached exams when fetch succeeded or returned valid rows
          if (jwxt.examFetchOk === true || parsedExams.length > 0) {
            next.exams = parsedExams;
          }
        }

        if (includeSchedule && courses.length === 0 && jwxt.schedulePrintData) {
          const parsedSch = parseNwpuPrintDataCourses(
            jwxt.scheduleSemester ?? null,
            jwxt.schedulePrintData,
          );
          if (parsedSch.courses.length > 0) {
            courses = parsedSch.courses;
            next.syncedCourseCount = parsedSch.courses.length;
          }
          if (parsedSch.semesterName) next.semesterName = parsedSch.semesterName;
          if (parsedSch.semesterStart) next.semesterStart = parsedSch.semesterStart;
        }
        next.connected = true;
      }
    } catch (err) {
      warnings.push(err instanceof Error ? `教务系统同步：${err.message}` : '教务成绩同步暂未完成');
    }
  }

  // 3. Dorm Electricity (yktapp.nwpu.edu.cn — parses real kWh + dorm room from showData/meta/pageText)
  if (includeElectricity) {
    try {
      const elec = await NwpuPortalNative.syncElectricity({ preferWebCookie: useWebCookie });
      if (elec.needsInteractiveLogin) {
        warnings.push('一卡通电费需在「翱翔门户」登录后刷新');
      } else if (elec.showData) {
        const parsed = parseNwpuElectricity(elec.showData, elec.meta, elec.pageText);
        if (parsed.kwh !== null) {
          next.electricityKwh = parsed.kwh;
          next.dormRoom = next.customDormRoom || parsed.roomLabel || next.dormRoom || '';
          next.electricityUpdatedAt = new Date().toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
          });
        }
      }
    } catch (err) {
      warnings.push(err instanceof Error ? err.message : '宿舍电费暂未获取到');
    }
  }

  // 4. Campus Network Fee (zizhu.nwpu.edu.cn:8900/home — independent session, silent if not logged in yet)
  if (includeNetworkFee) {
    try {
      const nf = await NwpuPortalNative.syncNetworkFee();
      if (nf.ok && nf.balance !== undefined) {
        const num = Number(nf.balance);
        if (Number.isFinite(num)) {
          next.networkFeeYuan = Number(num.toFixed(2));
          next.networkFeeUpdatedAt = new Date().toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
          });
        }
      }
    } catch {
      // Independent network-fee session may not be logged in yet
    }
  }

  // 5. Campus Commuter Bus (hq-bus.nwpu.edu.cn)
  if (includeBus) {
    try {
      const bus = await NwpuPortalNative.syncBus({
        studentNo: next.profile.studentNo,
        preferWebCookie: useWebCookie,
      });
      if (!bus.needsInteractiveLogin) {
        const parsedBus = parseNwpuBusData(bus.reservations ?? [], bus.tripGroups ?? []);
        if (parsedBus.trips.length > 0) next.busTrips = parsedBus.trips;
        next.busReservations = parsedBus.reservations;
      }
    } catch {
      // Optional auxiliary data
    }
  }

  if (!isFresh()) {
    return {
      snapshot: loadNwpuSnapshot(),
      courses: [],
      semesterStart: loadNwpuSnapshot().semesterStart,
      warnings: ['本次同步已被更新的操作取代'],
      needsInteractiveLogin: false,
    };
  }

  // Re-read latest snapshot immediately before save so concurrent dorm edits aren't clobbered
  const latest = loadNwpuSnapshot();
  const nowStr = new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const gotAnyFreshData =
    courses.length > 0 ||
    next.grades.length > latest.grades.length ||
    next.exams.length !== latest.exams.length ||
    (next.electricityKwh !== null && next.electricityUpdatedAt !== latest.electricityUpdatedAt);

  if (!useWebCookie && needsInteractiveLogin && courses.length === 0) {
    warnings.push('原生账号验证码通道尚未取得教务 Cookie，请点「翱翔门户」完成一次网页验证');
  }

  next = saveNwpuSnapshot({
    ...latest,
    ...next,
    customDormRoom: latest.customDormRoom || next.customDormRoom,
    dormRoom: latest.customDormRoom || next.dormRoom || latest.dormRoom,
    lastSyncedAt: gotAnyFreshData || !needsInteractiveLogin ? `今天 ${nowStr}` : latest.lastSyncedAt,
  });

  return {
    snapshot: next,
    courses,
    semesterStart: next.semesterStart,
    warnings,
    needsInteractiveLogin,
  };
}

export async function refreshNwpuElectricityOnly(): Promise<{
  kwh: number | null;
  dormRoom: string;
  message: string;
}> {
  const cur = loadNwpuSnapshot();
  if (!isNwpuNativeAndroid()) {
    const nowLabel = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    const updated = saveNwpuSnapshot({
      ...cur,
      electricityUpdatedAt: `今天 ${nowLabel}`,
    });
    return {
      kwh: updated.electricityKwh,
      dormRoom: updated.customDormRoom || updated.dormRoom,
      message: 'Web 预览模式已刷新示例电量（Android 真机直连一卡通平台）',
    };
  }
  const res = await NwpuPortalNative.syncElectricity({
    preferWebCookie: cur.authChannel === 'webview',
  });
  if (res.needsInteractiveLogin) {
    throw new Error(res.message || '一卡通会话已过期，请重新登录翱翔门户');
  }
  const parsed = parseNwpuElectricity(res.showData, res.meta, res.pageText);
  if (parsed.kwh === null) {
    throw new Error('未读取到当前宿舍电量，请先在官方一卡通确认已绑定宿舍房间');
  }
  const nowLabel = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  const resolvedRoom = cur.customDormRoom || parsed.roomLabel || cur.dormRoom;
  saveNwpuSnapshot({
    ...cur,
    electricityKwh: parsed.kwh,
    dormRoom: resolvedRoom,
    electricityUpdatedAt: `今天 ${nowLabel}`,
  });
  return {
    kwh: parsed.kwh,
    dormRoom: resolvedRoom,
    message: `宿舍剩余电量已更新：${parsed.kwh} kWh`,
  };
}

export async function refreshNwpuNetworkFeeOnly(): Promise<{
  balance: number | null;
  loginRequired?: boolean;
  message: string;
}> {
  const cur = loadNwpuSnapshot();
  if (!isNwpuNativeAndroid()) {
    const nowLabel = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    const updated = saveNwpuSnapshot({
      ...cur,
      networkFeeUpdatedAt: `今天 ${nowLabel}`,
    });
    return {
      balance: updated.networkFeeYuan,
      message: 'Web 预览模式已刷新示例网费（Android 真机直连校园网自助）',
    };
  }

  let res = await NwpuPortalNative.syncNetworkFee();
  if (!res.ok && res.loginRequired) {
    await NwpuPortalNative.openPortalWebView({
      url: NWPU_NETFEE_URL,
      title: '西工大校园网自助服务',
      clearBeforeOpen: false,
    });
    res = await NwpuPortalNative.syncNetworkFee();
  }

  if (res.ok && res.balance !== undefined) {
    const num = Number(res.balance);
    if (Number.isFinite(num)) {
      const nowLabel = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      saveNwpuSnapshot({
        ...cur,
        networkFeeYuan: Number(num.toFixed(2)),
        networkFeeUpdatedAt: `今天 ${nowLabel}`,
      });
      return {
        balance: Number(num.toFixed(2)),
        message: `校园网余额已更新：¥${num.toFixed(2)}`,
      };
    }
  }
  return {
    balance: cur.networkFeeYuan,
    loginRequired: res.loginRequired,
    message: res.message || '暂未获取到校园网余额，请在校园网自助页面登录后点击「完成并返回同步」',
  };
}
