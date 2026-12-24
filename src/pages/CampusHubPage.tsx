/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

import {
  Award,
  BookOpen,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronRight,
  Compass,
  Copy,
  Cpu,
  ExternalLink,
  GraduationCap,
  Landmark,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  resolveSeasonalBellPreset,
  type SchoolManifest,
} from '../config/schoolRegistry';
import { useActiveSchool } from '../hooks/useActiveSchool';
import {
  clearWiseduSession,
  loadWiseduSnapshot,
  requestOpenWiseduLogin,
  subscribeWiseduSnapshot,
  type WiseduCampusSnapshot,
} from '../services/wiseduPortal';
import { requestOpenNwpuLogin } from '../services/nwpuPortal';
import { requestOpenBuctLogin } from '../services/buctPortal';
import { useAuraStore } from '../state/useAuraStore';
import type { WiseduExamItem } from '../services/wiseduParsers';
import { triggerSensory } from '../utils/sensory';
import {
  computeDefaultEndTime,
  resolveSingleDateSchedule,
} from '../utils/singleEventSchedule';

const LazyNwpuCampusPage = lazy(() =>
  import('./NwpuCampusPage').then((m) => ({ default: m.NwpuCampusPage })),
);
const LazyBuctCampusPage = lazy(() =>
  import('./BuctCampusPage').then((m) => ({ default: m.BuctCampusPage })),
);

function CampusSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[390px] space-y-3 px-4 pt-2 pb-28" aria-busy="true">
      <div className="h-36 animate-pulse rounded-[24px] bg-white/[0.06]" />
      <div className="grid grid-cols-2 gap-2.5">
        <div className="h-24 animate-pulse rounded-[20px] bg-white/[0.05]" />
        <div className="h-24 animate-pulse rounded-[20px] bg-white/[0.05]" />
      </div>
      <div className="h-44 animate-pulse rounded-[24px] bg-white/[0.04]" />
    </div>
  );
}

