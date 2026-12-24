import {
  Bell,
  CalendarCog,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { memo, type ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TimelineDay } from '../types/aura';
import { triggerSensory } from '../utils/sensory';

export interface MeridianOrbitalWheelProps {
  readonly days: TimelineDay[];
  readonly activeDayId: string;
  readonly weekOffset: number;
  readonly dateLabel: string;
  readonly syncRate: string;
  readonly liveAlertCount: number;
  readonly notificationOn: boolean;
  readonly teleportedDayId?: string | null;
  readonly hideDayCards?: boolean;
  readonly beforeDayCards?: ReactNode;
  readonly onSelectDay: (dayId: string) => void;
  readonly onChangeWeek: (nextOffset: number) => void;
  readonly onOpenAddCourse: () => void;
  readonly onOpenImport: () => void;
  readonly onOpenSemester: () => void;
  readonly onOpenNotifications: () => void;
}

export const MeridianOrbitalWheel = memo(function MeridianOrbitalWheel({
  days,
  activeDayId,
  weekOffset,
  dateLabel,
  syncRate,
  liveAlertCount,
  notificationOn,
  teleportedDayId,
  hideDayCards = false,
  beforeDayCards,
  onSelectDay,
  onChangeWeek,
  onOpenAddCourse,
  onOpenImport,
  onOpenSemester,
  onOpenNotifications,
}: Readonly<MeridianOrbitalWheelProps>) {
  const fullActiveIdx = Math.max(
    0,
    days.findIndex((d) => d.id === activeDayId),
  );

  // Maintain a 5-day curved orbital window over the 7-day week so Mon-Fri
  // renders with classic 5-orb symmetry while Sat/Sun remain reachable.
  const [windowStart, setWindowStart] = useState<number>(() =>
    fullActiveIdx >= 5 ? Math.max(0, days.length - 5) : 0,
  );

  useEffect(() => {
    if (fullActiveIdx < windowStart) {
      setWindowStart(fullActiveIdx);
    } else if (fullActiveIdx >= windowStart + 5) {
      setWindowStart(Math.max(0, Math.min(days.length - 5, fullActiveIdx - 4)));
    }
  }, [days.length, fullActiveIdx, windowStart]);

  const visibleDays = days.slice(windowStart, windowStart + 5);
  const activeIdxInWindow = Math.max(
    0,
    visibleDays.findIndex((d) => d.id === activeDayId),
  );
  const hasWeekendWindow = windowStart > 0;

  return (
    <div className="space-y-2.5">
      {/* Slim Status & Sync Pill (avoid nested <header> landmark inside <main>) */}
      <div className="prism-surface-card flex min-h-[42px] items-center justify-between gap-2 rounded-full px-3.5 py-1.5">
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2 text-xs font-semibold text-on-surface"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-aurora" />
          <span className="truncate">{dateLabel}</span>
        </Link>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums ${
            syncRate === '100%'
              ? 'border-cyan-aurora/35 bg-cyan-aurora/12 text-cyan-aurora'
              : 'border-primary/45 bg-primary/15 text-primary'
          }`}
        >
          <RefreshCw className="h-3 w-3" />
          {syncRate === '100%' ? '已同步' : syncRate}
        </span>
      </div>

      {/* 20-Week Switcher & HIG Schedule Actions */}
      <div className="flex items-center justify-between gap-1">
        <div className="prism-surface-card flex h-9 shrink-0 items-center gap-0 rounded-full px-1">
          <button
            type="button"
            aria-label="上一周"
            disabled={weekOffset <= 0}
            onClick={() => {
              triggerSensory('tick');
              onChangeWeek(Math.max(0, weekOffset - 1));
            }}
            className="flex h-7 w-6 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:text-on-surface disabled:opacity-35"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <select
            aria-label="选择周次"
            value={weekOffset}
            onChange={(e) => {
              triggerSensory('tick');
              onChangeWeek(Number(e.target.value));
            }}
            className="cursor-pointer appearance-none bg-transparent px-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-on-surface tabular-nums outline-none"
          >
            {Array.from({ length: 20 }, (_, i) => (
              <option key={i} value={i} className="bg-surface-elevated text-on-surface">
                第 {i + 1} 周
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-label="下一周"
            disabled={weekOffset >= 19}
            onClick={() => {
              triggerSensory('tick');
              onChangeWeek(Math.min(19, weekOffset + 1));
            }}
            className="flex h-7 w-6 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:text-on-surface disabled:opacity-35"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="add-course-btn"
            onClick={() => {
              triggerSensory('tick');
              onOpenAddCourse();
            }}
            className="prism-surface-card inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-emerald-aurora/35 px-2.5 text-[11px] font-medium whitespace-nowrap text-emerald-aurora transition-transform active:scale-95"
          >
            <Plus className="h-3 w-3 shrink-0" />
            <span>添课</span>
          </button>

          <button
            type="button"
            data-testid="import-schedule-btn"
            onClick={() => {
              triggerSensory('tick');
              onOpenImport();
            }}
            className="prism-surface-card inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-cyan-aurora/35 px-2.5 text-[11px] font-medium whitespace-nowrap text-cyan-aurora transition-transform active:scale-95"
          >
            <Upload className="h-3 w-3 shrink-0" />
            <span>导入</span>
          </button>

          <button
            type="button"
            data-testid="semester-settings-btn"
            onClick={() => {
              triggerSensory('tick');
              onOpenSemester();
            }}
            aria-label="学期设置"
            className="prism-surface-card inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] whitespace-nowrap text-on-surface-variant transition-colors hover:text-on-surface active:scale-95"
          >
            <CalendarCog className="h-3 w-3 shrink-0" />
            <span>学期</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerSensory('tick');
              onOpenNotifications();
            }}
            aria-label="打开课程与待办提醒动态"
            className="prism-surface-card relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:text-amber-gold active:scale-95"
          >
            <Bell className="h-3.5 w-3.5" />
            {notificationOn && liveAlertCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-primary px-1 font-mono text-[9px] font-bold text-on-primary tabular-nums">
                {liveAlertCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Fixed-Y slot above collapsible day cards (e.g., Timetable view switcher stays rock-solid under thumb!) */}
      {beforeDayCards}

      {/* Curved 5-Day Orbital Wheel (shown in Meridian Timeline view) */}
      {!hideDayCards && (
        <div className="prism-topbar-title-enter relative overflow-x-clip">
        <div
          data-testid="orbital-date-wheel"
          className="relative flex items-center justify-between gap-1.5 px-1 pt-2 pb-1"
        >
          {visibleDays.map((day, idx) => {
            const offset = idx - activeIdxInWindow;
            const active = day.id === activeDayId;
            const isTeleportTarget = teleportedDayId === day.id;
            const tilt = offset * 6;
            const arcDrop = Math.abs(offset) * 5;
            const hasConflict = day.nodes.some(
              (n) => n.conflictBranch && !n.conflictBranch.resolved,
            );
            const hasClasses = day.nodes.length > 0;

            return (
              <button
                key={day.id}
                type="button"
                data-day-orb={day.id}
                aria-pressed={active}
                onClick={() => {
                  triggerSensory('tick');
                  onSelectDay(day.id);
                }}
                style={{
                  transform: `translateY(${arcDrop}px) rotate(${tilt}deg) scale(${
                    isTeleportTarget || active ? 1.05 : 0.92
                  })`,
                }}
                className={`relative flex flex-1 flex-col items-center overflow-hidden rounded-2xl py-2.5 transition-transform duration-300 will-change-transform ${
                  isTeleportTarget
                    ? 'border border-emerald-aurora bg-emerald-aurora/25 text-emerald-aurora shadow-glow-emerald'
                    : active
                      ? 'border border-emerald-aurora/45 bg-emerald-aurora/15 text-emerald-aurora shadow-glow-emerald'
                      : 'prism-surface-card text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {isTeleportTarget && (
                  <span
                    aria-hidden="true"
                    data-testid="teleport-pulse-ring"
                    className="teleport-pulse-ring pointer-events-none absolute inset-0 rounded-2xl border-2 border-emerald-aurora"
                  />
                )}
                <span className="text-[10px] font-medium">{day.weekday}</span>
                <span className="font-display text-lg font-bold tabular-nums">{day.dayNum}</span>
                <span
                  className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                    hasConflict
                      ? 'bg-primary'
                      : active || isTeleportTarget
                        ? 'bg-emerald-aurora'
                        : hasClasses
                          ? 'bg-cyan-aurora/55'
                          : 'bg-transparent'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {days.length > 5 && (
          <div className="mt-1 flex items-center justify-end gap-1.5 px-1">
            <button
              type="button"
              onClick={() => {
                triggerSensory('tick');
                setWindowStart(0);
                if (fullActiveIdx >= 5 && days[0]) onSelectDay(days[0].id);
              }}
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] transition-colors ${
                !hasWeekendWindow
                  ? 'bg-on-surface/12 font-medium text-on-surface'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              周一–周五
            </button>
            <button
              type="button"
              onClick={() => {
                triggerSensory('tick');
                const nextStart = Math.max(0, days.length - 5);
                setWindowStart(nextStart);
                if (fullActiveIdx < nextStart && days[5]) onSelectDay(days[5].id);
              }}
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] transition-colors ${
                hasWeekendWindow
                  ? 'bg-on-surface/12 font-medium text-on-surface'
                  : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              含周六日
            </button>
          </div>
        )}
        </div>
      )}
    </div>
  );
});
