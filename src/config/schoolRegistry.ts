/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

/**
 * Runtime Multi-School Registry (Pure TypeScript, Zero DOM/React Dependencies).
 *
 * Unifies NWPU (树维/翱翔), BUCT (正方 + MEOL), Xidian & XJTU (金智 Wisedu EHall),
 * and Generic campus modes inside a single universal APK, with hot-updatable
 * remote registry support and seasonal bell schedules.
 */

export type BuiltinSchoolId = 'nwpu' | 'buct' | 'xidian' | 'xjtu' | 'generic';
export type SchoolId = BuiltinSchoolId | (string & {});
export type SchoolPortalType = 'nwpu' | 'buct' | 'wisedu' | 'generic';
export type BellSeason = 'winterSpring' | 'summerAutumn';
export type SchoolDockIcon = 'plane' | 'flask' | 'cpu' | 'landmark' | 'compass';

export interface SchoolSectionSlot {
  readonly section: number;
  readonly start: string;
  readonly end: string;
}

export interface BellSchedulePreset {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly season?: BellSeason;
  readonly periodBreaks: readonly number[];
  readonly slots: readonly SchoolSectionSlot[];
}

export interface SchoolQuickLink {
  readonly id: string;
  readonly label: string;
  readonly url: string;
  readonly category: 'academic' | 'campus' | 'library' | 'calendar';
}

export interface WiseduFieldHints {
  readonly courseNameKeys?: readonly string[];
  readonly roomKeys?: readonly string[];
  readonly teacherKeys?: readonly string[];
  readonly weekdayKeys?: readonly string[];
  readonly startSectionKeys?: readonly string[];
  readonly endSectionKeys?: readonly string[];
  readonly weekBitmapKeys?: readonly string[];
  readonly weekLabelKeys?: readonly string[];
}

export interface WiseduEndpointConfig {
  readonly casLoginUrl: string;
  readonly portalBaseUrl: string;
  readonly allowedHosts: readonly string[];
  readonly timetablePaths: readonly string[];
  readonly gradePaths: readonly string[];
  readonly examPaths: readonly string[];
  readonly webVpnUrl?: string;
  readonly fieldHints?: WiseduFieldHints;
}

export interface SchoolManifest {
  readonly id: SchoolId;
  readonly schoolName: string;
  readonly shortCode: string;
  readonly city: string;
  readonly dockLabel: string;
  readonly dockIcon: SchoolDockIcon;
  readonly campusTitle: string;
  readonly campusSubtitle: string;
  readonly authPortalLabel: string;
  readonly authPortalHint: string;
  readonly portalType: SchoolPortalType;
  readonly defaultSeedId: string;
  readonly defaultSemesterStart: string;
  readonly bellPresets: readonly BellSchedulePreset[];
  readonly quickLinks: readonly SchoolQuickLink[];
  readonly wisedu?: WiseduEndpointConfig;
}

export interface RemoteSchoolRegistryPayload {
  readonly schemaVersion: number;
  readonly updatedAt: string;
  readonly schools: readonly Partial<SchoolManifest>[];
}

// ---------------------------------------------------------------------------
// Built-in Official Bell Schedules
// ---------------------------------------------------------------------------

