import { AlertTriangle, CalendarDays, Clock, Layers, Sparkles } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import { resolveSeasonalBellPreset } from '../config/schoolRegistry';
import { useActiveSchool } from '../hooks/useActiveSchool';
import { isYouyiCampus } from '../services/nwpuParsers';
import type { Course, TimelineDay, TimelineNode } from '../types/aura';
import { triggerSensory } from '../utils/sensory';
import {
  compactRoomLabel,
  computeCurrentTimeAxisPercent,
  GRID_COURSE_PALETTES,
  layoutDayGridBlocks,
  type GridCoursePlacement,
} from '../utils/timetableGrid';

export interface TimetableWeekGridProps {
  readonly days: TimelineDay[];
  readonly allCourses?: Course[];
  readonly activeDayId: string;
  readonly onSelectDay: (dayId: string) => void;
  readonly onSelectNode: (node: TimelineNode, day: TimelineDay) => void;
  readonly onSelectCourse?: (course: Course) => void;
  readonly onSwitchToTimeline: () => void;
  readonly disableEntrance?: boolean;
  readonly showWeekend?: boolean;
  readonly onToggleWeekend?: () => void;
  readonly showAllWeeks?: boolean;
  readonly onToggleAllWeeks?: () => void;
  readonly bellPresetId?: string;
  readonly onCycleBellPreset?: () => void;
  readonly paletteMap?: ReadonlyMap<string, number>;
}

const SECTION_ROW_HEIGHT = 36;
const SHORT_WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

