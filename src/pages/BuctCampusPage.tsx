import { motion, useReducedMotion } from 'motion/react';
import {
  Award,
  BarChart3,
  BellRing,
  BookOpenCheck,
  CalendarClock,
  CalendarPlus,
  Clock,
  ExternalLink,
  FlaskConical,
  Globe,
  LogOut,
  MapPin,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PrismSegmentedControl } from '../components/PrismSegmentedControl';
import { RollingNumber } from '../components/RollingNumber';
import {
  BUCT_SECTIONS,
  daysUntilDate,
  orderBuctExams,
  type BuctExamItem,
  type BuctHomeworkItem,
  type BuctNoticeItem,
} from '../services/buctParsers';
import {
  BUCT_JWGLXT_URL,
  BUCT_MEOL_URL,
  BUCT_WEBVPN_URL,
  loadBuctSnapshot,
  logoutBuctPortal,
  openOfficialBuctWebView,
  refreshBuctMeolOnly,
  requestOpenBuctLogin,
  setBuctNetworkMode,
  subscribeBuctSnapshot,
  syncAllBuctData,
  syncBuctHomeworkInBackground,
  type BuctCampusSnapshot,
} from '../services/buctPortal';
import { useAuraStore } from '../state/useAuraStore';
import { getLastNavDirection } from '../utils/navDirection';
import { triggerSensory } from '../utils/sensory';
import {
  computeDefaultEndTime,
  resolveSingleDateSchedule,
} from '../utils/singleEventSchedule';

type BuctInfoTab = 'meol' | 'grades' | 'campus';

