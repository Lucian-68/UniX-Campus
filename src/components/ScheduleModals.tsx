import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  BookOpen,
  CalendarDays,
  Check,
  Clock,
  Cpu,
  FileText,
  FlaskConical,
  GraduationCap,
  Image as ImageIcon,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { coursesFromPastedText, readCourseFile } from '../services/courseImport';
import {
  getActiveEngineSummary,
  loadAiConfig,
  requestOpenAiSettings,
  subscribeAiConfig,
  type AiEngineConfig,
} from '../services/aiProvider';
import { useActiveSchool } from '../hooks/useActiveSchool';
import { loadBuctSnapshot, requestOpenBuctLogin, syncAllBuctData } from '../services/buctPortal';
import { requestOpenNwpuLogin } from '../services/nwpuPortal';
import { requestOpenWiseduLogin } from '../services/wiseduPortal';
import {
  buildNotificationSchedule,
  nextIncompleteTaskNode,
} from '../services/notificationSchedule';
import { parseScheduleScreenshot } from '../services/unixApi';
import {
  courseIsActiveThisWeek,
  parseClockMinutes,
  parseLocalDate,
} from '../state/useAuraStore';
import type {
  Course,
  ImportedCourse,
  NotificationSyncResult,
  Task,
} from '../types/aura';

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function useNativeDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    const handleCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        onClose();
      }
      pressedOutside = false;
    };

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [onClose]);

  return ref;
}

/* -------------------------------------------------------------------------- */
/* 1. Manual Add Course Modal                                                 */
/* -------------------------------------------------------------------------- */

export interface AddCourseModalProps {
  readonly open: boolean;
  readonly defaultWeekday?: number;
  readonly currentWeek?: number;
  readonly onClose: () => void;
  readonly onAddCourse: (course: Omit<Course, 'id'>) => void;
}

