import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { IS_BUCT_EDITION } from '../config/schoolEdition';
import {
  applyRemoteSchoolRegistry,
  getActiveSchoolId,
  getActiveSchoolManifest,
  hasExplicitSchoolSelection,
  setActiveSchoolId,
  subscribeActiveSchool,
  type SchoolId,
} from '../config/schoolRegistry';
import { mergeBuctCourses } from '../services/buctParsers';
import { canAutoSyncBuct, syncAllBuctData, isBuctNativeAndroid, loadBuctSnapshot } from '../services/buctPortal';
import { loadNwpuSnapshot } from '../services/nwpuPortal';
import { loadWiseduSnapshot } from '../services/wiseduPortal';
import { syncNativeTimetableWidget } from '../services/nativeWidgetBridge';
import { mergeScopedCourses } from '../services/wiseduParsers';
import {
  extractClockRangeFromText,
  healLegacyExamCourses,
  isBroadFullSemesterWeeks,
  matchesLegacyExamCourse,
  resolveEventScheduleFromText,
  type KnownExamLike,
} from '../utils/singleEventSchedule';
import {
  checkNotificationPermission,
  cancelManagedNativeNotifications,
  registerNotificationActionListener,
  requestNotificationPermission,
  syncNativeNotifications,
  type NotificationPermission,
  type NotificationSyncResult,
} from '../services/localNotifications';
import {
  loadUserWorkspace,
  loadWorkspaceSyncMeta,
  mergeWorkspaceSnapshots,
  saveUserWorkspace,
  saveWorkspaceSyncMeta,
  type WorkspaceData,
} from '../services/localStore';
import {
  UnixApiError,
  askChat,
  askPlanner,
  fetchRemoteSchoolRegistry,
  getAuthUser,
  getCloudWorkspace,
  loginAuth,
  logoutAuth,
  materialTextFromParse,
  parseMaterial,
  putCloudWorkspace,
  registerAuth,
  sendAuthCode,
  updateAuthProfile,
  type AuthUser,
  type ChatReply,
  type CloudWorkspaceSnapshot,
  type ParseResult,
  type PlanPreview,
  type PlannerDocument,
} from '../services/unixApi';
import type {
  AuroraMood,
  AuthStatus,
  ConflictBranch,
  Course,
  DarkroomEdit,
  FolioItem,
  ImportedCourse,
  MaterialFolder,
  MaterialItem,
  ReconcileDiffNode,
  ReviewProposal,
  Task,
  TaskFeedback,
  TaskNode,
  TimelineDay,
  TimelineNode,
  ToastMessage,
  ToastTone,
} from '../types/aura';

export const DEFAULT_SEMESTER_START = IS_BUCT_EDITION ? '2026-08-31' : '2026-09-07';
const STARTER_MATERIAL_IDS = new Set([
  'aura-mat-macro',
  'aura-mat-cs-dp',
  'aura-mat-stat-markov',
  'aura-mat-math-scan',
]);
const STARTER_TASK_IDS = new Set([
  'aura-task-econ',
  'aura-task-cs',
  'aura-task-stat',
  'aura-task-math',
]);
const STARTER_PROPOSAL_IDS = new Set([
  'aura-prop-econ-midterm',
  'aura-prop-math-room',
  'aura-prop-stat-hw4',
  'aura-prop-cs-lab',
]);
const STARTER_FOLDER_IDS = new Set(['aura-folder-core', 'aura-folder-exam']);

function isGarbledMeolArtifact(text?: string | null): boolean {
  const s = String(text || '');
  if (!s) return false;
  if (s.includes('\uFFFD')) return true;
  if (s.includes('北化在线待提交作业（点击北化在线查看详情）')) return true;
  return false;
}
const GUEST_ACTIVE_KEY = 'unix.guest.active.v1';
const GUEST_PROFILE_KEY = 'unix.guest.profile.v1';
const AURA_META_PREFIX = 'unix.aura.meta.v1:';
const GUEST_USER_ID = 'guest-local';
const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const DAY_ID_SLUGS = ['mon-01', 'tue-02', 'wed-03', 'thu-04', 'fri-05', 'sat-06', 'sun-07'];

const GUEST_DEFAULT_PROFILE: AuthUser = {
  id: 0,
  email: 'guest@unix.local',
  displayName: '本地访客',
  school: 'UniX 离线空间',
  major: 'AURA Chronometer',
  avatarDataUrl: '',
  signature: '以空间经纬，校准每一刻学业秩序',
};

interface AuraMetaState {
  proposals: ReviewProposal[];
  totalInitialProposals: number;
  resolvedCount: number;
  healedNodeIds: string[];
  healedBranches: Record<string, ConflictBranch>;
  darkroomEdits: Record<string, DarkroomEdit>;
  reconcileDiffs: ReconcileDiffNode[];
  activeDayId: string;
  activeFolioId: string;
}

type PersistedWorkspace = WorkspaceData<Course, MaterialItem, MaterialFolder, Task>;

const EMPTY_WORKSPACE: PersistedWorkspace = {
  courses: [],
  materials: [],
  folders: [],
  tasks: [],
  semesterStart: DEFAULT_SEMESTER_START,
  notificationOn: true,
};

function createStarterProposals(): ReviewProposal[] {
  return [
    {
      id: 'aura-prop-econ-midterm',
      courseCode: 'ECON 302',
      categoryLabel: '冲突检测',
      title: '宏观经济学 · 期中考试提前',
      shortIslandTitle: '宏观经济期中提前 · 待确认',
      oldTime: '19:00',
      newTime: '14:00',
      deltaLabel: '-5h',
      location: '主楼阶梯 B102',
      sourceLabel: '依据：教务处第14周教学周历 p.3',
      folioId: 'aura-mat-macro',
      confidence: 98,
      targetDayId: 'thu-04',
      conflictNote: '与算法实验课存在 90m 重叠',
      accentMood: 'crimson',
      courseId: 'aura-course-econ',
      materialId: 'aura-mat-macro',
      weekday: 4,
      startTime: '14:00',
      endTime: '16:00',
    },
    {
      id: 'aura-prop-math-room',
      courseCode: 'MATH 108',
      categoryLabel: '教室变动',
      title: '实变函数 · 考场换至教三 105',
      shortIslandTitle: '实变函数考场换至教三 · 待审',
      oldTime: '教二 208',
      newTime: '教三 105',
      deltaLabel: '换室',
      location: '教学三楼 105',
      sourceLabel: '依据：数学院考务补充通知.jpg p.1',
      folioId: 'aura-mat-math-scan',
      confidence: 99,
      targetDayId: 'tue-02',
      accentMood: 'amber',
      courseId: 'aura-course-math',
      materialId: 'aura-mat-math-scan',
      weekday: 2,
      startTime: '10:00',
      endTime: '11:40',
    },
    {
      id: 'aura-prop-stat-hw4',
      courseCode: 'STAT 211',
      categoryLabel: '截止校准',
      title: '随机过程 · 作业 #4 延后提交',
      shortIslandTitle: '随机过程作业顺延 24h · 待审',
      oldTime: '12/05',
      newTime: '12/06',
      deltaLabel: '+24h',
      location: 'Canvas · 23:59 截止',
      sourceLabel: '依据：第4章 Markov 链讲义 p.12',
      folioId: 'aura-mat-stat-markov',
      confidence: 97,
      targetDayId: 'fri-05',
      accentMood: 'cyan',
      courseId: 'aura-course-stat',
      materialId: 'aura-mat-stat-markov',
      weekday: 5,
      startTime: '09:00',
      endTime: '10:35',
    },
    {
      id: 'aura-prop-cs-lab',
      courseCode: 'CS 204',
      categoryLabel: 'AI 避让建议',
      title: '算法导论 · 动态规划实验顺延',
      shortIslandTitle: '算法实验避让挪至周五上午',
      oldTime: '周四 14:30',
      newTime: '周五 10:00',
      deltaLabel: '+1d',
      location: '计算机实验中心 302',
      sourceLabel: '依据：动态规划实验指南.pdf p.2',
      folioId: 'aura-mat-cs-dp',
      confidence: 96,
      targetDayId: 'fri-05',
      accentMood: 'emerald',
      courseId: 'aura-course-cs',
      materialId: 'aura-mat-cs-dp',
      weekday: 5,
      startTime: '10:00',
      endTime: '11:40',
    },
  ];
}

function createStarterDiffs(): ReconcileDiffNode[] {
  return [
    {
      id: 'aura-diff-math-room',
      title: '实变函数 · 期中教室变更',
      fromValue: '教二 208',
      toValue: '教三 105',
      timestampLabel: '刚刚解析 · 99%',
      confidence: 99,
      status: 'pending',
    },
    {
      id: 'aura-diff-stat-hw',
      title: '随机过程作业 #4 截止提交',
      toValue: '12月6日 23:59',
      timestampLabel: 'Canvas 自动对齐',
      confidence: 97,
      status: 'synced',
    },
  ];
}

function createGuestStarterWorkspace(): PersistedWorkspace {
  const courses: Course[] = [
    {
      id: 'aura-course-math',
      title: '实变函数 · 测度与可测函数',
      teacher: '周致远',
      room: '教二 208',
      weekday: 2,
      start: '10:00',
      end: '11:40',
      weeks: '1-20 周',
      tone: 'ink',
      courseCode: 'MATH 108',
    },
    {
      id: 'aura-course-econ',
      title: '宏观经济学 · 期中考试',
      teacher: '张衡',
      room: '主楼阶梯 B102',
      weekday: 4,
      start: '14:00',
      end: '16:00',
      weeks: '1-20 周',
      tone: 'ink',
      courseCode: 'ECON 302',
    },
    {
      id: 'aura-course-cs',
      title: '算法导论 · 动态规划实验',
      teacher: '陈明轩',
      room: '计算机实验中心 302',
      weekday: 4,
      start: '14:30',
      end: '16:05',
      weeks: '1-20 周',
      tone: 'soft',
      courseCode: 'CS 204',
    },
    {
      id: 'aura-course-stat',
      title: '随机过程与概率建模',
      teacher: '林若曦',
      room: '教二 301',
      weekday: 5,
      start: '09:00',
      end: '10:35',
      weeks: '1-20 周',
      tone: 'ink',
      courseCode: 'STAT 211',
    },
  ];

  const folders: MaterialFolder[] = [
    {
      id: 'aura-folder-core',
      name: '核心大纲与讲义',
      created: '2026-09-07',
      archived: false,
    },
    {
      id: 'aura-folder-exam',
      name: '考务通知与 OCR 扫描',
      created: '2026-09-10',
      archived: false,
    },
  ];

  const materials: MaterialItem[] = [
    {
      id: 'aura-mat-macro',
      title: '宏观经济学_2026秋_完整教学大纲.pdf',
      type: '课程',
      status: '待确认',
      archived: false,
      updated: '刚刚同步',
      detail: '第14周周四 14:00 期中考试 B102，闭卷形式，涵盖 IS-LM 模型与菲利普斯曲线推导。',
      folderId: 'aura-folder-core',
      fileName: '宏观经济学_2026秋_完整教学大纲.pdf',
      fileExtension: 'pdf',
      fileSize: '2.4 MB',
      courseCode: 'ECON 302',
      rawText: [
        '1. 本课程期中考核占总评成绩的 35%，重点考察动态随机一般均衡 (DSGE) 模型推导、跨期消费决策及货币政策传导机制的定量分析能力。',
        '2. 考核形式为闭卷笔试（90分钟），允许携带无编程功能的科学计算器，考场将统一提供标准正态分布表与对数线性化参考公式页。',
        '3. 原定第14周周四 19:00 期中测验，因教室统筹现调整至周四 14:00–16:00，地点变更为 主楼阶梯 B102，请各位同学提前 15 分钟携带校园卡入场核验。',
        '4. 如因不可抗力需申请缓考，须于考前 48 小时通过教务系统提交书面证明并抄送助教团队备案。',
      ].join('\n'),
    },
    {
      id: 'aura-mat-cs-dp',
      title: 'CS204_Lab05_动态规划实验指南.pdf',
      type: '文件',
      status: '待确认',
      archived: false,
      updated: '12 分钟前',
      detail: '如与学院统考冲突，实验课可顺延至周五 10:00-11:40 平行班席位。',
      folderId: 'aura-folder-core',
      fileName: 'CS204_Lab05_动态规划实验指南.pdf',
      fileExtension: 'pdf',
      fileSize: '1.1 MB',
      courseCode: 'CS 204',
      rawText: [
        '1. 本次实验涵盖最优子结构判定、区间 DP 与状态压缩记忆化搜索三类核心题型，需通过全部 18 组压力测试。',
        '2. 若同学所修其他主干课程恰逢第14周周四下午期中统考，可免审批直接顺延至周五 10:00–11:40 平行实验席位，在 AURA 确认避让即可自动占位。',
        '3. 请于实验开始前在 Git 仓库拉取最新的 C++/Rust 评测脚手架模板。',
      ].join('\n'),
    },
    {
      id: 'aura-mat-stat-markov',
      title: 'STAT211_Ch04_Markov链讲义.pdf',
      type: '文件',
      status: '已归档',
      archived: false,
      updated: '2 小时前',
      detail: '第4次书面作业延后至 12月6日 23:59 前提交至 Canvas。',
      folderId: 'aura-folder-core',
      fileName: 'STAT211_Ch04_Markov链讲义.pdf',
      fileExtension: 'pdf',
      fileSize: '3.6 MB',
      courseCode: 'STAT 211',
      rawText: [
        '1. 本周重点讨论离散时间马尔可夫链的状态分类（常返态、瞬时态与周期性）及其在排队模型中的应用。',
        '2. 请结合课堂推导的 Chapman-Kolmogorov 方程，自行完成讲义第 8 页的两道状态转移极限求解。',
        '3. 原定周五提交的第4次书面作业，顺延至周日 12月6日 23:59 截止提交至 Canvas，请附上完整矩阵幂运算过程。',
        '4. 下周二上午 09:00 教二 301 将直接进入连续时间泊松过程章节。',
      ].join('\n'),
    },
    {
      id: 'aura-mat-math-scan',
      title: 'MATH108_考场调整与考点扫描.jpg',
      type: '通知',
      status: '待确认',
      archived: false,
      updated: '昨天',
      detail: '实变函数期中答疑及考场由原 教二 208 变更为 教三 105。',
      folderId: 'aura-folder-exam',
      fileName: 'MATH108_考场调整与考点扫描.jpg',
      fileExtension: 'jpg',
      fileSize: '860 KB',
      courseCode: 'MATH 108',
      rawText: [
        '1. 核心证明范围涵盖 Lebesgue 外测度可数次可加性、Egorov 定理及 Lusin 定理直观构造思路。',
        '2. 【紧急变更】因教二阶梯教室检修，本周所有实变函数合班考前串讲与测验场地由 教二 208 统一变更为 教三 105，座位表按学号重新顺排。',
        '3. 建议重点重做课后习题 3.12 与补充讲义中构造 Cantor 集变体的反例。',
      ].join('\n'),
    },
  ];

  const tasks: Task[] = [
    {
      id: 'aura-task-econ',
      title: '核对宏观经济学 B102 期中入场安排',
      source: '宏观经济学_2026秋_完整教学大纲.pdf',
      materialId: 'aura-mat-macro',
      archived: false,
      nodes: [
        { id: 'aura-tn-econ-1', label: '确认周四 14:00 B102 考场变更', due: '2026-12-03', completed: false },
        { id: 'aura-tn-econ-2', label: '准备无编程科学计算器与校园卡', due: '2026-12-03', completed: false },
      ],
    },
    {
      id: 'aura-task-cs',
      title: '拉取算法实验 DP 评测脚手架并顺延席位',
      source: 'CS204_Lab05_动态规划实验指南.pdf',
      materialId: 'aura-mat-cs-dp',
      archived: false,
      nodes: [
        { id: 'aura-tn-cs-1', label: '避让周四期中，切换至周五 10:00 平行班', due: '2026-12-04', completed: false },
        { id: 'aura-tn-cs-2', label: '通过 18 组动态规划压力测试', due: '2026-12-05', completed: false },
      ],
    },
    {
      id: 'aura-task-stat',
      title: '提交随机过程作业 #4（Markov 链）',
      source: 'STAT211_Ch04_Markov链讲义.pdf',
      materialId: 'aura-mat-stat-markov',
      archived: false,
      nodes: [
        { id: 'aura-tn-stat-1', label: '完成 Chapman-Kolmogorov 状态转移推导', due: '2026-12-06', completed: true },
        { id: 'aura-tn-stat-2', label: '23:59 前上传 PDF 至 Canvas', due: '2026-12-06', completed: false },
      ],
    },
    {
      id: 'aura-task-math',
      title: '实变函数 Egorov 与 Lusin 定理串讲准备',
      source: 'MATH108_考场调整与考点扫描.jpg',
      materialId: 'aura-mat-math-scan',
      archived: false,
      nodes: [
        { id: 'aura-tn-math-1', label: '前往教三 105 确认座位表顺排', due: '2026-12-04', completed: false },
      ],
    },
  ];

  return {
    courses,
    materials,
    folders,
    tasks,
    semesterStart: DEFAULT_SEMESTER_START,
    notificationOn: true,
  };
}

