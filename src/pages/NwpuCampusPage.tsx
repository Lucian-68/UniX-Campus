import { motion, useReducedMotion } from 'motion/react';
import {
  Award,
  BarChart3,
  Bus,
  CalendarClock,
  CalendarPlus,
  Check,
  Clock,
  ExternalLink,
  GraduationCap,
  LogOut,
  MapPin,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PrismSegmentedControl } from '../components/PrismSegmentedControl';
import { RollingNumber } from '../components/RollingNumber';
import {
  daysUntilExam,
  NWPU_CHANGAN_SECTIONS,
  NWPU_YOUYI_SUMMER_SECTIONS,
  NWPU_YOUYI_WINTER_SECTIONS,
  type NwpuExamItem,
} from '../services/nwpuParsers';
import {
  loadNwpuSnapshot,
  logoutNwpuPortal,
  NWPU_PORTAL_URL,
  openOfficialAoxiangWebView,
  refreshNwpuElectricityOnly,
  refreshNwpuNetworkFeeOnly,
  requestOpenNwpuLogin,
  subscribeNwpuSnapshot,
  syncAllNwpuData,
  updateNwpuCustomDormRoom,
  type NwpuCampusSnapshot,
} from '../services/nwpuPortal';
import { DEFAULT_SEMESTER_START, useAuraActions, useAuraAuth, useAuraWorkspace } from '../state/useAuraStore';
import { getLastNavDirection } from '../utils/navDirection';
import { triggerSensory } from '../utils/sensory';
import {
  computeDefaultEndTime,
  isBroadFullSemesterWeeks,
  matchesLegacyExamCourse,
  resolveSingleDateSchedule,
} from '../utils/singleEventSchedule';

type InfoTab = 'grades' | 'exams' | 'campus';
type BellTab = 'changan' | 'youyi-winter' | 'youyi-summer';