export function BuctCampusPage() {
  const reducedMotion = useReducedMotion();
  const [navDir] = useState(() => getLastNavDirection('/campus'));
  const { auth, workspace, actions } = useAuraStore();

  const [snapshot, setSnapshot] = useState<BuctCampusSnapshot>(() => loadBuctSnapshot());
  const [activeTab, setActiveTab] = useState<BuctInfoTab>('meol');
  const [gradeQuery, setGradeQuery] = useState('');
  const [syncingAll, setSyncingAll] = useState(false);
  const [refreshingMeol, setRefreshingMeol] = useState(false);
  const [pushedIds, setPushedIds] = useState<Record<string, boolean>>({});

  useEffect(() => subscribeBuctSnapshot(setSnapshot), []);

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

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const exams = useMemo(() => orderBuctExams(snapshot.exams, now), [snapshot.exams, now]);
  const upcomingExams = exams.filter(e => !e.finished);
  const nextExam = upcomingExams[0] ?? null;
  const nextExamDays = nextExam ? daysUntilDate(nextExam.date, now) : null;
  const urgentHomework = snapshot.homeworks[0] ?? null;

  const handleSyncAll = async (fromPortal = false) => {
    if (!fromPortal && !snapshot.connected && !snapshot.awaitingData) {
      triggerSensory('tick');
      requestOpenBuctLogin();
      return;
    }
    setSyncingAll(true);
    triggerSensory('tick');
    try {
      const res = await syncAllBuctData({
        includeSchedule: true,
        includeAcademic: true,
        includeMeol: false,
        ...(fromPortal ? {
          owner: auth.status === 'authenticated' ? String(auth.user?.id) : 'guest-local',
          officialLogin: true, autoSchedule: snapshot.autoSchedule ?? true,
        } : {}),
        networkMode: snapshot.networkMode,
        fallbackName: auth.user?.displayName || '',
      });
      if (res.courses.length > 0) {
        actions.applyBuctSchedule(res.courses, res.semesterStart);
      }
      if (res.snapshot.connected && !res.snapshot.demoMode) {
        actions.clearStarterDemoSeeds();
        if (!res.needsInteractiveLogin && res.courses.length) syncBuctHomeworkInBackground();
      }
      if (res.needsInteractiveLogin) {
        actions.triggerToast(
          snapshot.networkMode === 'webvpn'
            ? 'WebVPN 会话已过期，请重新登录并打开教务/北化在线'
            : '北化会话需要重新认证，点右上角胶囊登录',
          'amber',
        );
      } else if (res.warnings.length) {
        actions.triggerToast((res.courses.length ? '课表已更新 · ' : '') + res.warnings[0], 'amber');
      } else {
        triggerSensory('confirm');
        actions.triggerToast(
          '教务已更新 · ' + res.courses.length + ' 条排课 · 作业后台刷新中',
          'emerald',
        );
      }
    } catch (err) {
      actions.triggerToast(
        err instanceof Error ? err.message : '北化同步失败，可尝试切换校外 WebVPN',
        'crimson',
      );
    } finally {
      setSyncingAll(false);
    }
  };

  const openJw = async () => {
    try {
      const res = await openOfficialBuctWebView(
        snapshot.networkMode === 'webvpn' ? BUCT_WEBVPN_URL : BUCT_JWGLXT_URL,
        '北化教务管理系统', snapshot.networkMode);
      if (res.authenticated) await handleSyncAll(true);
    } catch {
      actions.triggerToast('无法打开教务系统，请检查当前网络', 'amber');
    }
  };

  const handleRefreshMeol = async () => {
    setRefreshingMeol(true);
    triggerSensory('tick');
    try {
      const res = await refreshBuctMeolOnly();
      triggerSensory('confirm');
      actions.triggerToast(res.message, 'emerald');
    } catch (err) {
      actions.triggerToast(
        err instanceof Error ? err.message : '北化在线刷新失败，请先完成登录',
        'amber',
      );
    } finally {
      setRefreshingMeol(false);
    }
  };

  const isHwAlreadyInVault = (hw: BuctHomeworkItem): boolean =>
    Boolean(pushedIds[hw.id]) ||
    workspace.materials.some(
      (m) =>
        !m.archived &&
        ((m.rawText && m.rawText.includes(hw.title) && m.rawText.includes(hw.courseName)) ||
          (m.title.includes(hw.courseName) && m.title.includes(hw.title.slice(0, 10)))),
    );

  const isNoticeAlreadyInVault = (notice: BuctNoticeItem): boolean =>
    Boolean(pushedIds[notice.id]) ||
    workspace.materials.some(
      (m) => !m.archived && Boolean(m.rawText?.includes(notice.title) || m.title.includes(notice.title.slice(0, 14))),
    );

  const handlePushHomeworkToDeck = async (hw: BuctHomeworkItem) => {
    if (isHwAlreadyInVault(hw)) {
      actions.triggerToast('该条作业已在资料匣与审阅队列中', 'cyan');
      return;
    }
    triggerSensory('confirm');
    setPushedIds((prev) => ({ ...prev, [hw.id]: true }));
    await actions.parseTextIntake(
      `【北化在线${hw.kind === 'online-test' ? '在线测验' : '待交作业'}】${hw.courseName} - ${hw.title}\n截止时间：${hw.deadline || '见北化在线平台'}\n来源：course.buct.edu.cn/meol`,
      '北化在线 MEOL',
      null,
      undefined,
      { courseCode: hw.courseName.slice(0, 12) },
    );
  };

  const handlePushNoticeToDeck = async (notice: BuctNoticeItem) => {
    if (isNoticeAlreadyInVault(notice)) {
      actions.triggerToast('该条通知已在资料匣与待办队列中', 'cyan');
      return;
    }
    triggerSensory('confirm');
    setPushedIds((prev) => ({ ...prev, [notice.id]: true }));
    await actions.parseTextIntake(
      `【${notice.courseName}通知】${notice.title}\n发布日期：${notice.date || '近期'}`,
      notice.source === 'jwglxt' ? '北化教务通知' : '北化在线通知',
      null,
      undefined,
      { courseCode: notice.courseName.slice(0, 12) },
    );
  };

  const handlePushAllHomeworks = async () => {
    const pending = snapshot.homeworks.filter((h) => !isHwAlreadyInVault(h)).slice(0, 5);
    if (pending.length === 0) {
      actions.triggerToast('当前待交作业均已推入 UniX 审阅队列与任务账本', 'cyan');
      return;
    }
    triggerSensory('confirm');
    for (const hw of pending) {
      await handlePushHomeworkToDeck(hw);
    }
  };

  const handleAddExamToTimeline = (exam: BuctExamItem) => {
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
    const id = ['buct-exam', exam.name, exam.date, exam.startTime].join('|');
    const title = `【${exam.type || '考试'}】${exam.name}`;
    const existing = workspace.courses.find(
      (course) =>
        course.id === id ||
        (course.courseCode === 'EXAM' &&
          course.title === title &&
          course.weekday === resolved.weekday &&
          course.start === exam.startTime),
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
      teacher: exam.seatNo ? `座位号 ${exam.seatNo}` : '北化教务考务',
      room: exam.location || '考场待定',
      weekday: resolved.weekday,
      start: exam.startTime,
      end: endTime,
      weeks: resolved.weeks,
      tone: 'soft',
      courseCode: 'EXAM',
    });
    triggerSensory('confirm');
  };

  const handleToggleNetworkMode = () => {
    const nextMode = snapshot.networkMode === 'direct' ? 'webvpn' : 'direct';
    setBuctNetworkMode(nextMode);
    triggerSensory('tick');
    actions.triggerToast(
      nextMode === 'webvpn'
        ? '已切换至校外 WebVPN 模式（w.buct.edu.cn）'
        : '已切换至校内外公网直连模式',
      'cyan',
    );
  };

  const handleLogoutBuct = async () => {
    await logoutBuctPortal();
    triggerSensory('dismiss');
    actions.triggerToast('已清除本机北化教务与北化在线会话', 'amber');
  };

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
      ? auth.user?.displayName || (cleanStudentNo ? `北化 ${cleanStudentNo}` : '北化同学')
      : snapshot.awaitingData ? '北化教务' : '北化同学（未绑定）');
  const heroStudentNo =
    cleanStudentNo || (snapshot.connected ? '统一认证已连' : '点击登录绑定');

  return (
    <motion.section
      data-testid="buct-campus-page"
      initial={reducedMotion ? false : { opacity: 0.74, scale: 0.982, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      style={{
        transformOrigin: navDir > 0 ? '92% 36%' : navDir < 0 ? '8% 36%' : '50% 36%',
      }}
      className="flex flex-1 flex-col gap-3 px-4 pt-1 pb-dock-safe"
    >
      {/* 1. Hero Student Identity Monolith Card */}
      <div
        data-testid="buct-hero-card"
        className="kinetic-glass-strong relative overflow-hidden rounded-monolith border border-specular-border-hot p-4 shadow-monolith"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-14 right-0 h-36 w-36 rounded-full opacity-35"
          style={{
            background: 'radial-gradient(circle, rgba(6,182,212,0.5), transparent 70%)',
          }}
        />

        <div className="relative z-10 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-surface/75 px-2.5 py-1 text-[10.5px] font-medium text-on-surface">
            <FlaskConical className="h-3.5 w-3.5 text-cyan-aurora" />
            北京化工大学 · 正方 + 北化在线
          </span>

          <button
            type="button"
            data-testid="buct-session-pill"
            onClick={() => requestOpenBuctLogin()}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium transition-colors ${
              snapshot.connected
                ? 'border-emerald-aurora/45 bg-emerald-aurora/15 text-emerald-aurora'
                : 'border-secondary/45 bg-secondary/15 text-amber-gold hover:border-cyan-aurora/60'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                snapshot.connected ? 'bg-emerald-aurora animate-pulse' : 'bg-secondary'
              }`}
            />
            {snapshot.connected
              ? snapshot.demoMode
                ? '预览已连 · 双平台'
                : '教务已连接'
              : snapshot.awaitingData ? '查看登录状态' : '点击登录绑定'}
          </button>
        </div>

        <div className="relative z-10 mt-3 flex items-baseline justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2
              data-testid="buct-hero-name"
              className="truncate font-display text-xl font-bold tracking-tight text-on-surface"
            >
              {heroDisplayName}
            </h2>
            <span
              data-testid="buct-hero-student-no"
              className="shrink-0 font-mono text-xs text-on-surface-variant tabular-nums"
            >
              {heroStudentNo}
            </span>
          </div>
          {(snapshot.connected || snapshot.awaitingData) && (
            <button
              type="button"
              onClick={() => void handleLogoutBuct()}
              aria-label="退出北化绑定"
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-on-surface-muted hover:text-primary"
            >
              <LogOut className="h-3 w-3" />
              解绑
            </button>
          )}
        </div>

        <p className="relative z-10 mt-0.5 truncate text-xs text-on-surface-variant">
          {[snapshot.profile.college, snapshot.profile.major, snapshot.profile.className]
            .filter(Boolean)
            .join(' · ') || '北京化工大学 · 昌平 / 朝阳双校区'}
        </p>

        {/* Network Mode Quick Toggle Strip */}
        <div className="relative z-10 mt-2.5 flex items-center justify-between gap-2 rounded-full border border-white/10 bg-surface/65 px-3 py-1.5 text-[10.5px]">
          <button
            type="button"
            data-testid="buct-hero-net-toggle"
            onClick={handleToggleNetworkMode}
            className="flex min-w-0 items-center gap-1.5 truncate text-on-surface-variant hover:text-cyan-aurora"
          >
            {snapshot.networkMode === 'webvpn' ? (
              <Globe className="h-3.5 w-3.5 shrink-0 text-amber-gold" />
            ) : (
              <Wifi className="h-3.5 w-3.5 shrink-0 text-cyan-aurora" />
            )}
            <span className="truncate">
              {snapshot.networkMode === 'webvpn'
                ? '校外 WebVPN · 切直连'
                : '校园网直连 · 切 WebVPN'}
            </span>
          </button>
          {snapshot.lastSyncedAt && (
            <span className="shrink-0 font-mono text-[9.5px] text-cyan-aurora">
              {snapshot.lastSyncedAt}
            </span>
          )}
        </div>

        {/* Action Row */}
        <div className="relative z-10 mt-3 grid grid-cols-5 gap-2">
          <button
            type="button"
            data-testid="buct-sync-all-btn"
            disabled={syncingAll}
            onClick={() => void handleSyncAll()}
            className="col-span-3 inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-aurora to-emerald-aurora px-3 py-2.5 text-xs font-bold text-surface shadow-[0_10px_24px_-8px_rgba(6,182,212,0.55)] transition-transform active:scale-95 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            {syncingAll
              ? '读取教务中...'
              : snapshot.connected
                ? '一键同步课表与作业'
                : snapshot.awaitingData ? '重试同步课表' : '登录北化同步课表'}
          </button>

          <button
            type="button"
            data-testid="buct-meol-web-btn"
            onClick={() =>
              void openOfficialBuctWebView(
                snapshot.networkMode === 'webvpn' ? BUCT_WEBVPN_URL : BUCT_MEOL_URL,
                '北京化工大学 · 北化在线 MEOL',
                snapshot.networkMode,
              )
            }
            className="col-span-2 inline-flex items-center justify-center gap-1 rounded-full border border-white/15 bg-surface/75 px-2.5 py-2.5 text-xs font-medium text-on-surface transition-colors hover:border-cyan-aurora/50 hover:text-cyan-aurora active:scale-95"
          >
            <span>北化在线</span>
            <ExternalLink className="h-3.5 w-3.5 opacity-80" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-on-surface-variant">{snapshot.scheduleMessage || (snapshot.connected ? snapshot.semesterName : snapshot.awaitingData ? '正在尝试沿用上次登录' : '登录一次，有效期内自动同步')}</span>
        <button type="button" disabled={syncingAll} onClick={() => void openJw()}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-aurora/40 px-3 py-2 text-cyan-aurora">
          北化教务管理系统 <ExternalLink className="h-3 w-3" />
        </button>
      </div>

      {(snapshot.scheduleMessage || snapshot.awaitingData) && (
        <p className="text-[11px] leading-relaxed text-on-surface-variant">
          若课表未更新，点「北化教务管理系统」，打开「信息查询 → 个人课表查询」，看到课表后点「完成并同步」。无需先解绑。
        </p>
      )}
      {/* 2. 2x2 Kinetic Telemetry Bento Grid */}
      <div data-testid="buct-telemetry-bento" className="grid grid-cols-2 gap-2.5">
        {/* Card 1: GPA */}
        <div className="kinetic-glass relative overflow-hidden rounded-folio border border-white/15 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-on-surface-variant">平均绩点 GPA</span>
            <BarChart3 className="h-4 w-4 text-cyan-aurora" />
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
          <p className="mt-1.5 truncate font-mono text-[10px] text-on-surface-muted tabular-nums">
            累计已修 {snapshot.totalCredits} 学分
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
          <p className="mt-1.5 truncate font-mono text-[10px] text-on-surface-muted">
            {snapshot.grades.length} 门 · 正方实时统计
          </p>
        </div>

        {/* Card 3: BUCT Online (MEOL) Pending Homeworks + 1-Tap Push to Review Deck */}
        <div
          data-testid="buct-hw-kpi-card"
          className="kinetic-glass relative flex flex-col justify-between overflow-hidden rounded-folio border border-primary/35 p-3.5"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-on-surface-variant">待交作业 DDL</span>
              <button
                type="button"
                data-testid="buct-refresh-meol-btn"
                disabled={refreshingMeol}
                onClick={() => void handleRefreshMeol()}
                aria-label="刷新北化在线作业"
                className="flex h-6 w-6 items-center justify-center rounded-full border border-primary/40 bg-primary/15 text-primary transition-transform active:scale-90 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${refreshingMeol ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 font-display">
              <span className="text-2xl font-bold tracking-tight text-on-surface tabular-nums">
                <RollingNumber value={String(snapshot.homeworks.length)} />
              </span>
              <span className="text-xs text-on-surface-variant">项待交</span>
            </div>
            <p className="mt-1 truncate text-[10.5px] text-primary">
              {urgentHomework
                ? `最近：${urgentHomework.courseName}`
                : '当前暂无未交作业'}
            </p>
          </div>

          <div className="mt-2.5 border-t border-white/10 pt-2">
            <button
              type="button"
              data-testid="buct-push-all-hw-btn"
              onClick={() => void handlePushAllHomeworks()}
              className="flex w-full items-center justify-between gap-1 rounded-xl border border-primary/35 bg-primary/15 px-2 py-1 font-mono text-[10px] font-semibold text-primary hover:bg-primary/20"
            >
              <span className="truncate">同步作业至审阅</span>
              <Send className="h-2.5 w-2.5 shrink-0" />
            </button>
          </div>
        </div>

        {/* Card 4: Next Exam Countdown */}
        <div
          data-testid="buct-next-exam-card"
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
              {nextExam ? `${nextExam.name} · ${nextExam.type || '考试'}` : snapshot.examMessage ? '请核对教务考试信息' : '近期暂无未考安排'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab('campus');
              triggerSensory('tick');
            }}
            className="mt-2.5 flex w-full flex-col gap-0.5 border-t border-white/10 pt-2 text-left text-[10px] text-on-surface-muted hover:text-cyan-aurora"
          >
            {nextExam ? (
              <>
                <span className="truncate font-mono text-cyan-aurora tabular-nums">
                  {nextExam.date.slice(5) || '日期待定'} · {nextExam.startTime || '待定'}{nextExam.endTime && '–' + nextExam.endTime}
                  {nextExam.seatNo ? ` · ${nextExam.seatNo}座` : ''}
                </span>
                <span className="truncate">{nextExam.location}</span>
              </>
            ) : (
              <span className="truncate font-mono text-cyan-aurora">查看考试与作息 ›</span>
            )}
          </button>
        </div>
      </div>

      {/* 3. Prism Draggable Liquid-Glass BUCT Student Info Showcase */}
      <PrismSegmentedControl<BuctInfoTab>
        testId="buct-info-tabs"
        ariaLabel="北化学生信息专栏"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { value: 'meol', label: `作业通知 (${snapshot.homeworks.length})`, testId: 'buct-tab-meol' },
          { value: 'grades', label: '成绩与绩点', testId: 'buct-tab-grades' },
          { value: 'campus', label: `考试作息 (${upcomingExams.length})`, testId: 'buct-tab-campus' },
        ]}
      />

      {/* Tab 1: BUCT Online (MEOL) Homeworks & Course Notices */}
      {activeTab === 'meol' && (
        <div data-testid="buct-meol-panel" className="space-y-2.5">
          {snapshot.meolStatusMessage && (
            <div className="rounded-2xl border border-secondary/45 bg-secondary/15 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-gold">
              {snapshot.meolStatusMessage}
            </div>
          )}

          {snapshot.homeworks.map((hw) => {
            const leftDays = daysUntilDate(hw.deadline);
            const urgent = leftDays !== null && leftDays <= 2;
            const pushed = isHwAlreadyInVault(hw);
            return (
              <article
                key={hw.id}
                className={`kinetic-glass rounded-folio border p-3.5 ${
                  urgent ? 'border-primary/45' : 'border-white/15'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
                          hw.kind === 'online-test'
                            ? 'border-secondary/45 bg-secondary/15 text-amber-gold'
                            : 'border-cyan-aurora/40 bg-cyan-aurora/15 text-cyan-aurora'
                        }`}
                      >
                        {hw.kind === 'online-test' ? '在线测验' : '待交作业'}
                      </span>
                      <span className="truncate text-[11px] font-medium text-on-surface-variant">
                        {hw.courseName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void openOfficialBuctWebView(
                          hw.sourceUrl || BUCT_MEOL_URL,
                          `${hw.courseName} · 北化在线`,
                          snapshot.networkMode,
                        )
                      }
                      className="mt-1.5 text-left text-sm font-bold leading-snug text-on-surface transition-colors hover:text-cyan-aurora"
                    >
                      {hw.title}
                    </button>
                    <p className="mt-1 flex items-center gap-1 font-mono text-[10.5px] text-on-surface-muted tabular-nums">
                      <Clock className="h-3 w-3 shrink-0 text-primary" />
                      截止：{hw.deadline || '见北化在线详情'}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    {leftDays !== null && (
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          urgent
                            ? 'border-primary/45 bg-primary/15 text-primary'
                            : 'border-emerald-aurora/40 bg-emerald-aurora/15 text-emerald-aurora'
                        }`}
                      >
                        {leftDays < 0 ? '已逾期' : leftDays === 0 ? '今日截止' : `剩 ${leftDays} 天`}
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid="buct-push-hw-btn"
                      onClick={() => void handlePushHomeworkToDeck(hw)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium transition-colors ${
                        pushed
                          ? 'border-emerald-aurora/45 bg-emerald-aurora/15 text-emerald-aurora'
                          : 'border-cyan-aurora/40 bg-cyan-aurora/15 text-cyan-aurora hover:bg-cyan-aurora/20'
                      }`}
                    >
                      <BookOpenCheck className="h-3 w-3" />
                      {pushed ? '已入审阅' : '推入审阅'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {snapshot.homeworks.length === 0 && (
            <div className="rounded-folio border border-dashed border-white/15 bg-surface/50 px-4 py-5 text-center text-xs text-on-surface-variant">
              当前暂无未提交的北化在线作业，点击「一键同步课表与作业」即可刷新。
            </div>
          )}

          {/* Course & Academic Notices */}
          {snapshot.notices.length > 0 && (
            <div className="kinetic-glass space-y-2 rounded-folio border border-white/15 p-3.5">
              <strong className="flex items-center gap-1.5 text-xs text-on-surface">
                <BellRing className="h-3.5 w-3.5 text-amber-gold" />
                上课与教务通知
              </strong>
              {snapshot.notices.map((notice) => (
                <div
                  key={notice.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-surface/70 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium leading-snug text-on-surface">
                      {notice.title}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-on-surface-muted">
                      {notice.courseName} · {notice.date || '近期发布'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handlePushNoticeToDeck(notice)}
                    className="shrink-0 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-cyan-aurora hover:border-cyan-aurora/45"
                  >
                    {isNoticeAlreadyInVault(notice) ? '已入队列' : '记待办'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Zhengfang Grades */}
      {activeTab === 'grades' && (
        <div data-testid="buct-grades-panel" className="space-y-2.5">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-on-surface-muted" />
            <input
              type="search"
              value={gradeQuery}
              onChange={(e) => setGradeQuery(e.target.value)}
              placeholder="搜索课程名、课号或学期..."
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
                    <h3 className="truncate text-sm font-bold text-on-surface">{item.name}</h3>
                    <span className="shrink-0 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-on-surface-variant tabular-nums">
                      {item.credits.toFixed(1)} 学分
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-on-surface-variant">
                    {[item.nature, item.teacher].filter(Boolean).join(' · ') || item.courseId}
                  </p>
                </div>

                <div className="shrink-0 text-right font-mono tabular-nums">
                  <span className="text-lg font-bold text-on-surface">{item.score}</span>
                  {item.gp !== null && (
                    <span className="ml-1 text-xs font-semibold text-cyan-aurora">
                      · {item.gp.toFixed(1)}
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-on-surface-muted">
                <span>{item.courseId}</span>
                <span>{item.semesterLabel}</span>
              </div>
            </article>
          ))}

          {filteredGrades.length === 0 && (
            <div className="rounded-folio border border-dashed border-white/15 bg-surface/50 px-4 py-6 text-center text-xs text-on-surface-variant">
              暂无匹配的正方成绩记录。
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Exams + BUCT 13-Section Bell Table + Official Quick Portals */}
      {activeTab === 'campus' && (
        <div data-testid="buct-campus-panel" className="space-y-3">
          {snapshot.examMessage && <p role="status" className="text-xs text-amber-gold">{snapshot.examMessage}</p>}
          {!exams.length && !snapshot.examMessage && (
            <p className="text-xs text-on-surface-variant">
              {snapshot.connected ? '还没有考试安排，可同步或在教务系统的「考试信息查询」中核对。' : '登录北化教务后查看考试安排。'}
            </p>
          )}
          {exams.map((exam) => {
            const leftDays = daysUntilDate(exam.date, now);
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
                        {exam.type}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1 font-mono text-[11px] text-cyan-aurora tabular-nums">
                      <Clock className="h-3 w-3 shrink-0" />
                      {exam.date || '日期待定'} · {exam.startTime || '时间待定'}{exam.endTime && '–' + exam.endTime}
                    </p>
                    {exam.originalTime && (
                      <p className="mt-1 break-words text-[11px] text-amber-gold">教务原文 · {exam.originalTime}</p>
                    )}
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-on-surface-variant">
                      <MapPin className="h-3 w-3 shrink-0 text-primary" />
                      <span className="truncate">
                        {exam.location}
                        {exam.seatNo ? ` · 座位 ${exam.seatNo}` : ''}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="rounded-full border border-primary/45 bg-primary/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary">
                      {exam.finished
                        ? '已结束'
                        : leftDays !== null && leftDays >= 0
                          ? leftDays === 0
                            ? '今天开考'
                            : `${leftDays} 天后`
                          : '待考'}
                    </span>
                    {!exam.finished && exam.date && exam.startTime && exam.endTime && (
                      <button
                        type="button"
                        onClick={() => handleAddExamToTimeline(exam)}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-aurora/40 bg-emerald-aurora/15 px-2 py-0.5 text-[10px] font-medium text-emerald-aurora"
                      >
                        <CalendarPlus className="h-3 w-3" />
                        入课表
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          {/* BUCT 13-Section Standard Bell Schedule */}
          <div className="kinetic-glass space-y-2.5 rounded-folio border border-white/15 p-3.5">
            <div className="flex items-center justify-between">
              <strong className="text-xs text-on-surface">北京化工大学 13 节标准作息表</strong>
              <span className="font-mono text-[10px] text-cyan-aurora">昌平 / 朝阳通用</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono text-[10.5px] tabular-nums">
              {BUCT_SECTIONS.map((slot) => (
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

          {/* Official Quick Portals */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { label: '正方教务', url: BUCT_JWGLXT_URL, mode: snapshot.networkMode },
                { label: '北化在线', url: BUCT_MEOL_URL, mode: snapshot.networkMode },
                { label: 'WebVPN', url: BUCT_WEBVPN_URL, mode: 'webvpn' as const },
              ] as const
            ).map((entry) => (
              <button
                key={entry.label}
                type="button"
                onClick={() =>
                  entry.url === BUCT_JWGLXT_URL ? void openJw() : void openOfficialBuctWebView(entry.url, `北京化工大学 · ${entry.label}`, entry.mode)
                }
                className="kinetic-glass flex items-center justify-center gap-1 rounded-2xl border border-white/15 py-2.5 text-[11px] font-medium text-on-surface hover:border-cyan-aurora/45 hover:text-cyan-aurora"
              >
                <span>{entry.label}</span>
                <ExternalLink className="h-3 w-3 opacity-75" />
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="flex items-center justify-center gap-1.5 pb-1 text-[10px] text-on-surface-muted">
        <ShieldCheck className="h-3 w-3 text-emerald-aurora" />
        <span>非北化官方应用 · 认证与数据同步均在设备端直连完成</span>
      </p>
    </motion.section>
  );
}