function createStarterMeta(): AuraMetaState {
  const proposals = createStarterProposals();
  return {
    proposals,
    totalInitialProposals: proposals.length,
    resolvedCount: 0,
    healedNodeIds: [],
    healedBranches: {},
    darkroomEdits: {},
    reconcileDiffs: createStarterDiffs(),
    activeDayId: 'thu-04',
    activeFolioId: 'aura-mat-macro',
  };
}

function createEmptyMeta(): AuraMetaState {
  return {
    proposals: [],
    totalInitialProposals: 0,
    resolvedCount: 0,
    healedNodeIds: [],
    healedBranches: {},
    darkroomEdits: {},
    reconcileDiffs: [],
    activeDayId: 'thu-04',
    activeFolioId: '',
  };
}

export function toUserProfile(account: {
  id: number;
  email: string;
  displayName: string;
  school: string;
  major: string;
  avatarDataUrl?: string | null;
  signature?: string | null;
}): AuthUser {
  return {
    id: account.id,
    email: account.email,
    displayName: account.displayName,
    school: account.school,
    major: account.major,
    avatarDataUrl: account.avatarDataUrl || '',
    signature: account.signature || '',
  };
}

export async function compressAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('头像必须是图片文件');
  if (file.size > 8 * 1024 * 1024) throw new Error('图片不能超过 8MB');
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('图片读取失败'));
    });
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器不支持图片处理');
    const scale = Math.max(size / image.width, size / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (dataUrl.length > 550_000) throw new Error('头像压缩后仍然过大');
    return dataUrl;
  } finally {
    URL.revokeObjectURL(source);
  }
}

function collectKnownPortalExams(): KnownExamLike[] {
  const exams: KnownExamLike[] = [];
  try {
    for (const e of loadNwpuSnapshot().exams) {
      if (e.name && e.date) {
        exams.push({
          name: e.name,
          date: e.date,
          startTime: e.startTime,
          endTime: e.endTime,
          type: e.type,
          location: e.location,
        });
      }
    }
  } catch {
    // Ignore unavailable snapshot
  }
  try {
    for (const e of loadBuctSnapshot().exams) {
      if (e.name && e.date) {
        exams.push({
          name: e.name,
          date: e.date,
          startTime: e.startTime,
          endTime: e.endTime,
          type: e.type,
          location: e.location,
        });
      }
    }
  } catch {
    // Ignore unavailable snapshot
  }
  for (const schoolId of ['xidian', 'xjtu'] as const) {
    try {
      for (const e of loadWiseduSnapshot(schoolId).exams) {
        if (e.courseName && e.date) {
          exams.push({
            name: e.courseName,
            date: e.date,
            startTime: e.startTime,
            endTime: e.endTime,
            location: e.room,
          });
        }
      }
    } catch {
      // Ignore unavailable snapshot
    }
  }
  return exams;
}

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

export function parseClockMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Parses Chinese university week strings including multi-segment holiday splits
 * and odd/even parity, e.g. "1-4周,6-16周", "1-15周(单)", "2-16周(双)", "第1-3,5,7-14周".
 * Returns null if the string has no numeric weeks (meaning active every week).
 */
export function parseCourseWeeksSet(weeks: string): Set<number> | null {
  const raw = String(weeks || '').trim();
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

export function courseWeekRange(weeks: string): { start: number; end: number } {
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

export function semesterWeekForDate(semesterStart: string, date: Date): number | null {
  const start = parseLocalDate(semesterStart);
  if (!start) return null;
  const calendarDay = (value: Date) =>
    Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / 86_400_000;
  return Math.floor((calendarDay(date) - calendarDay(start)) / 7) + 1;
}

export function courseIsActiveThisWeek(
  course: Pick<Course, 'weeks'>,
  semesterStart: string,
  date: Date,
): boolean {
  const week = semesterWeekForDate(semesterStart, date);
  if (week === null) return true;
  const weekSet = parseCourseWeeksSet(course.weeks);
  if (!weekSet) return true;
  return weekSet.has(week);
}

export function weekDates(offset: number, semesterStart = DEFAULT_SEMESTER_START): Date[] {
  const start = parseLocalDate(semesterStart) ?? new Date(2026, 8, 7);
  start.setDate(start.getDate() + offset * 7);
  return WEEKDAY_LABELS.map((_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

export function fileExtension(name: string): string {
  const extension = name.split('.').pop()?.toLowerCase();
  return extension && extension !== name.toLowerCase() ? extension : '';
}

export function materialTypeFromFile(file: File): MaterialItem['type'] {
  const extension = fileExtension(file.name);
  if (['txt', 'md', 'markdown'].includes(extension)) return '文本';
  return '文件';
}

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif'].includes(fileExtension(file.name))
  );
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string' && result.startsWith('data:')) {
        resolve(result);
      } else {
        reject(new Error('图片读取失败'));
      }
    };
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.onabort = () => reject(new Error('图片读取已取消'));
    reader.readAsDataURL(file);
  });
}

export function plannerDocumentFromMaterial(material: MaterialItem): PlannerDocument {
  const fields = material.parseResult?.fields ?? [];
  const extracted = fields
    .filter((field) => field.value !== null && field.value !== '')
    .map(
      (field) =>
        `${field.field_name}: ${Array.isArray(field.value) ? field.value.join('、') : String(field.value)}`,
    )
    .join('\n');
  const text = [material.rawText, material.detail, extracted]
    .filter(Boolean)
    .join('\n')
    .slice(0, 12000);
  const sourceRefs = fields
    .filter((field) => field.source_quote)
    .map((field) => ({
      document_id: material.id,
      field_id: field.field_id,
      source_quote: field.source_quote || undefined,
      page: field.page || undefined,
    }));
  return {
    document_id: material.id,
    title: material.title,
    text: text || material.title,
    source_refs:
      sourceRefs.length > 0
        ? sourceRefs
        : [{ document_id: material.id, source_quote: text.slice(0, 500) }],
  };
}

function parseMaterialDue(value: string): string {
  const fullDate = /(\d{4})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})/.exec(value);
  if (fullDate) {
    return `${fullDate[1]}-${fullDate[2].padStart(2, '0')}-${fullDate[3].padStart(2, '0')}`;
  }
  const shortDate = /(\d{1,2})\s*[月./-]\s*(\d{1,2})(?:\s*日)?/.exec(value);
  if (!shortDate) return '待确认';
  const year = new Date().getFullYear();
  return `${year}-${shortDate[1].padStart(2, '0')}-${shortDate[2].padStart(2, '0')}`;
}

function materialDateValues(value: string): string[] {
  return value.match(/(?:\d{4}\s*[年./-]\s*)?\d{1,2}\s*[月./-]\s*\d{1,2}(?:\s*日)?/g) ?? [];
}

export function materialTaskNodes(material: MaterialItem): TaskNode[] {
  const fields = material.parseResult?.fields ?? [];
  const deadlineFieldPattern =
    /截止|日期|时间|提交|报名|考试|缴费|上交|完成|deadline|due|date|time|submit|registration|exam|payment/i;
  const deadlineFields = fields.filter((field) => {
    if (field.value === null || field.value === '') return false;
    const value = Array.isArray(field.value) ? field.value.join('、') : String(field.value);
    return deadlineFieldPattern.test(field.field_name) || materialDateValues(value).length > 0;
  });
  const nodes: TaskNode[] = [
    {
      id: `${material.id}-confirm`,
      label: '查看并确认资料内容',
      due: '待确认',
      completed: false,
    },
  ];
  deadlineFields.forEach((field, index) => {
    const value = Array.isArray(field.value) ? field.value.join('、') : String(field.value);
    nodes.push({
      id: `${material.id}-deadline-${field.field_id || index}`,
      label: `${field.field_name}：${value}`,
      due: parseMaterialDue(value),
      completed: false,
    });
  });
  const sourceText = [material.rawText, material.detail].filter(Boolean).join('\n');
  const existingDates = new Set(
    deadlineFields.map((field) => {
      const value = Array.isArray(field.value) ? field.value.join('、') : String(field.value);
      return materialDateValues(value).map(parseMaterialDue).join('|');
    }),
  );
  materialDateValues(sourceText).forEach((date, index) => {
    const normalized = parseMaterialDue(date);
    if (existingDates.has(normalized)) return;
    existingDates.add(normalized);
    nodes.push({
      id: `${material.id}-source-date-${index}`,
      label: `资料中的日期：${date}`,
      due: normalized,
      completed: false,
    });
  });
  return nodes;
}

export function taskFromMaterial(material: MaterialItem): Task {
  return {
    id: `material-task-${material.id}`,
    title: `确认资料：${material.title}`,
    source: material.title,
    materialId: material.id,
    archived: false,
    nodes: materialTaskNodes(material),
  };
}

