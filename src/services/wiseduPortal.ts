/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  getSchoolManifest,
  resolveSeasonalBellPreset,
  type SchoolId,
  type SchoolManifest,
} from '../config/schoolRegistry';
import {
  buildSanitizedDiagnosticReport,
  parseWiseduExamsPayload,
  parseWiseduGradesPayload,
  parseWiseduSchedulePayload,
  type WiseduCaptureSample,
  type WiseduExamItem,
  type WiseduGradeItem,
  type WiseduNormalizedCourse,
  type WiseduSanitizedDiagnosticReport,
} from './wiseduParsers';

interface WiseduRawCapture {
  kind: 'timetable' | 'grades' | 'exams' | 'unknown';
  url: string;
  status?: number;
  bodyText: string;
}

interface WiseduPortalPluginInterface {
  openInteractiveLogin(opts: {
    schoolId: string;
    title: string;
    loginUrl: string;
    portalBaseUrl: string;
    allowedHosts: string[];
    timetablePaths: string[];
    gradePaths: string[];
    examPaths: string[];
    useWebVpn?: boolean;
    webVpnUrl?: string;
  }): Promise<{
    closed: boolean;
    authenticated: boolean;
    lastUrl: string;
    captures?: WiseduRawCapture[];
  }>;
  syncWiseduBundle(opts: {
    schoolId: string;
    portalBaseUrl: string;
    casLoginUrl: string;
    allowedHosts: string[];
    timetablePaths: string[];
    gradePaths: string[];
    examPaths: string[];
    includeSchedule?: boolean;
    includeAcademic?: boolean;
  }): Promise<{
    ok?: boolean;
    needsInteractiveLogin?: boolean;
    scheduleError?: string;
    message?: string;
    captures?: WiseduRawCapture[];
  }>;
  clearSession(opts: { schoolId: string }): Promise<{ cleared: boolean }>;
}

const WiseduPortalNative = registerPlugin<WiseduPortalPluginInterface>('WiseduPortal');

export interface WiseduCampusSnapshot {
  readonly schoolId: SchoolId;
  readonly connected: boolean;
  readonly awaitingData?: boolean;
  readonly lastSyncedAt: string;
  readonly semesterStart: string;
  readonly scheduleMessage?: string;
  readonly courses: readonly WiseduNormalizedCourse[];
  readonly grades: readonly WiseduGradeItem[];
  readonly exams: readonly WiseduExamItem[];
  readonly totalCredits: number;
  readonly weightedGpa: number | null;
  readonly diagnosticReport: WiseduSanitizedDiagnosticReport | null;
}

const SNAPSHOT_PREFIX = 'unix.wisedu.snapshot.v1:';

type WiseduEventListener = (schoolId?: SchoolId) => void;
const openLoginListeners = new Set<WiseduEventListener>();
const snapshotListeners = new Set<(snapshot: WiseduCampusSnapshot) => void>();

// Concurrency generation & serial guards (mirrors PR #1's BUCT resilience model)
let wiseduSessionGeneration = 0;
let wiseduSyncSerial = 0;

export function isWiseduNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function subscribeOpenWiseduLogin(listener: WiseduEventListener): () => void {
  openLoginListeners.add(listener);
  return () => {
    openLoginListeners.delete(listener);
  };
}

export function requestOpenWiseduLogin(schoolId?: SchoolId): void {
  for (const listener of openLoginListeners) {
    listener(schoolId);
  }
}

export function subscribeWiseduSnapshot(listener: (snapshot: WiseduCampusSnapshot) => void): () => void {
  snapshotListeners.add(listener);
  return () => {
    snapshotListeners.delete(listener);
  };
}

export function createEmptyWiseduSnapshot(schoolId: SchoolId): WiseduCampusSnapshot {
  const manifest = getSchoolManifest(schoolId);
  return {
    schoolId: manifest.id,
    connected: false,
    awaitingData: false,
    lastSyncedAt: '',
    semesterStart: manifest.defaultSemesterStart,
    scheduleMessage: '',
    courses: [],
    grades: [],
    exams: [],
    totalCredits: 0,
    weightedGpa: null,
    diagnosticReport: null,
  };
}

export function loadWiseduSnapshot(schoolId: SchoolId): WiseduCampusSnapshot {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyWiseduSnapshot(schoolId);
  }
  try {
    const raw = window.localStorage.getItem(`${SNAPSHOT_PREFIX}${schoolId}`);
    if (!raw) return createEmptyWiseduSnapshot(schoolId);
    const parsed = JSON.parse(raw) as Partial<WiseduCampusSnapshot>;
    return {
      ...createEmptyWiseduSnapshot(schoolId),
      ...parsed,
      schoolId,
      courses: Array.isArray(parsed.courses) ? parsed.courses : [],
      grades: Array.isArray(parsed.grades) ? parsed.grades : [],
      exams: Array.isArray(parsed.exams) ? parsed.exams : [],
    };
  } catch {
    return createEmptyWiseduSnapshot(schoolId);
  }
}