function WiseduCampusSection({ school }: Readonly<{ school: SchoolManifest }>) {
  const { workspace, actions } = useAuraStore();
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState<WiseduCampusSnapshot>(() => loadWiseduSnapshot(school.id));
  const [copiedDiag, setCopiedDiag] = useState(false);
  const [activeTab, setActiveTab] = useState<'grades' | 'exams'>('grades');
  const [presetIdx, setPresetIdx] = useState(0);

  useEffect(() => {
    setSnapshot(loadWiseduSnapshot(school.id));
    setPresetIdx(0);
    return subscribeWiseduSnapshot((next) => {
      if (next.schoolId === school.id) setSnapshot(next);
    });
  }, [school.id]);

  const activeBell = useMemo(() => {
    if (school.bellPresets[presetIdx]) return school.bellPresets[presetIdx];
    return resolveSeasonalBellPreset(school);
  }, [presetIdx, school]);

  const handleCopyDiagnostic = async () => {
    if (!snapshot.diagnosticReport) return;
    triggerSensory('tick');
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot.diagnosticReport, null, 2));
      setCopiedDiag(true);
      window.setTimeout(() => setCopiedDiag(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleAddWiseduExamToTimeline = (exam: WiseduExamItem) => {
    if (!exam.date || !exam.startTime) {
      actions.triggerToast('考试日期或时间待定，请先核对教务安排', 'amber');
      return;
    }
    const endTime = exam.endTime || computeDefaultEndTime(exam.startTime, 120);
    const resolved = resolveSingleDateSchedule(exam.date, workspace.semesterStart);
    if (!resolved.ok) {
      actions.triggerToast('考试超出课表的 20 周范围，请核对开学日期', 'amber');
      return;
    }
    const id = ['wisedu-exam', school.id, exam.courseName, exam.date, exam.startTime].join('|');
    const title = `【考试】${exam.courseName}`;
    const existing = workspace.courses.find(
      (c) =>
        c.id === id ||
        (c.courseCode === 'EXAM' &&
          c.title === title &&
          c.weekday === resolved.weekday &&
          c.start === exam.startTime),
    );
    if (existing && existing.weeks === resolved.weeks) {
      actions.triggerToast(`这场考试已在第 ${resolved.week} 周课表中`, 'cyan');
      return;
    }
    if (existing && existing.id !== id) {
      actions.deleteCourse(existing.id);
    }
    actions.addCourse({
      id,
      title,
      teacher: exam.seatNo ? `座位号 ${exam.seatNo}` : `${school.shortCode} 教务考务`,
      room: exam.room || '考场待定',
      weekday: resolved.weekday,
      start: exam.startTime,
      end: endTime,
      weeks: resolved.weeks,
      tone: 'soft',
      courseCode: 'EXAM',
    });
    triggerSensory('confirm');
  };

  const SchoolIcon = school.dockIcon === 'cpu' ? Cpu : Landmark;
  const courseCount = snapshot.courses.length > 0 ? snapshot.courses.length : workspace.courses.length;

  return (
    <div
      data-testid={`wisedu-campus-${school.id}`}
      className="mx-auto w-full max-w-[390px] space-y-3.5 px-4 pb-32 pt-1"
    >
      {/* Hero Status Card */}
      <section className="liquid-glass-strong relative overflow-hidden rounded-[26px] p-4 shadow-monolith">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-aurora/40 bg-cyan-aurora/15 text-cyan-aurora">
              <SchoolIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate font-display text-base font-bold text-on-surface">
                  {school.schoolName}
                </h2>
                <span className="shrink-0 rounded-full border border-cyan-aurora/35 bg-cyan-aurora/12 px-2 py-0.5 font-mono text-[9.5px] text-cyan-aurora">
                  {school.shortCode}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-on-surface-variant">
                {snapshot.connected
                  ? `最近同步 ${snapshot.lastSyncedAt ? new Date(snapshot.lastSyncedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '刚刚'}`
                  : school.campusSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="wisedu-hero-sync-btn"
            onClick={() => {
              triggerSensory('tick');
              requestOpenWiseduLogin(school.id);
            }}
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-aurora to-emerald-aurora px-3.5 py-2 text-xs font-semibold text-on-secondary shadow-glow-cyan active:scale-[0.97]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {snapshot.connected ? '同步' : '登录'}
          </button>
        </div>

        {/* Seasonal Bell Pill + Action Row */}
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={() => {
              triggerSensory('tick');
              setPresetIdx((prev) => (prev + 1) % Math.max(1, school.bellPresets.length));
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] text-on-surface-variant hover:text-on-surface"
          >
            <CalendarClock className="h-3.5 w-3.5 text-cyan-aurora" />
            <span>{activeBell.label}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              triggerSensory('tick');
              navigate('/timeline');
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-aurora"
          >
            查看周课表
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* 2x2 Bento Metrics */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="liquid-glass rounded-[22px] p-3.5">
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>学期课程</span>
            <BookOpen className="h-3.5 w-3.5 text-cyan-aurora" />
          </div>
          <p className="mt-1.5 font-display text-2xl font-bold text-on-surface">{courseCount}</p>
          <p className="mt-0.5 text-[11px] text-on-surface-muted">{activeBell.slots.length} 节制排课</p>
        </div>

        <div className="liquid-glass rounded-[22px] p-3.5">
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>加权 GPA</span>
            <Award className="h-3.5 w-3.5 text-amber-gold" />
          </div>
          <p className="mt-1.5 font-display text-2xl font-bold text-on-surface">
            {snapshot.weightedGpa !== null ? snapshot.weightedGpa.toFixed(2) : '--'}
          </p>
          <p className="mt-0.5 text-[11px] text-on-surface-muted">
            已修 {snapshot.totalCredits > 0 ? `${snapshot.totalCredits} 学分` : '待同步'}
          </p>
        </div>
      </section>

      {/* Grades / Exams Switcher Panel */}
      <section className="liquid-glass rounded-[24px] p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-on-surface">教务档案</h3>
          <div className="grid grid-cols-2 gap-1 rounded-full border border-white/10 bg-surface/65 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                triggerSensory('tick');
                setActiveTab('grades');
              }}
              className={`rounded-full px-3 py-1 font-medium transition-colors ${
                activeTab === 'grades' ? 'bg-white/15 text-on-surface' : 'text-on-surface-variant'
              }`}
            >
              成绩 ({snapshot.grades.length})
            </button>
            <button
              type="button"
              onClick={() => {
                triggerSensory('tick');
                setActiveTab('exams');
              }}
              className={`rounded-full px-3 py-1 font-medium transition-colors ${
                activeTab === 'exams' ? 'bg-white/15 text-on-surface' : 'text-on-surface-variant'
              }`}
            >
              考务 ({snapshot.exams.length})
            </button>
          </div>
        </div>

        {activeTab === 'grades' ? (
          snapshot.grades.length > 0 ? (
            <ul className="mt-3 divide-y divide-white/8">
              {snapshot.grades.slice(0, 12).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-on-surface">{item.name}</p>
                    <p className="mt-0.5 truncate text-[10.5px] text-on-surface-muted">
                      {item.term} · {item.credits} 学分
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="block font-mono text-sm font-semibold text-cyan-aurora">
                      {item.scoreText}
                    </span>
                    {item.gpa !== null && (
                      <span className="font-mono text-[10px] text-on-surface-muted">
                        GPA {item.gpa.toFixed(2)}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-3 rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-4 py-6 text-center">
              <GraduationCap className="mx-auto h-6 w-6 text-on-surface-muted" />
              <p className="mt-2 text-xs text-on-surface-variant">
                登录 {school.shortCode} EHall 并打开成绩查询后自动归档
              </p>
            </div>
          )
        ) : snapshot.exams.length > 0 ? (
          <ul className="mt-3 divide-y divide-white/8">
            {snapshot.exams.map((exam) => {
              const resolvedBadge = exam.date
                ? resolveSingleDateSchedule(exam.date, workspace.semesterStart)
                : null;
              const examId = ['wisedu-exam', school.id, exam.courseName, exam.date, exam.startTime].join('|');
              const addedWeek =
                resolvedBadge?.ok &&
                workspace.courses.some((c) => c.id === examId && c.weeks === resolvedBadge.weeks)
                  ? resolvedBadge.week
                  : null;
              return (
                <li key={exam.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-on-surface">{exam.courseName}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {exam.seatNo && (
                        <span className="rounded-full bg-amber-gold/15 px-2 py-0.5 font-mono text-[10px] text-amber-gold">
                          座 {exam.seatNo}
                        </span>
                      )}
                      {!exam.finished && (
                        <button
                          type="button"
                          onClick={() => handleAddWiseduExamToTimeline(exam)}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-aurora/40 bg-emerald-aurora/15 px-2 py-0.5 text-[10px] font-medium text-emerald-aurora hover:bg-emerald-aurora/20"
                        >
                          <CalendarPlus className="h-3 w-3" />
                          {addedWeek ? `已入第${addedWeek}周` : '入课表'}
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-0.5 text-[11px] text-on-surface-variant">
                    {exam.examTime} · {exam.room}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-3 rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-4 py-6 text-center">
            <CalendarClock className="mx-auto h-6 w-6 text-on-surface-muted" />
            <p className="mt-2 text-xs text-on-surface-variant">暂无待考科目或尚未同步考务</p>
          </div>
        )}
      </section>

      {/* Official Campus Quick Links */}
      {school.quickLinks.length > 0 && (
        <section className="liquid-glass rounded-[24px] p-4">
          <h3 className="text-sm font-semibold text-on-surface">官方校园直达</h3>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {school.quickLinks.map((link) => (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-xs font-medium text-on-surface transition-colors hover:border-cyan-aurora/45"
              >
                <span className="truncate">{link.label}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-on-surface-muted" />
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Privacy-Sanitized Diagnostic & Reset Footer */}
      <section className="flex items-center justify-between gap-2 px-1">
        {snapshot.diagnosticReport ? (
          <button
            type="button"
            onClick={handleCopyDiagnostic}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-[11px] text-on-surface-variant hover:text-on-surface"
          >
            {copiedDiag ? (
              <Check className="h-3.5 w-3.5 text-emerald-aurora" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedDiag ? '已复制脱敏诊断' : '复制脱敏字段诊断'}</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-on-surface-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-aurora" />
            本地采集 · 不上传教务凭据
          </span>
        )}
        {snapshot.connected && (
          <button
            type="button"
            onClick={() => {
              triggerSensory('tick');
              void clearWiseduSession(school.id);
            }}
            className="text-[11px] text-on-surface-muted hover:text-primary"
          >
            清除会话
          </button>
        )}
      </section>
    </div>
  );
}

function GenericCampusSection({ school }: Readonly<{ school: SchoolManifest }>) {
  const { workspace } = useAuraStore();
  const { allSchools, switchSchool } = useActiveSchool();
  const navigate = useNavigate();

  return (
    <div
      data-testid="generic-campus-section"
      className="mx-auto w-full max-w-[390px] space-y-3.5 px-4 pb-32 pt-1"
    >
      <section className="liquid-glass-strong rounded-[26px] p-4 shadow-monolith">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-emerald-aurora/40 bg-emerald-aurora/15 text-emerald-aurora">
            <Compass className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-on-surface">{school.schoolName}</h2>
            <p className="mt-0.5 text-xs text-on-surface-variant">{school.campusSubtitle}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              triggerSensory('tick');
              navigate('/portal');
            }}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-aurora to-emerald-aurora py-2.5 text-xs font-semibold text-on-secondary"
          >
            <Upload className="h-3.5 w-3.5" />
            AI 识图导课
          </button>
          <button
            type="button"
            onClick={() => {
              triggerSensory('tick');
              navigate('/timeline');
            }}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.05] py-2.5 text-xs font-medium text-on-surface"
          >
            <Sparkles className="h-3.5 w-3.5 text-cyan-aurora" />
            管理 {workspace.courses.length} 门课
          </button>
        </div>
      </section>

      <section className="liquid-glass rounded-[24px] p-4">
        <h3 className="text-sm font-semibold text-on-surface">已原生适配高校</h3>
        <div className="mt-3 space-y-2">
          {allSchools
            .filter((item) => item.id !== 'generic')
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerSensory('tick');
                  switchSchool(item.id);
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-left transition-colors hover:border-cyan-aurora/45"
              >
                <div className="min-w-0">
                  <strong className="block text-xs font-semibold text-on-surface">{item.schoolName}</strong>
                  <span className="block truncate text-[10.5px] text-on-surface-variant">
                    {item.campusSubtitle}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-cyan-aurora">切换 ›</span>
              </button>
            ))}
        </div>
      </section>
    </div>
  );
}

/**
 * Unified Multi-School Campus Hub with elastic pull-to-refresh and
 * lazy-loaded school adapter modules (NWPU / BUCT / Xidian / XJTU / Generic).
 */
export function CampusHubPage() {
  const { school, allSchools, switchSchool } = useActiveSchool();
  const [pullPx, setPullPx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullStateRef = useRef<{
    id: number;
    startY: number;
    triggered: boolean;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const triggerAdapterRefresh = useCallback(() => {
    setRefreshing(true);
    triggerSensory('confirm');
    if (school.portalType === 'nwpu') {
      requestOpenNwpuLogin();
    } else if (school.portalType === 'buct') {
      requestOpenBuctLogin();
    } else if (school.portalType === 'wisedu') {
      requestOpenWiseduLogin(school.id);
    }
    window.setTimeout(() => setRefreshing(false), 650);
  }, [school.id, school.portalType]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const scrollParent = containerRef.current?.closest('.prism-tab-scroll') as HTMLElement | null;
    if (scrollParent && scrollParent.scrollTop > 4) return;
    pullStateRef.current = { id: e.pointerId, startY: e.clientY, triggered: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pullStateRef.current;
    if (!p || p.id !== e.pointerId) return;
    const dy = e.clientY - p.startY;
    if (dy <= 6) {
      if (pullPx > 0) setPullPx(0);
      return;
    }
    // Logarithmic rubber-band pull capped smoothly around 92px
    const damped = Math.min(92, Math.round(dy * 0.42));
    setPullPx(damped);
    if (damped >= 68 && !p.triggered) {
      p.triggered = true;
      triggerSensory('tick');
    } else if (damped < 60 && p.triggered) {
      p.triggered = false;
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pullStateRef.current;
    if (!p || p.id !== e.pointerId) return;
    const shouldRefresh = p.triggered;
    pullStateRef.current = null;
    setPullPx(0);
    if (shouldRefresh && school.portalType !== 'generic') {
      triggerAdapterRefresh();
    }
  };

  return (
    <div
      ref={containerRef}
      data-testid="campus-hub-page"
      data-school-id={school.id}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className="relative min-h-full"
    >
      {/* Elastic Pull-to-Refresh Pill */}
      {(pullPx > 8 || refreshing) && (
        <div
          aria-live="polite"
          style={{
            height: refreshing ? 36 : Math.min(44, pullPx * 0.55),
            opacity: refreshing ? 1 : Math.min(1, pullPx / 48),
          }}
          className="mx-auto flex w-full max-w-[390px] items-center justify-center overflow-hidden text-[11px] text-cyan-aurora transition-[height,opacity] duration-150"
        >
          <RefreshCw
            className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
            style={{
              transform: refreshing ? undefined : `rotate(${Math.min(270, pullPx * 3.2)}deg)`,
            }}
          />
          <span>
            {refreshing
              ? `正在呼出 ${school.shortCode} 同步...`
              : pullPx >= 68
                ? `松手同步 ${school.shortCode} 教务`
                : '下拉同步校园数据'}
          </span>
        </div>
      )}

      {/* Compact Runtime School Switcher Strip */}
      <div className="mx-auto mb-2 flex w-full max-w-[390px] items-center gap-1.5 overflow-x-auto px-4 pt-0.5 no-scrollbar">
        {allSchools.map((item) => {
          const active = item.id === school.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`campus-school-chip-${item.id}`}
              aria-pressed={active}
              onClick={() => {
                if (active) return;
                triggerSensory('tick');
                switchSchool(item.id);
              }}
              className={`shrink-0 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors ${
                active
                  ? 'border-cyan-aurora/55 bg-cyan-aurora/16 text-cyan-aurora'
                  : 'border-white/10 bg-white/[0.04] text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {item.dockLabel}
            </button>
          );
        })}
      </div>

      {/* School-Specific Adapter View */}
      {school.portalType === 'nwpu' ? (
        <Suspense fallback={<CampusSkeleton />}>
          <LazyNwpuCampusPage />
        </Suspense>
      ) : school.portalType === 'buct' ? (
        <Suspense fallback={<CampusSkeleton />}>
          <LazyBuctCampusPage />
        </Suspense>
      ) : school.portalType === 'wisedu' ? (
        <WiseduCampusSection school={school} />
      ) : (
        <GenericCampusSection school={school} />
      )}
    </div>
  );
}