function loadAuraMeta(userKey: string, fallback: AuraMetaState): AuraMetaState {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(`${AURA_META_PREFIX}${encodeURIComponent(userKey)}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AuraMetaState>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      proposals: Array.isArray(parsed.proposals) ? parsed.proposals : fallback.proposals,
      totalInitialProposals:
        typeof parsed.totalInitialProposals === 'number'
          ? parsed.totalInitialProposals
          : fallback.totalInitialProposals,
      resolvedCount:
        typeof parsed.resolvedCount === 'number' ? parsed.resolvedCount : fallback.resolvedCount,
      healedNodeIds: Array.isArray(parsed.healedNodeIds)
        ? parsed.healedNodeIds
        : fallback.healedNodeIds,
      healedBranches:
        parsed.healedBranches && typeof parsed.healedBranches === 'object'
          ? parsed.healedBranches
          : fallback.healedBranches,
      darkroomEdits:
        parsed.darkroomEdits && typeof parsed.darkroomEdits === 'object'
          ? parsed.darkroomEdits
          : fallback.darkroomEdits,
      reconcileDiffs: Array.isArray(parsed.reconcileDiffs)
        ? parsed.reconcileDiffs
        : fallback.reconcileDiffs,
      activeDayId: fallback.activeDayId,
      activeFolioId:
        typeof parsed.activeFolioId === 'string'
          ? parsed.activeFolioId
          : fallback.activeFolioId,
    };
  } catch {
    return fallback;
  }
}

function saveAuraMeta(userKey: string, meta: AuraMetaState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      `${AURA_META_PREFIX}${encodeURIComponent(userKey)}`,
      JSON.stringify(meta),
    );
  } catch {
    // Best-effort storage
  }
}

function loadGuestProfile(): AuthUser {
  if (typeof window === 'undefined' || !window.localStorage) return GUEST_DEFAULT_PROFILE;
  try {
    const raw = window.localStorage.getItem(GUEST_PROFILE_KEY);
    if (!raw) return GUEST_DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    return {
      ...GUEST_DEFAULT_PROFILE,
      displayName:
        typeof parsed.displayName === 'string' && parsed.displayName.trim()
          ? parsed.displayName
          : GUEST_DEFAULT_PROFILE.displayName,
      school: typeof parsed.school === 'string' ? parsed.school : GUEST_DEFAULT_PROFILE.school,
      major: typeof parsed.major === 'string' ? parsed.major : GUEST_DEFAULT_PROFILE.major,
      avatarDataUrl: typeof parsed.avatarDataUrl === 'string' ? parsed.avatarDataUrl : '',
      signature:
        typeof parsed.signature === 'string'
          ? parsed.signature
          : GUEST_DEFAULT_PROFILE.signature,
    };
  } catch {
    return GUEST_DEFAULT_PROFILE;
  }
}

function formatDurationGap(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h <= 0) return `${m}m 缓冲间隙`;
  if (m === 0) return `${h}h 空闲窗口 · 适合深度复盘`;
  return `${h}h ${m}m 空闲窗口 · 适合集中巩固`;
}

function inferCourseCode(course: Course): string {
  if (course.courseCode) return course.courseCode;
  if (/宏观|经济|ECON/i.test(course.title)) return 'ECON 302';
  if (/算法|计算|CS/i.test(course.title)) return 'CS 204';
  if (/随机|概率|STAT/i.test(course.title)) return 'STAT 211';
  if (/实变|高数|数学|MATH/i.test(course.title)) return 'MATH 108';
  return course.title.slice(0, 8).toUpperCase();
}

function toneForCourse(course: Course, index: number): TimelineNode['tone'] {
  const code = inferCourseCode(course);
  if (code.includes('ECON')) return 'emerald';
  if (code.includes('CS')) return 'violet';
  if (code.includes('MATH')) return 'amber';
  if (code.includes('STAT')) return 'cyan';
  const palette: TimelineNode['tone'][] = ['cyan', 'emerald', 'amber', 'violet'];
  return palette[index % palette.length];
}

function accentForMaterial(material: MaterialItem, idx: number): FolioItem['accent'] {
  const code = material.courseCode || material.title;
  if (/STAT|随机/i.test(code)) return 'cyan';
  if (/CS|算法/i.test(code)) return 'violet';
  if (/MATH|实变|高数/i.test(code)) return 'crimson';
  if (/ECON|宏观/i.test(code)) return 'amber';
  const accents: FolioItem['accent'][] = ['cyan', 'violet', 'amber', 'crimson'];
  return accents[idx % accents.length];
}

function buildTimelineDays(
  courses: Course[],
  materials: MaterialItem[],
  semesterStart: string,
  weekOffset: number,
  healedNodeIds: string[],
  healedBranches: Record<string, ConflictBranch>,
): TimelineDay[] {
  const dates = weekDates(weekOffset, semesterStart);
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;

  return dates.map((date, idx) => {
    const weekdayIndex = idx + 1;
    const dayId = DAY_ID_SLUGS[idx];
    const dateKey = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    const isToday = dateKey === todayKey;
    const dayNum = String(date.getDate()).padStart(2, '0');
    const monthNum = date.getMonth() + 1;
    const weekday = WEEKDAY_LABELS[idx];

    const activeCourses = courses
      .filter((c) => c.weekday === weekdayIndex && courseIsActiveThisWeek(c, semesterStart, date))
      .slice()
      .sort((a, b) => (parseClockMinutes(a.start) ?? 0) - (parseClockMinutes(b.start) ?? 0));

    const nodes: TimelineNode[] = [];
    const consumedOverlapIds = new Set<string>();
    const pairedBranchByHostId = new Map<string, ConflictBranch>();

    // Pair any deferrable 'soft' lab course with its overlapping primary ('ink') course
    // regardless of chronological start order so user-edited primary courses are never swallowed.
    for (const primary of activeCourses) {
      if (primary.tone === 'soft') continue;
      const pStart = parseClockMinutes(primary.start) ?? 9 * 60;
      const pEnd = parseClockMinutes(primary.end) ?? pStart + 90;
      const softOverlap = activeCourses.find((other) => {
        if (other.id === primary.id || other.tone !== 'soft' || consumedOverlapIds.has(other.id)) {
          return false;
        }
        const oStart = parseClockMinutes(other.start) ?? 0;
        const oEnd = parseClockMinutes(other.end) ?? oStart + 90;
        return Math.min(pEnd, oEnd) - Math.max(pStart, oStart) >= 45;
      });
      if (softOverlap) {
        consumedOverlapIds.add(softOverlap.id);
        const branchId = `conflict-${dayId}-${primary.id}-${softOverlap.id}`;
        const resolved = healedNodeIds.includes(branchId);
        pairedBranchByHostId.set(primary.id, {
          id: branchId,
          title: `冲突：${softOverlap.title.split('·')[0].trim()}`,
          originalTime: `${softOverlap.start} - ${softOverlap.end}`,
          suggestedTime: '周五 10:00',
          suggestedDayId: 'fri-05',
          suggestedStart: '10:00',
          suggestedEnd: '11:40',
          conflictCourseId: softOverlap.id,
          resolved,
        });
      }
    }

    activeCourses.forEach((course, cIdx) => {
      if (consumedOverlapIds.has(course.id)) return;
      const startMins = parseClockMinutes(course.start) ?? 9 * 60;
      const endMins = parseClockMinutes(course.end) ?? startMins + 90;
      const durationMins = Math.max(30, endMins - startMins);
      const code = inferCourseCode(course);
      const linkedMat = materials.find(
        (m) => m.courseCode === code || m.title.includes(course.title.split('·')[0].trim()),
      );

      const nodeId = `node-${dayId}-${course.id}`;
      let conflictBranch: ConflictBranch | undefined = pairedBranchByHostId.get(course.id);

      if (!conflictBranch && healedBranches[nodeId]) {
        conflictBranch = { ...healedBranches[nodeId], resolved: true };
      }

      const prevNode = nodes[nodes.length - 1];
      let gapBeforeLabel: string | undefined;
      if (prevNode) {
        const prevEnd = parseClockMinutes(prevNode.end) ?? 0;
        const gap = startMins - prevEnd;
        if (gap >= 90) {
          gapBeforeLabel = formatDurationGap(gap);
        }
      }

      nodes.push({
        id: nodeId,
        courseId: course.id,
        start: course.start,
        end: course.end,
        durationMins,
        title: course.title,
        subtitle: `${course.teacher || '任课教师待补'} · ${course.weeks}`,
        location: course.room || '教室待定',
        courseCode: code,
        statusLabel: conflictBranch && !conflictBranch.resolved ? '存在冲突分叉' : '已排入子午线',
        tone: toneForCourse(course, cIdx),
        folioId: linkedMat?.id,
        gapBeforeLabel,
        conflictBranch,
      });
    });

    const hasUnresolved = nodes.some((n) => n.conflictBranch && !n.conflictBranch.resolved);
    const suffix = isToday ? '今日脉络' : nodes.length > 0 ? '日程已校准' : '自由呼吸窗';
    const syncRate = hasUnresolved ? '96%' : '100%';

    return {
      id: dayId,
      weekday,
      weekdayIndex,
      dayNum,
      dateLabel: `${monthNum}月${date.getDate()}日 · ${weekday} · ${suffix}`,
      syncRate,
      nodes,
    };
  });
}

function buildFolioItems(
  materials: MaterialItem[],
  darkroomEdits: Record<string, DarkroomEdit>,
  proposals: ReviewProposal[],
): FolioItem[] {
  return materials.map((material, idx) => {
    const code =
      material.courseCode ||
      (/ECON|宏观/i.test(material.title)
        ? 'ECON 302'
        : /CS|算法/i.test(material.title)
          ? 'CS 204'
          : /STAT|随机/i.test(material.title)
            ? 'STAT 211'
            : /MATH|实变|高数/i.test(material.title)
              ? 'MATH 108'
              : `DOC-${String(idx + 1).padStart(2, '0')}`);

    const rawParagraphs = (material.rawText || material.detail || material.title)
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);

    const paragraphs = rawParagraphs.length > 0 ? rawParagraphs : [material.detail || material.title];
    const edit = darkroomEdits[material.id];
    const highlightedParagraphIndex = edit
      ? Math.min(edit.paragraphIndex, paragraphs.length - 1)
      : Math.min(paragraphs.length > 2 ? 2 : paragraphs.length - 1, paragraphs.length - 1);

    const updatedParagraphs = edit
      ? paragraphs.map((p, pIdx) => (pIdx === edit.paragraphIndex ? edit.text : p))
      : paragraphs;

    const linkedProposal = proposals.find(
      (p) => p.folioId === material.id || p.materialId === material.id || p.courseCode === code,
    );

    const parseFields = material.parseResult?.fields ?? [];
    const extractedCount = Math.max(parseFields.length, updatedParagraphs.length);

    return {
      id: material.id,
      materialId: material.id,
      courseCode: code,
      courseTag: material.title,
      fileName: material.fileName || material.title,
      pageSummary: material.fileSize || (material.imageDataUrl ? 'OCR 图像' : '已索引'),
      extractedCount,
      confidence: 97,
      highlightSnippet:
        edit?.text ||
        material.detail ||
        updatedParagraphs[highlightedParagraphIndex] ||
        material.title,
      highlightPage: 'P.01',
      linkedChangeLabel: linkedProposal ? linkedProposal.title : `${code} · 已入库同步`,
      linkedTime: linkedProposal ? linkedProposal.newTime : material.updated,
      linkedLocation: linkedProposal ? linkedProposal.location : material.status,
      accent: accentForMaterial(material, idx),
      documentTitle: material.title.replace(/\.[a-z0-9]+$/i, ''),
      department: code.startsWith('ECON')
        ? 'DEPT. OF ECONOMICS'
        : code.startsWith('CS')
          ? 'SCHOOL OF COMPUTER SCIENCE'
          : code.startsWith('STAT')
            ? 'DEPT. OF STATISTICS'
            : code.startsWith('MATH')
              ? 'DEPT. OF MATHEMATICS'
              : 'UNIX DIGITAL ARCHIVE',
      archiveCode: `ARCHIVE // ${code.replace(/\s+/g, '-')}`,
      sectionHeading: '§ 核心条文与光学溯源',
      paragraphs: updatedParagraphs,
      highlightedParagraphIndex,
      imageDataUrl: material.imageDataUrl,
      folderId: material.folderId,
      archived: material.archived,
      status: material.status,
      gradingWeights: code.startsWith('ECON')
        ? [
            { label: '平时研读与随堂测验', weight: '25%' },
            { label: '期中闭卷笔试 (B102)', weight: '35%', highlight: true },
            { label: '期末综合论文答辩', weight: '40%' },
          ]
        : [
            { label: '阶段性作业与实验', weight: '40%' },
            { label: '期中/核心测验', weight: '30%', highlight: true },
            { label: '期末综合考核', weight: '30%' },
          ],
      taNote: edit?.verified
        ? '已完成人工校准并锁定至时光轨'
        : '点击琥珀色激光高亮段落可直接微调并回写时间轴',
    };
  });
}

export interface AuraAuthContext {
  status: AuthStatus;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (input: {
    email: string;
    password: string;
    code: string;
    displayName: string;
  }) => Promise<AuthUser>;
  sendCode: (email: string) => Promise<{ expiresIn: number }>;
  enterGuestMode: () => void;
  logout: () => Promise<void>;
  updateProfile: (input: {
    displayName?: string;
    school?: string;
    schoolId?: string;
    major?: string;
    avatarDataUrl?: string;
    signature?: string;
  }) => Promise<AuthUser>;
}

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'conflict';

export interface AuraWorkspaceContext {
  courses: Course[];
  semesterStart: string;
  materials: MaterialItem[];
  folders: MaterialFolder[];
  tasks: Task[];
  proposals: ReviewProposal[];
  totalInitialProposals: number;
  resolvedCount: number;
  days: TimelineDay[];
  folios: FolioItem[];
  reconcileDiffs: ReconcileDiffNode[];
  unresolvedCount: number;
  toast: ToastMessage | null;
  notificationOn: boolean;
  permission: NotificationPermission;
  lastSavedAt: string | null;
  cloudSyncStatus: CloudSyncStatus;
  cloudRevision: number;
  cloudConflict: CloudWorkspaceSnapshot | null;
  weekOffset: number;
  activeDayId: string;
  activeFolioId: string;
}