export function AddCourseModal({
  open,
  defaultWeekday = 1,
  currentWeek = 1,
  onClose,
  onAddCourse,
}: Readonly<AddCourseModalProps>) {
  const dialogRef = useNativeDialog(open, onClose);
  const [title, setTitle] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [teacher, setTeacher] = useState('');
  const [room, setRoom] = useState('');
  const [weekday, setWeekday] = useState(String(defaultWeekday));
  const [start, setStart] = useState('08:00');
  const [end, setEnd] = useState('09:40');
  const [weeks, setWeeks] = useState('1-16 周');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTitle('');
      setCourseCode('');
      setTeacher('');
      setRoom('');
      setWeekday(String(defaultWeekday));
      setStart('08:00');
      setEnd('09:40');
      setWeeks('1-16 周');
      setError('');
    }
  }, [defaultWeekday, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('请填写课程名称');
      return;
    }
    const startMins = parseClockMinutes(start);
    const endMins = parseClockMinutes(end);
    if (startMins === null || endMins === null || endMins <= startMins) {
      setError('结束时间必须晚于开始时间');
      return;
    }
    onAddCourse({
      title: trimmedTitle,
      courseCode: courseCode.trim() || undefined,
      teacher: teacher.trim(),
      room: room.trim(),
      weekday: Number(weekday),
      start,
      end,
      weeks: weeks.trim() || '1-16 周',
      tone: 'ink',
    });
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="add-course-modal-title"
      className="liquid-glass-strong m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-[366px] overscroll-contain rounded-monolith border border-specular-border-hot p-5 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
    >
      {open && (
        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 id="add-course-modal-title" className="text-base font-bold text-on-surface">
                添加课程
              </h1>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 block">
              <span className="mb-1 block text-[11px] text-on-surface-variant">
                课程名称 <span className="text-primary">*</span>
              </span>
              <input
                autoFocus
                name="courseTitle"
                required
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setError('');
                }}
                placeholder="例如：软件工程"
                className="w-full rounded-xl border border-white/15 bg-surface/75 px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-emerald-aurora/60"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-on-surface-variant">代码</span>
              <input
                name="courseCode"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="SE 301"
                className="w-full rounded-xl border border-white/15 bg-surface/75 px-2.5 py-2 font-mono text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-emerald-aurora/60"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-on-surface-variant">任课教师</span>
              <input
                name="courseTeacher"
                value={teacher}
                onChange={(e) => setTeacher(e.target.value)}
                placeholder="可选"
                className="w-full rounded-xl border border-white/15 bg-surface/75 px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-emerald-aurora/60"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-on-surface-variant">上课地点</span>
              <input
                name="courseRoom"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="例如：教三 201"
                className="w-full rounded-xl border border-white/15 bg-surface/75 px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-emerald-aurora/60"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-on-surface-variant">星期</span>
              <select
                name="courseWeekday"
                value={weekday}
                onChange={(e) => setWeekday(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-surface/85 px-2.5 py-2 text-xs text-on-surface outline-none focus:border-emerald-aurora/60"
              >
                {WEEKDAYS.map((day, idx) => (
                  <option key={day} value={idx + 1}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-on-surface-variant">开始</span>
              <input
                type="time"
                name="courseStart"
                value={start}
                onChange={(e) => {
                  setStart(e.target.value);
                  setError('');
                }}
                className="w-full rounded-xl border border-white/15 bg-surface/75 px-2 py-2 font-mono text-xs text-on-surface outline-none focus:border-emerald-aurora/60"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-on-surface-variant">结束</span>
              <input
                type="time"
                name="courseEnd"
                value={end}
                onChange={(e) => {
                  setEnd(e.target.value);
                  setError('');
                }}
                className="w-full rounded-xl border border-white/15 bg-surface/75 px-2 py-2 font-mono text-xs text-on-surface outline-none focus:border-emerald-aurora/60"
              />
            </label>
          </div>

          <label className="block">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-[11px] text-on-surface-variant">上课周次</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setWeeks(`${currentWeek} 周`)}
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                    weeks.trim() === `${currentWeek} 周`
                      ? 'border-emerald-aurora/55 bg-emerald-aurora/20 text-emerald-aurora'
                      : 'border-white/15 bg-white/5 text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  仅第 {currentWeek} 周（单次）
                </button>
                <button
                  type="button"
                  onClick={() => setWeeks('1-16 周')}
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                    weeks.trim() === '1-16 周'
                      ? 'border-cyan-aurora/55 bg-cyan-aurora/20 text-cyan-aurora'
                      : 'border-white/15 bg-white/5 text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  1-16 周
                </button>
              </div>
            </div>
            <input
              name="courseWeeks"
              value={weeks}
              onChange={(e) => setWeeks(e.target.value)}
              placeholder="1-16 周"
              className="w-full rounded-xl border border-white/15 bg-surface/75 px-3 py-2 font-mono text-xs text-on-surface outline-none focus:border-emerald-aurora/60"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="space-y-1.5 rounded-xl border border-primary/40 bg-primary/15 px-3 py-2 text-xs text-primary"
            >
              <p>{error}</p>
              {/Gemini|AI|视觉|截图/.test(error) && <button
                type="button"
                onClick={() => requestOpenAiSettings()}
                className="font-mono text-[10.5px] text-cyan-aurora underline"
              >
                配置 Gemini / 通义 Qwen-VL / 智谱视觉 API ›
              </button>}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-white/15 bg-surface/65 px-4 py-2 text-xs font-medium text-on-surface-variant"
            >
              取消
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-aurora to-cyan-aurora px-4 py-2 text-xs font-bold text-on-secondary shadow-glow-emerald"
            >
              <Plus className="h-3.5 w-3.5" />
              保存课程
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Course Detail & Delete Modal                                            */
/* -------------------------------------------------------------------------- */

export interface CourseDetailModalProps {
  readonly course: Course | null;
  readonly linkedFolioId?: string;
  readonly onClose: () => void;
  readonly onDelete: (courseId: string) => void;
}

export function CourseDetailModal({
  course,
  linkedFolioId,
  onClose,
  onDelete,
}: Readonly<CourseDetailModalProps>) {
  const dialogRef = useNativeDialog(Boolean(course), onClose);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="course-detail-modal-title"
      className="liquid-glass-strong m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-[360px] overscroll-contain rounded-monolith border border-specular-border-hot p-5 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
    >
      {course && (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-aurora/40 bg-cyan-aurora/15 text-cyan-aurora">
                <BookOpen className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h1
                  id="course-detail-modal-title"
                  className="truncate text-[15px] font-bold text-on-surface"
                >
                  {course.title}
                </h1>
                {course.courseCode && (
                  <span className="mt-0.5 block font-mono text-[10.5px] text-on-surface-variant">
                    {course.courseCode}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-white/10 bg-surface/65 p-2.5">
              <dt className="flex items-center gap-1 text-[10px] text-on-surface-muted">
                <Clock className="h-3 w-3 text-cyan-aurora" />
                时间窗口
              </dt>
              <dd className="mt-1 font-mono font-semibold text-on-surface tabular-nums">
                {WEEKDAYS[course.weekday - 1] || '周一'} · {course.start}–{course.end}
              </dd>
            </div>
            <div className="rounded-xl border border-white/10 bg-surface/65 p-2.5">
              <dt className="flex items-center gap-1 text-[10px] text-on-surface-muted">
                <MapPin className="h-3 w-3 text-secondary" />
                教室地点
              </dt>
              <dd className="mt-1 truncate font-medium text-on-surface">
                {course.room || '未填写'}
              </dd>
            </div>
            <div className="rounded-xl border border-white/10 bg-surface/65 p-2.5">
              <dt className="flex items-center gap-1 text-[10px] text-on-surface-muted">
                <UserRound className="h-3 w-3 text-emerald-aurora" />
                任课教师
              </dt>
              <dd className="mt-1 truncate font-medium text-on-surface">
                {course.teacher || '未填写'}
              </dd>
            </div>
            <div className="rounded-xl border border-white/10 bg-surface/65 p-2.5">
              <dt className="flex items-center gap-1 text-[10px] text-on-surface-muted">
                <CalendarDays className="h-3 w-3 text-violet-aurora" />
                上课周次
              </dt>
              <dd className="mt-1 font-mono font-medium text-on-surface tabular-nums">
                {course.weeks}
              </dd>
            </div>
          </dl>

          {linkedFolioId && (
            <Link
              to={`/reader/${linkedFolioId}`}
              onClick={onClose}
              className="flex items-center justify-between rounded-xl border border-secondary/35 bg-secondary/12 px-3 py-2 text-xs font-medium text-amber-gold hover:bg-secondary/20"
            >
              <span>在暗房精读中打开关联大纲原件</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onDelete(course.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-4 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/25"
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除课程
            </button>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="rounded-full bg-white/15 px-5 py-2 text-xs font-semibold text-on-surface"
            >
              关闭
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Semester Calendar Picker Modal                                          */
/* -------------------------------------------------------------------------- */

export interface SemesterSettingsModalProps {
  readonly open: boolean;
  readonly semesterStart: string;
  readonly onClose: () => void;
  readonly onSave: (nextDate: string) => void;
}

export function SemesterSettingsModal({
  open,
  semesterStart,
  onClose,
  onSave,
}: Readonly<SemesterSettingsModalProps>) {
  const dialogRef = useNativeDialog(open, onClose);
  const [draft, setDraft] = useState(semesterStart);
  const [viewMonth, setViewMonth] = useState(() => {
    const parsed = parseLocalDate(semesterStart) ?? new Date();
    return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
  });

  useEffect(() => {
    if (open) {
      setDraft(semesterStart);
      const parsed = parseLocalDate(semesterStart) ?? new Date();
      setViewMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    }
  }, [open, semesterStart]);

  const leading = (new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1).getDay() + 6) % 7;
  const daysInMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: leading + daysInMonth }, (_, idx) =>
    idx < leading ? null : idx - leading + 1,
  );

  const formatCellDate = (day: number) =>
    `${viewMonth.getFullYear()}-${String(viewMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const parsedDraft = parseLocalDate(draft);
  const isMonday = parsedDraft ? parsedDraft.getDay() === 1 : true;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="semester-modal-title"
      className="liquid-glass-strong m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-[366px] overscroll-contain rounded-monolith border border-specular-border-hot p-5 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 id="semester-modal-title" className="text-base font-bold text-on-surface">
                学期起始日校准
              </h1>
              <p className="mt-1 text-xs text-on-surface-variant">
                设置第 1 周周一日期，课表周次与提醒自动对齐。
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="rounded-2xl border border-white/12 bg-surface/65 p-3">
            <div className="mb-2.5 flex items-center justify-between">
              <button
                type="button"
                aria-label="上个月"
                onClick={() =>
                  setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                }
                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/5 text-on-surface-variant hover:text-on-surface"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <strong className="font-mono text-xs font-semibold text-on-surface tabular-nums">
                {viewMonth.getFullYear()} 年 {viewMonth.getMonth() + 1} 月
              </strong>
              <button
                type="button"
                aria-label="下个月"
                onClick={() =>
                  setViewMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                }
                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/5 text-on-surface-variant hover:text-on-surface"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center font-mono text-[10px] text-on-surface-muted">
              {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
                <span key={w} className="py-1">
                  {w}
                </span>
              ))}
            </div>

            <div className="mt-1 grid grid-cols-7 gap-1">
              {cells.map((day, idx) => {
                if (!day) return <span key={`empty-${idx}`} />;
                const iso = formatCellDate(day);
                const selected = iso === draft;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setDraft(iso)}
                    className={`flex h-8 items-center justify-center rounded-lg font-mono text-xs tabular-nums transition-colors ${
                      selected
                        ? 'bg-emerald-aurora font-bold text-on-secondary shadow-glow-emerald'
                        : 'text-on-surface-variant hover:bg-white/10 hover:text-on-surface'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] ${
              isMonday
                ? 'border-emerald-aurora/35 bg-emerald-aurora/10 text-emerald-aurora'
                : 'border-secondary/40 bg-secondary/12 text-amber-gold'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5 shrink-0" />
            <span>
              {isMonday
                ? `已选择 ${draft}（周一），适合作为第 1 周起始日。`
                : `${draft} 不是周一，建议调整为对应周一以确保周次对齐。`}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-white/15 bg-surface/65 px-4 py-2 text-xs font-medium text-on-surface-variant"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!parsedDraft}
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-aurora to-emerald-aurora px-4 py-2 text-xs font-bold text-on-secondary shadow-glow-cyan disabled:opacity-40"
            >
              <Check className="h-3.5 w-3.5" />
              保存设置
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Timetable Import Modal (JSON / CSV / XLSX + Screenshot OCR)             */
/* -------------------------------------------------------------------------- */

export interface ImportScheduleModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onBuctImport: (courses: ImportedCourse[], start: string, replace: boolean) => void;
  readonly onImportCourses: (courses: ImportedCourse[], mode: 'merge' | 'replace') => number;
}

export function ImportScheduleModal({
  open,
  onClose,
  onImportCourses,
  onBuctImport,
}: Readonly<ImportScheduleModalProps>) {
  const { school } = useActiveSchool();
  const dialogRef = useNativeDialog(open, onClose);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const screenshotInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [importing, setImporting] = useState(false);
  const [buctStart, setBuctStart] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportedCourse[] | null>(null);
  const [warnings, setWarnings] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteRaw, setPasteRaw] = useState('');
  const [aiConfig, setAiConfig] = useState<AiEngineConfig>(() => loadAiConfig());

  useEffect(() => subscribeAiConfig(setAiConfig), []);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
    } else {
      setImporting(false);
      setBuctStart(null);
      setPreview(null);
      setWarnings('');
      setError('');
      setMode('merge');
      setPasteOpen(false);
      setPasteRaw('');
    }
  }, [open]);

  const handleBuctImport = async () => {
    const snapshot = loadBuctSnapshot();
    if (!snapshot.connected && !snapshot.awaitingData) {
      onClose();
      requestOpenBuctLogin();
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setImporting(true);
    setBuctStart(null);
    setPreview(null);
    setWarnings('');
    setError('');
    try {
      const result = await syncAllBuctData({ includeAcademic: false, includeMeol: false });
      if (controller.signal.aborted) return;
      if (result.needsInteractiveLogin) {
        setError("教务会话已过期，请在北化页重新登录。已有课表保留。");
      } else if (result.courses.length) {
        setBuctStart(result.semesterStart);
        setPreview(result.courses);
        setWarnings(result.warnings.join('；'));
      } else {
        setError(result.warnings[0] || '未读取到课表，请在正方教务确认当前学期');
      }
    } catch {
      if (!controller.signal.aborted) setError('读取课表失败，请检查网络或重新登录教务');
    } finally {
      if (!controller.signal.aborted) setImporting(false);
    }
  };

  const handleParsePastedText = () => {
    setBuctStart(null);
    setPreview(null);
    setWarnings('');
    setError('');
    const result = coursesFromPastedText(pasteRaw);
    if (!result.courses.length) {
      setError(result.warnings[0] || '未能解析到课程，请确认每行包含课程名、星期及节次或起止时间');
      return;
    }
    setPreview(result.courses);
    setWarnings(result.warnings.join('；'));
  };

  const handleFileImport = async (file: File) => {
    setImporting(true);
    setBuctStart(null);
    setPreview(null);
    setWarnings('');
    setError('');
    try {
      const result = await readCourseFile(file);
      if (!result.courses.length) {
        setError(result.warnings[0] || '未能在文件中识别到有效课程');
        return;
      }
      setPreview(result.courses);
      setWarnings(result.warnings.join('；'));
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取课表文件失败');
    } finally {
      setImporting(false);
    }
  };

  const handleScreenshotImport = async (file: File) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setImporting(true);
    setBuctStart(null);
    setPreview(null);
    setWarnings('');
    setError('');
    try {
      const result = await parseScheduleScreenshot(file, controller.signal);
      const courses: ImportedCourse[] = result.courses
        .filter((c) => c.weekday >= 1 && c.weekday <= 7)
        .map((c) => ({
          title: c.title,
          teacher: c.teacher || '',
          room: c.room || '',
          weekday: c.weekday,
          start: c.start,
          end: c.end,
          weeks: c.weeks ? `${c.weeks.replace(/\s*周$/, '')} 周` : '1-16 周',
        }));
      if (!courses.length) {
        setError(result.warnings[0] || '未能在截图中识别到课程，请更换清晰截图');
        return;
      }
      setPreview(courses);
      setWarnings(result.warnings.join('；'));
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : '截图识别失败，请检查网络连接');
    } finally {
      if (!controller.signal.aborted) {
        setImporting(false);
      }
    }
  };

  const handleConfirmImport = () => {
    if (!preview || !preview.length) return;
    if (buctStart !== null) onBuctImport(preview, buctStart, mode === 'replace');
    else onImportCourses(preview, mode);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="import-schedule-modal-title"
      className="liquid-glass-strong m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-[366px] overscroll-contain rounded-monolith border border-specular-border-hot p-5 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 id="import-schedule-modal-title" className="text-base font-bold text-on-surface">
                导入课程表
              </h1>
              <p className="mt-0.5 text-xs text-on-surface-variant">
                支持教务直连、表格文件或截图 AI 识别。
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Active-School Official Campus Portal 1-Tap Auto Timetable Import */}
          {school.portalType === 'buct' ? (
            <button
              type="button"
              data-testid="import-buct-auto-btn"
              disabled={importing}
              onClick={handleBuctImport}
              className="flex w-full items-center justify-between gap-2 rounded-2xl border border-cyan-aurora/45 bg-gradient-to-r from-cyan-aurora/20 via-cyan-aurora/10 to-emerald-aurora/10 px-3 py-2.5 text-left transition-colors hover:border-cyan-aurora/70 disabled:opacity-50"
            >
              <span className="flex min-w-0 items-center gap-2">
                <FlaskConical className="h-4 w-4 shrink-0 text-cyan-aurora" />
                <span className="min-w-0">
                  <strong className="block text-xs text-on-surface">
                    北化正方教务自动导入课表
                  </strong>
                  <span className="block truncate text-[10.5px] text-on-surface-variant">
                    统一认证 / WebVPN · 自动适配北化 08:00 作息
                  </span>
                </span>
              </span>
              <span className="shrink-0 font-mono text-[10px] font-semibold text-cyan-aurora">
                直连 ›
              </span>
            </button>
          ) : school.portalType === 'nwpu' ? (
            <button
              type="button"
              data-testid="import-nwpu-auto-btn"
              disabled={importing}
              onClick={() => {
                onClose();
                requestOpenNwpuLogin();
              }}
              className="flex w-full items-center justify-between gap-2 rounded-2xl border border-primary/45 bg-gradient-to-r from-primary/20 via-primary/10 to-secondary/10 px-3 py-2.5 text-left transition-colors hover:border-primary/70 disabled:opacity-50"
            >
              <span className="flex min-w-0 items-center gap-2">
                <GraduationCap className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0">
                  <strong className="block text-xs text-on-surface">
                    西工大翱翔门户自动导入课表
                  </strong>
                  <span className="block truncate text-[10.5px] text-on-surface-variant">
                    学号直连教务 · 自动适配长安 / 友谊校区作息
                  </span>
                </span>
              </span>
              <span className="shrink-0 font-mono text-[10px] font-semibold text-primary">
                直连 ›
              </span>
            </button>
          ) : school.portalType === 'wisedu' ? (
            <button
              type="button"
              data-testid="import-wisedu-auto-btn"
              disabled={importing}
              onClick={() => {
                onClose();
                requestOpenWiseduLogin(school.id);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-2xl border border-cyan-aurora/45 bg-gradient-to-r from-cyan-aurora/20 via-cyan-aurora/10 to-violet-aurora/10 px-3 py-2.5 text-left transition-colors hover:border-cyan-aurora/70 disabled:opacity-50"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Cpu className="h-4 w-4 shrink-0 text-cyan-aurora" />
                <span className="min-w-0">
                  <strong className="block text-xs text-on-surface">
                    {school.schoolName} · EHall 一键抓取课表
                  </strong>
                  <span className="block truncate text-[10.5px] text-on-surface-variant">
                    内置金智门户登录 · 自动适配冬夏作息
                  </span>
                </span>
              </span>
              <span className="shrink-0 font-mono text-[10px] font-semibold text-cyan-aurora">
                同步 ›
              </span>
            </button>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center gap-1.5 rounded-2xl border border-cyan-aurora/35 bg-cyan-aurora/10 p-3 text-center transition-colors hover:bg-cyan-aurora/18 disabled:opacity-50"
            >
              <Upload className="h-5 w-5 text-cyan-aurora" />
              <strong className="text-xs text-on-surface">表格 / JSON</strong>
              <span className="font-mono text-[10px] text-on-surface-variant">
                .json / .csv / .xlsx
              </span>
            </button>

            <button
              type="button"
              disabled={importing}
              onClick={() => screenshotInputRef.current?.click()}
              className="flex flex-col items-center gap-1.5 rounded-2xl border border-secondary/35 bg-secondary/10 p-3 text-center transition-colors hover:bg-secondary/18 disabled:opacity-50"
            >
              <ImageIcon className="h-5 w-5 text-amber-gold" />
              <strong className="text-xs text-on-surface">相册截图识别</strong>
              <span className="font-mono text-[10px] text-on-surface-variant">
                AI 视觉课表解析
              </span>
            </button>
          </div>

          {/* 3rd Channel: Paste Timetable Text (Offline instant parser with period-to-clock conversion) */}
          <button
            type="button"
            data-testid="import-paste-timetable-btn"
            disabled={importing}
            onClick={() => {
              setPasteOpen((v) => !v);
              setError('');
            }}
            className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
              pasteOpen
                ? 'border-emerald-aurora/55 bg-emerald-aurora/15 text-on-surface'
                : 'border-white/12 bg-surface/65 text-on-surface-variant hover:border-emerald-aurora/40 hover:text-on-surface'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-emerald-aurora" />
              <span className="min-w-0">
                <strong className="block text-xs text-on-surface">粘贴教务课表文本</strong>
                <span className="block truncate font-mono text-[9.5px] text-on-surface-variant">
                  零网络即时解析 · 支持 1-2节 自动换算时间
                </span>
              </span>
            </span>
            <span className="shrink-0 font-mono text-[10px] text-emerald-aurora">
              {pasteOpen ? '收起' : '展开'}
            </span>
          </button>

          {pasteOpen && (
            <div className="space-y-2 rounded-2xl border border-emerald-aurora/35 bg-surface/70 p-2.5">
              <textarea
                data-testid="timetable-paste-textarea"
                rows={3}
                value={pasteRaw}
                onChange={(e) => setPasteRaw(e.target.value)}
                placeholder={'每行一门课，例如：\n高等数学 周一 1-2节 教一101 1-16周\n大学英语 周三 14:00-15:40 外文楼201'}
                className="w-full rounded-xl border border-white/15 bg-surface/85 p-2 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-emerald-aurora/60"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  data-testid="timetable-paste-parse-btn"
                  disabled={!pasteRaw.trim()}
                  onClick={handleParsePastedText}
                  className="rounded-full border border-emerald-aurora/45 bg-emerald-aurora/15 px-3 py-1 text-[11px] font-semibold text-emerald-aurora hover:bg-emerald-aurora/25 disabled:opacity-40"
                >
                  解析课表文本
                </button>
              </div>
            </div>
          )}

          {/* Active Vision Engine Status Bar */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-surface/55 px-2.5 py-1.5 text-[10.5px]">
            <span className="flex min-w-0 items-center gap-1.5 truncate text-on-surface-variant">
              <Cpu className="h-3.5 w-3.5 shrink-0 text-cyan-aurora" />
              <span className="truncate">
                识图引擎：{getActiveEngineSummary(aiConfig).label}
              </span>
            </span>
            <button
              type="button"
              data-testid="import-config-ai-btn"
              onClick={() => requestOpenAiSettings()}
              className="shrink-0 font-medium text-cyan-aurora hover:underline"
            >
              配置模型 ›
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            name="course-file"
            aria-label="选择课表文件"
            accept=".json,.csv,.xlsx,.xls"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleFileImport(file);
            }}
          />
          <input
            ref={screenshotInputRef}
            type="file"
            name="course-screenshot"
            aria-label="选择课表截图"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleScreenshotImport(file);
            }}
          />

          {importing && (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-cyan-aurora/30 bg-cyan-aurora/10 py-3 text-xs text-cyan-aurora">
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>正在解析课表数据，请稍候...</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="space-y-1.5 rounded-xl border border-primary/40 bg-primary/15 px-3 py-2 text-xs text-primary"
            >
              <p>{error}</p>
              {/Gemini|AI|视觉|截图/.test(error) && <button
                type="button"
                onClick={() => requestOpenAiSettings()}
                className="font-mono text-[10.5px] text-cyan-aurora underline"
              >
                配置 Gemini / 通义 Qwen-VL / 智谱视觉 API ›
              </button>}
            </div>
          )}

          {warnings && (
            <p className="rounded-xl border border-secondary/35 bg-secondary/10 px-3 py-2 text-[11px] text-amber-gold">
              {warnings}
            </p>
          )}

          {preview && (
            <div className="space-y-2.5 rounded-2xl border border-white/12 bg-surface/70 p-3">
              <div className="flex items-center justify-between text-xs">
                <strong className="text-emerald-aurora">
                  已识别 {preview.length} 门课程
                </strong>
                <span className="font-mono text-[10px] text-on-surface-muted">
                  确认后写入时光轨
                </span>
              </div>

              <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {preview.map((item, idx) => (
                  <li
                    key={`${item.title}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-surface-elevated/70 px-2.5 py-1.5"
                  >
                    <span className="min-w-0 truncate font-medium text-on-surface">
                      {item.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-cyan-aurora tabular-nums">
                      {WEEKDAYS[item.weekday - 1]} {item.start}–{item.end}
                    </span>
                  </li>
                ))}
              </ul>

              <fieldset className="grid grid-cols-2 gap-2 pt-1">
                <legend className="sr-only">导入方式</legend>
                {(
                  [
                    { id: 'merge', label: '追加合并现有课表' },
                    { id: 'replace', label: '替换当前全部课程' },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-center justify-center rounded-xl border px-2 py-1.5 text-[11px] transition-colors ${
                      mode === opt.id
                        ? 'border-cyan-aurora/50 bg-cyan-aurora/15 text-on-surface'
                        : 'border-white/10 bg-surface text-on-surface-variant'
                    }`}
                  >
                    <input
                      type="radio"
                      name="importMode"
                      value={opt.id}
                      checked={mode === opt.id}
                      onChange={() => setMode(opt.id)}
                      className="sr-only"
                    />
                    {opt.label}
                  </label>
                ))}
              </fieldset>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-white/15 bg-surface/65 px-4 py-2 text-xs font-medium text-on-surface-variant"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!preview || preview.length === 0}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-aurora to-cyan-aurora px-4 py-2 text-xs font-bold text-on-secondary shadow-glow-emerald disabled:opacity-40"
            >
              <Check className="h-3.5 w-3.5" />
              确认导入
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Live Notification Feed Modal                                            */
/* -------------------------------------------------------------------------- */

export interface NotificationFeedModalProps {
  readonly open: boolean;
  readonly courses: Course[];
  readonly tasks: Task[];
  readonly semesterStart: string;
  readonly notificationOn: boolean;
  readonly onClose: () => void;
  readonly onToggleNotifications: () => Promise<void>;
  readonly onSyncNotifications: () => Promise<NotificationSyncResult>;
  readonly onSelectCourse: (course: Course) => void;
}

export function NotificationFeedModal({
  open,
  courses,
  tasks,
  semesterStart,
  notificationOn,
  onClose,
  onToggleNotifications,
  onSyncNotifications,
  onSelectCourse,
}: Readonly<NotificationFeedModalProps>) {
  const dialogRef = useNativeDialog(open, onClose);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);

  const feed = useMemo(() => {
    const now = new Date();
    const weekday = now.getDay() === 0 ? 7 : now.getDay();
    const currentMins = now.getHours() * 60 + now.getMinutes();

    const todaysCourses = courses
      .filter((c) => c.weekday === weekday && courseIsActiveThisWeek(c, semesterStart, now))
      .map((course) => ({
        course,
        start: parseClockMinutes(course.start),
        end: parseClockMinutes(course.end),
      }))
      .filter((item): item is { course: Course; start: number; end: number } =>
        item.start !== null && item.end !== null,
      )
      .sort((a, b) => a.start - b.start);

    const currentCourse = todaysCourses.find(
      (item) => item.start <= currentMins && currentMins < item.end,
    )?.course;
    const starterSeedIds = new Set([
      'aura-course-math',
      'aura-course-econ',
      'aura-course-cs',
      'aura-course-stat',
    ]);
    const upcomingCourses = todaysCourses
      .filter((item) => item.start > currentMins)
      .sort((a, b) => {
        const aIsSeed = starterSeedIds.has(a.course.id) ? 1 : 0;
        const bIsSeed = starterSeedIds.has(b.course.id) ? 1 : 0;
        if (aIsSeed !== bIsSeed) return aIsSeed - bIsSeed;
        return a.start - b.start;
      });

    const items: Array<{
      id: string;
      kind: 'course' | 'task';
      title: string;
      body: string;
      course?: Course;
    }> = [];

    if (currentCourse) {
      items.push({
        id: `now-${currentCourse.id}`,
        kind: 'course',
        title: `上课中 · ${currentCourse.title}`,
        body: `${currentCourse.room || '教室待定'} · ${currentCourse.start}–${currentCourse.end}`,
        course: currentCourse,
      });
    }
    upcomingCourses.forEach((item, idx) => {
      items.push({
        id: `next-${item.course.id}`,
        kind: 'course',
        title: `${idx === 0 ? '下一节' : '今日课程'} · ${item.course.title}`,
        body: `今天 ${item.course.start} · ${item.course.room || '教室待定'}`,
        course: item.course,
      });
    });

    tasks
      .filter((t) => !t.archived)
      .forEach((task) => {
        const next = nextIncompleteTaskNode(task);
        if (!next) return;
        const overdue = next.dueAt.getTime() < now.getTime();
        items.push({
          id: `task-${task.id}`,
          kind: 'task',
          title: `待处理 · ${task.title}`,
          body: `${next.node.label} · 截止 ${next.node.due}${overdue ? ' · 已逾期' : ''}`,
        });
      });

    const scheduledTotal = buildNotificationSchedule(courses, tasks, semesterStart, now).length;

    return {
      items: items.filter((i) => !dismissedIds.includes(i.id)),
      scheduledTotal,
    };
  }, [courses, dismissedIds, open, semesterStart, tasks]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncNotifications();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="notification-feed-title"
      className="liquid-glass-strong m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-[366px] overscroll-contain rounded-monolith border border-specular-border-hot p-5 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h1 id="notification-feed-title" className="text-base font-bold text-on-surface">
                校园提醒日程
              </h1>
              <p className="mt-0.5 font-mono text-[11px] text-on-surface-variant tabular-nums">
                已排程 {feed.scheduledTotal} 条提醒
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-surface/65 px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              {notificationOn ? (
                <Bell className="h-4 w-4 text-emerald-aurora" />
              ) : (
                <BellOff className="h-4 w-4 text-on-surface-muted" />
              )}
              <span className="font-medium text-on-surface">
                {notificationOn ? '静音课程与 DDL 提醒已开启' : '动态提醒已暂停'}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notificationOn}
              aria-label={notificationOn ? '关闭提醒' : '开启提醒'}
              onClick={() => void onToggleNotifications()}
              className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
                notificationOn
                  ? 'border-emerald-aurora/60 bg-emerald-aurora/35'
                  : 'border-white/15 bg-surface-elevated'
              }`}
            >
              <span
                className={`block h-4 w-4 rounded-full bg-on-surface transition-transform ${
                  notificationOn ? 'translate-x-5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {notificationOn && feed.items.length > 0 ? (
              feed.items.map((item) => (
                <article
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-surface/70 p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          item.kind === 'course' ? 'bg-cyan-aurora' : 'bg-secondary'
                        }`}
                      />
                      <strong className="truncate text-xs text-on-surface">{item.title}</strong>
                    </div>
                    <p className="mt-0.5 text-[11px] text-on-surface-variant">{item.body}</p>
                    {item.course && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectCourse(item.course!);
                        }}
                        className="mt-1 font-mono text-[10px] text-cyan-aurora hover:underline"
                      >
                        查看课程详情 ›
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`忽略 ${item.title}`}
                    onClick={() => setDismissedIds((prev) => [...prev, item.id])}
                    className="rounded-full p-1 text-on-surface-muted hover:text-on-surface"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </article>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 bg-surface/40 px-3 py-5 text-center text-xs text-on-surface-variant">
                {notificationOn ? '当前时段暂无临近课程或逾期提醒。' : '开启上方开关以查看实时提醒流。'}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSync()}
              className="inline-flex items-center gap-1.5 rounded-full border border-cyan-aurora/35 bg-cyan-aurora/12 px-3.5 py-2 text-xs font-medium text-cyan-aurora disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? '校准中...' : '立即校准提醒'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-white/15 px-5 py-2 text-xs font-semibold text-on-surface"
            >
              完成
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