export function saveWiseduSnapshot(snapshot: WiseduCampusSnapshot): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(`${SNAPSHOT_PREFIX}${snapshot.schoolId}`, JSON.stringify(snapshot));
    } catch {
      // Ignore quota errors
    }
  }
  for (const listener of snapshotListeners) {
    listener(snapshot);
  }
}

export async function clearWiseduSession(schoolId: SchoolId): Promise<void> {
  wiseduSessionGeneration += 1;
  if (isWiseduNativeAndroid()) {
    try {
      await WiseduPortalNative.clearSession({ schoolId });
    } catch {
      // Ignore native clear error
    }
  }
  saveWiseduSnapshot(createEmptyWiseduSnapshot(schoolId));
}

function safeParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function mergeCapturesIntoSnapshot(
  school: SchoolManifest,
  existing: WiseduCampusSnapshot,
  rawCaptures: readonly WiseduRawCapture[],
  authenticated: boolean,
  needsInteractiveLogin: boolean,
  scheduleMessage = '',
): {
  snapshot: WiseduCampusSnapshot;
  parsedCoursesCount: number;
  parsedGradesCount: number;
  parsedExamsCount: number;
} {
  const bellPreset = resolveSeasonalBellPreset(school);
  const parsedSamples: WiseduCaptureSample[] = [];
  let courses: WiseduNormalizedCourse[] = [...existing.courses];
  let grades: readonly WiseduGradeItem[] = existing.grades;
  let totalCredits = existing.totalCredits;
  let weightedGpa = existing.weightedGpa;
  let exams: readonly WiseduExamItem[] = existing.exams;
  let parsedCoursesCount = 0;
  let parsedGradesCount = 0;
  let parsedExamsCount = 0;

  for (const item of rawCaptures) {
    const payload = safeParseJson(item.bodyText);
    if (!payload) continue;
    parsedSamples.push({ url: item.url, status: item.status, payload });

    if (item.kind === 'timetable' || /kcb|kb\.do/i.test(item.url)) {
      const parsedCourses = parseWiseduSchedulePayload(payload, bellPreset.slots, school.wisedu?.fieldHints);
      if (parsedCourses.length > 0) {
        courses = parsedCourses;
        parsedCoursesCount = parsedCourses.length;
      }
    } else if (item.kind === 'grades' || /cjcx|xscj/i.test(item.url)) {
      const parsedGrades = parseWiseduGradesPayload(payload);
      if (parsedGrades.items.length > 0) {
        grades = parsedGrades.items;
        totalCredits = parsedGrades.totalCredits;
        weightedGpa = parsedGrades.weightedGpa;
        parsedGradesCount = parsedGrades.items.length;
      }
    } else if (item.kind === 'exams' || /ksap|kwgl/i.test(item.url)) {
      const parsedExams = parseWiseduExamsPayload(payload);
      if (parsedExams.length > 0) {
        exams = parsedExams;
        parsedExamsCount = parsedExams.length;
      }
    }
  }

  const diagnosticReport =
    parsedSamples.length > 0 ? buildSanitizedDiagnosticReport(school.id, parsedSamples) : existing.diagnosticReport;

  const gotAnyData = parsedCoursesCount > 0 || parsedGradesCount > 0 || parsedExamsCount > 0;
  const updated: WiseduCampusSnapshot = {
    schoolId: school.id,
    connected: needsInteractiveLogin ? false : gotAnyData || authenticated || existing.connected,
    awaitingData: needsInteractiveLogin ? false : authenticated && !gotAnyData,
    lastSyncedAt: gotAnyData ? new Date().toISOString() : existing.lastSyncedAt,
    semesterStart: school.defaultSemesterStart,
    scheduleMessage: parsedCoursesCount > 0 ? '' : scheduleMessage || existing.scheduleMessage,
    courses,
    grades,
    exams,
    totalCredits,
    weightedGpa,
    diagnosticReport,
  };

  return { snapshot: updated, parsedCoursesCount, parsedGradesCount, parsedExamsCount };
}

/**
 * Interactive login + live WebView handoff collector for any Wisedu EHall campus.
 * Preserves cached courses/grades/exams on transient failures and guards against
 * stale out-of-order responses via `wiseduSessionGeneration` & `wiseduSyncSerial`.
 */