export interface AuraActionsContext {
  confirmProposal: (proposalId: string) => void;
  dismissProposal: (proposalId: string) => void;
  undoLastProposal: () => void;
  editProposal: (proposalId: string, nextTime: string, nextLocation: string) => void;
  resetProposals: () => void;
  healConflict: (dayId: string, nodeId: string) => void;
  addCourse: (course: Omit<Course, 'id'> & { id?: string }) => Course;
  upsertExamCourse: (course: Course, examName: string) => 'added' | 'upgraded' | 'exists';
  healExamCourses: (knownExams?: readonly KnownExamLike[]) => number;
  deleteCourse: (courseId: string) => void;
  applyNwpuSchedule: (courses: ImportedCourse[], start: string, replace?: boolean) => void;
  applyBuctSchedule: (courses: ImportedCourse[], start: string, replace?: boolean) => void;
  applyWiseduSchedule: (schoolId: SchoolId, courses: ImportedCourse[], start: string, replace?: boolean) => void;
  importCourses: (imported: ImportedCourse[], mode?: 'merge' | 'replace') => number;
  syncCloudWorkspaceNow: () => Promise<void>;
  resolveCloudConflict: (strategy: 'keep_local' | 'use_cloud' | 'merge') => Promise<void>;
  updateSemesterStart: (nextDate: string) => void;
  createFolder: (name: string) => MaterialFolder | null;
  renameFolder: (folderId: string, nextName: string) => void;
  deleteFolder: (folderId: string) => void;
  moveMaterialToFolder: (materialId: string, folderId: string | null) => void;
  archiveMaterial: (materialId: string, archived?: boolean) => void;
  deleteMaterial: (materialId: string) => void;
  clearStarterDemoSeeds: () => void;
  updateDarkroomParagraph: (folioId: string, paragraphIndex: number, nextText: string) => void;
  verifyCitationAndSync: (folioId: string) => void;
  toggleTaskNode: (taskId: string, nodeId: string) => void;
  restoreTask: (taskId: string) => void;
  archiveTask: (taskId: string, archived?: boolean) => void;
  submitTaskFeedback: (
    taskId: string,
    feedback: Omit<TaskFeedback, 'createdAt'> & { createdAt?: string },
  ) => void;
  triggerIntakeUpload: (
    file: File,
    extraText?: string,
    folderId?: string | null,
    signal?: AbortSignal,
  ) => Promise<MaterialItem>;
  parseTextIntake: (
    text: string,
    channelLabel?: string,
    folderId?: string | null,
    signal?: AbortSignal,
    options?: { courseCode?: string },
  ) => Promise<MaterialItem>;
  runPlanner: (
    question: string,
    selectedMaterialIds?: string[],
    signal?: AbortSignal,
  ) => Promise<PlanPreview>;
  runChat: (
    question: string,
    selectedMaterialIds?: string[],
    signal?: AbortSignal,
  ) => Promise<ChatReply>;
  syncNotifications: () => Promise<NotificationSyncResult>;
  toggleNotifications: () => Promise<void>;
  triggerToast: (message: string, tone?: ToastTone, canUndo?: boolean) => void;
  clearToast: () => void;
  selectDay: (dayId: string) => void;
  setWeekOffset: (nextOffset: number) => void;
  getDaysForWeek: (targetWeekOffset: number) => TimelineDay[];
  selectFolio: (folioId: string) => void;
}

export interface AuraStoreContextValue {
  auth: AuraAuthContext;
  workspace: AuraWorkspaceContext;
  actions: AuraActionsContext;
  splashVisible: boolean;
  dismissSplash: () => void;
  // Flat AURA V2 convenience aliases
  proposals: ReviewProposal[];
  totalInitialProposals: number;
  resolvedCount: number;
  days: TimelineDay[];
  activeDayId: string;
  folios: FolioItem[];
  activeFolioId: string;
  reconcileDiffs: ReconcileDiffNode[];
  toast: ToastMessage | null;
  courses: Course[];
  materials: MaterialItem[];
  folders: MaterialFolder[];
  tasks: Task[];
  semesterStart: string;
  notificationOn: boolean;
  weekOffset: number;
  confirmProposal: (proposalId: string) => void;
  dismissProposal: (proposalId: string) => void;
  updateProposalTime: (proposalId: string, nextTime: string, nextLocation: string) => void;
  resetDeck: () => void;
  selectDay: (dayId: string) => void;
  healConflict: (dayId: string, nodeId: string) => void;
  selectFolio: (folioId: string) => void;
  updateDarkroomParagraph: (folioId: string, paragraphIndex: number, nextText: string) => void;
  verifyCitationAndSync: (folioId: string) => void;
  simulateOpticalImport: (channelLabel: string) => Promise<void>;
  clearToast: () => void;
}

const AuraStoreContext = createContext<AuraStoreContextValue | null>(null);
const AuraAuthReactContext = createContext<AuraAuthContext | null>(null);
const AuraActionsReactContext = createContext<AuraActionsContext | null>(null);
const AuraWorkspaceReactContext = createContext<AuraWorkspaceContext | null>(null);