export const TimetableWeekGrid = memo(function TimetableWeekGrid({
  days,
  allCourses = [],
  activeDayId,
  onSelectDay,
  onSelectNode,
  onSelectCourse,
  onSwitchToTimeline,
  disableEntrance = false,
  showWeekend: controlledShowWeekend,
  onToggleWeekend,
  showAllWeeks: controlledShowAllWeeks,
  onToggleAllWeeks,
  bellPresetId: controlledBellPresetId,
  onCycleBellPreset,
  paletteMap: controlledPaletteMap,
}: Readonly<TimetableWeekGridProps>) {
  const { school } = useActiveSchool();

  const [internalShowAllWeeks, setInternalShowAllWeeks] = useState(false);
  const showAllWeeks = controlledShowAllWeeks ?? internalShowAllWeeks;

  // Auto-detect whether this week (or full semester when viewing all weeks) has Sat/Sun courses
  const hasWeekendCourses = useMemo(
    () =>
      days.slice(5).some((d) => d.nodes.length > 0) ||
      (showAllWeeks && allCourses.some((c) => c.weekday >= 6)),
    [allCourses, days, showAllWeeks],
  );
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

  const [internalShowWeekend, setInternalShowWeekend] = useState<boolean>(hasWeekendCourses);
  useEffect(() => {
    if (controlledShowWeekend === undefined && hasWeekendCourses) {
      setInternalShowWeekend(true);
    }
  }, [controlledShowWeekend, hasWeekendCourses]);
  const showWeekend = controlledShowWeekend ?? internalShowWeekend;

  const [internalBellPresetId, setInternalBellPresetId] = useState<string>(() => {
    if (school.id === 'nwpu' && autoYouyi) {
      const month = new Date().getMonth() + 1;
      return month >= 5 && month <= 9 ? 'nwpu-youyi-summer' : 'nwpu-youyi-winter';
    }
    return resolveSeasonalBellPreset(school).id;
  });

  useEffect(() => {
    if (controlledBellPresetId !== undefined) return;
    setInternalBellPresetId((prev) => {
      if (school.bellPresets.some((p) => p.id === prev)) return prev;
      if (school.id === 'nwpu' && autoYouyi) {
        const month = new Date().getMonth() + 1;
        return month >= 5 && month <= 9 ? 'nwpu-youyi-summer' : 'nwpu-youyi-winter';
      }
      return resolveSeasonalBellPreset(school).id;
    });
  }, [autoYouyi, controlledBellPresetId, school]);

  const bellPresetId = controlledBellPresetId ?? internalBellPresetId;

  const activeBellPreset = useMemo(
    () => school.bellPresets.find((p) => p.id === bellPresetId) ?? resolveSeasonalBellPreset(school),
    [bellPresetId, school],
  );
  const bellTable = activeBellPreset.slots;
  const bellLabel = activeBellPreset.shortLabel;
  const periodBreakSections = useMemo(
    () => new Set(activeBellPreset.periodBreaks),
    [activeBellPreset.periodBreaks],
  );

  const cycleBellPreset = () => {
    if (onCycleBellPreset) {
      onCycleBellPreset();
      return;
    }
    triggerSensory('tick');
    if (school.bellPresets.length <= 1) return;
    const idx = school.bellPresets.findIndex((p) => p.id === activeBellPreset.id);
    const next = school.bellPresets[(idx + 1) % school.bellPresets.length];
    setInternalBellPresetId(next.id);
  };

  const handleToggleAllWeeks = () => {
    if (onToggleAllWeeks) {
      onToggleAllWeeks();
      return;
    }
    triggerSensory('tick');
    setInternalShowAllWeeks((v) => !v);
  };

  const handleToggleWeekend = () => {
    if (onToggleWeekend) {
      onToggleWeekend();
      return;
    }
    triggerSensory('tick');
    setInternalShowWeekend((v) => !v);
  };

  const visibleDays = useMemo(
    () => (showWeekend ? days.slice(0, 7) : days.slice(0, 5)),
    [days, showWeekend],
  );

  // Assign maximally distinct jewel-tone palettes across unique course titles in the semester
  const internalWeekPaletteMap = useMemo(() => {
    if (controlledPaletteMap) return controlledPaletteMap;
    const normalizeTitle = (raw: string) =>
      String(raw || '')
        .replace(/^【[^】]+】/, '')
        .replace(/[（(][^）)]*[）)]/g, '')
        .trim();
    const uniqueNames = Array.from(
      new Set([
        ...days.flatMap((d) => d.nodes.map((n) => normalizeTitle(n.title))),
        ...allCourses.map((c) => normalizeTitle(c.title)),
      ]),
    )
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const map = new Map<string, number>();
    uniqueNames.forEach((name, idx) => {
      map.set(name, idx % GRID_COURSE_PALETTES.length);
    });
    return map;
  }, [allCourses, controlledPaletteMap, days]);
  const weekPaletteMap = controlledPaletteMap ?? internalWeekPaletteMap;

  // Build placed grid blocks per visible day and keep node/course lookup maps
  const dayColumns = useMemo(() => {
    return visibleDays.map((day) => {
      const nodeById = new Map<string, TimelineNode>();
      const courseById = new Map<string, Course>();
      const activeCourseIds = new Set<string>();
      const inputs = day.nodes.map((node) => {
        nodeById.set(node.id, node);
        if (node.courseId) activeCourseIds.add(node.courseId);
        return {
          id: node.id,
          courseId: node.courseId,
          title: node.title,
          room: node.location,
          teacher: node.subtitle.split(' · ')[0] || '',
          start: node.start,
          end: node.end,
          weekday: day.weekdayIndex,
          courseCode: node.courseCode,
          hasExplicitConflict: Boolean(node.conflictBranch && !node.conflictBranch.resolved),
        };
      });

      const inactiveBlockIds = new Set<string>();
      if (showAllWeeks && allCourses.length > 0) {
        for (const c of allCourses) {
          if (c.weekday !== day.weekdayIndex) continue;
          if (activeCourseIds.has(c.id)) continue;
          const dupInDay = inputs.some(
            (x) => x.title === c.title && x.start === c.start && x.end === c.end,
          );
          if (dupInDay) continue;
          const blockId = `allweek-${c.id}`;
          courseById.set(blockId, c);
          inactiveBlockIds.add(blockId);
          inputs.push({
            id: blockId,
            courseId: c.id,
            title: c.title,
            room: c.room,
            teacher: c.teacher,
            start: c.start,
            end: c.end,
            weekday: c.weekday,
            courseCode: c.courseCode ?? '',
            hasExplicitConflict: false,
          });
        }
      }

      const blocks = layoutDayGridBlocks(inputs, bellTable, weekPaletteMap);
      return { day, blocks, nodeById, courseById, inactiveBlockIds };
    });
  }, [allCourses, bellTable, showAllWeeks, visibleDays, weekPaletteMap]);

  const weekStats = useMemo(() => {
    let totalBlocks = 0;
    let totalSections = 0;
    let conflictDayId: string | null = null;
    let conflictCount = 0;
    for (const col of dayColumns) {
      totalBlocks += col.blocks.length;
      for (const b of col.blocks) {
        totalSections += b.span;
        if (b.hasConflict) {
          conflictCount += 1;
          if (!conflictDayId) conflictDayId = col.day.id;
        }
      }
    }
    return { totalBlocks, totalSections, conflictCount, conflictDayId };
  }, [dayColumns]);

  const activeDay = visibleDays.find((d) => d.id === activeDayId) ?? visibleDays[0];
  const monthLabel = useMemo(() => {
    const m = activeDay?.dateLabel.match(/(\d+)月/);
    return m ? `${m[1]}月` : `${new Date().getMonth() + 1}月`;
  }, [activeDay]);

  const todayInfo = useMemo(() => {
    const now = new Date();
    const todayWeekday = now.getDay() === 0 ? 7 : now.getDay();
    const todayNum = String(now.getDate()).padStart(2, '0');
    const axisPercent = computeCurrentTimeAxisPercent(now, bellTable);
    return { todayWeekday, todayNum, axisPercent };
  }, [bellTable]);

  const gridTotalHeight = bellTable.length * SECTION_ROW_HEIGHT;
  const isCompact7Day = visibleDays.length > 5;

  const handleTileClick = (
    block: GridCoursePlacement,
    day: TimelineDay,
    nodeById: Map<string, TimelineNode>,
    courseById: Map<string, Course>,
  ) => {
    triggerSensory('tick');
    onSelectDay(day.id);
    const matchedNode = nodeById.get(block.id);
    if (matchedNode) {
      onSelectNode(matchedNode, day);
      return;
    }
    const matchedCourse = courseById.get(block.id);
    if (matchedCourse && onSelectCourse) {
      onSelectCourse(matchedCourse);
    }
  };

  return (
    <div
      data-testid={disableEntrance ? undefined : 'timetable-week-grid'}
      className="space-y-2"
    >
      {/* Compact Grid Control Bar */}
      <div className="timetable-grid-bar flex items-center justify-between gap-1 rounded-2xl px-2.5 py-2">
        <div className="flex min-w-0 items-center gap-1 font-mono text-[10px] tabular-nums">
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-cyan-aurora" />
          <span className="truncate text-on-surface">
            <strong className="text-cyan-aurora">{weekStats.totalBlocks}</strong>课
            <span className="text-on-surface-muted">·{weekStats.totalSections}节</span>
          </span>
          {weekStats.conflictCount > 0 && !showAllWeeks && (
            <button
              type="button"
              onClick={() => {
                if (weekStats.conflictDayId) onSelectDay(weekStats.conflictDayId);
                onSwitchToTimeline();
              }}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-primary/45 bg-primary/15 px-1.5 py-0.5 text-[9px] font-semibold text-primary"
            >
              <AlertTriangle className="h-2.5 w-2.5" />
              冲突
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {allCourses.length > 0 && (
            <button
              type="button"
              data-testid="grid-all-weeks-toggle"
              aria-pressed={showAllWeeks}
              onClick={handleToggleAllWeeks}
              className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-medium transition-colors ${
                showAllWeeks
                  ? 'border-emerald-aurora/45 bg-emerald-aurora/15 text-emerald-aurora'
                  : 'border-white/15 bg-white/5 text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Layers className="h-2.5 w-2.5" />
              <span>{showAllWeeks ? '全学期' : `全学期(${allCourses.length})`}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="grid-bell-toggle"
            onClick={cycleBellPreset}
            aria-label="切换作息时间表"
            className="inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-on-surface-variant transition-colors hover:border-cyan-aurora/45 hover:text-cyan-aurora"
          >
            <Clock className="h-2.5 w-2.5 text-amber-gold" />
            <span>{bellLabel}</span>
          </button>

          <button
            type="button"
            data-testid="grid-weekend-toggle"
            aria-pressed={showWeekend}
            onClick={handleToggleWeekend}
            className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-medium transition-colors ${
              showWeekend
                ? 'border-cyan-aurora/45 bg-cyan-aurora/15 text-cyan-aurora'
                : 'border-white/15 bg-white/5 text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {showWeekend ? '7天' : '5天'}
          </button>
        </div>
      </div>

      {/* Obsidian 13-Section Weekly Matrix (zero backdrop-filter / zero nested GPU layer) */}
      <div className="timetable-grid-surface relative overflow-hidden rounded-[22px]">
        {/* Sticky Weekday Header Strip */}
        <div className="flex border-b border-white/10 bg-surface-elevated/90">
          <div className="flex w-[34px] shrink-0 flex-col items-center justify-center border-r border-white/10 py-2 font-mono text-[9px] font-semibold text-cyan-aurora">
            <span>{monthLabel}</span>
          </div>

          <div
            className={`grid min-w-0 flex-1 ${
              isCompact7Day ? 'grid-cols-7' : 'grid-cols-5'
            }`}
          >
            {dayColumns.map(({ day, blocks }) => {
              const isSelected = day.id === activeDayId;
              const isToday =
                day.weekdayIndex === todayInfo.todayWeekday && day.dayNum === todayInfo.todayNum;
              const shortLabel = SHORT_WEEKDAYS[day.weekdayIndex - 1] ?? day.weekday;
              const hasConflict = blocks.some((b) => b.hasConflict);

              return (
                <button
                  key={day.id}
                  type="button"
                  data-grid-day-header={day.id}
                  aria-pressed={isSelected}
                  onClick={() => {
                    triggerSensory('tick');
                    onSelectDay(day.id);
                  }}
                  className={`relative flex min-w-0 flex-col items-center justify-center border-r border-white/5 py-1.5 transition-colors last:border-r-0 ${
                    isSelected
                      ? 'bg-emerald-aurora/15 text-emerald-aurora'
                      : 'text-on-surface-variant hover:bg-white/5 hover:text-on-surface'
                  }`}
                >
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-1 top-0 h-[2px] rounded-full bg-emerald-aurora shadow-glow-emerald"
                    />
                  )}
                  <span className="text-[10px] font-semibold leading-tight">
                    {isCompact7Day ? shortLabel : `周${shortLabel}`}
                  </span>
                  <span
                    className={`mt-0.5 font-mono text-[10px] tabular-nums leading-none ${
                      isToday
                        ? 'rounded-full bg-cyan-aurora/25 px-1 py-0.5 font-bold text-cyan-aurora'
                        : isSelected
                          ? 'font-bold text-on-surface'
                          : 'text-on-surface-muted'
                    }`}
                  >
                    {day.dayNum}
                  </span>
                  {hasConflict && (
                    <span
                      aria-label="当日存在课程冲突"
                      className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-primary"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main 13-Section Grid Canvas */}
        <div className="flex" style={{ height: `${gridTotalHeight}px` }}>
          {/* Left 13-Section Time Axis */}
          <div
            data-testid="grid-time-axis"
            className="flex w-[34px] shrink-0 flex-col border-r border-white/10 bg-surface/65"
          >
            {bellTable.map((slot) => {
              const isBreak = periodBreakSections.has(slot.section);
              return (
                <div
                  key={slot.section}
                  style={{ height: `${SECTION_ROW_HEIGHT}px` }}
                  className={`flex flex-col items-center justify-center border-b border-white/5 px-0.5 font-mono tabular-nums ${
                    isBreak ? 'border-t border-t-white/15' : ''
                  }`}
                >
                  <span className="text-[10px] font-bold leading-none text-on-surface">
                    {slot.section}
                  </span>
                  <span className="mt-0.5 text-[7.5px] leading-none text-on-surface-muted">
                    {slot.start}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Right Day Columns */}
          <div
            className={`relative grid min-w-0 flex-1 ${
              isCompact7Day ? 'grid-cols-7' : 'grid-cols-5'
            }`}
          >
            {/* Background Horizontal Section Guide Lines */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              {bellTable.map((slot) => {
                const isBreak = periodBreakSections.has(slot.section);
                return (
                  <div
                    key={slot.section}
                    style={{ height: `${SECTION_ROW_HEIGHT}px` }}
                    className={`border-b border-white/5 ${
                      isBreak ? 'border-t border-t-white/15 bg-white/[0.015]' : ''
                    }`}
                  />
                );
              })}
            </div>

            {dayColumns.map(({ day, blocks, nodeById, courseById, inactiveBlockIds }) => {
              const isSelected = day.id === activeDayId;
              const isToday =
                day.weekdayIndex === todayInfo.todayWeekday && day.dayNum === todayInfo.todayNum;

              return (
                <div
                  key={day.id}
                  data-grid-day-col={day.id}
                  onClick={() => onSelectDay(day.id)}
                  className={`relative min-w-0 border-r border-white/5 last:border-r-0 ${
                    isSelected ? 'bg-cyan-aurora/[0.04]' : ''
                  }`}
                >
                  {/* Live current-time laser line on today's column */}
                  {isToday && todayInfo.axisPercent !== null && (
                    <div
                      aria-hidden="true"
                      style={{ top: `${todayInfo.axisPercent}%` }}
                      className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                    >
                      <span className="-ml-0.5 h-1.5 w-1.5 rounded-full bg-cyan-aurora shadow-glow-cyan" />
                      <span className="h-[1.5px] flex-1 bg-gradient-to-r from-cyan-aurora to-cyan-aurora/20" />
                    </div>
                  )}

                  {/* Positioned Course Tiles */}
                  {blocks.map((block) => {
                    // In ultra-narrow 7-day mode, stack conflicting secondary lanes cleanly behind a full-width card with a "+N" badge
                    if (isCompact7Day && block.laneCount > 1 && block.laneIndex > 0) {
                      return null;
                    }
                    const isInactiveWeek = inactiveBlockIds.has(block.id);
                    const palette =
                      GRID_COURSE_PALETTES[block.paletteIndex] ?? GRID_COURSE_PALETTES[0];
                    const topPx = (block.startSection - 1) * SECTION_ROW_HEIGHT + 2;
                    const heightPx = block.span * SECTION_ROW_HEIGHT - 4;
                    const collapseToStack = isCompact7Day && block.laneCount > 1;
                    const widthPct = collapseToStack ? 100 : 100 / block.laneCount;
                    const leftPct = collapseToStack ? 0 : block.laneIndex * widthPct;
                    const shortRoom = compactRoomLabel(block.room);
                    const split5Day = !isCompact7Day && block.laneCount > 1;
                    const ultraTight = isCompact7Day || split5Day;

                    return (
                      <button
                        key={block.id}
                        type="button"
                        data-testid="grid-course-tile"
                        data-course-title={block.title}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTileClick(block, day, nodeById, courseById);
                        }}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + ${split5Day ? 1 : 2}px)`,
                          width: `calc(${widthPct}% - ${split5Day ? 2 : 4}px)`,
                        }}
                        className={`group absolute z-10 flex flex-col justify-between overflow-hidden rounded-[9px] border text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-transform active:scale-[0.96] ${
                          isInactiveWeek
                            ? 'border-dashed border-white/25 bg-white/5 text-on-surface-variant opacity-75'
                            : block.hasConflict
                              ? 'border-primary/65 bg-primary/20 text-on-surface'
                              : palette.cardClass
                        } ${split5Day ? 'px-0.5 py-1' : ultraTight ? 'px-1 py-1' : 'px-1.5 py-1.5'}`}
                      >
                        {/* Luminous Left Accent Bar */}
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-y-1 left-0 w-[2.5px] rounded-full ${
                            isInactiveWeek
                              ? 'bg-white/30'
                              : block.hasConflict
                                ? 'bg-primary'
                                : palette.barClass
                          }`}
                        />

                        {collapseToStack ? (
                          <span
                            aria-label={`存在 ${block.laneCount} 门重课冲突`}
                            className="absolute top-0.5 right-0.5 rounded-full bg-primary px-1 font-mono text-[7.5px] font-bold leading-tight text-white"
                          >
                            +{block.laneCount - 1}
                          </span>
                        ) : isInactiveWeek ? (
                          <span className="absolute top-0.5 right-0.5 rounded bg-white/10 px-1 font-mono text-[7px] text-on-surface-muted">
                            非本周
                          </span>
                        ) : (
                          block.hasConflict && (
                            <span
                              aria-hidden="true"
                              className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-primary"
                            />
                          )
                        )}

                        <span
                          className={`block pl-1 font-semibold leading-[1.18] break-words ${
                            isInactiveWeek ? 'text-on-surface-variant' : 'text-on-surface'
                          } ${
                            block.span <= 1
                              ? 'line-clamp-1 text-[9px]'
                              : split5Day
                                ? 'line-clamp-4 text-[8.5px]'
                                : ultraTight
                                  ? 'line-clamp-3 text-[9px]'
                                  : 'line-clamp-3 text-[10px]'
                          }`}
                        >
                          {block.title}
                        </span>

                        {block.span >= 2 && !split5Day && (
                          <span
                            className={`mt-auto block truncate pl-1 font-mono leading-tight ${
                              ultraTight ? 'text-[7.5px]' : 'text-[8.5px]'
                            } ${
                              isInactiveWeek
                                ? 'text-on-surface-muted'
                                : block.hasConflict
                                  ? 'text-primary'
                                  : palette.metaClass
                            }`}
                          >
                            @{shortRoom}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Compact Hint Strip (pr-14 reserves safe clearance for floating AI orb) */}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-surface/75 py-1.5 pl-3 pr-14 text-[10px] text-on-surface-muted">
          <span className="flex min-w-0 items-center gap-1 truncate">
            <Sparkles className="h-3 w-3 shrink-0 text-emerald-aurora" />
            <span className="truncate">
              {activeDay
                ? `${activeDay.weekday} ${activeDay.nodes.length} 节课 · 点击任意课块查看详情与关联课件`
                : '点击任意课块查看课程详情'}
            </span>
          </span>
          {weekStats.conflictCount > 0 && (
            <button
              type="button"
              onClick={onSwitchToTimeline}
              className="shrink-0 font-mono text-[10px] font-semibold text-primary hover:underline"
            >
              去时间轨排冲突 ›
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