export const NWPU_CHANGAN_BELL_SLOTS: readonly SchoolSectionSlot[] = [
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

export const NWPU_YOUYI_WINTER_BELL_SLOTS: readonly SchoolSectionSlot[] = [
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

export const NWPU_YOUYI_SUMMER_BELL_SLOTS: readonly SchoolSectionSlot[] = [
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

export const BUCT_BELL_SLOTS: readonly SchoolSectionSlot[] = [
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

/** Xidian University (西安电子科技大学) Winter/Spring schedule (Oct 1 – Apr 30). */
export const XIDIAN_WINTER_BELL_SLOTS: readonly SchoolSectionSlot[] = [
  { section: 1, start: '08:30', end: '09:15' },
  { section: 2, start: '09:20', end: '10:05' },
  { section: 3, start: '10:25', end: '11:10' },
  { section: 4, start: '11:15', end: '12:00' },
  { section: 5, start: '14:00', end: '14:45' },
  { section: 6, start: '14:50', end: '15:35' },
  { section: 7, start: '15:55', end: '16:40' },
  { section: 8, start: '16:45', end: '17:30' },
  { section: 9, start: '19:00', end: '19:45' },
  { section: 10, start: '19:50', end: '20:35' },
  { section: 11, start: '20:40', end: '21:25' },
];

/** Xidian University (西安电子科技大学) Summer/Autumn schedule (May 1 – Sep 30). */
export const XIDIAN_SUMMER_BELL_SLOTS: readonly SchoolSectionSlot[] = [
  { section: 1, start: '08:30', end: '09:15' },
  { section: 2, start: '09:20', end: '10:05' },
  { section: 3, start: '10:25', end: '11:10' },
  { section: 4, start: '11:15', end: '12:00' },
  { section: 5, start: '14:30', end: '15:15' },
  { section: 6, start: '15:20', end: '16:05' },
  { section: 7, start: '16:25', end: '17:10' },
  { section: 8, start: '17:15', end: '18:00' },
  { section: 9, start: '19:30', end: '20:15' },
  { section: 10, start: '20:20', end: '21:05' },
  { section: 11, start: '21:10', end: '21:55' },
];

/** Xi'an Jiaotong University (西安交通大学) Winter/Spring 50-min schedule (Oct 1 – Apr 30). */
export const XJTU_WINTER_BELL_SLOTS: readonly SchoolSectionSlot[] = [
  { section: 1, start: '08:00', end: '08:50' },
  { section: 2, start: '09:00', end: '09:50' },
  { section: 3, start: '10:10', end: '11:00' },
  { section: 4, start: '11:10', end: '12:00' },
  { section: 5, start: '14:00', end: '14:50' },
  { section: 6, start: '15:00', end: '15:50' },
  { section: 7, start: '16:10', end: '17:00' },
  { section: 8, start: '17:10', end: '18:00' },
  { section: 9, start: '19:10', end: '20:00' },
  { section: 10, start: '20:10', end: '21:00' },
  { section: 11, start: '21:10', end: '22:00' },
];

/** Xi'an Jiaotong University (西安交通大学) Summer/Autumn 50-min schedule (May 1 – Sep 30). */
export const XJTU_SUMMER_BELL_SLOTS: readonly SchoolSectionSlot[] = [
  { section: 1, start: '08:00', end: '08:50' },
  { section: 2, start: '09:00', end: '09:50' },
  { section: 3, start: '10:10', end: '11:00' },
  { section: 4, start: '11:10', end: '12:00' },
  { section: 5, start: '14:30', end: '15:20' },
  { section: 6, start: '15:30', end: '16:20' },
  { section: 7, start: '16:40', end: '17:30' },
  { section: 8, start: '17:40', end: '18:30' },
  { section: 9, start: '19:40', end: '20:30' },
  { section: 10, start: '20:40', end: '21:30' },
  { section: 11, start: '21:40', end: '22:30' },
];

export const GENERIC_STANDARD_BELL_SLOTS: readonly SchoolSectionSlot[] = [
  { section: 1, start: '08:00', end: '08:45' },
  { section: 2, start: '08:55', end: '09:40' },
  { section: 3, start: '10:00', end: '10:45' },
  { section: 4, start: '10:55', end: '11:40' },
  { section: 5, start: '14:00', end: '14:45' },
  { section: 6, start: '14:55', end: '15:40' },
  { section: 7, start: '16:00', end: '16:45' },
  { section: 8, start: '16:55', end: '17:40' },
  { section: 9, start: '19:00', end: '19:45' },
  { section: 10, start: '19:55', end: '20:40' },
  { section: 11, start: '20:50', end: '21:35' },
  { section: 12, start: '21:40', end: '22:25' },
];

// ---------------------------------------------------------------------------
// Built-in School Manifests
// ---------------------------------------------------------------------------

export const BUILTIN_SCHOOL_MANIFESTS: readonly SchoolManifest[] = [
  {
    id: 'nwpu',
    schoolName: '西北工业大学',
    shortCode: 'NWPU',
    city: '西安',
    dockLabel: '翱翔',
    dockIcon: 'plane',
    campusTitle: '翱翔校园',
    campusSubtitle: '课表 · 成绩 · 考务 · 电费',
    authPortalLabel: '西北工业大学 · 翱翔门户',
    authPortalHint: '支持一键同步课表、GPA 成绩排名、考试与宿舍电费',
    portalType: 'nwpu',
    defaultSeedId: 'solar',
    defaultSemesterStart: '2026-09-07',
    bellPresets: [
      {
        id: 'nwpu-changan',
        label: '长安校区 08:30',
        shortLabel: '长安 08:30',
        periodBreaks: [5, 7, 11],
        slots: NWPU_CHANGAN_BELL_SLOTS,
      },
      {
        id: 'nwpu-youyi-winter',
        label: '友谊冬春 08:00',
        shortLabel: '友谊冬 08:00',
        season: 'winterSpring',
        periodBreaks: [5, 7, 11],
        slots: NWPU_YOUYI_WINTER_BELL_SLOTS,
      },
      {
        id: 'nwpu-youyi-summer',
        label: '友谊夏秋 08:00',
        shortLabel: '友谊夏 08:00',
        season: 'summerAutumn',
        periodBreaks: [5, 7, 11],
        slots: NWPU_YOUYI_SUMMER_BELL_SLOTS,
      },
    ],
    quickLinks: [
      { id: 'nwpu-ecampus', label: '翱翔门户', url: 'https://ecampus.nwpu.edu.cn/', category: 'academic' },
      { id: 'nwpu-jwxt', label: '教务系统', url: 'https://jwxt.nwpu.edu.cn/', category: 'academic' },
      { id: 'nwpu-lib', label: '图书馆', url: 'https://tushuguan.nwpu.edu.cn/', category: 'library' },
    ],
  },
  {
    id: 'buct',
    schoolName: '北京化工大学',
    shortCode: 'BUCT',
    city: '北京',
    dockLabel: '北化',
    dockIcon: 'flask',
    campusTitle: '北化校园',
    campusSubtitle: '正方教务 · 北化在线作业',
    authPortalLabel: '北京化工大学统一认证',
    authPortalHint: '支持公网直连与 WebVPN，同步课表、成绩与北化在线作业',
    portalType: 'buct',
    defaultSeedId: 'cyan',
    defaultSemesterStart: '2026-08-31',
    bellPresets: [
      {
        id: 'buct-standard',
        label: '北化标准 08:00',
        shortLabel: '北化 08:00',
        periodBreaks: [6, 11],
        slots: BUCT_BELL_SLOTS,
      },
    ],
    quickLinks: [
      { id: 'buct-jwglxt', label: '正方教务', url: 'https://jwglxt.buct.edu.cn/', category: 'academic' },
      { id: 'buct-meol', label: '北化在线', url: 'https://course.buct.edu.cn/meol/index.do', category: 'academic' },
      { id: 'buct-portal', label: '信息门户', url: 'https://my.buct.edu.cn/', category: 'campus' },
    ],
  },
  {
    id: 'xidian',
    schoolName: '西安电子科技大学',
    shortCode: 'XDU',
    city: '西安',
    dockLabel: '西电',
    dockIcon: 'cpu',
    campusTitle: '西电校园',
    campusSubtitle: '金智 EHall · 课表 · 成绩 · 考务',
    authPortalLabel: '西安电子科技大学 · 统一身份认证',
    authPortalHint: '内置金智 EHall 交互登录，兼容验证码与校外 WebVPN',
    portalType: 'wisedu',
    defaultSeedId: 'apple',
    defaultSemesterStart: '2026-09-07',
    bellPresets: [
      {
        id: 'xidian-winter',
        label: '西电冬春 08:30',
        shortLabel: '冬春 08:30',
        season: 'winterSpring',
        periodBreaks: [5, 9],
        slots: XIDIAN_WINTER_BELL_SLOTS,
      },
      {
        id: 'xidian-summer',
        label: '西电夏秋 08:30',
        shortLabel: '夏秋 08:30',
        season: 'summerAutumn',
        periodBreaks: [5, 9],
        slots: XIDIAN_SUMMER_BELL_SLOTS,
      },
    ],
    quickLinks: [
      { id: 'xdu-ehall', label: '一站式大厅', url: 'https://ehall.xidian.edu.cn/', category: 'academic' },
      { id: 'xdu-ids', label: '统一认证', url: 'https://ids.xidian.edu.cn/authserver/login', category: 'campus' },
      { id: 'xdu-lib', label: '西电图书馆', url: 'https://lib.xidian.edu.cn/', category: 'library' },
      { id: 'xdu-jwc', label: '本科生院', url: 'https://jwc.xidian.edu.cn/', category: 'calendar' },
    ],
    wisedu: {
      casLoginUrl: 'https://ids.xidian.edu.cn/authserver/login?service=https%3A%2F%2Fehall.xidian.edu.cn%2Flogin%3Fservice%3Dhttps%3A%2F%2Fehall.xidian.edu.cn%2Fnew%2Findex.html',
      portalBaseUrl: 'https://ehall.xidian.edu.cn',
      allowedHosts: ['ehall.xidian.edu.cn', 'ids.xidian.edu.cn', 'webvpn.xidian.edu.cn'],
      timetablePaths: [
        '/jwapp/sys/wdkb/modules/xskcb/xskcb.do',
        '/jwapp/sys/wdkb/modules/xskcb/cxxszhxqkb.do',
      ],
      gradePaths: [
        '/jwapp/sys/cjcx/modules/cjcx/xscjcx.do',
      ],
      examPaths: [
        '/jwapp/sys/kwgl/modules/wdksap/wdksap.do',
      ],
      webVpnUrl: 'https://webvpn.xidian.edu.cn/',
    },
  },
  {
    id: 'xjtu',
    schoolName: '西安交通大学',
    shortCode: 'XJTU',
    city: '西安',
    dockLabel: '西交',
    dockIcon: 'landmark',
    campusTitle: '西交校园',
    campusSubtitle: '金智 EHall · 50 分钟作息 · 考务',
    authPortalLabel: '西安交通大学 · 统一身份认证',
    authPortalHint: '内置金智 EHall 交互登录，自动适配兴庆/雁塔/创新港作息',
    portalType: 'wisedu',
    defaultSeedId: 'iris',
    defaultSemesterStart: '2026-09-07',
    bellPresets: [
      {
        id: 'xjtu-winter',
        label: '西交冬春 08:00',
        shortLabel: '冬春 08:00',
        season: 'winterSpring',
        periodBreaks: [5, 9],
        slots: XJTU_WINTER_BELL_SLOTS,
      },
      {
        id: 'xjtu-summer',
        label: '西交夏秋 08:00',
        shortLabel: '夏秋 08:00',
        season: 'summerAutumn',
        periodBreaks: [5, 9],
        slots: XJTU_SUMMER_BELL_SLOTS,
      },
    ],
    quickLinks: [
      { id: 'xjtu-ehall', label: '师生综合大厅', url: 'https://ehall.xjtu.edu.cn/', category: 'academic' },
      { id: 'xjtu-dean', label: '教务处', url: 'https://dean.xjtu.edu.cn/', category: 'calendar' },
      { id: 'xjtu-lib', label: '钱学森图书馆', url: 'https://www.lib.xjtu.edu.cn/', category: 'library' },
      { id: 'xjtu-vpn', label: '校外 WebVPN', url: 'https://webvpn.xjtu.edu.cn/', category: 'campus' },
    ],
    wisedu: {
      casLoginUrl: 'https://ehall.xjtu.edu.cn/login?service=https%3A%2F%2Fehall.xjtu.edu.cn%2Fnew%2Findex.html',
      portalBaseUrl: 'https://ehall.xjtu.edu.cn',
      allowedHosts: ['ehall.xjtu.edu.cn', 'login.xjtu.edu.cn', 'org.xjtu.edu.cn', 'webvpn.xjtu.edu.cn'],
      timetablePaths: [
        '/jwapp/sys/wdkb/modules/xskcb/xskcb.do',
        '/jwapp/sys/wdkb/modules/xskcb/cxxszhxqkb.do',
      ],
      gradePaths: [
        '/jwapp/sys/cjcx/modules/cjcx/xscjcx.do',
      ],
      examPaths: [
        '/jwapp/sys/kwgl/modules/wdksap/wdksap.do',
      ],
      webVpnUrl: 'https://webvpn.xjtu.edu.cn/',
    },
  },
  {
    id: 'generic',
    schoolName: '通用高校模式',
    shortCode: 'UNIX',
    city: '全国',
    dockLabel: '校园',
    dockIcon: 'compass',
    campusTitle: '通用校园',
    campusSubtitle: 'AI 识图导课 · 自主排课工作台',
    authPortalLabel: '无需教务账号 · AI 与手动导入',
    authPortalHint: '支持截屏/表格 AI 一键生成课表，适配任意高校',
    portalType: 'generic',
    defaultSeedId: 'emerald',
    defaultSemesterStart: '2026-09-07',
    bellPresets: [
      {
        id: 'generic-standard',
        label: '通用 12 节 08:00',
        shortLabel: '标准 08:00',
        periodBreaks: [5, 9],
        slots: GENERIC_STANDARD_BELL_SLOTS,
      },
    ],
    quickLinks: [],
  },
];

// ---------------------------------------------------------------------------
// Runtime State + Hot-Update Registry Merger
// ---------------------------------------------------------------------------

const SCHOOL_STORAGE_KEY = 'unix.school.v1';
const REMOTE_REGISTRY_CACHE_KEY = 'unix.school_registry_remote.v1';

type SchoolChangeListener = (schoolId: SchoolId, manifest: SchoolManifest) => void;
const schoolListeners = new Set<SchoolChangeListener>();

let remoteOverrides: SchoolManifest[] = [];
let cachedActiveSchoolId: SchoolId | null = null;

function isSafeHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isValidSlotArray(slots: unknown): slots is SchoolSectionSlot[] {
  if (!Array.isArray(slots) || slots.length < 4 || slots.length > 16) return false;
  return slots.every(
    (s) =>
      s &&
      typeof s === 'object' &&
      typeof (s as SchoolSectionSlot).section === 'number' &&
      typeof (s as SchoolSectionSlot).start === 'string' &&
      typeof (s as SchoolSectionSlot).end === 'string',
  );
}

/**
 * Pure merger: combines bundled manifests with a remote hot-update payload.
 * Built-in schools receive safe field updates (semesterStart, bellPresets, quickLinks, wisedu URLs);
 * extra remote Wisedu schools with complete required fields are appended dynamically.
 */
export function mergeRemoteSchoolRegistry(
  bundled: readonly SchoolManifest[],
  remote: RemoteSchoolRegistryPayload | null | undefined,
): SchoolManifest[] {
  const result = bundled.map((m) => ({ ...m }));
  if (!remote || remote.schemaVersion !== 1 || !Array.isArray(remote.schools)) {
    return result;
  }

  for (const patch of remote.schools) {
    if (!patch || typeof patch.id !== 'string' || !patch.id.trim()) continue;
    const normalizedId = patch.id.trim().toLowerCase() as SchoolId;
    const existingIdx = result.findIndex((m) => m.id === normalizedId);

    const safeQuickLinks = Array.isArray(patch.quickLinks)
      ? patch.quickLinks.filter(
          (l: SchoolQuickLink) =>
            l && typeof l.id === 'string' && typeof l.label === 'string' && isSafeHttpUrl(l.url),
        )
      : undefined;

    const safeBellPresets = Array.isArray(patch.bellPresets)
      ? patch.bellPresets.filter(
          (p: BellSchedulePreset) =>
            p &&
            typeof p.id === 'string' &&
            typeof p.label === 'string' &&
            Array.isArray(p.periodBreaks) &&
            isValidSlotArray(p.slots),
        )
      : undefined;

    const safeWisedu =
      patch.wisedu &&
      isSafeHttpUrl(patch.wisedu.casLoginUrl) &&
      isSafeHttpUrl(patch.wisedu.portalBaseUrl) &&
      Array.isArray(patch.wisedu.allowedHosts) &&
      patch.wisedu.allowedHosts.length > 0
        ? patch.wisedu
        : undefined;

    if (existingIdx >= 0) {
      const base = result[existingIdx];
      result[existingIdx] = {
        ...base,
        defaultSemesterStart:
          typeof patch.defaultSemesterStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(patch.defaultSemesterStart)
            ? patch.defaultSemesterStart
            : base.defaultSemesterStart,
        campusSubtitle:
          typeof patch.campusSubtitle === 'string' && patch.campusSubtitle.trim()
            ? patch.campusSubtitle.trim()
            : base.campusSubtitle,
        bellPresets: safeBellPresets && safeBellPresets.length > 0 ? safeBellPresets : base.bellPresets,
        quickLinks: safeQuickLinks && safeQuickLinks.length > 0 ? safeQuickLinks : base.quickLinks,
        wisedu: safeWisedu ? { ...base.wisedu, ...safeWisedu } : base.wisedu,
      };
    } else if (
      patch.portalType === 'wisedu' &&
      typeof patch.schoolName === 'string' &&
      patch.schoolName.trim() &&
      typeof patch.shortCode === 'string' &&
      patch.shortCode.trim() &&
      safeWisedu &&
      safeBellPresets &&
      safeBellPresets.length > 0
    ) {
      result.push({
        id: normalizedId,
        schoolName: patch.schoolName.trim(),
        shortCode: patch.shortCode.trim().toUpperCase().slice(0, 8),
        city: typeof patch.city === 'string' && patch.city.trim() ? patch.city.trim() : '中国',
        dockLabel:
          typeof patch.dockLabel === 'string' && patch.dockLabel.trim()
            ? patch.dockLabel.trim().slice(0, 4)
            : patch.shortCode.trim().slice(0, 4),
        dockIcon: patch.dockIcon ?? 'landmark',
        campusTitle:
          typeof patch.campusTitle === 'string' && patch.campusTitle.trim()
            ? patch.campusTitle.trim()
            : `${patch.schoolName.trim()}校园`,
        campusSubtitle:
          typeof patch.campusSubtitle === 'string' && patch.campusSubtitle.trim()
            ? patch.campusSubtitle.trim()
            : '金智 EHall · 课表 · 成绩',
        authPortalLabel:
          typeof patch.authPortalLabel === 'string' && patch.authPortalLabel.trim()
            ? patch.authPortalLabel.trim()
            : `${patch.schoolName.trim()} · 统一认证`,
        authPortalHint:
          typeof patch.authPortalHint === 'string' && patch.authPortalHint.trim()
            ? patch.authPortalHint.trim()
            : '内置金智 EHall 交互登录，自动采集课表与成绩',
        portalType: 'wisedu',
        defaultSeedId: typeof patch.defaultSeedId === 'string' ? patch.defaultSeedId : 'apple',
        defaultSemesterStart:
          typeof patch.defaultSemesterStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(patch.defaultSemesterStart)
            ? patch.defaultSemesterStart
            : '2026-09-07',
        bellPresets: safeBellPresets,
        quickLinks: safeQuickLinks ?? [],
        wisedu: safeWisedu,
      });
    }
  }

  return result;
}

function ensureRemoteOverridesLoaded(): void {
  if (remoteOverrides.length > 0) return;
  if (typeof window === 'undefined' || !window.localStorage) {
    remoteOverrides = [...BUILTIN_SCHOOL_MANIFESTS];
    return;
  }
  try {
    const raw = window.localStorage.getItem(REMOTE_REGISTRY_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RemoteSchoolRegistryPayload;
      remoteOverrides = mergeRemoteSchoolRegistry(BUILTIN_SCHOOL_MANIFESTS, parsed);
      return;
    }
  } catch {
    // Ignore malformed remote cache
  }
  remoteOverrides = [...BUILTIN_SCHOOL_MANIFESTS];
}

export function applyRemoteSchoolRegistry(payload: RemoteSchoolRegistryPayload): readonly SchoolManifest[] {
  remoteOverrides = mergeRemoteSchoolRegistry(BUILTIN_SCHOOL_MANIFESTS, payload);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(REMOTE_REGISTRY_CACHE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }
  const active = getActiveSchoolManifest();
  for (const listener of schoolListeners) {
    listener(active.id, active);
  }
  return remoteOverrides;
}

export function getAllSchoolManifests(): readonly SchoolManifest[] {
  ensureRemoteOverridesLoaded();
  return remoteOverrides;
}

export function getDefaultSchoolId(): SchoolId {
  try {
    const envRaw =
      typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SCHOOL_EDITION;
    const normalized = String(envRaw ?? '').trim().toLowerCase();
    if (normalized === 'buct' || normalized === 'xidian' || normalized === 'xjtu' || normalized === 'generic') {
      return normalized;
    }
  } catch {
    // Ignore non-Vite runtime
  }
  return 'nwpu';
}

export function hasExplicitSchoolSelection(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return Boolean(window.localStorage.getItem(SCHOOL_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function getSchoolManifest(id?: SchoolId | null): SchoolManifest {
  ensureRemoteOverridesLoaded();
  const target = (id || '').trim().toLowerCase();
  const found = remoteOverrides.find((m) => m.id === target);
  return found ?? remoteOverrides[0];
}

export function getActiveSchoolId(): SchoolId {
  if (cachedActiveSchoolId) {
    return getSchoolManifest(cachedActiveSchoolId).id;
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const stored = window.localStorage.getItem(SCHOOL_STORAGE_KEY);
      if (stored) {
        const resolved = getSchoolManifest(stored as SchoolId).id;
        cachedActiveSchoolId = resolved;
        return resolved;
      }
    } catch {
      // Ignore storage access errors
    }
  }
  cachedActiveSchoolId = getDefaultSchoolId();
  return cachedActiveSchoolId;
}

export function getActiveSchoolManifest(): SchoolManifest {
  return getSchoolManifest(getActiveSchoolId());
}

export function setActiveSchoolId(nextId: SchoolId): SchoolManifest {
  const manifest = getSchoolManifest(nextId);
  cachedActiveSchoolId = manifest.id;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SCHOOL_STORAGE_KEY, manifest.id);
    } catch {
      // Ignore storage quota errors
    }
  }
  for (const listener of schoolListeners) {
    listener(manifest.id, manifest);
  }
  return manifest;
}

export function subscribeActiveSchool(listener: SchoolChangeListener): () => void {
  schoolListeners.add(listener);
  return () => {
    schoolListeners.delete(listener);
  };
}

/**
 * Resolves the appropriate seasonal bell schedule preset for a school and date.
 * - May 1 through Sep 30 -> 'summerAutumn'
 * - Oct 1 through Apr 30 -> 'winterSpring'
 */
export function resolveBellSeason(date: Date = new Date()): BellSeason {
  const month = date.getMonth() + 1;
  return month >= 5 && month <= 9 ? 'summerAutumn' : 'winterSpring';
}

export function resolveSeasonalBellPreset(
  manifest: SchoolManifest,
  date: Date = new Date(),
  preferredPresetId?: string | null,
): BellSchedulePreset {
  if (preferredPresetId) {
    const explicit = manifest.bellPresets.find((p) => p.id === preferredPresetId);
    if (explicit) return explicit;
  }
  const season = resolveBellSeason(date);
  // If first preset is campus-agnostic default (e.g., NWPU Chang'an), keep it unless all presets are seasonal
  const allSeasonal = manifest.bellPresets.every((p) => Boolean(p.season));
  if (allSeasonal) {
    const matched = manifest.bellPresets.find((p) => p.season === season);
    if (matched) return matched;
  }
  return manifest.bellPresets[0];
}