export function AuraStoreProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [splashVisible, setSplashVisible] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('checking');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [dataHydrated, setDataHydrated] = useState(false);

  const [courses, setCourses] = useState<Course[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [folders, setFolders] = useState<MaterialFolder[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [semesterStart, setSemesterStart] = useState<string>(DEFAULT_SEMESTER_START);
  const [notificationOn, setNotificationOn] = useState<boolean>(true);
  const [weekOffset, setWeekOffsetState] = useState<number>(0);

  const [meta, setMeta] = useState<AuraMetaState>(createEmptyMeta);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const lastSavedAtRef = useRef<string | null>(null);
  const [activeSchoolId, setActiveSchoolIdState] = useState<SchoolId>(() => getActiveSchoolId());
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('idle');
  const [cloudRevision, setCloudRevision] = useState<number>(0);
  const [cloudConflict, setCloudConflict] = useState<CloudWorkspaceSnapshot | null>(null);
  const cloudSyncGenRef = useRef(0);
  const suppressNextCloudPushRef = useRef(false);
  const [permission, setPermission] = useState<NotificationPermission>({
    supported: false,
    display: 'unsupported',
    granted: false,
  });

  useEffect(() => {
    return subscribeActiveSchool((nextId) => {
      setActiveSchoolIdState(nextId);
    });
  }, []);

  // Non-blocking startup hot-update for remote school registry (ETag-cached, offline-safe)
  useEffect(() => {
    let active = true;
    const etagKey = 'unix.school_registry_etag.v1';
    const cachedEtag =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(etagKey) ?? undefined
        : undefined;
    void fetchRemoteSchoolRegistry(cachedEtag).then((res) => {
      if (!active || res.notModified || !res.payload) return;
      applyRemoteSchoolRegistry(res.payload);
      if (res.etag && typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(etagKey, res.etag);
        } catch {
          // Ignore quota errors
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const activeStorageKey = useMemo(() => {
    if (authStatus === 'guest') return GUEST_USER_ID;
    if (authStatus === 'authenticated' && user) return String(user.id);
    return null;
  }, [authStatus, user]);

  const toastIdRef = useRef(1);
  const lastSwipeRef = useRef<{
    proposal: ReviewProposal;
    action: 'confirm' | 'dismiss';
    prevCourses?: Course[];
    prevMaterials?: MaterialItem[];
  } | null>(null);

  const triggerToast = useCallback(
    (message: string, tone: ToastTone = 'emerald', canUndo = false) => {
      toastIdRef.current += 1;
      setToast({ id: Date.now() + toastIdRef.current, message, tone, canUndo });
    },
    [],
  );

  const clearToast = useCallback(() => {
    setToast(null);
  }, []);

  const hydrateForUser = useCallback(
    (storageKey: string, defaults: PersistedWorkspace, defaultMeta: AuraMetaState) => {
      const ws = loadUserWorkspace(storageKey, defaults);
      const nextMeta = loadAuraMeta(storageKey, defaultMeta);
      let hydratedMaterials = ws.materials;
      let hydratedFolders = ws.folders;
      let hydratedTasks = ws.tasks;
      let hydratedProposals = nextMeta.proposals;
      let hydratedDiffs = nextMeta.reconcileDiffs;

      if (IS_BUCT_EDITION) {
        // 1. Scrub any legacy garbled MEOL materials/tasks/proposals persisted before GBK decoding fix
        const removedGarbledIds = new Set<string>();
        hydratedMaterials = hydratedMaterials.filter((m) => {
          const bad =
            isGarbledMeolArtifact(m.title) ||
            isGarbledMeolArtifact(m.detail) ||
            isGarbledMeolArtifact(m.rawText);
          if (bad) removedGarbledIds.add(m.id);
          return !bad;
        });
        hydratedTasks = hydratedTasks.filter(
          (t) =>
            (!t.materialId || !removedGarbledIds.has(t.materialId)) &&
            !isGarbledMeolArtifact(t.title) &&
            !isGarbledMeolArtifact(t.source),
        );
        hydratedProposals = hydratedProposals.filter(
          (p) =>
            (!p.materialId || !removedGarbledIds.has(p.materialId)) &&
            (!p.folioId || !removedGarbledIds.has(p.folioId)) &&
            !isGarbledMeolArtifact(p.title) &&
            !isGarbledMeolArtifact(p.shortIslandTitle),
        );
        hydratedDiffs = hydratedDiffs.filter(
          (d) => !isGarbledMeolArtifact(d.title) && !isGarbledMeolArtifact(d.toValue),
        );

        // 2. Once a real BUCT student connects on Android, clear hardcoded ECON/CS/STAT/MATH starter seeds
        const buctSnap = loadBuctSnapshot();
        if (isBuctNativeAndroid() && buctSnap.connected && !buctSnap.demoMode) {
          hydratedMaterials = hydratedMaterials.filter((m) => !STARTER_MATERIAL_IDS.has(m.id));
          hydratedTasks = hydratedTasks.filter((t) => !STARTER_TASK_IDS.has(t.id));
          hydratedProposals = hydratedProposals.filter((p) => !STARTER_PROPOSAL_IDS.has(p.id));
          hydratedFolders = hydratedFolders.filter(
            (fl) =>
              !STARTER_FOLDER_IDS.has(fl.id) ||
              hydratedMaterials.some((m) => m.folderId === fl.id),
          );
        }
      }

      const cleanedActiveFolioId = hydratedMaterials.some((m) => m.id === nextMeta.activeFolioId)
        ? nextMeta.activeFolioId
        : hydratedMaterials[0]?.id ?? '';

      let hydratedStart = ws.semesterStart || DEFAULT_SEMESTER_START;
      if (IS_BUCT_EDITION && typeof window !== 'undefined') {
        const healKey = `unix.buct.semester_heal_v1:${storageKey}`;
        try {
          if (!window.localStorage.getItem(healKey)) {
            const parsedStart = parseLocalDate(hydratedStart);
            // One-time heal for bogus mid-term dates (e.g. 2026-11-23 from stray "第3周" regex)
            if (parsedStart && parsedStart.getFullYear() === 2026 && parsedStart.getMonth() >= 9) {
              hydratedStart = '2026-08-31';
            }
            window.localStorage.setItem(healKey, '1');
          }
        } catch {
          // Ignore storage quota errors
        }
      }
      const healedExamResult = healLegacyExamCourses(
        ws.courses,
        hydratedStart,
        collectKnownPortalExams(),
      );
      setCourses(healedExamResult.courses);
      setMaterials(hydratedMaterials);
      setFolders(hydratedFolders);
      setTasks(hydratedTasks);
      setSemesterStart(hydratedStart);
      setNotificationOn(ws.notificationOn);
      const syncMeta = loadWorkspaceSyncMeta(storageKey);
      if (healedExamResult.changed) {
        saveWorkspaceSyncMeta(storageKey, { ...syncMeta, dirty: true });
      }
      setCloudRevision(syncMeta.cloudRevision);
      setCloudConflict(null);
      setCloudSyncStatus('idle');
      suppressNextCloudPushRef.current = !healedExamResult.changed;
      const currentWeek = semesterWeekForDate(hydratedStart, new Date()) ?? 1;
      setWeekOffsetState(Math.max(0, Math.min(19, currentWeek - 1)));
      setMeta({
        ...nextMeta,
        activeFolioId: cleanedActiveFolioId,
        proposals: hydratedProposals,
        reconcileDiffs: hydratedDiffs,
      });
      setDataHydrated(true);
    },
    [],
  );

  // Boot splash + initial auth probe
  useEffect(() => {
    const splashTimer = window.setTimeout(() => setSplashVisible(false), 750);
    let active = true;

    // Local BUCT workspaces should not wait for an unrelated cloud auth call.
    const localBuct = IS_BUCT_EDITION && isBuctNativeAndroid();
    const hasCloudWorkspace = localBuct && Object.keys(window.localStorage)
      .some(k => k.startsWith('unix.local.v1:') && k !== 'unix.local.v1:' + GUEST_USER_ID);
    const localFirst = localBuct && (!hasCloudWorkspace || window.localStorage.getItem(GUEST_ACTIVE_KEY) === '1');
    (localFirst ? Promise.resolve(null) : getAuthUser())
      .then((account) => {
        if (!active) return;
        if (account) {
          const normalized = toUserProfile(account);
          setUser(normalized);
          setAuthStatus('authenticated');
          if (account.schoolId && !hasExplicitSchoolSelection()) {
            setActiveSchoolId(account.schoolId as SchoolId);
          }
          hydrateForUser(String(normalized.id), EMPTY_WORKSPACE, createEmptyMeta());
          return;
        }
        const guestActive =
          typeof window !== 'undefined' && window.localStorage?.getItem(GUEST_ACTIVE_KEY) === '1';
        if (guestActive || localBuct) {
          setUser(loadGuestProfile());
          setAuthStatus('guest');
          hydrateForUser(GUEST_USER_ID, localBuct ? EMPTY_WORKSPACE : createGuestStarterWorkspace(),
            localBuct ? createEmptyMeta() : createStarterMeta());
        } else {
          setUser(null);
          setAuthStatus('anonymous');
          setDataHydrated(true);
        }
      })
      .catch(() => {
        if (!active) return;
        const guestActive =
          typeof window !== 'undefined' && window.localStorage?.getItem(GUEST_ACTIVE_KEY) === '1';
        if (guestActive || localBuct) {
          setUser(loadGuestProfile());
          setAuthStatus('guest');
          hydrateForUser(GUEST_USER_ID, localBuct ? EMPTY_WORKSPACE : createGuestStarterWorkspace(),
            localBuct ? createEmptyMeta() : createStarterMeta());
        } else {
          setUser(null);
          setAuthStatus('anonymous');
          setDataHydrated(true);
        }
      });

    return () => {
      active = false;
      window.clearTimeout(splashTimer);
    };
  }, [hydrateForUser]);

  // Track latest snapshot for Undo and debounced/idle persistence (zero main-thread JSON stall)
  const latestWorkspaceRef = useRef({ courses, materials });
  latestWorkspaceRef.current = { courses, materials };

  const pendingMetaFlushRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flushAll = () => {
      pendingMetaFlushRef.current?.();
    };
    const onVisibility = () => {
      if (document.hidden) flushAll();
    };
    window.addEventListener('pagehide', flushAll);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushAll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!dataHydrated || !activeStorageKey) return;
    const saved = saveUserWorkspace(activeStorageKey, {
      courses,
      materials,
      folders,
      tasks,
      semesterStart,
      notificationOn,
    });
    if (saved) {
      lastSavedAtRef.current = new Date().toISOString();
    }
  }, [activeStorageKey, courses, dataHydrated, folders, materials, notificationOn, semesterStart, tasks]);

  useEffect(() => {
    if (!dataHydrated || !activeStorageKey) return;
    let flushed = false;
    const flush = () => {
      if (flushed) return;
      flushed = true;
      pendingMetaFlushRef.current = null;
      saveAuraMeta(activeStorageKey, meta);
    };
    pendingMetaFlushRef.current = flush;
    const timer = window.setTimeout(flush, 120);
    return () => {
      window.clearTimeout(timer);
    };
  }, [activeStorageKey, dataHydrated, meta]);

  // Native notification permission & sync
  useEffect(() => {
    let active = true;
    void checkNotificationPermission().then((perm) => {
      if (active) setPermission(perm);
    });
    return () => {
      active = false;
    };
  }, [authStatus]);

  useEffect(() => {
    if (!dataHydrated || !activeStorageKey) return;
    void syncNativeNotifications({
      courses,
      tasks,
      semesterStart,
      enabled: notificationOn,
    });
  }, [activeStorageKey, courses, dataHydrated, notificationOn, semesterStart, tasks]);

  // Debounced push of today's timetable snapshot to Android Native Home-Screen Widget
  useEffect(() => {
    if (!dataHydrated) return;
    const schoolManifest = getActiveSchoolManifest();
    const timer = window.setTimeout(() => {
      void syncNativeTimetableWidget(courses, semesterStart, schoolManifest);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [activeSchoolId, courses, dataHydrated, semesterStart]);

  // Offline-first Cloud Workspace Sync helpers (optimistic concurrency with 409 conflict guard)
  const syncCloudWorkspaceNow = useCallback(async () => {
    if (authStatus !== 'authenticated' || !user || !dataHydrated) return;
    const userId = String(user.id);
    const gen = ++cloudSyncGenRef.current;
    setCloudSyncStatus('syncing');
    const localMeta = loadWorkspaceSyncMeta(userId);
    const localWs: PersistedWorkspace = {
      courses,
      materials,
      folders,
      tasks,
      semesterStart,
      notificationOn,
    };

    try {
      if (!localMeta.dirty || localMeta.cloudRevision === 0) {
        const remote = await getCloudWorkspace(localMeta.cloudEtag);
        if (gen !== cloudSyncGenRef.current) return;
        if (remote.notModified) {
          setCloudSyncStatus('synced');
          return;
        }
        const snap = remote.snapshot;
        if (snap && snap.revision > localMeta.cloudRevision && snap.workspace) {
          const hasLocalContent =
            localWs.courses.length > 0 || localWs.materials.length > 0 || localWs.tasks.length > 0;
          if (localMeta.dirty && hasLocalContent) {
            setCloudConflict(snap);
            setCloudSyncStatus('conflict');
            return;
          }
          suppressNextCloudPushRef.current = true;
          const pulledStart = snap.workspace.semesterStart || semesterStart;
          const pulledCourses = Array.isArray(snap.workspace.courses)
            ? (snap.workspace.courses as Course[])
            : [];
          const healedPull = healLegacyExamCourses(
            pulledCourses,
            pulledStart,
            collectKnownPortalExams(),
          );
          setCourses(healedPull.courses);
          setMaterials(Array.isArray(snap.workspace.materials) ? (snap.workspace.materials as MaterialItem[]) : []);
          setFolders(Array.isArray(snap.workspace.folders) ? (snap.workspace.folders as MaterialFolder[]) : []);
          setTasks(Array.isArray(snap.workspace.tasks) ? (snap.workspace.tasks as Task[]) : []);
          if (snap.workspace.semesterStart) setSemesterStart(snap.workspace.semesterStart);
          setNotificationOn(Boolean(snap.workspace.notificationOn));
          if (snap.workspace.schoolId) setActiveSchoolId(snap.workspace.schoolId as SchoolId);
          saveWorkspaceSyncMeta(userId, {
            cloudRevision: snap.revision,
            cloudEtag: remote.etag,
            dirty: healedPull.changed,
            lastCloudSyncAt: new Date().toISOString(),
          });
          setCloudRevision(snap.revision);
          setCloudConflict(null);
          setCloudSyncStatus('synced');
          return;
        }
      }

      const putRes = await putCloudWorkspace(localMeta.cloudRevision, {
        ...localWs,
        schoolId: getActiveSchoolId(),
      });
      if (gen !== cloudSyncGenRef.current) return;
      if (putRes.status === 'conflict') {
        setCloudConflict(putRes.serverSnapshot);
        setCloudSyncStatus('conflict');
        return;
      }
      saveWorkspaceSyncMeta(userId, {
        cloudRevision: putRes.snapshot.revision,
        cloudEtag: putRes.etag,
        dirty: false,
        lastCloudSyncAt: new Date().toISOString(),
      });
      setCloudRevision(putRes.snapshot.revision);
      setCloudConflict(null);
      setCloudSyncStatus('synced');
    } catch {
      if (gen !== cloudSyncGenRef.current) return;
      setCloudSyncStatus('offline');
    }
  }, [authStatus, courses, dataHydrated, folders, materials, notificationOn, semesterStart, tasks, user]);

  const resolveCloudConflict = useCallback(
    async (strategy: 'keep_local' | 'use_cloud' | 'merge') => {
      if (authStatus !== 'authenticated' || !user || !cloudConflict) return;
      const userId = String(user.id);
      const serverRev = cloudConflict.revision;
      const remoteWs = cloudConflict.workspace;
      const localWs: PersistedWorkspace = {
        courses,
        materials,
        folders,
        tasks,
        semesterStart,
        notificationOn,
      };

      if (strategy === 'use_cloud' && remoteWs) {
        suppressNextCloudPushRef.current = true;
        const remoteStart = remoteWs.semesterStart || semesterStart;
        const healedRemote = healLegacyExamCourses(
          Array.isArray(remoteWs.courses) ? (remoteWs.courses as Course[]) : [],
          remoteStart,
          collectKnownPortalExams(),
        );
        setCourses(healedRemote.courses);
        setMaterials(Array.isArray(remoteWs.materials) ? (remoteWs.materials as MaterialItem[]) : []);
        setFolders(Array.isArray(remoteWs.folders) ? (remoteWs.folders as MaterialFolder[]) : []);
        setTasks(Array.isArray(remoteWs.tasks) ? (remoteWs.tasks as Task[]) : []);
        if (remoteWs.semesterStart) setSemesterStart(remoteWs.semesterStart);
        setNotificationOn(Boolean(remoteWs.notificationOn));
        saveWorkspaceSyncMeta(userId, {
          cloudRevision: serverRev,
          dirty: healedRemote.changed,
          lastCloudSyncAt: new Date().toISOString(),
        });
        setCloudRevision(serverRev);
        setCloudConflict(null);
        setCloudSyncStatus('synced');
        triggerToast('已切换为云端最新工作区', 'cyan');
        return;
      }

      const rawTargetWs =
        strategy === 'merge' && remoteWs
          ? mergeWorkspaceSnapshots(localWs, {
              courses: (remoteWs.courses as Course[]) ?? [],
              materials: (remoteWs.materials as MaterialItem[]) ?? [],
              folders: (remoteWs.folders as MaterialFolder[]) ?? [],
              tasks: (remoteWs.tasks as Task[]) ?? [],
              semesterStart: remoteWs.semesterStart || localWs.semesterStart,
              notificationOn: Boolean(remoteWs.notificationOn),
            })
          : localWs;
      const healedTarget = healLegacyExamCourses(
        rawTargetWs.courses,
        rawTargetWs.semesterStart || semesterStart,
        collectKnownPortalExams(),
      );
      const targetWs = healedTarget.changed
        ? { ...rawTargetWs, courses: healedTarget.courses }
        : rawTargetWs;

      setCloudSyncStatus('syncing');
      try {
        const res = await putCloudWorkspace(serverRev, {
          ...targetWs,
          schoolId: getActiveSchoolId(),
        });
        if (res.status === 'ok') {
          if (strategy === 'merge') {
            suppressNextCloudPushRef.current = true;
            setCourses(targetWs.courses);
            setMaterials(targetWs.materials);
            setFolders(targetWs.folders);
            setTasks(targetWs.tasks);
          }
          saveWorkspaceSyncMeta(userId, {
            cloudRevision: res.snapshot.revision,
            cloudEtag: res.etag,
            dirty: false,
            lastCloudSyncAt: new Date().toISOString(),
          });
          setCloudRevision(res.snapshot.revision);
          setCloudConflict(null);
          setCloudSyncStatus('synced');
          triggerToast(strategy === 'merge' ? '已智能合并并同步云端' : '已以本机版本覆盖云端', 'emerald');
        } else {
          setCloudConflict(res.serverSnapshot);
          setCloudSyncStatus('conflict');
        }
      } catch {
        setCloudSyncStatus('offline');
        triggerToast('网络连接失败，已保留本地数据', 'amber');
      }
    },
    [authStatus, cloudConflict, courses, folders, materials, notificationOn, semesterStart, tasks, triggerToast, user],
  );

  // Automatic initial pull + debounced background push when authenticated
  useEffect(() => {
    if (authStatus !== 'authenticated' || !user || !dataHydrated) return;
    if (suppressNextCloudPushRef.current) {
      suppressNextCloudPushRef.current = false;
      const pullTimer = window.setTimeout(() => void syncCloudWorkspaceNow(), 600);
      return () => window.clearTimeout(pullTimer);
    }
    const userId = String(user.id);
    const prevMeta = loadWorkspaceSyncMeta(userId);
    saveWorkspaceSyncMeta(userId, { ...prevMeta, dirty: true });
    const pushTimer = window.setTimeout(() => void syncCloudWorkspaceNow(), 2500);
    return () => window.clearTimeout(pushTimer);
  }, [authStatus, courses, dataHydrated, folders, materials, notificationOn, semesterStart, syncCloudWorkspaceNow, tasks, user]);

  useEffect(() => {
    let cleanup: (() => Promise<void>) | undefined;
    void registerNotificationActionListener((payload) => {
      if (payload.kind === 'course') {
        if (payload.occurrenceDate) {
          const occurrence = parseLocalDate(payload.occurrenceDate);
          const week = occurrence ? semesterWeekForDate(semesterStart, occurrence) : null;
          if (week !== null) setWeekOffsetState(Math.max(0, Math.min(19, week - 1)));
          if (occurrence) {
            const jsDay = occurrence.getDay();
            const weekdayIdx = jsDay === 0 ? 6 : jsDay - 1;
            setMeta((prev) => ({ ...prev, activeDayId: DAY_ID_SLUGS[weekdayIdx] || prev.activeDayId }));
          }
        }
        triggerToast('已定位到对应课程时间轨', 'cyan');
      } else if (payload.kind === 'task') {
        triggerToast('已打开对应待办任务节点', 'amber');
      }
    }).then((remove) => {
      cleanup = remove;
    });
    return () => {
      void cleanup?.();
    };
  }, [semesterStart, triggerToast]);

  // Auth actions
  const enterGuestMode = useCallback(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(GUEST_ACTIVE_KEY, '1');
    }
    const guestUser = loadGuestProfile();
    setUser(guestUser);
    setAuthStatus('guest');
    const localBuct = IS_BUCT_EDITION && isBuctNativeAndroid();
    hydrateForUser(GUEST_USER_ID, localBuct ? EMPTY_WORKSPACE : createGuestStarterWorkspace(),
      localBuct ? createEmptyMeta() : createStarterMeta());
    triggerToast('已进入免登本地体验空间', 'emerald');
  }, [hydrateForUser, triggerToast]);

  const login = useCallback(
    async (email: string, password: string) => {
      const account = await loginAuth(email, password);
      const normalized = toUserProfile(account);
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(GUEST_ACTIVE_KEY);
      }
      setDataHydrated(false);
      setUser(normalized);
      setAuthStatus('authenticated');
      hydrateForUser(String(normalized.id), EMPTY_WORKSPACE, createEmptyMeta());
      triggerToast('已登录 UniX 云端空间', 'emerald');
      return normalized;
    },
    [hydrateForUser, triggerToast],
  );

  const register = useCallback(
    async (input: { email: string; password: string; code: string; displayName: string }) => {
      const account = await registerAuth({ ...input, schoolId: getActiveSchoolId() });
      const normalized = toUserProfile(account);
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(GUEST_ACTIVE_KEY);
      }
      setDataHydrated(false);
      setUser(normalized);
      setAuthStatus('authenticated');
      hydrateForUser(String(normalized.id), EMPTY_WORKSPACE, createEmptyMeta());
      triggerToast('注册成功，欢迎来到 UniX · AURA', 'emerald');
      return normalized;
    },
    [hydrateForUser, triggerToast],
  );

  const sendCode = useCallback(async (email: string) => {
    return sendAuthCode(email);
  }, []);

  const logout = useCallback(async () => {
    await logoutAuth().catch(() => undefined);
    await cancelManagedNativeNotifications().catch(() => undefined);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(GUEST_ACTIVE_KEY);
    }
    setUser(null);
    setAuthStatus('anonymous');
    setCourses([]);
    setMaterials([]);
    setFolders([]);
    setTasks([]);
    setSemesterStart(DEFAULT_SEMESTER_START);
    setNotificationOn(true);
    setMeta(createEmptyMeta());
    setDataHydrated(true);
    triggerToast('已退出当前工作台', 'amber');
  }, [triggerToast]);

  const updateProfile = useCallback(
    async (input: {
      displayName?: string;
      school?: string;
      schoolId?: string;
      major?: string;
      avatarDataUrl?: string;
      signature?: string;
    }): Promise<AuthUser> => {
      const base = user ?? GUEST_DEFAULT_PROFILE;
      const resolvedInput = {
        displayName: (input.displayName ?? base.displayName).trim() || GUEST_DEFAULT_PROFILE.displayName,
        school: (input.school ?? base.school ?? '').trim(),
        schoolId: input.schoolId ?? base.schoolId ?? getActiveSchoolId(),
        major: (input.major ?? base.major ?? '').trim(),
        avatarDataUrl: input.avatarDataUrl ?? base.avatarDataUrl ?? '',
        signature: (input.signature ?? base.signature ?? '').trim(),
      };
      if (authStatus === 'guest' || (authStatus === 'anonymous' &&
          window.localStorage.getItem(GUEST_ACTIVE_KEY) === '1')) {
        const nextGuest: AuthUser = {
          ...base,
          ...resolvedInput,
        };
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(nextGuest));
        }
        setUser(nextGuest);
        triggerToast('本地资料已更新', 'emerald');
        return nextGuest;
      }

      const updated = await updateAuthProfile(resolvedInput);
      const normalized = toUserProfile(updated);
      const merged: AuthUser = {
        ...normalized,
        avatarDataUrl:
          updated.avatarDataUrl === undefined
            ? resolvedInput.avatarDataUrl
            : normalized.avatarDataUrl,
        signature: updated.signature === undefined ? resolvedInput.signature : normalized.signature,
      };
      setUser(merged);
      triggerToast('个人资料已同步至云端', 'emerald');
      return merged;
    },
    [authStatus, triggerToast, user],
  );

  // Derived AURA V2 spatial view models
  const days = useMemo(
    () =>
      buildTimelineDays(
        courses,
        materials,
        semesterStart,
        weekOffset,
        meta.healedNodeIds,
        meta.healedBranches,
      ),
    [courses, materials, meta.healedBranches, meta.healedNodeIds, semesterStart, weekOffset],
  );

  const folios = useMemo(
    () => buildFolioItems(materials, meta.darkroomEdits, meta.proposals),
    [materials, meta.darkroomEdits, meta.proposals],
  );

  const unresolvedCount = useMemo(() => {
    const proposalPending = meta.proposals.length;
    const conflictCount = days.reduce(
      (sum, d) => sum + d.nodes.filter((n) => n.conflictBranch && !n.conflictBranch.resolved).length,
      0,
    );
    return proposalPending + conflictCount;
  }, [days, meta.proposals.length]);

  // Cross-view actions
  const confirmProposal = useCallback(
    (proposalId: string) => {
      const target = meta.proposals.find((p) => p.id === proposalId);
      if (!target) return;

      lastSwipeRef.current = {
        proposal: target,
        action: 'confirm',
        prevCourses: latestWorkspaceRef.current.courses,
        prevMaterials: latestWorkspaceRef.current.materials,
      };

      const targetDayIdx = DAY_ID_SLUGS.indexOf(target.targetDayId);
      const nextWeekday = target.weekday ?? (targetDayIdx >= 0 ? targetDayIdx + 1 : undefined);
      const combinedText = [
        target.title,
        target.newTime,
        target.sourceLabel,
        materials.find((m) => m.id === target.materialId)?.detail,
        materials.find((m) => m.id === target.materialId)?.rawText,
      ]
        .filter(Boolean)
        .join(' ');
      const resolvedSchedule = resolveEventScheduleFromText({
        text: combinedText,
        weeks: target.weeks,
        semesterStart,
        fallbackWeekOffset: weekOffset,
        fallbackWeekday: nextWeekday ?? 5,
      });
      const resolvedDaySlug =
        DAY_ID_SLUGS[(resolvedSchedule.weekday ?? nextWeekday ?? 4) - 1] ?? target.targetDayId;

      if (resolvedSchedule.week !== null) {
        setWeekOffsetState(Math.max(0, Math.min(19, resolvedSchedule.week - 1)));
      }

      setMeta((prev) => ({
        ...prev,
        activeDayId: resolvedDaySlug || prev.activeDayId,
        proposals: prev.proposals
          .filter((p) => p.id !== proposalId)
          .map((p) =>
            target.courseId === 'aura-course-cs' && p.targetDayId === 'thu-04'
              ? { ...p, conflictNote: undefined }
              : p,
          ),
        resolvedCount: prev.resolvedCount + 1,
        reconcileDiffs: prev.reconcileDiffs.map((d) =>
          d.title.includes(target.courseCode) ||
          (target.courseCode === 'MATH 108' && d.title.includes('实变函数')) ||
          (target.courseCode === 'STAT 211' && d.title.includes('随机过程'))
            ? { ...d, status: 'synced' }
            : d,
        ),
      }));

      // Apply schedule/room mutation onto real courses state
      setCourses((prevCourses) => {
        const matchIdx = prevCourses.findIndex(
          (c) =>
            (target.courseId && c.id === target.courseId) ||
            inferCourseCode(c) === target.courseCode,
        );

        const nextStart =
          target.startTime ||
          (/^\d{1,2}:\d{2}$/.test(target.newTime) ? target.newTime : undefined);

        if (matchIdx >= 0) {
          return prevCourses.map((c, idx) => {
            if (idx !== matchIdx) return c;
            return {
              ...c,
              room: target.location || c.room,
              weekday: nextWeekday ?? c.weekday,
              start: nextStart ?? c.start,
              end: target.endTime ?? c.end,
            };
          });
        }

        const newCourse: Course = {
          id: `aura-course-sync-${Date.now()}`,
          title: target.title,
          teacher: target.sourceLabel,
          room: target.location,
          weekday: resolvedSchedule.weekday,
          start: nextStart ?? '10:00',
          end: target.endTime ?? '11:40',
          weeks: resolvedSchedule.weeks,
          tone: 'ink',
          courseCode: target.courseCode,
        };
        return [...prevCourses, newCourse];
      });

      if (target.materialId) {
        setMaterials((prev) =>
          prev.map((m) => (m.id === target.materialId ? { ...m, status: '已归档' } : m)),
        );
      }

      triggerToast(`已核准「${target.title}」并写入时光轨`, 'emerald', true);
    },
    [materials, meta.proposals, semesterStart, triggerToast, weekOffset],
  );

  const dismissProposal = useCallback(
    (proposalId: string) => {
      const target = meta.proposals.find((p) => p.id === proposalId);
      if (!target) return;
      lastSwipeRef.current = {
        proposal: target,
        action: 'dismiss',
      };
      setMeta((prev) => ({
        ...prev,
        proposals: prev.proposals.filter((p) => p.id !== proposalId),
        resolvedCount: prev.resolvedCount + 1,
      }));
      triggerToast(`已暂缓「${target.courseCode}」变更建议`, 'amber', true);
    },
    [meta.proposals, triggerToast],
  );

  const undoLastProposal = useCallback(() => {
    const entry = lastSwipeRef.current;
    if (!entry) return;
    lastSwipeRef.current = null;

    setMeta((prev) => {
      const alreadyPresent = prev.proposals.some((p) => p.id === entry.proposal.id);
      return {
        ...prev,
        proposals: alreadyPresent ? prev.proposals : [entry.proposal, ...prev.proposals],
        resolvedCount: Math.max(0, prev.resolvedCount - 1),
      };
    });

    if (entry.action === 'confirm') {
      if (entry.prevCourses) setCourses(entry.prevCourses);
      if (entry.prevMaterials) setMaterials(entry.prevMaterials);
    }

    triggerToast(`已撤回「${entry.proposal.courseCode}」刚才的操作`, 'cyan', false);
  }, [triggerToast]);

  const editProposal = useCallback(
    (proposalId: string, nextTime: string, nextLocation: string) => {
      setMeta((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) => {
          if (p.id !== proposalId) return p;
          const isClock = /^\d{1,2}:\d{2}$/.test(nextTime);
          let nextEndTime = p.endTime;
          if (isClock) {
            const newStartMins = parseClockMinutes(nextTime);
            const oldStartMins = parseClockMinutes(p.startTime || '');
            const oldEndMins = parseClockMinutes(p.endTime || '');
            if (newStartMins !== null && oldEndMins !== null && newStartMins >= oldEndMins) {
              const duration =
                oldStartMins !== null && oldEndMins > oldStartMins ? oldEndMins - oldStartMins : 90;
              const shiftedEnd = Math.min(23 * 60 + 55, newStartMins + duration);
              nextEndTime = `${String(Math.floor(shiftedEnd / 60)).padStart(2, '0')}:${String(shiftedEnd % 60).padStart(2, '0')}`;
            }
          }
          return {
            ...p,
            newTime: nextTime,
            location: nextLocation,
            startTime: isClock ? nextTime : p.startTime,
            endTime: nextEndTime,
          };
        }),
      }));
      triggerToast(`已微调待审时段至 ${nextTime}`, 'cyan');
    },
    [triggerToast],
  );

  const resetProposals = useCallback(() => {
    const starter = createStarterProposals();
    setMeta((prev) => ({
      ...prev,
      proposals: starter,
      totalInitialProposals: starter.length,
      resolvedCount: 0,
    }));
    triggerToast('已重置待审变更队列', 'cyan');
  }, [triggerToast]);

  const healConflict = useCallback(
    (dayId: string, nodeId: string) => {
      const targetDay = days.find((d) => d.id === dayId);
      const targetNode = targetDay?.nodes.find((n) => n.id === nodeId);
      const branch = targetNode?.conflictBranch;
      if (!branch) return;

      const suggestedIdx = DAY_ID_SLUGS.indexOf(branch.suggestedDayId);
      const nextWeekday = suggestedIdx >= 0 ? suggestedIdx + 1 : 5;

      if (branch.conflictCourseId) {
        setCourses((prev) =>
          prev.map((c) =>
            c.id === branch.conflictCourseId
              ? {
                  ...c,
                  weekday: nextWeekday,
                  start: branch.suggestedStart || '10:00',
                  end: branch.suggestedEnd || '11:40',
                }
              : c,
          ),
        );
      }

      setMeta((prev) => ({
        ...prev,
        healedNodeIds: prev.healedNodeIds.includes(branch.id)
          ? prev.healedNodeIds
          : [...prev.healedNodeIds, branch.id],
        healedBranches: {
          ...prev.healedBranches,
          [nodeId]: { ...branch, resolved: true },
        },
        proposals: prev.proposals.map((p) =>
          p.courseId === targetNode?.courseId ||
          p.courseId === branch.conflictCourseId ||
          (p.targetDayId === dayId && Boolean(p.conflictNote))
            ? { ...p, conflictNote: undefined }
            : p,
        ),
      }));

      triggerToast(`冲突支线已愈合 · 已顺延至 ${branch.suggestedTime}`, 'emerald');
    },
    [days, triggerToast],
  );

  const addCourse = useCallback(
    (input: Omit<Course, 'id'> & { id?: string }): Course => {
      const course: Course = {
        ...input,
        id: input.id || `aura-course-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      setCourses((prev) =>
        prev.some((c) => c.id === course.id)
          ? prev.map((c) => (c.id === course.id ? course : c))
          : [...prev, course],
      );
      const dayId = DAY_ID_SLUGS[Math.max(0, Math.min(6, course.weekday - 1))];
      if (dayId) {
        setMeta((prev) => ({ ...prev, activeDayId: dayId }));
      }
      const singleWeekMatch = course.weeks.trim().match(/^(\d{1,2})\s*周$/);
      triggerToast(
        singleWeekMatch
          ? `已添加「${course.title}」至第 ${singleWeekMatch[1]} 周课表`
          : `已添加课程「${course.title}」`,
        'emerald',
      );
      return course;
    },
    [triggerToast],
  );

  const deleteCourse = useCallback(
    (courseId: string) => {
      setCourses((prev) => prev.filter((c) => c.id !== courseId));
      triggerToast('已从时光轨移除该课程', 'amber');
    },
    [triggerToast],
  );

  const upsertExamCourse = useCallback(
    (course: Course, examName: string): 'added' | 'upgraded' | 'exists' => {
      const current = latestWorkspaceRef.current.courses;
      const exactMatch = current.find(
        (c) => c.id === course.id && c.weeks === course.weeks,
      );
      const otherDuplicates = current.filter(
        (c) => c.id !== course.id && matchesLegacyExamCourse(c, examName),
      );
      const hasLegacyBroad = otherDuplicates.some((c) => isBroadFullSemesterWeeks(c.weeks));
      const weekMatch = course.weeks.trim().match(/^(\d{1,2})\s*周$/);
      const weekNum = weekMatch ? Number(weekMatch[1]) : null;
      const dayId = DAY_ID_SLUGS[Math.max(0, Math.min(6, course.weekday - 1))];
      const dayLabel = WEEKDAY_LABELS[Math.max(0, Math.min(6, course.weekday - 1))] || '';

      if (exactMatch && otherDuplicates.length === 0) {
        if (weekNum !== null) {
          setWeekOffsetState(Math.max(0, Math.min(19, weekNum - 1)));
        }
        if (dayId) {
          setMeta((prev) => ({ ...prev, activeDayId: dayId }));
        }
        triggerToast(
          weekNum !== null
            ? `这场考试已在第 ${weekNum} 周课表中`
            : '这场考试已在课表中',
          'cyan',
        );
        return 'exists';
      }

      setCourses((prev) => {
        const cleaned = prev.filter(
          (c) => c.id !== course.id && !matchesLegacyExamCourse(c, examName),
        );
        return [...cleaned, course];
      });
      if (weekNum !== null) {
        setWeekOffsetState(Math.max(0, Math.min(19, weekNum - 1)));
      }
      if (dayId) {
        setMeta((prev) => ({ ...prev, activeDayId: dayId }));
      }

      const status: 'added' | 'upgraded' =
        hasLegacyBroad || otherDuplicates.length > 0 ? 'upgraded' : 'added';
      triggerToast(
        status === 'upgraded' && weekNum !== null
          ? `已将旧版全学期考试校准为第 ${weekNum} 周单次日程`
          : weekNum !== null
            ? `已将「${course.title}」加入第 ${weekNum} 周${dayLabel}课表（仅当周）`
            : `已添加「${course.title}」`,
        'emerald',
      );
      return status;
    },
    [triggerToast],
  );

  const healExamCourses = useCallback(
    (knownExams?: readonly KnownExamLike[]): number => {
      const current = latestWorkspaceRef.current.courses;
      const result = healLegacyExamCourses(
        current,
        semesterStart,
        knownExams ?? collectKnownPortalExams(),
      );
      if (!result.changed) return 0;
      const removedOrChanged = Math.max(1, Math.abs(current.length - result.courses.length));
      setCourses(result.courses);
      return removedOrChanged;
    },
    [semesterStart],
  );

  const applyNwpuSchedule = useCallback((incoming: ImportedCourse[], start: string, replace = false) => {
    if (!incoming.length) return;
    setCourses((prev) => mergeScopedCourses(prev, incoming, 'nwpu-', replace));
    if (parseLocalDate(start)) {
      setSemesterStart(start);
      const week = semesterWeekForDate(start, new Date()) ?? 1;
      setWeekOffsetState(Math.max(0, Math.min(19, week - 1)));
    }
  }, []);

  const applyBuctSchedule = useCallback((incoming: ImportedCourse[], start: string, replace = false) => {
    if (!incoming.length) return;
    setCourses(prev => mergeBuctCourses(prev, incoming, replace));
    if (parseLocalDate(start)) {
      setSemesterStart(start);
      const week = semesterWeekForDate(start, new Date()) ?? 1;
      setWeekOffsetState(Math.max(0, Math.min(19, week - 1)));
    }
  }, []);

  const applyWiseduSchedule = useCallback(
    (schoolId: SchoolId, incoming: ImportedCourse[], start: string, replace = false) => {
      if (!incoming.length) return;
      setCourses((prev) => mergeScopedCourses(prev, incoming, `wisedu-${schoolId}-`, replace));
      if (parseLocalDate(start)) {
        setSemesterStart(start);
        const week = semesterWeekForDate(start, new Date()) ?? 1;
        setWeekOffsetState(Math.max(0, Math.min(19, week - 1)));
      }
    },
    [],
  );

  useEffect(() => {
    const buctActive = activeSchoolId === 'buct' || IS_BUCT_EDITION;
    if (!buctActive || !isBuctNativeAndroid() || !activeStorageKey || !dataHydrated) return;
    let active = true;
    const refresh = async (startup: boolean) => {
      if (document.hidden || !canAutoSyncBuct(activeStorageKey, startup)) return;
      try {
        const result = await syncAllBuctData({ includeAcademic: startup && loadBuctSnapshot().autoAcademic === true, includeMeol: false });
        if (!active) return;
        if (result.courses.length) applyBuctSchedule(result.courses, result.semesterStart);
        else if (result.warnings.length) triggerToast(result.warnings[0], 'amber');
      } catch {
        // A newer request or logout superseded this refresh.
      }
    };
    const resume = () => void refresh(false);
    const timer = window.setTimeout(() => void refresh(true), 300);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [activeStorageKey, dataHydrated, applyBuctSchedule, triggerToast]);

  const importCourses = useCallback(
    (imported: ImportedCourse[], mode: 'merge' | 'replace' = 'merge'): number => {
      const created: Course[] = imported.map((item, idx) => ({
        id: `aura-import-${Date.now()}-${idx}`,
        title: item.title,
        teacher: item.teacher,
        room: item.room,
        weekday: item.weekday,
        start: item.start,
        end: item.end,
        weeks: item.weeks || '1-16 周',
        tone: idx % 2 === 0 ? 'ink' : 'soft',
      }));
      setCourses((prev) => (mode === 'replace' ? created : [...prev, ...created]));
      triggerToast(`已导入 ${created.length} 门课程至时光轨`, 'emerald');
      return created.length;
    },
    [triggerToast],
  );

  const updateSemesterStart = useCallback(
    (nextDate: string) => {
      if (!parseLocalDate(nextDate)) {
        triggerToast('请输入 YYYY-MM-DD 格式的开学日期', 'crimson');
        return;
      }
      setSemesterStart(nextDate);
      const currentWeek = semesterWeekForDate(nextDate, new Date()) ?? 1;
      setWeekOffsetState(Math.max(0, Math.min(19, currentWeek - 1)));
      triggerToast(`已更新学期起始日：${nextDate}`, 'cyan');
    },
    [triggerToast],
  );

  const createFolder = useCallback(
    (name: string): MaterialFolder | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const folder: MaterialFolder = {
        id: `aura-folder-${Date.now()}`,
        name: trimmed,
        created: new Date().toISOString().slice(0, 10),
        archived: false,
      };
      setFolders((prev) => [...prev, folder]);
      triggerToast(`已新建文件夹「${trimmed}」`, 'emerald');
      return folder;
    },
    [triggerToast],
  );

  const renameFolder = useCallback(
    (folderId: string, nextName: string) => {
      const trimmed = nextName.trim();
      if (!trimmed) return;
      setFolders((prev) =>
        prev.map((f) => (f.id === folderId ? { ...f, name: trimmed } : f)),
      );
      triggerToast(`已重命名文件夹为「${trimmed}」`, 'cyan');
    },
    [triggerToast],
  );

  const deleteFolder = useCallback(
    (folderId: string) => {
      setFolders((prev) => prev.filter((f) => f.id !== folderId));
      setMaterials((prev) =>
        prev.map((m) => (m.folderId === folderId ? { ...m, folderId: null } : m)),
      );
      triggerToast('已删除文件夹，内含资料已移至未分类', 'amber');
    },
    [triggerToast],
  );

  const moveMaterialToFolder = useCallback(
    (materialId: string, folderId: string | null) => {
      setMaterials((prev) =>
        prev.map((m) => (m.id === materialId ? { ...m, folderId } : m)),
      );
      triggerToast('已更新资料归属文件夹', 'cyan');
    },
    [triggerToast],
  );

  const archiveMaterial = useCallback(
    (materialId: string, archived = true) => {
      setMaterials((prev) =>
        prev.map((m) =>
          m.id === materialId
            ? { ...m, archived, status: archived ? '已归档' : '待确认' }
            : m,
        ),
      );
      triggerToast(archived ? '资料已归档' : '资料已恢复至待确认', 'emerald');
    },
    [triggerToast],
  );

  const deleteMaterial = useCallback(
    (materialId: string) => {
      setMaterials((prev) => prev.filter((m) => m.id !== materialId));
      setTasks((prev) => prev.filter((t) => t.materialId !== materialId));
      setMeta((prev) => ({
        ...prev,
        proposals: prev.proposals.filter((p) => p.materialId !== materialId && p.folioId !== materialId),
      }));
      triggerToast('已删除资料及关联待办', 'amber');
    },
    [triggerToast],
  );

  const clearStarterDemoSeeds = useCallback(() => {
    setMaterials((prev) => {
      const nextMats = prev.filter(
        (m) =>
          !STARTER_MATERIAL_IDS.has(m.id) &&
          !isGarbledMeolArtifact(m.title) &&
          !isGarbledMeolArtifact(m.detail) &&
          !isGarbledMeolArtifact(m.rawText),
      );
      setFolders((prevFolders) =>
        prevFolders.filter(
          (fl) => !STARTER_FOLDER_IDS.has(fl.id) || nextMats.some((m) => m.folderId === fl.id),
        ),
      );
      return nextMats;
    });
    setTasks((prev) =>
      prev.filter(
        (t) =>
          !STARTER_TASK_IDS.has(t.id) &&
          !isGarbledMeolArtifact(t.title) &&
          !isGarbledMeolArtifact(t.source),
      ),
    );
    setMeta((prev) => ({
      ...prev,
      proposals: prev.proposals.filter(
        (p) =>
          !STARTER_PROPOSAL_IDS.has(p.id) &&
          !isGarbledMeolArtifact(p.title) &&
          !isGarbledMeolArtifact(p.shortIslandTitle),
      ),
      reconcileDiffs: prev.reconcileDiffs.filter(
        (d) => !isGarbledMeolArtifact(d.title) && !isGarbledMeolArtifact(d.toValue),
      ),
    }));
  }, []);

  const updateDarkroomParagraph = useCallback(
    (folioId: string, paragraphIndex: number, nextText: string) => {
      setMeta((prev) => ({
        ...prev,
        darkroomEdits: {
          ...prev.darkroomEdits,
          [folioId]: {
            folioId,
            paragraphIndex,
            text: nextText,
            verified: false,
          },
        },
      }));
      setMaterials((prev) =>
        prev.map((m) => {
          if (m.id !== folioId) return m;
          const lines = (m.rawText || m.detail || '').split(/\n+/).filter(Boolean);
          const nextLines =
            lines.length > 0
              ? lines.map((line, idx) => (idx === paragraphIndex ? nextText : line))
              : [nextText];
          return {
            ...m,
            detail: nextText,
            rawText: nextLines.join('\n'),
            updated: '刚刚校准',
          };
        }),
      );
      triggerToast('暗房原件光学高亮摘要已更新', 'amber');
    },
    [triggerToast],
  );

  const verifyCitationAndSync = useCallback(
    (folioId: string) => {
      const target = folios.find((f) => f.id === folioId);
      if (!target) return;
      setMeta((prev) => ({
        ...prev,
        darkroomEdits: {
          ...prev.darkroomEdits,
          [folioId]: {
            folioId,
            paragraphIndex: target.highlightedParagraphIndex,
            text: target.paragraphs[target.highlightedParagraphIndex] || target.highlightSnippet,
            verified: true,
          },
        },
      }));
      setMaterials((prev) =>
        prev.map((m) => (m.id === folioId ? { ...m, status: '已归档', updated: '已核验同步' } : m)),
      );
      triggerToast(`已验证「${target.courseCode}」溯源原件并锁定至时光轨`, 'emerald');
    },
    [folios, triggerToast],
  );

  const toggleTaskNode = useCallback((taskId: string, nodeId: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id !== taskId
          ? t
          : {
              ...t,
              nodes: t.nodes.map((n) =>
                n.id === nodeId ? { ...n, completed: !n.completed } : n,
              ),
            },
      ),
    );
  }, []);

  const restoreTask = useCallback(
    (taskId: string) => {
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, archived: false } : t)),
      );
      triggerToast('已恢复任务至活跃队列', 'cyan');
    },
    [triggerToast],
  );

  const archiveTask = useCallback(
    (taskId: string, archived = true) => {
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, archived } : t)),
      );
      triggerToast(archived ? '任务已归档' : '任务已取消归档', 'emerald');
    },
    [triggerToast],
  );

  const submitTaskFeedback = useCallback(
    (taskId: string, feedback: Omit<TaskFeedback, 'createdAt'> & { createdAt?: string }) => {
      const stamped: TaskFeedback = {
        ...feedback,
        createdAt: feedback.createdAt || new Date().toISOString(),
      };
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, feedback: stamped } : t)),
      );
      triggerToast('已记录任务反馈与复盘心情', 'emerald');
    },
    [triggerToast],
  );

  const ingestParsedMaterial = useCallback(
    (material: MaterialItem, channelLabel: string) => {
      const generatedTask = taskFromMaterial(material);
      const proposalId = `aura-prop-${Date.now()}`;
      const diffId = `aura-diff-${Date.now()}`;
      const sourceText = [
        material.title,
        generatedTask.nodes[1]?.due,
        material.rawText || material.detail,
      ]
        .filter(Boolean)
        .join(' ');
      const fallbackDayIdx = DAY_ID_SLUGS.indexOf(meta.activeDayId || 'thu-04');
      const schedule = resolveEventScheduleFromText({
        text: sourceText,
        semesterStart,
        fallbackWeekOffset: weekOffset,
        fallbackWeekday: fallbackDayIdx >= 0 ? fallbackDayIdx + 1 : 4,
      });
      const clocks = extractClockRangeFromText(sourceText);
      const targetDayId =
        DAY_ID_SLUGS[Math.max(0, Math.min(6, schedule.weekday - 1))] ||
        meta.activeDayId ||
        'thu-04';
      const newProposal: ReviewProposal = {
        id: proposalId,
        courseCode: material.courseCode || 'NEW DOC',
        categoryLabel: `${channelLabel} 识别`,
        title: material.title,
        shortIslandTitle: `${material.title.slice(0, 14)} · 待确认`,
        oldTime: '原始解析',
        newTime: generatedTask.nodes[1]?.due || '待确认',
        deltaLabel: '新提取',
        location: material.fileName || '资料匣已入库',
        sourceLabel: `依据：${channelLabel}解析`,
        folioId: material.id,
        confidence: material.status === '解析失败' ? 68 : 95,
        targetDayId,
        accentMood: material.status === '解析失败' ? 'amber' : 'cyan',
        materialId: material.id,
        weekday: schedule.weekday,
        startTime: clocks.start,
        endTime: clocks.end,
        weeks: schedule.weeks,
      };
      const newDiff: ReconcileDiffNode = {
        id: diffId,
        title: `${channelLabel} · ${material.title}`,
        fromValue: '未索引输入',
        toValue: material.detail.slice(0, 32) || '待确认摘要',
        timestampLabel: material.status === '解析失败' ? '离线保留 · 待确认' : '刚刚解析 · 95%',
        confidence: material.status === '解析失败' ? 68 : 95,
        status: 'pending',
      };

      setMaterials((prev) => [material, ...prev]);
      setTasks((prev) => [generatedTask, ...prev]);
      setMeta((prev) => ({
        ...prev,
        activeFolioId: material.id,
        proposals: [newProposal, ...prev.proposals],
        totalInitialProposals: prev.totalInitialProposals + 1,
        reconcileDiffs: [newDiff, ...prev.reconcileDiffs],
      }));
    },
    [meta.activeDayId, semesterStart, weekOffset],
  );

  const triggerIntakeUpload = useCallback(
    async (
      file: File,
      extraText = '',
      folderId: string | null = null,
      signal?: AbortSignal,
    ): Promise<MaterialItem> => {
      const materialId = `aura-mat-${Date.now()}`;
      const ext = fileExtension(file.name);
      const imageDataUrl = isImageFile(file)
        ? await readFileAsDataUrl(file).catch(() => undefined)
        : undefined;

      let parseResult: ParseResult | undefined;
      let detail = extraText.trim();
      let status: MaterialItem['status'] = '待确认';

      try {
        parseResult = await parseMaterial(file, extraText, materialId, signal);
        detail = materialTextFromParse(parseResult);
        status = parseResult.status === '失败' ? '解析失败' : '待确认';
      } catch (err) {
        if (err instanceof UnixApiError && err.code === 'ABORTED') {
          throw err;
        }
        detail = detail || `${file.name} 已保留原始文件（离线/待确认解析）`;
        status = '待确认';
      }

      const material: MaterialItem = {
        id: materialId,
        title: file.name,
        type: materialTypeFromFile(file),
        status,
        archived: false,
        updated: '刚刚导入',
        detail,
        folderId,
        fileName: file.name,
        fileExtension: ext,
        fileSize: formatFileSize(file.size),
        imageDataUrl,
        rawText: extraText.trim() || detail,
        parseResult,
      };

      ingestParsedMaterial(material, isImageFile(file) ? '光学扫描' : '文件解析');
      triggerToast(`已导入「${file.name}」并生成审阅与待办`, 'cyan');
      return material;
    },
    [ingestParsedMaterial, triggerToast],
  );

  const parseTextIntake = useCallback(
    async (
      text: string,
      channelLabel = '文本速记',
      folderId: string | null = null,
      signal?: AbortSignal,
      options?: { courseCode?: string },
    ): Promise<MaterialItem> => {
      const trimmed = text.trim();
      const titleLine =
        trimmed
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find(Boolean)
          ?.slice(0, 32) || `${channelLabel}记录`;

      const existing = materials.find(
        (m) =>
          !m.archived &&
          ((m.rawText && m.rawText.trim() === trimmed) || m.title.trim() === titleLine),
      );
      if (existing) {
        setMeta((prev) => ({ ...prev, activeFolioId: existing.id }));
        triggerToast('该条目已在资料匣与审阅队列中，无需重复添加', 'cyan');
        return existing;
      }

      const materialId = `aura-mat-${Date.now()}`;
      let parseResult: ParseResult | undefined;
      let detail = trimmed;
      try {
        parseResult = await parseMaterial(null, trimmed, materialId, signal);
        detail = materialTextFromParse(parseResult);
      } catch (err) {
        if (err instanceof UnixApiError && err.code === 'ABORTED') {
          throw err;
        }
        detail = trimmed || '已保留原始速记文本（离线待确认）';
      }

      const cleanCourseCode = options?.courseCode?.trim().slice(0, 12) || undefined;
      const material: MaterialItem = {
        id: materialId,
        title: titleLine,
        type: '文本',
        status: '待确认',
        archived: false,
        updated: '刚刚记录',
        detail,
        folderId,
        courseCode: cleanCourseCode,
        rawText: trimmed,
        parseResult,
      };

      ingestParsedMaterial(material, channelLabel);
      triggerToast(`已通过「${channelLabel}」解析并推入审阅流`, 'cyan');
      return material;
    },
    [ingestParsedMaterial, materials, triggerToast],
  );

  const simulateOpticalImport = useCallback(
    async (channelLabel: string) => {
      const sampleText =
        channelLabel === '课表截图'
          ? '第15周周六 20:00 物理实验报告提交窗口顺延 · 实验楼 B304'
          : `${channelLabel}提取：2026-12-08 提交阶段性学业总结与实验核验`;
      await parseTextIntake(sampleText, channelLabel);
    },
    [parseTextIntake],
  );

  const runPlanner = useCallback(
    async (
      question: string,
      selectedMaterialIds?: string[],
      signal?: AbortSignal,
    ): Promise<PlanPreview> => {
      const scoped = selectedMaterialIds?.length
        ? materials.filter((m) => selectedMaterialIds.includes(m.id))
        : materials.filter((m) => !m.archived);
      const docs = scoped.map(plannerDocumentFromMaterial);
      return askPlanner(question, docs, signal);
    },
    [materials],
  );

  const runChat = useCallback(
    async (
      question: string,
      selectedMaterialIds?: string[],
      signal?: AbortSignal,
    ): Promise<ChatReply> => {
      const scoped = selectedMaterialIds?.length
        ? materials.filter((m) => selectedMaterialIds.includes(m.id))
        : materials.filter((m) => !m.archived);
      const docs = scoped.map(plannerDocumentFromMaterial);
      return askChat(question, docs, signal);
    },
    [materials],
  );

  const syncNotifications = useCallback(async (): Promise<NotificationSyncResult> => {
    const result = await syncNativeNotifications({
      courses,
      tasks,
      semesterStart,
      enabled: notificationOn,
    });
    setPermission(result.permission);
    return result;
  }, [courses, notificationOn, semesterStart, tasks]);

  const toggleNotifications = useCallback(async () => {
    if (notificationOn) {
      setNotificationOn(false);
      triggerToast('已暂停静音提醒同步', 'amber');
      return;
    }
    const nextPerm = await requestNotificationPermission();
    setPermission(nextPerm);
    if (nextPerm.supported && !nextPerm.granted) {
      triggerToast('系统通知权限未开启，可在下方打开系统设置', 'amber');
      return;
    }
    setNotificationOn(true);
    triggerToast('已开启静音课程与DDL提醒', 'emerald');
  }, [notificationOn, triggerToast]);

  const selectDay = useCallback((dayId: string) => {
    setMeta((prev) => ({ ...prev, activeDayId: dayId }));
  }, []);

  const setWeekOffset = useCallback((nextOffset: number) => {
    setWeekOffsetState(Math.max(0, Math.min(19, nextOffset)));
  }, []);

  const getDaysForWeek = useCallback(
    (targetWeekOffset: number): TimelineDay[] =>
      buildTimelineDays(
        courses,
        materials,
        semesterStart,
        Math.max(0, Math.min(19, targetWeekOffset)),
        meta.healedNodeIds,
        meta.healedBranches,
      ),
    [courses, materials, meta.healedBranches, meta.healedNodeIds, semesterStart],
  );

  const selectFolio = useCallback((folioId: string) => {
    setMeta((prev) => ({ ...prev, activeFolioId: folioId }));
  }, []);

  const dismissSplash = useCallback(() => setSplashVisible(false), []);

  const authValue: AuraAuthContext = useMemo(
    () => ({
      status: authStatus,
      user,
      login,
      register,
      sendCode,
      enterGuestMode,
      logout,
      updateProfile,
    }),
    [authStatus, enterGuestMode, login, logout, register, sendCode, updateProfile, user],
  );

  // Toast-free workspace data slice so toast pop/clear NEVER re-renders keep-alive pages
  const workspaceDataValue: AuraWorkspaceContext = useMemo(
    () => ({
      courses,
      semesterStart,
      materials,
      folders,
      tasks,
      proposals: meta.proposals,
      totalInitialProposals: Math.max(
        meta.totalInitialProposals,
        meta.resolvedCount + meta.proposals.length,
      ),
      resolvedCount: meta.resolvedCount,
      days,
      folios,
      reconcileDiffs: meta.reconcileDiffs,
      unresolvedCount,
      toast: null,
      notificationOn,
      permission,
      lastSavedAt: lastSavedAtRef.current,
      cloudSyncStatus,
      cloudRevision,
      cloudConflict,
      weekOffset,
      activeDayId: meta.activeDayId,
      activeFolioId: meta.activeFolioId,
    }),
    [
      cloudConflict,
      cloudRevision,
      cloudSyncStatus,
      courses,
      days,
      folders,
      folios,
      materials,
      meta.activeDayId,
      meta.activeFolioId,
      meta.proposals,
      meta.reconcileDiffs,
      meta.resolvedCount,
      meta.totalInitialProposals,
      notificationOn,
      permission,
      semesterStart,
      tasks,
      unresolvedCount,
      weekOffset,
    ],
  );

  const workspaceValue: AuraWorkspaceContext = useMemo(
    () => ({
      ...workspaceDataValue,
      toast,
    }),
    [toast, workspaceDataValue],
  );

  const actionsValue: AuraActionsContext = useMemo(
    () => ({
      confirmProposal,
      dismissProposal,
      undoLastProposal,
      editProposal,
      resetProposals,
      healConflict,
      addCourse,
      upsertExamCourse,
      healExamCourses,
      deleteCourse,
      applyNwpuSchedule,
      applyBuctSchedule,
      applyWiseduSchedule,
      importCourses,
      syncCloudWorkspaceNow,
      resolveCloudConflict,
      updateSemesterStart,
      createFolder,
      renameFolder,
      deleteFolder,
      moveMaterialToFolder,
      archiveMaterial,
      deleteMaterial,
      clearStarterDemoSeeds,
      updateDarkroomParagraph,
      verifyCitationAndSync,
      toggleTaskNode,
      restoreTask,
      archiveTask,
      submitTaskFeedback,
      triggerIntakeUpload,
      parseTextIntake,
      runPlanner,
      runChat,
      syncNotifications,
      toggleNotifications,
      triggerToast,
      clearToast,
      selectDay,
      setWeekOffset,
      getDaysForWeek,
      selectFolio,
    }),
    [
      addCourse,
      upsertExamCourse,
      healExamCourses,
      archiveMaterial,
      archiveTask,
      clearStarterDemoSeeds,
      clearToast,
      confirmProposal,
      createFolder,
      deleteCourse,
      deleteFolder,
      deleteMaterial,
      dismissProposal,
      editProposal,
      healConflict,
      applyNwpuSchedule,
      applyBuctSchedule,
      applyWiseduSchedule,
      importCourses,
      moveMaterialToFolder,
      parseTextIntake,
      renameFolder,
      resetProposals,
      resolveCloudConflict,
      restoreTask,
      runChat,
      runPlanner,
      selectDay,
      selectFolio,
      setWeekOffset,
      getDaysForWeek,
      submitTaskFeedback,
      syncCloudWorkspaceNow,
      syncNotifications,
      toggleNotifications,
      toggleTaskNode,
      triggerIntakeUpload,
      triggerToast,
      undoLastProposal,
      updateDarkroomParagraph,
      updateSemesterStart,
      verifyCitationAndSync,
    ],
  );

  const contextValue: AuraStoreContextValue = useMemo(
    () => ({
      auth: authValue,
      workspace: workspaceValue,
      actions: actionsValue,
      splashVisible,
      dismissSplash,
      proposals: meta.proposals,
      totalInitialProposals: Math.max(
        meta.totalInitialProposals,
        meta.resolvedCount + meta.proposals.length,
      ),
      resolvedCount: meta.resolvedCount,
      days,
      activeDayId: meta.activeDayId,
      folios,
      activeFolioId: meta.activeFolioId,
      reconcileDiffs: meta.reconcileDiffs,
      toast,
      courses,
      materials,
      folders,
      tasks,
      semesterStart,
      notificationOn,
      weekOffset,
      confirmProposal,
      dismissProposal,
      updateProposalTime: editProposal,
      resetDeck: resetProposals,
      selectDay,
      healConflict,
      selectFolio,
      updateDarkroomParagraph,
      verifyCitationAndSync,
      simulateOpticalImport,
      clearToast,
    }),
    [
      actionsValue,
      authValue,
      clearToast,
      confirmProposal,
      courses,
      days,
      dismissProposal,
      dismissSplash,
      editProposal,
      folders,
      folios,
      healConflict,
      materials,
      meta.activeDayId,
      meta.activeFolioId,
      meta.proposals,
      meta.reconcileDiffs,
      meta.resolvedCount,
      meta.totalInitialProposals,
      notificationOn,
      resetProposals,
      selectDay,
      selectFolio,
      semesterStart,
      simulateOpticalImport,
      splashVisible,
      tasks,
      toast,
      updateDarkroomParagraph,
      verifyCitationAndSync,
      weekOffset,
      workspaceValue,
    ],
  );

  return (
    <AuraActionsReactContext.Provider value={actionsValue}>
      <AuraAuthReactContext.Provider value={authValue}>
        <AuraWorkspaceReactContext.Provider value={workspaceDataValue}>
          <AuraStoreContext.Provider value={contextValue}>{children}</AuraStoreContext.Provider>
        </AuraWorkspaceReactContext.Provider>
      </AuraAuthReactContext.Provider>
    </AuraActionsReactContext.Provider>
  );
}

export function useAuraAuth(): AuraAuthContext {
  const ctx = useContext(AuraAuthReactContext);
  if (!ctx) {
    throw new Error('useAuraAuth must be used inside AuraStoreProvider');
  }
  return ctx;
}

export function useAuraActions(): AuraActionsContext {
  const ctx = useContext(AuraActionsReactContext);
  if (!ctx) {
    throw new Error('useAuraActions must be used inside AuraStoreProvider');
  }
  return ctx;
}

export function useAuraWorkspace(): AuraWorkspaceContext {
  const ctx = useContext(AuraWorkspaceReactContext);
  if (!ctx) {
    throw new Error('useAuraWorkspace must be used inside AuraStoreProvider');
  }
  return ctx;
}

export function useAuraStore(): AuraStoreContextValue {
  const ctx = useContext(AuraStoreContext);
  if (!ctx) {
    throw new Error('useAuraStore must be used inside AuraStoreProvider');
  }
  return ctx;
}
