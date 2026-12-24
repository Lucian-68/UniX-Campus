import type { ImportedCourse } from '../services/courseImport';
import type {
  NotificationPermission,
  NotificationSyncResult,
} from '../services/localNotifications';
import type {
  AuthUser,
  ChatReply,
  ParseField,
  ParseResult,
  PlanNode,
  PlanPreview,
  PlannerDocument,
  PlannerSourceRef,
  TimetableCourse,
  TimetableResult,
} from '../services/unixApi';

export type {
  AuthUser,
  ChatReply,
  ImportedCourse,
  NotificationPermission,
  NotificationSyncResult,
  ParseField,
  ParseResult,
  PlanNode,
  PlanPreview,
  PlannerDocument,
  PlannerSourceRef,
  TimetableCourse,
  TimetableResult,
};

export type AuroraMood = 'crimson' | 'emerald' | 'amber' | 'cyan';
export type ToastTone = AuroraMood;

export interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
  canUndo?: boolean;
}

export type AuthStatus = 'checking' | 'anonymous' | 'guest' | 'authenticated';

export interface Course {
  id: string;
  title: string;
  teacher: string;
  room: string;
  weekday: number;
  start: string;
  end: string;
  weeks: string;
  tone: 'ink' | 'soft';
  courseCode?: string;
}

export interface MaterialItem {
  id: string;
  title: string;
  type: '通知' | '课程' | '文件' | '文本';
  status: '已归档' | '待确认' | '解析失败';
  archived: boolean;
  updated: string;
  detail: string;
  folderId: string | null;
  fileName?: string;
  fileExtension?: string;
  fileSize?: string;
  imageDataUrl?: string;
  rawText?: string;
  parseResult?: ParseResult;
  courseCode?: string;
}

export type Material = MaterialItem;

export interface MaterialFolder {
  id: string;
  name: string;
  created: string;
  archived: boolean;
}

export interface TaskNode {
  id: string;
  label: string;
  due: string;
  completed: boolean;
}

export interface TaskFeedback {
  emoji: string;
  label: string;
  comment: string;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  source: string;
  nodes: TaskNode[];
  archived: boolean;
  materialId?: string;
  feedback?: TaskFeedback;
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export interface ReviewProposal {
  id: string;
  courseCode: string;
  categoryLabel: string;
  title: string;
  shortIslandTitle: string;
  oldTime: string;
  newTime: string;
  deltaLabel: string;
  location: string;
  sourceLabel: string;
  folioId: string;
  confidence: number;
  targetDayId: string;
  conflictNote?: string;
  accentMood: AuroraMood;
  courseId?: string;
  materialId?: string;
  weekday?: number;
  startTime?: string;
  endTime?: string;
  weeks?: string;
}

export interface ConflictBranch {
  id: string;
  title: string;
  originalTime: string;
  suggestedTime: string;
  suggestedDayId: string;
  suggestedStart?: string;
  suggestedEnd?: string;
  conflictCourseId?: string;
  resolved: boolean;
}

export interface TimelineNode {
  id: string;
  courseId?: string;
  start: string;
  end: string;
  durationMins: number;
  title: string;
  subtitle: string;
  location: string;
  courseCode: string;
  statusLabel: string;
  tone: 'cyan' | 'emerald' | 'amber' | 'violet' | 'crimson';
  folioId?: string;
  gapBeforeLabel?: string;
  conflictBranch?: ConflictBranch;
}

export interface TimelineDay {
  id: string;
  weekday: string;
  weekdayIndex: number;
  dayNum: string;
  dateLabel: string;
  syncRate: string;
  nodes: TimelineNode[];
}

export type DayOrbit = TimelineDay;

export interface GradingWeightItem {
  label: string;
  weight: string;
  highlight?: boolean;
}

export interface FolioItem {
  id: string;
  materialId?: string;
  courseCode: string;
  courseTag: string;
  fileName: string;
  pageSummary: string;
  extractedCount: number;
  confidence: number;
  highlightSnippet: string;
  highlightPage: string;
  linkedChangeLabel: string;
  linkedTime: string;
  linkedLocation: string;
  accent: 'cyan' | 'violet' | 'crimson' | 'amber';
  documentTitle: string;
  department: string;
  archiveCode: string;
  sectionHeading: string;
  paragraphs: string[];
  highlightedParagraphIndex: number;
  imageDataUrl?: string;
  folderId?: string | null;
  archived?: boolean;
  status?: MaterialItem['status'];
  gradingWeights?: GradingWeightItem[];
  taNote?: string;
}

export type MonographFolio = FolioItem;

export interface ReconcileDiffNode {
  id: string;
  title: string;
  fromValue?: string;
  toValue: string;
  timestampLabel: string;
  confidence: number;
  status: 'pending' | 'synced';
}

export interface DarkroomEdit {
  folioId: string;
  paragraphIndex: number;
  text: string;
  verified?: boolean;
}
