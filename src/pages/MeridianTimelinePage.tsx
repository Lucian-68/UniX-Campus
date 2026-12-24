import { GitCommitVertical, LayoutGrid } from 'lucide-react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import type React from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { MeridianOrbitalWheel } from '../components/MeridianOrbitalWheel';
import { MeridianSpine } from '../components/MeridianSpine';
import { PrismSegmentedControl } from '../components/PrismSegmentedControl';
import { RollingNumber } from '../components/RollingNumber';
import {
  AddCourseModal,
  CourseDetailModal,
  ImportScheduleModal,
  NotificationFeedModal,
  SemesterSettingsModal,
} from '../components/ScheduleModals';
import { TimetableWeekGrid } from '../components/TimetableWeekGrid';
import { resolveSeasonalBellPreset } from '../config/schoolRegistry';
import { useActiveSchool } from '../hooks/useActiveSchool';
import { isYouyiCampus } from '../services/nwpuParsers';
import { nextIncompleteTaskNode } from '../services/notificationSchedule';
import {
  courseIsActiveThisWeek,
  parseClockMinutes,
  useAuraStore,
} from '../state/useAuraStore';
import type { Course, TimelineDay, TimelineNode } from '../types/aura';
import { getLastNavDirection } from '../utils/navDirection';
import { triggerSensory } from '../utils/sensory';
import { GRID_COURSE_PALETTES } from '../utils/timetableGrid';

type TimetableViewMode = 'timeline' | 'grid';
const VIEW_MODE_STORAGE_KEY = 'unix_timeline_view_mode_v1';

function loadInitialViewMode(): TimetableViewMode {
  if (typeof window === 'undefined') return 'timeline';
  try {
    const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return saved === 'grid' ? 'grid' : 'timeline';
  } catch {
    return 'timeline';
  }
}

export interface MeridianTimelinePageProps {
  readonly className?: string;
}

interface TeleportBeamState {
  readonly id: number;
  readonly fromX: number;
  readonly fromY: number;
  readonly midX: number;
  readonly midY: number;
  readonly toX: number;
  readonly toY: number;
}

const DAY_WINDOW_START = 8 * 60;
const DAY_WINDOW_END = 22 * 60;
const BUCKET_STARTS = [8, 10, 12, 14, 16, 18, 20].map((h) => h * 60);