export function NwpuCampusPage() {
  const reducedMotion = useReducedMotion();
  const [navDir] = useState(() => getLastNavDirection('/campus'));
  const auth = useAuraAuth();
  const workspace = useAuraWorkspace();
  const actions = useAuraActions();

  const [snapshot, setSnapshot] = useState<NwpuCampusSnapshot>(() => loadNwpuSnapshot());
  const [activeTab, setActiveTab] = useState<InfoTab>('grades');
  const [bellTab, setBellTab] = useState<BellTab>('changan');
  const [gradeQuery, setGradeQuery] = useState('');
  const [syncingAll, setSyncingAll] = useState(false);
  const [refreshingElec, setRefreshingElec] = useState(false);
  const [refreshingNetfee, setRefreshingNetfee] = useState(false);
  const [editingDorm, setEditingDorm] = useState(false);
  const [dormDraft, setDormDraft] = useState('');

  useEffect(() => subscribeNwpuSnapshot(setSnapshot), []);

  useEffect(() => {
    if (snapshot.exams.length > 0) {
      actions.healExamCourses(snapshot.exams);
    }
  }, [actions, snapshot.exams]);

  const effectiveSemesterStart =
    workspace.semesterStart || snapshot.semesterStart || DEFAULT_SEMESTER_START;

  const filteredGrades = useMemo(() => {
    const q = gradeQuery.trim().toLowerCase();
    if (!q) return snapshot.grades;
    return snapshot.grades.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.semesterLabel.toLowerCase().includes(q) ||
        g.courseId.toLowerCase().includes(q),
    );
  }, [gradeQuery, snapshot.grades]);

  const upcomingExams = useMemo(
    () =>
      snapshot.exams
        .filter((e) => !e.finished)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [snapshot.exams],
  );

  const nextExam = upcomingExams[0] ?? null;
  const nextExamDays = nextExam ? daysUntilExam(nextExam.date) : null;
  const primaryBus = snapshot.busTrips[0] ?? null;

  const handleSyncAll = async () => {
    if (!snapshot.connected) {
      triggerSensory('tick');
      requestOpenNwpuLogin();
      return;
    }
    setSyncingAll(true);
    triggerSensory('tick');
    try {
      const res = await syncAllNwpuData({
        includeSchedule: true,
        includeAcademic: true,
        includeElectricity: true,
        includeBus: true,
        includeNetworkFee: true,
        fallbackName: auth.user?.displayName || '',
      });
      if (res.courses.length > 0) {
        actions.applyNwpuSchedule(res.courses, res.semesterStart);
      }
      if (res.needsInteractiveLogin) {
        actions.triggerToast('原生通道未取得教务会话，请点击「翱翔门户」完成一次网页登录', 'amber');
      } else {
        triggerSensory('confirm');
        actions.triggerToast(
          res.courses.length > 0
            ? `翱翔同步完成 · 已更新 ${res.courses.length} 门课程与学生画像`
            : '翱翔门户数据已同步至最新',
          'emerald',
        );
      }
    } catch (err) {
      actions.triggerToast(
        err instanceof Error ? err.message : '翱翔同步失败，请稍后重试',
        'crimson',
      );
    } finally {
      setSyncingAll(false);
    }
  };

  const handleRefreshElectricity = async () => {
    setRefreshingElec(true);
    triggerSensory('tick');
    try {
      const res = await refreshNwpuElectricityOnly();
      triggerSensory('confirm');
      actions.triggerToast(res.message, 'emerald');
    } catch (err) {
      actions.triggerToast(
        err instanceof Error ? err.message : '电费读取失败，请先连接翱翔门户',
        'amber',
      );
    } finally {
      setRefreshingElec(false);
    }
  };

  const handleRefreshNetworkFee = async () => {
    setRefreshingNetfee(true);
    triggerSensory('tick');
    try {
      const res = await refreshNwpuNetworkFeeOnly();
      triggerSensory(res.balance !== null ? 'confirm' : 'tick');
      actions.triggerToast(res.message, res.balance !== null ? 'emerald' : 'amber');
    } catch (err) {
      actions.triggerToast(
        err instanceof Error ? err.message : '校园网余额读取失败，请稍后重试',
        'amber',
      );
    } finally {
      setRefreshingNetfee(false);
    }
  };

  const handleStartEditDorm = () => {
    setDormDraft(snapshot.customDormRoom || snapshot.dormRoom || '');
    setEditingDorm(true);
    triggerSensory('tick');
  };

  const handleSaveDormRoom = () => {
    updateNwpuCustomDormRoom(dormDraft);
    setEditingDorm(false);
    triggerSensory('confirm');
    actions.triggerToast(
      dormDraft.trim() ? `宿舍已标注为 ${dormDraft.trim()}` : '已恢复自动识别宿舍',
      'emerald',
    );
  };

  const handleAddExamToTimeline = (exam: NwpuExamItem) => {
    if (!exam.date || !exam.startTime) {
      actions.triggerToast('考试日期或时间待定，请先核对教务安排', 'amber');
      return;
    }
    const endTime = exam.endTime || computeDefaultEndTime(exam.startTime, 120);
    const resolved = resolveSingleDateSchedule(exam.date, effectiveSemesterStart);
    if (!resolved.ok) {
      actions.triggerToast('考试超出课表的 20 周范围，请核对开学日期', 'amber');
      return;
    }
    const id = ['nwpu-exam', exam.name, exam.date, exam.startTime].join('|');
    const title = `【${exam.type || '考试'}】${exam.name}`;
    actions.upsertExamCourse(
      {
        id,
        title,
        teacher: '教务考试安排',
        room: exam.location || '考场待定',
        weekday: resolved.weekday,
        start: exam.startTime,
        end: endTime,
        weeks: resolved.weeks,
        tone: 'soft',
        courseCode: 'EXAM',
      },
      exam.name,
    );
    triggerSensory('confirm');
  };

  const handleLogoutNwpu = async () => {
    await logoutNwpuPortal();
    triggerSensory('dismiss');
    actions.triggerToast('已清除本机翱翔门户会话与缓存', 'amber');
  };

  const activeBellTable =
    bellTab === 'changan'
      ? NWPU_CHANGAN_SECTIONS
      : bellTab === 'youyi-summer'
        ? NWPU_YOUYI_SUMMER_SECTIONS
        : NWPU_YOUYI_WINTER_SECTIONS;

  const isLowPower = snapshot.electricityKwh !== null && snapshot.electricityKwh < 15;
  const cleanProfileName =
    snapshot.profile.name && !snapshot.profile.name.includes('未绑定')
      ? snapshot.profile.name.trim()
      : '';
  const cleanStudentNo =
    snapshot.profile.studentNo && !snapshot.profile.studentNo.includes('请登录')
      ? snapshot.profile.studentNo.trim()
      : '';
  const heroDisplayName =
    cleanProfileName ||
    (snapshot.connected
      ? auth.user?.displayName || (cleanStudentNo ? `西工大 ${cleanStudentNo}` : '西工大同学')
      : '西工大同学（未绑定）');
  const heroStudentNo =
    cleanStudentNo || (snapshot.connected ? '翱翔已连接' : '点击登录绑定');
  const resolvedDormRoom = snapshot.customDormRoom || snapshot.dormRoom;

  return (
    <motion.section
      data-testid="nwpu-campus-page"
      initial={reducedMotion ? false : { opacity: 0.74, scale: 0.982, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      style={{
        transformOrigin: navDir > 0 ? '92% 36%' : navDir < 0 ? '8% 36%' : '50% 36%',
      }}
      className="flex flex-1 flex-col gap-3 px-4 pt-1 pb-dock-safe"
    >
      {/* 1. Hero Student Identity Monolith Card (matching Stitch 06-nwpu-aoxiang-hub) */}
      <div
        data-testid="nwpu-hero-card"
        className="kinetic-glass-strong relative overflow-hidden rounded-monolith border border-specular-border-hot p-4 shadow-monolith"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-14 right-0 h-36 w-36 rounded-full opacity-35"
          style={{
            background: 'radial-gradient(circle, rgba(255,94,58,0.48), transparent 70%)',
          }}
        />

        <div className="relative z-10 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-surface/75 px-2.5 py-1 text-[10.5px] font-medium text-on-surface">
            <GraduationCap className="h-3.5 w-3.5 text-primary" />
            西北工业大学 · 翱翔门户
          </span>

          <button
            type="button"
            data-testid="nwpu-session-pill"
            onClick={() => requestOpenNwpuLogin()}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium transition-colors ${
              snapshot.connected
                ? 'border-emerald-aurora/45 bg-emerald-aurora/15 text-emerald-aurora'
                : 'border-secondary/45 bg-secondary/15 text-amber-gold hover:border-primary/60'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                snapshot.connected ? 'bg-emerald-aurora animate-pulse' : 'bg-secondary'
              }`}
            />
            {snapshot.connected
              ? snapshot.demoMode
                ? '预览已连 · 30天会话'
                : '30天免密在线'
              : '点击登录绑定'}
          </button>
        </div>

        <div className="relative z-10 mt-3 flex items-baseline justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2
              data-testid="nwpu-hero-name"
              className="truncate font-display text-xl font-bold tracking-tight text-on-surface"
            >
              {heroDisplayName}
            </h2>
            <span
              data-testid="nwpu-hero-student-no"
              className="shrink-0 font-mono text-xs text-on-surface-variant tabular-nums"
            >
              {heroStudentNo}
            </span>
          </div>
          {snapshot.connected && (
            <button
              type="button"
              onClick={() => void handleLogoutNwpu()}
              aria-label="退出翱翔绑定"
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-on-surface-muted hover:text-primary"
            >
              <LogOut className="h-3 w-3" />
              解绑
            </button>
          )}
        </div>

        <div className="relative z-10 mt-1 flex items-center justify-between gap-2">
          <p className="truncate text-xs text-on-surface-variant">
            {[snapshot.profile.college, snapshot.profile.major, snapshot.profile.className]
              .filter(Boolean)
              .join(' · ') || '西北工业大学'}
          </p>
          {snapshot.lastSyncedAt && (
            <span className="shrink-0 font-mono text-[10.5px] text-on-surface-muted tabular-nums">
              {snapshot.lastSyncedAt}
            </span>
          )}
        </div>

        {/* Action Row */}
        <div className="relative z-10 mt-3 grid grid-cols-5 gap-2">
          <button
            type="button"
            data-testid="nwpu-sync-all-btn"
            disabled={syncingAll}
            onClick={() => void handleSyncAll()}
            className="col-span-3 inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-primary to-[#FF7A45] px-3 py-2.5 text-xs font-bold text-white shadow-[0_10px_24px_-8px_rgba(255,94,58,0.65)] transition-transform active:scale-95 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            {syncingAll
              ? '同步翱翔中...'
              : snapshot.connected
                ? '一键同步课表与数据'
                : '登录翱翔并导课表'}
          </button>

          <button
            type="button"
            data-testid="nwpu-portal-web-btn"
            onClick={() =>
              void openOfficialAoxiangWebView(NWPU_PORTAL_URL, '西北工业大学 · 翱翔门户')
            }
            className="col-span-2 inline-flex items-center justify-center gap-1 rounded-full border border-white/15 bg-surface/75 px-2.5 py-2.5 text-xs font-medium text-on-surface transition-colors hover:border-cyan-aurora/50 hover:text-cyan-aurora active:scale-95"
          >
            <span>翱翔门户</span>
            <ExternalLink className="h-3.5 w-3.5 opacity-80" />
          </button>
        </div>
      </div>

      {/* 2. 2x2 Kinetic Telemetry Bento Grid */}
      <div data-testid="nwpu-telemetry-bento" className="grid grid-cols-2 gap-2.5">
        {/* Card 1: Official GPA */}
        <div className="kinetic-glass relative overflow-hidden rounded-folio border border-white/15 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-on-surface-variant">官方 GPA</span>
            <BarChart3 className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 flex items-baseline gap-1 font-display">
            <span className="text-2xl font-bold tracking-tight text-on-surface tabular-nums">
              {snapshot.officialGpa !== null ? (
                <RollingNumber value={snapshot.officialGpa.toFixed(2)} />
              ) : (
                '--'
              )}
            </span>
            <span className="font-mono text-xs text-on-surface-muted">/ 4.0</span>
          </div>
          <p className="mt-1.5 truncate font-mono text-[11px] text-on-surface-muted tabular-nums">
            已修 {snapshot.totalCredits} 学分
          </p>
        </div>

        {/* Card 2: Weighted Average */}
        <div className="kinetic-glass relative overflow-hidden rounded-folio border border-white/15 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-on-surface-variant">学分加权均分</span>
            <Award className="h-4 w-4 text-amber-gold" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold tracking-tight text-on-surface tabular-nums">
            {snapshot.weightedAverage !== null ? (
              <RollingNumber value={snapshot.weightedAverage.toFixed(2)} />
            ) : (
              '--'
            )}
          </div>
          <p className="mt-1.5 truncate font-mono text-[11px] text-on-surface-muted">
            共 {snapshot.grades.length} 门课程
          </p>
        </div>

        {/* Card 3: Dorm Electricity + Campus Network Fee directly below */}
        <div
          data-testid="nwpu-utilities-card"
          className={`kinetic-glass relative flex flex-col justify-between overflow-hidden rounded-folio border p-3.5 ${
            isLowPower ? 'border-primary/45' : 'border-emerald-aurora/25'
          }`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 h-16 w-16 rounded-full opacity-25"
            style={{
              background: isLowPower
                ? 'radial-gradient(circle, rgba(255,94,58,0.6), transparent 70%)'
                : 'radial-gradient(circle, rgba(16,185,129,0.55), transparent 70%)',
            }}
          />

          {/* Top: Dorm Electricity */}
          <div className="relative z-10">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-on-surface-variant">宿舍剩余电量</span>
              <button
                type="button"
                data-testid="nwpu-refresh-elec-btn"
                disabled={refreshingElec}
                onClick={() => void handleRefreshElectricity()}
                aria-label="刷新宿舍电量"
                className="flex h-6 w-6 items-center justify-center rounded-full border border-emerald-aurora/35 bg-emerald-aurora/15 text-emerald-aurora transition-transform active:scale-90 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${refreshingElec ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 font-display">
              <span
                data-testid="nwpu-elec-value"
                className={`text-2xl font-bold tracking-tight tabular-nums ${
                  isLowPower ? 'text-primary' : 'text-on-surface'
                }`}
              >
                {snapshot.electricityKwh !== null ? (
                  <RollingNumber value={snapshot.electricityKwh.toFixed(1)} />
                ) : (
                  '--'
                )}
              </span>
              <span className="font-mono text-xs text-on-surface-muted">kWh</span>
            </div>

            {editingDorm ? (
              <div className="mt-1.5 flex items-center gap-1">
                <input
                  type="text"
                  data-testid="nwpu-dorm-room-input"
                  value={dormDraft}
                  onChange={(e) => setDormDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveDormRoom();
                    if (e.key === 'Escape') setEditingDorm(false);
                  }}
                  placeholder="如 星天苑A101"
                  className="min-w-0 flex-1 rounded-lg border border-emerald-aurora/45 bg-surface/90 px-2 py-0.5 font-mono text-[10px] text-on-surface outline-none"
                />
                <button
                  type="button"
                  data-testid="nwpu-dorm-room-save-btn"
                  aria-label="保存宿舍号"
                  onClick={handleSaveDormRoom}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-aurora/25 text-emerald-aurora"
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label="取消修改宿舍号"
                  onClick={() => setEditingDorm(false)}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/10 text-on-surface-muted"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="nwpu-dorm-room-btn"
                onClick={handleStartEditDorm}
                className="mt-1.5 flex max-w-full items-center gap-1 font-mono text-[10px] text-emerald-aurora hover:underline"
              >
                <Zap className="h-3 w-3 shrink-0" />
                <span className="truncate">{resolvedDormRoom || '点击标注宿舍号'}</span>
                <Pencil className="h-2.5 w-2.5 shrink-0 opacity-65" />
              </button>
            )}
          </div>

          {/* Bottom directly under electricity: Campus Network Fee */}
          <div
            data-testid="nwpu-netfee-row"
            className="relative z-10 mt-2.5 border-t border-white/10 pt-2"
          >
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                data-testid="nwpu-refresh-netfee-btn"
                disabled={refreshingNetfee}
                onClick={() => void handleRefreshNetworkFee()}
                className="flex min-w-0 flex-1 items-center justify-between gap-1.5 rounded-xl border border-cyan-aurora/30 bg-cyan-aurora/10 px-2 py-1 text-left transition-colors hover:bg-cyan-aurora/20 disabled:opacity-50"
              >
                <span className="flex min-w-0 items-center gap-1 text-[10px] text-on-surface-variant">
                  <Wifi className="h-3 w-3 shrink-0 text-cyan-aurora" />
                  <span className="truncate">校园网费</span>
                </span>
                <span className="flex shrink-0 items-center gap-1 font-mono text-[11px] font-semibold text-cyan-aurora tabular-nums">
                  {snapshot.networkFeeYuan !== null
                    ? `¥${snapshot.networkFeeYuan.toFixed(1)}`
                    : '查余额'}
                  <RefreshCw className={`h-2.5 w-2.5 ${refreshingNetfee ? 'animate-spin' : ''}`} />
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Card 4: Dedicated Next Exam Countdown */}
        <div
          data-testid="nwpu-next-exam-card"
          className="kinetic-glass relative flex flex-col justify-between overflow-hidden rounded-folio border border-cyan-aurora/25 p-3.5"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-on-surface-variant">下场考试倒计时</span>
              <CalendarClock className="h-4 w-4 text-cyan-aurora" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 font-display">
              <span className="text-2xl font-bold tracking-tight text-on-surface tabular-nums">
                {nextExamDays !== null
                  ? nextExamDays > 0
                    ? nextExamDays
                    : nextExamDays === 0
                      ? '今日'
                      : '已考'
                  : '--'}
              </span>
              {nextExamDays !== null && nextExamDays > 0 && (
                <span className="text-xs text-on-surface-variant">天后</span>
              )}
            </div>
            <p className="mt-1 line-clamp-2 text-[11px] font-medium leading-snug text-on-surface">
              {nextExam ? `${nextExam.name} · ${nextExam.type || '考试'}` : '近期暂无未考安排'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab('exams');
              triggerSensory('tick');
            }}
            className="mt-2.5 flex w-full flex-col gap-0.5 border-t border-white/10 pt-2 text-left text-[10px] text-on-surface-muted hover:text-cyan-aurora"
          >
            {nextExam ? (
              <>
                <span className="truncate font-mono text-cyan-aurora tabular-nums">
                  {nextExam.date ? `${nextExam.date.slice(5)} · ${nextExam.startTime || '待定'}` : (nextExam.originalTime || '时间待定')}
                </span>
                <span className="truncate">{nextExam.location || '考场待教务公布'}</span>
              </>
            ) : (
              <span className="truncate font-mono text-cyan-aurora">查看全部考试安排 ›</span>
            )}
          </button>
        </div>
      </div>

      {/* 3. Prism Draggable Liquid-Glass Student Info Showcase */}
      <PrismSegmentedControl<InfoTab>
        testId="nwpu-info-tabs"
        ariaLabel="西工大学生信息专栏"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { value: 'grades', label: '成绩与排名', testId: 'nwpu-tab-grades' },
          { value: 'exams', label: `考试安排 (${upcomingExams.length})`, testId: 'nwpu-tab-exams' },
          { value: 'campus', label: '校车与作息', testId: 'nwpu-tab-campus' },
        ]}
      />

      {/* Tab Content 1: Transcript & Class Rank */}
      {activeTab === 'grades' && (
        <div data-testid="nwpu-grades-panel" className="space-y-2.5">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-on-surface-muted" />
            <input
              type="search"
              value={gradeQuery}
              onChange={(e) => setGradeQuery(e.target.value)}
              placeholder="搜索课程名或学期..."
              className="w-full rounded-full border border-white/15 bg-surface/75 py-1.5 pl-8 pr-3 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-cyan-aurora/55"
            />
          </div>

          {filteredGrades.map((item) => (
            <article
              key={item.id}
              className="kinetic-glass rounded-folio border border-white/15 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="truncate text-sm font-bold text-on-surface">
                      {item.name}
                    </h3>
                    <span className="shrink-0 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-on-surface-variant tabular-nums">
                      {item.credits.toFixed(1)} 学分
                    </span>
                  </div>
                  {item.detail && (
                    <p className="mt-1 truncate text-[11px] text-on-surface-variant">
                      {item.detail}
                    </p>
                  )}
                </div>

                <div className="shrink-0 text-right font-mono tabular-nums">
                  <span className="text-lg font-bold text-on-surface">{item.score}</span>
                  {item.gp !== null && (
                    <span className="ml-1 text-xs font-semibold text-primary">
                      · {item.gp.toFixed(1)}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                {item.classRank ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-primary">
                    <BarChart3 className="h-3 w-3" />
                    教学班第 {item.classRank.replace('/', ' / ')} 名
                  </span>
                ) : (
                  <span className="font-mono text-[10px] text-on-surface-muted">
                    {item.courseId || '已发布成绩'}
                  </span>
                )}
                <span className="font-mono text-[10.5px] text-on-surface-muted">
                  {item.semesterLabel}
                </span>
              </div>
            </article>
          ))}

          {filteredGrades.length === 0 && (
            <div className="rounded-folio border border-dashed border-white/15 bg-surface/50 px-4 py-6 text-center text-xs text-on-surface-variant">
              未找到匹配的成绩记录。
            </div>
          )}
        </div>
      )}

      {/* Tab Content 2: Exam Schedule */}
      {activeTab === 'exams' && (
        <div data-testid="nwpu-exams-panel" className="space-y-2.5">
          {snapshot.exams.map((exam) => {
            const leftDays = daysUntilExam(exam.date);
            return (
              <article
                key={exam.id}
                className={`kinetic-glass rounded-folio border p-3.5 ${
                  exam.finished ? 'border-white/10 opacity-65' : 'border-cyan-aurora/30'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate text-sm font-bold text-on-surface">{exam.name}</h3>
                      <span className="shrink-0 rounded-full border border-secondary/40 bg-secondary/15 px-2 py-0.5 font-mono text-[9.5px] text-amber-gold">
                        {exam.type || '考试'}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1 font-mono text-[11px] text-cyan-aurora tabular-nums">
                      <Clock className="h-3 w-3 shrink-0" />
                      {exam.date
                        ? `${exam.date} · ${exam.startTime || '待定'}${exam.endTime ? `–${exam.endTime}` : ''}`
                        : (exam.originalTime || '时间待教务公布')}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-on-surface-variant">
                      <MapPin className="h-3 w-3 shrink-0 text-primary" />
                      <span className="truncate">{exam.location || '考场待教务公布'}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        exam.finished
                          ? 'border border-white/15 bg-white/5 text-on-surface-muted'
                          : 'border border-primary/45 bg-primary/15 text-primary'
                      }`}
                    >
                      {exam.finished
                        ? '已结束'
                        : leftDays !== null && leftDays >= 0
                          ? leftDays === 0
                            ? '今天开考'
                            : `${leftDays} 天后`
                          : '待考'}
                    </span>

                    {!exam.finished && (() => {
                      const resolvedForBadge = exam.date
                        ? resolveSingleDateSchedule(exam.date, effectiveSemesterStart)
                        : null;
                      const examId = ['nwpu-exam', exam.name, exam.date, exam.startTime].join('|');
                      const hasLegacyBroad = workspace.courses.some(
                        (c) =>
                          matchesLegacyExamCourse(c, exam.name) &&
                          isBroadFullSemesterWeeks(c.weeks),
                      );
                      const alreadyAddedWeek =
                        resolvedForBadge?.ok &&
                        !hasLegacyBroad &&
                        workspace.courses.some(
                          (c) =>
                            (c.id === examId || matchesLegacyExamCourse(c, exam.name)) &&
                            c.weeks === resolvedForBadge.weeks,
                        )
                          ? resolvedForBadge.week
                          : null;
                      return (
                        <button
                          type="button"
                          data-testid={`nwpu-add-exam-${exam.id}`}
                          onClick={() => handleAddExamToTimeline(exam)}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-aurora/40 bg-emerald-aurora/15 px-2 py-0.5 text-[10px] font-medium text-emerald-aurora hover:bg-emerald-aurora/20"
                        >
                          <CalendarPlus className="h-3 w-3" />
                          {alreadyAddedWeek ? `已入第${alreadyAddedWeek}周` : '入课表'}
                        </button>
                      );
                    })()}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Tab Content 3: Campus Shuttle Bus & NWPU 13-Section Bell Reference */}
      {activeTab === 'campus' && (
        <div data-testid="nwpu-campus-panel" className="space-y-3">
          {/* Commuter Shuttle */}
          <div className="kinetic-glass space-y-2 rounded-folio border border-emerald-aurora/25 p-3.5">
            <div className="flex items-center justify-between">
              <strong className="flex items-center gap-1.5 text-xs text-on-surface">
                <Bus className="h-4 w-4 text-emerald-aurora" />
                长安 ↔ 友谊 通勤校车余位
              </strong>
              <button
                type="button"
                onClick={() =>
                  void openOfficialAoxiangWebView('https://hq-bus.nwpu.edu.cn/h5/', '西工大后勤通勤校车')
                }
                className="font-mono text-[10px] text-cyan-aurora hover:underline"
              >
                去预约 ›
              </button>
            </div>

            {snapshot.busTrips.map((trip) => (
              <div
                key={trip.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-surface/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-on-surface">{trip.routeName}</span>
                    <span className="font-mono text-[11px] text-cyan-aurora tabular-nums">
                      {trip.departTime}
                    </span>
                  </div>
                  {trip.note && (
                    <span className="block truncate text-[10px] text-on-surface-muted">
                      {trip.note}
                    </span>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                    trip.remaining <= 5
                      ? 'border border-secondary/50 bg-secondary/15 text-amber-gold'
                      : 'border border-emerald-aurora/45 bg-emerald-aurora/15 text-emerald-aurora'
                  }`}
                >
                  余 {trip.remaining}/{trip.capacity} 席
                </span>
              </div>
            ))}
          </div>

          {/* NWPU 13-Section Bell Table */}
          <div className="kinetic-glass space-y-2.5 rounded-folio border border-white/15 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-xs text-on-surface">西工大 13 节标准作息表</strong>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'changan', label: '长安' },
                    { id: 'youyi-winter', label: '友谊冬' },
                    { id: 'youyi-summer', label: '友谊夏' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBellTab(opt.id)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      bellTab === opt.id
                        ? 'bg-cyan-aurora/20 text-cyan-aurora border border-cyan-aurora/45'
                        : 'bg-white/5 text-on-surface-variant border border-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 font-mono text-[10.5px] tabular-nums">
              {activeBellTable.map((slot) => (
                <div
                  key={slot.section}
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-surface/65 px-2.5 py-1.5"
                >
                  <span className="text-cyan-aurora">第 {slot.section} 节</span>
                  <span className="text-on-surface-variant">
                    {slot.start}–{slot.end}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. Bottom Compact Status Strip (Exam Location + Shuttle Seats) */}
      <div className="kinetic-glass flex items-center justify-between gap-2 rounded-full border border-white/15 px-3 py-2 text-[11px]">
        <span className="flex min-w-0 items-center gap-1.5 truncate text-on-surface-variant">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-aurora" />
          <span className="truncate">
            {nextExam ? nextExam.location : `${snapshot.profile.campus} · 已就绪`}
          </span>
        </span>
        <button
          type="button"
          onClick={() => setActiveTab('campus')}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-aurora/40 bg-emerald-aurora/15 px-2.5 py-0.5 font-mono text-[10px] text-emerald-aurora"
        >
          <Bus className="h-3 w-3" />
          {primaryBus ? `通勤车 · ${primaryBus.remaining}席` : '西工作息'}
        </button>
      </div>

      {/* Device-local Privacy Note */}
      <p className="flex items-center justify-center gap-1.5 pb-1 text-[10px] text-on-surface-muted">
        <ShieldCheck className="h-3 w-3 text-emerald-aurora" />
        <span>非西工大官方应用 · 认证与同步均在设备端直连完成</span>
      </p>
    </motion.section>
  );
}