export async function syncWiseduViaInteractiveWebView(
  school: SchoolManifest,
  options?: { useWebVpn?: boolean; silentRefreshOnly?: boolean },
): Promise<{
  ok: boolean;
  needsInteractiveLogin?: boolean;
  message: string;
  snapshot: WiseduCampusSnapshot;
}> {
  const existing = loadWiseduSnapshot(school.id);
  if (!school.wisedu) {
    return {
      ok: false,
      message: `${school.schoolName} 未配置金智 EHall 门户参数`,
      snapshot: existing,
    };
  }

  if (!isWiseduNativeAndroid()) {
    return {
      ok: false,
      message: '金智 EHall 内置认证同步需要在 Android 实机客户端运行；网页预览请使用 AI 导课或导入 JSON。',
      snapshot: existing,
    };
  }

  const generation = wiseduSessionGeneration;
  const serial = ++wiseduSyncSerial;
  const assertFresh = () => {
    if (generation !== wiseduSessionGeneration || serial !== wiseduSyncSerial) {
      throw new Error('本次同步已被更新的操作取代');
    }
  };

  const combinedCaptures: WiseduRawCapture[] = [];
  let authenticated = existing.connected;
  let needsInteractiveLogin = false;
  let scheduleMessage = '';

  if (!options?.silentRefreshOnly) {
    const loginRes = await WiseduPortalNative.openInteractiveLogin({
      schoolId: school.id,
      title: `${school.schoolName} · 统一身份认证`,
      loginUrl:
        options?.useWebVpn && school.wisedu.webVpnUrl ? school.wisedu.webVpnUrl : school.wisedu.casLoginUrl,
      portalBaseUrl: school.wisedu.portalBaseUrl,
      allowedHosts: [...school.wisedu.allowedHosts],
      timetablePaths: [...school.wisedu.timetablePaths],
      gradePaths: [...school.wisedu.gradePaths],
      examPaths: [...school.wisedu.examPaths],
      useWebVpn: Boolean(options?.useWebVpn),
      webVpnUrl: school.wisedu.webVpnUrl,
    });
    assertFresh();
    authenticated = Boolean(loginRes.authenticated);
    if (Array.isArray(loginRes.captures)) {
      combinedCaptures.push(...loginRes.captures);
    }
    if (!authenticated && combinedCaptures.length === 0) {
      return {
        ok: false,
        message: '未完成认证，已保留本地课表数据',
        snapshot: loadWiseduSnapshot(school.id),
      };
    }
  }

  // Run externalized `assets/wisedu-ehall.js` inside the reused live WebView (or hidden SSO WebView)
  if (authenticated || options?.silentRefreshOnly) {
    const bundle = await WiseduPortalNative.syncWiseduBundle({
      schoolId: school.id,
      portalBaseUrl: school.wisedu.portalBaseUrl,
      casLoginUrl: school.wisedu.casLoginUrl,
      allowedHosts: [...school.wisedu.allowedHosts],
      timetablePaths: [...school.wisedu.timetablePaths],
      gradePaths: [...school.wisedu.gradePaths],
      examPaths: [...school.wisedu.examPaths],
      includeSchedule: true,
      includeAcademic: true,
    });
    assertFresh();
    if (Array.isArray(bundle.captures)) {
      combinedCaptures.push(...bundle.captures);
    }
    if (bundle.needsInteractiveLogin) {
      needsInteractiveLogin = true;
    }
    if (!bundle.ok && bundle.message) {
      scheduleMessage = bundle.message;
    } else if (bundle.scheduleError) {
      scheduleMessage = `课表读取异常（${bundle.scheduleError}），已保留原课表`;
    }
  }

  // Re-read latest snapshot immediately before commit to avoid clobbering concurrent edits
  const latest = loadWiseduSnapshot(school.id);
  const merged = mergeCapturesIntoSnapshot(
    school,
    latest,
    combinedCaptures,
    authenticated,
    needsInteractiveLogin,
    scheduleMessage,
  );
  saveWiseduSnapshot(merged.snapshot);

  if (merged.parsedCoursesCount > 0 || merged.parsedGradesCount > 0 || merged.parsedExamsCount > 0) {
    return {
      ok: true,
      needsInteractiveLogin: false,
      message: `已同步 ${school.shortCode}：${merged.parsedCoursesCount} 节课程 · ${merged.parsedGradesCount} 条成绩 · ${merged.parsedExamsCount} 场考试`,
      snapshot: merged.snapshot,
    };
  }

  return {
    ok: false,
    needsInteractiveLogin,
    message:
      scheduleMessage ||
      (needsInteractiveLogin
        ? 'EHall 会话已过期，已保留本地数据，请重新登录'
        : '已完成门户认证但未捕获到课表 JSON，请在 EHall 打开「我的课表」后点「完成并同步」，或复制脱敏诊断'),
    snapshot: merged.snapshot,
  };
}