function formatFreeWindow(mins: number): string {
  if (mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h <= 0) return `${m}m`;
  if (m === 0) return `${h}h 00m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function computeLargestFreeGap(nodes: TimelineNode[]): number {
  const intervals = nodes
    .map((node) => {
      const s = parseClockMinutes(node.start);
      const e = parseClockMinutes(node.end);
      if (s === null || e === null) return null;
      return {
        start: Math.max(DAY_WINDOW_START, s),
        end: Math.min(DAY_WINDOW_END, e),
      };
    })
    .filter((item): item is { start: number; end: number } => item !== null && item.end > item.start)
    .sort((a, b) => a.start - b.start);

  if (intervals.length === 0) {
    return DAY_WINDOW_END - DAY_WINDOW_START;
  }

  const merged: Array<{ start: number; end: number }> = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (!last || interval.start > last.end) {
      merged.push({ ...interval });
    } else {
      last.end = Math.max(last.end, interval.end);
    }
  }

  let maxGap = merged[0].start - DAY_WINDOW_START;
  for (let i = 1; i < merged.length; i += 1) {
    maxGap = Math.max(maxGap, merged[i].start - merged[i - 1].end);
  }
  maxGap = Math.max(maxGap, DAY_WINDOW_END - merged[merged.length - 1].end);
  return Math.max(0, maxGap);
}

function buildLoadSparkline(nodes: TimelineNode[]) {
  const points = BUCKET_STARTS.map((bucketStart, idx) => {
    const bucketEnd = bucketStart + 120;
    let loadMins = 0;

    for (const node of nodes) {
      const s = parseClockMinutes(node.start);
      const e = parseClockMinutes(node.end);
      if (s === null || e === null) continue;
      const overlap = Math.max(0, Math.min(e, bucketEnd) - Math.max(s, bucketStart));
      loadMins += overlap;
      if (overlap > 0 && node.conflictBranch && !node.conflictBranch.resolved) {
        loadMins += 40;
      }
    }

    const ratio = Math.min(1, loadMins / 140);
    const x = 4 + idx * 14.5;
    const y = Math.round((34 - ratio * 26) * 10) / 10;
    return { x, y, loadMins };
  });

  let linePath = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = Math.round(((prev.x + curr.x) / 2) * 10) / 10;
    linePath += ` C ${midX} ${prev.y}, ${midX} ${curr.y}, ${curr.x} ${curr.y}`;
  }

  const areaPath = `${linePath} L ${points[points.length - 1].x} 40 L ${points[0].x} 40 Z`;

  const peakPoint = points.reduce(
    (best, pt) => (pt.loadMins > best.loadMins ? pt : best),
    points[Math.min(3, points.length - 1)],
  );

  return { linePath, areaPath, peakPoint };
}

export function MeridianTimelinePage({
  className = '',
}: Readonly<MeridianTimelinePageProps>) {
  const reducedMotion = useReducedMotion();
  const [navDir] = useState(() => getLastNavDirection('/timeline'));
  const { school } = useActiveSchool();
  const { workspace, actions } = useAuraStore();
  const {
    days,
    activeDayId,
    weekOffset,
    courses,
    tasks,
    folios,
    semesterStart,
    notificationOn,
  } = workspace;

  const activeDay = days.find((d) => d.id === activeDayId) ?? days[3] ?? days[0];

  const [viewMode, setViewMode] = useState<TimetableViewMode>(() => loadInitialViewMode());
  const [addCourseOpen, setAddCourseOpen] = useState(false);

  // Shared Week Grid controls lifted here so active & adjacent swipe panes always match pixel-for-pixel
  const [gridShowAllWeeks, setGridShowAllWeeks] = useState(false);
  const hasWeekendCourses = useMemo(
    () =>
      days.slice(5).some((d) => d.nodes.length > 0) ||
      (gridShowAllWeeks && courses.some((c) => c.weekday >= 6)),
    [courses, days, gridShowAllWeeks],
  );
  const [gridShowWeekend, setGridShowWeekend] = useState<boolean>(hasWeekendCourses);
  useEffect(() => {
    if (hasWeekendCourses) {
      setGridShowWeekend(true);
    }
  }, [hasWeekendCourses]);

  const autoYouyi = useMemo(() => {
    if (school.id !== 'nwpu') return false;
    let youyiCount = 0;
    let total = 0;
    for (const day of days) {
      for (const node of day.nodes) {
        total += 1;
        if (isYouyiCampus(node.location)) youyiCount += 1;
      }
    }
    return total > 0 && youyiCount > total / 2;
  }, [days, school.id]);

  const [gridBellPresetId, setGridBellPresetId] = useState<string>(() => {
    if (school.id === 'nwpu' && autoYouyi) {
      const month = new Date().getMonth() + 1;
      return month >= 5 && month <= 9 ? 'nwpu-youyi-summer' : 'nwpu-youyi-winter';
    }
    return resolveSeasonalBellPreset(school).id;
  });

  useEffect(() => {
    setGridBellPresetId((prev) => {
      if (school.bellPresets.some((p) => p.id === prev)) return prev;
      if (school.id === 'nwpu' && autoYouyi) {
        const month = new Date().getMonth() + 1;
        return month >= 5 && month <= 9 ? 'nwpu-youyi-summer' : 'nwpu-youyi-winter';
      }
      return resolveSeasonalBellPreset(school).id;
    });
  }, [autoYouyi, school]);

  const handleToggleGridAllWeeks = useCallback(() => {
    triggerSensory('tick');
    setGridShowAllWeeks((v) => !v);
  }, []);

  const handleToggleGridWeekend = useCallback(() => {
    triggerSensory('tick');
    setGridShowWeekend((v) => !v);
  }, []);

  const handleCycleGridBellPreset = useCallback(() => {
    triggerSensory('tick');
    if (school.bellPresets.length <= 1) return;
    setGridBellPresetId((prev) => {
      const idx = school.bellPresets.findIndex((p) => p.id === prev);
      const next = school.bellPresets[(idx >= 0 ? idx + 1 : 1) % school.bellPresets.length];
      return next.id;
    });
  }, [school.bellPresets]);

  const semesterPaletteMap = useMemo(() => {
    const normalizeTitle = (raw: string) =>
      String(raw || '')
        .replace(/^【[^】]+】/, '')
        .replace(/[（(][^）)]*[）)]/g, '')
        .trim();
    const uniqueNames = Array.from(
      new Set([
        ...days.flatMap((d) => d.nodes.map((n) => normalizeTitle(n.title))),
        ...courses.map((c) => normalizeTitle(c.title)),
      ]),
    )
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const map = new Map<string, number>();
    uniqueNames.forEach((name, idx) => {
      map.set(name, idx % GRID_COURSE_PALETTES.length);
    });
    return map;
  }, [courses, days]);

  const handleChangeViewMode = useCallback((nextMode: TimetableViewMode) => {
    setViewMode(nextMode);
    triggerSensory('tick');
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage quota errors
    }
  }, []);
  const [importOpen, setImportOpen] = useState(false);
  const [semesterOpen, setSemesterOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [teleportBeam, setTeleportBeam] = useState<TeleportBeamState | null>(null);
  const [teleportedDayId, setTeleportedDayId] = useState<string | null>(null);

  const beamTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  const weekAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const pendingWeekCommitRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (beamTimerRef.current !== null) window.clearTimeout(beamTimerRef.current);
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      weekAnimRef.current?.stop();
      weekAnimRef.current = null;
    };
  }, []);

  const handleHealConflict = useCallback(
    (dayId: string, nodeId: string, sourceRect?: DOMRect) => {
      const targetNode = activeDay.nodes.find((n) => n.id === nodeId);
      const targetDayId = targetNode?.conflictBranch?.suggestedDayId || 'fri-05';

      triggerSensory('warp');
      // Commit immediately so state & tests observe healed ribbon instantaneously
      actions.healConflict(dayId, nodeId);

      if (reducedMotion || typeof document === 'undefined') return;

      const destEl = document.querySelector(`[data-day-orb="${targetDayId}"]`);
      const destRect = destEl?.getBoundingClientRect();

      if (sourceRect && destRect) {
        const fromX = sourceRect.left + sourceRect.width / 2;
        const fromY = sourceRect.top + sourceRect.height / 2;
        const toX = destRect.left + destRect.width / 2;
        const toY = destRect.top + destRect.height / 2;
        const midX = (fromX + toX) / 2 + (toX >= fromX ? 34 : -34);
        const midY = Math.min(fromY, toY) - 64;

        setTeleportBeam({
          id: Date.now(),
          fromX,
          fromY,
          midX,
          midY,
          toX,
          toY,
        });

        if (beamTimerRef.current !== null) window.clearTimeout(beamTimerRef.current);
        beamTimerRef.current = window.setTimeout(() => {
          setTeleportBeam(null);
        }, 480);
      }

      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      window.setTimeout(() => {
        setTeleportedDayId(targetDayId);
        pulseTimerRef.current = window.setTimeout(() => {
          setTeleportedDayId(null);
        }, 780);
      }, 240);
    },
    [actions, activeDay.nodes, reducedMotion],
  );

  const computeDayLoadMetrics = useCallback((day: TimelineDay) => {
    const mins = day.nodes.reduce((sum, n) => sum + n.durationMins, 0);
    return {
      courseHours: (mins / 60).toFixed(1),
      unresolvedCount: day.nodes.filter((n) => n.conflictBranch && !n.conflictBranch.resolved).length,
      freeWindowLabel: formatFreeWindow(computeLargestFreeGap(day.nodes)),
      sparkline: buildLoadSparkline(day.nodes),
    };
  }, []);

  const activeDayMetrics = useMemo(
    () => computeDayLoadMetrics(activeDay),
    [activeDay, computeDayLoadMetrics],
  );

  const liveAlertCount = useMemo(() => {
    const now = new Date();
    const weekday = now.getDay() === 0 ? 7 : now.getDay();
    const currentMins = now.getHours() * 60 + now.getMinutes();
    const todayCount = courses.filter((c) => {
      if (c.weekday !== weekday || !courseIsActiveThisWeek(c, semesterStart, now)) {
        return false;
      }
      const end = parseClockMinutes(c.end) ?? 0;
      return end > currentMins;
    }).length;
    const activeTaskCount = tasks.filter(
      (t) => !t.archived && nextIncompleteTaskNode(t) !== null,
    ).length;
    return (todayCount > 0 ? 1 : 0) + activeTaskCount;
  }, [courses, semesterStart, tasks]);

  const handleSelectNode = (node: TimelineNode, sourceDay: TimelineDay = activeDay) => {
    const matched =
      courses.find((c) => c.id === node.courseId) ??
      courses.find((c) => c.title === node.title && c.start === node.start);
    if (matched) {
      setSelectedCourse(matched);
      return;
    }
    setSelectedCourse({
      id: node.courseId || node.id,
      title: node.title,
      teacher: node.subtitle.split(' · ')[0] || '',
      room: node.location,
      weekday: sourceDay.weekdayIndex,
      start: node.start,
      end: node.end,
      weeks: node.subtitle.split(' · ')[1] || '1-20 周',
      tone: 'ink',
      courseCode: node.courseCode,
    });
  };

  const linkedFolioForSelected = useMemo(() => {
    if (!selectedCourse) return undefined;
    return folios.find(
      (f) =>
        (selectedCourse.courseCode && f.courseCode === selectedCourse.courseCode) ||
        f.documentTitle.includes(selectedCourse.title.split('·')[0].trim()),
    )?.id;
  }, [folios, selectedCourse]);

  // 120Hz directional-locked horizontal swipe-to-change-week true side-by-side pager (12px gutter)
  const PAGER_GUTTER_PX = 12;
  const weekStageRef = useRef<HTMLDivElement>(null);
  const weekSwipeX = useMotionValue(0);
  const prevHintOpacity = useTransform(weekSwipeX, [18, 72], [0, 1]);
  const nextHintOpacity = useTransform(weekSwipeX, [-72, -18], [1, 0]);
  const [previewDir, setPreviewDir] = useState<-1 | 0 | 1>(0);
  const previewDirRef = useRef<-1 | 0 | 1>(0);
  const weekTransitionSerialRef = useRef(0);
  const resetAfterWeekCommitRef = useRef(false);
  const suppressWeekSwipeClickRef = useRef(false);
  const weekGestureRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    lastX: number;
    lastT: number;
    vx: number;
    locked: 'none' | 'horizontal' | 'vertical';
    crossed: boolean;
  } | null>(null);

  const prevWeekDays = useMemo(
    () => (weekOffset > 0 ? actions.getDaysForWeek(weekOffset - 1) : null),
    [actions, weekOffset],
  );
  const nextWeekDays = useMemo(
    () => (weekOffset < 19 ? actions.getDaysForWeek(weekOffset + 1) : null),
    [actions, weekOffset],
  );

  const adjacentDays = previewDir < 0 ? prevWeekDays : previewDir > 0 ? nextWeekDays : null;

  const adjacentActiveDay = useMemo(() => {
    if (!adjacentDays) return null;
    return (
      adjacentDays.find((d) => d.weekdayIndex === activeDay.weekdayIndex) ??
      adjacentDays[3] ??
      adjacentDays[0]
    );
  }, [activeDay.weekdayIndex, adjacentDays]);

  const adjacentDayMetrics = useMemo(
    () => (adjacentActiveDay ? computeDayLoadMetrics(adjacentActiveDay) : null),
    [adjacentActiveDay, computeDayLoadMetrics],
  );

  useLayoutEffect(() => {
    if (resetAfterWeekCommitRef.current) {
      resetAfterWeekCommitRef.current = false;
      weekSwipeX.set(0);
    }
  }, [weekOffset, weekSwipeX]);

  const setPreviewDirection = (next: -1 | 0 | 1) => {
    if (previewDirRef.current !== next) {
      previewDirRef.current = next;
      setPreviewDir(next);
    }
  };

  const handleWeekPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement)?.closest('input, textarea, select, [data-testid="timetable-view-switcher"]')) {
      return;
    }
    weekTransitionSerialRef.current += 1;
    if (weekAnimRef.current) {
      weekAnimRef.current.stop();
      weekAnimRef.current = null;
    }
    if (pendingWeekCommitRef.current !== null) {
      const pendingOffset = pendingWeekCommitRef.current;
      pendingWeekCommitRef.current = null;
      resetAfterWeekCommitRef.current = true;
      flushSync(() => {
        actions.setWeekOffset(pendingOffset);
        previewDirRef.current = 0;
        setPreviewDir(0);
      });
      weekSwipeX.set(0);
    }
    suppressWeekSwipeClickRef.current = false;
    weekGestureRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastT: performance.now(),
      vx: 0,
      locked: 'none',
      crossed: false,
    };
  };

  const handleWeekPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = weekGestureRef.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (g.locked === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.locked = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'horizontal' : 'vertical';
      if (g.locked === 'horizontal') {
        suppressWeekSwipeClickRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointers
        }
      }
    }
    if (g.locked !== 'horizontal') return;

    const now = performance.now();
    const dt = Math.max(1, now - g.lastT) / 1000;
    g.vx = (e.clientX - g.lastX) / dt;
    g.lastX = e.clientX;
    g.lastT = now;

    const stageW = weekStageRef.current?.clientWidth || 358;
    const atLeftEdge = weekOffset <= 0 && dx > 0;
    const atRightEdge = weekOffset >= 19 && dx < 0;
    const desiredDir: -1 | 0 | 1 =
      dx < -2 ? (weekOffset < 19 ? 1 : 0) : dx > 2 ? (weekOffset > 0 ? -1 : 0) : 0;
    setPreviewDirection(desiredDir);

    const tracked =
      atLeftEdge || atRightEdge
        ? dx * 0.22
        : Math.max(-stageW, Math.min(stageW, dx));
    weekSwipeX.set(tracked);

    const commitThreshold = Math.min(84, stageW * 0.24);
    const canCommit = !atLeftEdge && !atRightEdge && Math.abs(tracked) >= commitThreshold;
    if (canCommit && !g.crossed) {
      g.crossed = true;
      triggerSensory('tick');
    } else if (!canCommit && g.crossed && Math.abs(tracked) < commitThreshold - 16) {
      g.crossed = false;
    }
  };

  const handleWeekPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = weekGestureRef.current;
    if (!g || g.id !== e.pointerId) return;
    weekGestureRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic pointers
    }
    if (g.locked !== 'horizontal') return;

    const stageW = weekStageRef.current?.clientWidth || 358;
    const commitThreshold = Math.min(84, stageW * 0.24);
    const offset = weekSwipeX.get();
    const shouldGoNext = (offset <= -commitThreshold || (offset < -18 && g.vx < -380)) && weekOffset < 19;
    const shouldGoPrev = (offset >= commitThreshold || (offset > 18 && g.vx > 380)) && weekOffset > 0;
    const serial = ++weekTransitionSerialRef.current;

    if (!shouldGoNext && !shouldGoPrev) {
      pendingWeekCommitRef.current = null;
      const snapAnim = animate(weekSwipeX, 0, {
        type: 'spring',
        stiffness: 460,
        damping: 38,
        mass: 0.72,
      });
      weekAnimRef.current = snapAnim;
      void snapAnim.then(() => {
        if (serial === weekTransitionSerialRef.current) {
          weekAnimRef.current = null;
          setPreviewDirection(0);
        }
      });
      return;
    }

    const dir: -1 | 1 = shouldGoNext ? 1 : -1;
    const nextOffset = weekOffset + dir;
    if (!g.crossed) triggerSensory('tick');
    setPreviewDirection(dir);

    if (reducedMotion) {
      pendingWeekCommitRef.current = null;
      flushSync(() => {
        actions.setWeekOffset(nextOffset);
        previewDirRef.current = 0;
        setPreviewDir(0);
      });
      weekSwipeX.set(0);
      return;
    }

    pendingWeekCommitRef.current = nextOffset;
    const targetX = dir * -(stageW + PAGER_GUTTER_PX);
    const remainingPx = Math.abs(targetX - offset);
    const speedPx = Math.abs(g.vx);
    // Snappy distance- & velocity-aware ease-out (zero overdamped crawl tail!)
    const settleDuration =
      speedPx > 300
        ? Math.max(0.11, Math.min(0.18, remainingPx / Math.max(speedPx, 1100)))
        : 0.17;
    const anim = animate(weekSwipeX, targetX, {
      duration: settleDuration,
      ease: [0.22, 1, 0.36, 1],
    });
    weekAnimRef.current = anim;

    void anim.then(() => {
      if (serial !== weekTransitionSerialRef.current) return;
      weekAnimRef.current = null;
      pendingWeekCommitRef.current = null;
      resetAfterWeekCommitRef.current = true;
      flushSync(() => {
        actions.setWeekOffset(nextOffset);
        previewDirRef.current = 0;
        setPreviewDir(0);
      });
      weekSwipeX.set(0);
    });
  };

  const renderLoadRibbonContent = (
    metrics: {
      courseHours: string;
      unresolvedCount: number;
      freeWindowLabel: string;
      sparkline: ReturnType<typeof buildLoadSparkline>;
    },
    isActive: boolean,
  ) => (
    <>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-on-surface-variant">
            今日课荷{' '}
            <strong className="font-mono text-cyan-aurora tabular-nums">
              {isActive ? <RollingNumber value={metrics.courseHours} /> : metrics.courseHours}h
            </strong>
          </span>
          <span className="text-on-surface-muted">·</span>
          <span className="text-on-surface-variant">
            空闲窗{' '}
            <strong className="font-mono text-emerald-aurora tabular-nums">
              {metrics.freeWindowLabel}
            </strong>
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
              metrics.unresolvedCount > 0
                ? 'border-primary/45 bg-primary/15 text-primary'
                : 'border-emerald-aurora/45 bg-emerald-aurora/15 text-emerald-aurora'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                metrics.unresolvedCount > 0 ? 'animate-pulse bg-primary' : 'bg-emerald-aurora'
              }`}
            />
            {metrics.unresolvedCount > 0 ? `${metrics.unresolvedCount} 处冲突` : '无冲突'}
          </span>
        </div>
      </div>

      <svg className="h-10 w-24 shrink-0" viewBox="0 0 96 40" aria-hidden="true">
        {isActive && (
          <defs>
            <linearGradient id="auraSparkFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
            </linearGradient>
          </defs>
        )}
        <path
          d={metrics.sparkline.areaPath}
          fill={isActive ? 'url(#auraSparkFill)' : 'rgba(16, 185, 129, 0.16)'}
        />
        <path
          d={metrics.sparkline.linePath}
          fill="none"
          stroke="#10B981"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle
          cx={metrics.sparkline.peakPoint.x}
          cy={metrics.sparkline.peakPoint.y}
          r="3"
          fill={metrics.unresolvedCount > 0 ? '#FF5E3A' : '#06B6D4'}
        />
      </svg>
    </>
  );

  const teleportOverlay =
    teleportBeam && typeof document !== 'undefined'
      ? createPortal(
          <div
            data-testid="conflict-teleport-comet"
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
          >
            {/* Primary luminous energy comet flying along curved arc */}
            <motion.span
              key={`comet-${teleportBeam.id}`}
              initial={{
                x: teleportBeam.fromX - 9,
                y: teleportBeam.fromY - 9,
                scale: 1.3,
                opacity: 1,
              }}
              animate={{
                x: [teleportBeam.fromX - 9, teleportBeam.midX - 9, teleportBeam.toX - 9],
                y: [teleportBeam.fromY - 9, teleportBeam.midY - 9, teleportBeam.toY - 9],
                scale: [1.3, 1.55, 0.7],
                opacity: [1, 1, 0],
              }}
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className="absolute top-0 left-0 h-[18px] w-[18px] rounded-full bg-gradient-to-tr from-emerald-aurora via-cyan-aurora to-amber-gold shadow-[0_0_22px_rgba(16,185,129,0.95)]"
            />
            {/* Secondary trailing echo orb */}
            <motion.span
              key={`trail-${teleportBeam.id}`}
              initial={{
                x: teleportBeam.fromX - 6,
                y: teleportBeam.fromY - 6,
                scale: 0.9,
                opacity: 0.85,
              }}
              animate={{
                x: [teleportBeam.fromX - 6, teleportBeam.midX - 6, teleportBeam.toX - 6],
                y: [teleportBeam.fromY - 6, teleportBeam.midY - 6, teleportBeam.toY - 6],
                scale: [0.9, 1.05, 0.3],
                opacity: [0.85, 0.7, 0],
              }}
              transition={{ duration: 0.44, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
              className="absolute top-0 left-0 h-3 w-3 rounded-full bg-amber-gold shadow-[0_0_16px_rgba(245,166,35,0.85)]"
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <motion.section
      initial={false}
      style={{
        transformOrigin: navDir > 0 ? '92% 36%' : navDir < 0 ? '8% 36%' : '50% 36%',
      }}
      className={`flex flex-1 flex-col justify-between px-4 pt-1 pb-dock-safe ${className}`}
    >
      <div>
        <MeridianOrbitalWheel
          days={days}
          activeDayId={activeDay.id}
          weekOffset={weekOffset}
          dateLabel={activeDay.dateLabel}
          syncRate={activeDay.syncRate}
          liveAlertCount={liveAlertCount}
          notificationOn={notificationOn}
          teleportedDayId={teleportedDayId}
          hideDayCards={viewMode === 'grid'}
          beforeDayCards={
            /* Prism Draggable Liquid-Glass Timetable Format Switcher anchored at a fixed Y position */
            <div className="pt-0.5">
              <PrismSegmentedControl<TimetableViewMode>
                testId="timetable-view-switcher"
                ariaLabel="课表显示格式切换"
                value={viewMode}
                onChange={handleChangeViewMode}
                options={[
                  {
                    value: 'timeline',
                    label: '时间轨视图',
                    testId: 'view-mode-timeline-btn',
                    icon: <GitCommitVertical className="h-3.5 w-3.5 text-emerald-aurora" />,
                  },
                  {
                    value: 'grid',
                    label: '周网格课表',
                    testId: 'view-mode-grid-btn',
                    icon: <LayoutGrid className="h-3.5 w-3.5 text-cyan-aurora" />,
                  },
                ]}
              />
            </div>
          }
          onSelectDay={actions.selectDay}
          onChangeWeek={actions.setWeekOffset}
          onOpenAddCourse={() => setAddCourseOpen(true)}
          onOpenImport={() => setImportOpen(true)}
          onOpenSemester={() => setSemesterOpen(true)}
          onOpenNotifications={() => setNotificationsOpen(true)}
        />

        <div ref={weekStageRef} className="relative overflow-x-clip pt-2">
          {weekOffset > 0 && (
            <motion.span
              aria-hidden="true"
              style={{ opacity: prevHintOpacity }}
              className="pointer-events-none absolute top-16 left-2 z-20 rounded-full border border-white/15 bg-surface-elevated/90 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-cyan-aurora shadow-sm"
            >
              ← 第 {weekOffset} 周
            </motion.span>
          )}
          {weekOffset < 19 && (
            <motion.span
              aria-hidden="true"
              style={{ opacity: nextHintOpacity }}
              className="pointer-events-none absolute top-16 right-2 z-20 rounded-full border border-white/15 bg-surface-elevated/90 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-cyan-aurora shadow-sm"
            >
              第 {weekOffset + 2} 周 →
            </motion.span>
          )}
        <motion.div
          data-testid="timetable-week-swipe-stage"
          style={{
            x: weekSwipeX,
            willChange: previewDir !== 0 ? 'transform' : 'auto',
          }}
          onPointerDown={handleWeekPointerDown}
          onPointerMove={handleWeekPointerMove}
          onPointerUp={handleWeekPointerEnd}
          onPointerCancel={handleWeekPointerEnd}
          onClickCapture={(e) => {
            if (suppressWeekSwipeClickRef.current) {
              suppressWeekSwipeClickRef.current = false;
              e.stopPropagation();
              e.preventDefault();
            }
          }}
          className="relative touch-pan-y"
        >
        {viewMode === 'timeline' ? (
          <>
            <div
              data-testid="course-load-ribbon"
              className="prism-surface-card mt-0 flex items-center justify-between gap-3 rounded-[22px] px-4 py-3"
            >
              {renderLoadRibbonContent(activeDayMetrics, true)}
            </div>

            <MeridianSpine
              dayId={activeDay.id}
              nodes={activeDay.nodes}
              onHealConflict={handleHealConflict}
              onSelectNode={(node) => handleSelectNode(node, activeDay)}
              onOpenAddCourse={() => setAddCourseOpen(true)}
              onOpenImport={() => setImportOpen(true)}
            />
          </>
        ) : (
          <TimetableWeekGrid
            days={days}
            allCourses={courses}
            activeDayId={activeDay.id}
            showWeekend={gridShowWeekend}
            onToggleWeekend={handleToggleGridWeekend}
            showAllWeeks={gridShowAllWeeks}
            onToggleAllWeeks={handleToggleGridAllWeeks}
            bellPresetId={gridBellPresetId}
            onCycleBellPreset={handleCycleGridBellPreset}
            paletteMap={semesterPaletteMap}
            onSelectDay={actions.selectDay}
            onSelectNode={(node, day) => handleSelectNode(node, day)}
            onSelectCourse={(course) => setSelectedCourse(course)}
            onSwitchToTimeline={() => handleChangeViewMode('timeline')}
          />
        )}

        {/* Zero-gap side-by-side adjacent week pane (12px gutter) mounted strictly during swipe/settle */}
        {previewDir !== 0 && adjacentDays && adjacentActiveDay && (
          <div
            data-testid="timetable-adjacent-pane"
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              width: '100%',
              left: previewDir > 0 ? `calc(100% + ${PAGER_GUTTER_PX}px)` : undefined,
              right: previewDir < 0 ? `calc(100% + ${PAGER_GUTTER_PX}px)` : undefined,
              pointerEvents: 'none',
            }}
          >
            {viewMode === 'timeline' ? (
              <>
                {adjacentDayMetrics && (
                  <div className="prism-surface-card mt-0 flex items-center justify-between gap-3 rounded-[22px] px-4 py-3">
                    {renderLoadRibbonContent(adjacentDayMetrics, false)}
                  </div>
                )}
                <MeridianSpine
                  dayId={adjacentActiveDay.id}
                  nodes={adjacentActiveDay.nodes}
                  onHealConflict={() => {}}
                  onSelectNode={() => {}}
                  onOpenAddCourse={() => {}}
                  onOpenImport={() => {}}
                />
              </>
            ) : (
              <TimetableWeekGrid
                disableEntrance
                days={adjacentDays}
                allCourses={courses}
                activeDayId={adjacentActiveDay.id}
                showWeekend={gridShowWeekend}
                onToggleWeekend={handleToggleGridWeekend}
                showAllWeeks={gridShowAllWeeks}
                onToggleAllWeeks={handleToggleGridAllWeeks}
                bellPresetId={gridBellPresetId}
                onCycleBellPreset={handleCycleGridBellPreset}
                paletteMap={semesterPaletteMap}
                onSelectDay={() => {}}
                onSelectNode={() => {}}
                onSwitchToTimeline={() => {}}
              />
            )}
          </div>
        )}
        </motion.div>
        </div>
      </div>

      {teleportOverlay}

      {/* Schedule Modals */}
      <AddCourseModal
        open={addCourseOpen}
        defaultWeekday={activeDay.weekdayIndex}
        currentWeek={weekOffset + 1}
        onClose={() => setAddCourseOpen(false)}
        onAddCourse={(course) => actions.addCourse(course)}
      />

      <CourseDetailModal
        course={selectedCourse}
        linkedFolioId={linkedFolioForSelected}
        onClose={() => setSelectedCourse(null)}
        onDelete={(courseId) => actions.deleteCourse(courseId)}
      />

      <SemesterSettingsModal
        open={semesterOpen}
        semesterStart={semesterStart}
        onClose={() => setSemesterOpen(false)}
        onSave={(nextDate) => actions.updateSemesterStart(nextDate)}
      />

      <ImportScheduleModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onBuctImport={(courses, start, replace) => {
          actions.applyBuctSchedule(courses, start, replace);
          actions.triggerToast('北化课表已更新，共 ' + courses.length + ' 条排课', 'emerald');
        }}
        onImportCourses={(imported, mode) => actions.importCourses(imported, mode)}
      />

      <NotificationFeedModal
        open={notificationsOpen}
        courses={courses}
        tasks={tasks}
        semesterStart={semesterStart}
        notificationOn={notificationOn}
        onClose={() => setNotificationsOpen(false)}
        onToggleNotifications={actions.toggleNotifications}
        onSyncNotifications={actions.syncNotifications}
        onSelectCourse={(course) => setSelectedCourse(course)}
      />
    </motion.section>
  );
}
