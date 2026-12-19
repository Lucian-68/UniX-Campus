import http from 'node:http';
import { getFreePort } from './helpers.mjs';

const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>UniX × AURA Spatial Chronometer V2</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100dvh;
      background-color: #07090F;
      color: #F8FAFC;
      font-family: 'Noto Sans SC', system-ui, -apple-system, sans-serif;
      overflow-x: hidden;
      -webkit-font-smoothing: antialiased;
    }
    button, input, textarea, select, a {
      font-family: inherit;
      max-width: 100%;
    }
    button { cursor: pointer; }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    input, textarea, select {
      background: rgba(15, 23, 42, 0.78);
      color: #F8FAFC;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 10px;
      padding: 8px 10px;
      font-size: 13px;
      width: 100%;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    .tabular-nums { font-variant-numeric: tabular-nums; }
    .liquid-glass {
      background: rgba(17, 22, 34, 0.72);
      backdrop-filter: blur(16px) saturate(165%);
      -webkit-backdrop-filter: blur(16px) saturate(165%);
      border: 1px solid rgba(255, 255, 255, 0.14);
    }
    .liquid-glass-strong {
      background: rgba(25, 32, 49, 0.86);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      border: 1px solid rgba(255, 255, 255, 0.22);
    }
    @keyframes auraSpecularSweep {
      0% { transform: translateX(-120%) skewX(-18deg); opacity: 0; }
      30% { opacity: 0.45; }
      100% { transform: translateX(220%) skewX(-18deg); opacity: 0; }
    }
    .specular-sweep { animation: auraSpecularSweep 6.4s cubic-bezier(0.22, 1, 0.36, 1) infinite; }
    @keyframes auraPhotonBeam {
      0% { transform: translateY(0px); opacity: 0; }
      20% { opacity: 1; }
      85% { opacity: 0.95; }
      100% { transform: translateY(220px); opacity: 0; }
    }
    .photon-beam { animation: auraPhotonBeam 3.4s linear infinite; }
    @keyframes auraLaserSweep {
      0% { transform: translateX(-110%); opacity: 0; }
      25% { opacity: 0.85; }
      75% { opacity: 0.85; }
      100% { transform: translateX(240%); opacity: 0; }
    }
    .laser-sweep { animation: auraLaserSweep 3.8s ease-in-out infinite; }
    @keyframes auraRadarSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    .radar-spin { animation: auraRadarSpin 28s linear infinite; }
    @keyframes auraEqPulse {
      0%, 100% { transform: scaleY(0.35); opacity: 0.55; }
      50% { transform: scaleY(1); opacity: 1; }
    }
    .eq-bar { transform-origin: bottom; animation: auraEqPulse 1.4s ease-in-out infinite; }
    @keyframes auraMarchingDash { to { stroke-dashoffset: -28; } }
    .marching-dash { animation: auraMarchingDash 1.8s linear infinite; }
    @media (prefers-reduced-motion: reduce) {
      .specular-sweep, .photon-beam, .laser-sweep, .radar-spin, .eq-bar, .marching-dash {
        animation-play-state: paused !important;
      }
    }
    .bg-emerald-aurora\\/15 {
      background: rgba(16, 185, 129, 0.15) !important;
      border-color: rgba(16, 185, 129, 0.55) !important;
    }
    .completed { text-decoration: line-through; opacity: 0.65; }
    .line-through { text-decoration: line-through; }
    .shell {
      position: relative;
      max-width: 390px;
      margin: 0 auto;
      min-height: 100dvh;
      padding: 12px 16px 96px;
      overflow-x: hidden;
    }
    .pill-btn {
      border-radius: 9999px;
      padding: 6px 12px;
      font-size: 12px;
      border: 1px solid rgba(255,255,255,0.16);
      background: rgba(255,255,255,0.06);
      color: #F8FAFC;
    }
    .primary-btn {
      border-radius: 12px;
      padding: 8px 12px;
      font-size: 13px;
      font-weight: 600;
      border: 1px solid rgba(56, 189, 248, 0.4);
      background: rgba(14, 165, 233, 0.24);
      color: #F8FAFC;
    }
    .danger-btn {
      border-radius: 12px;
      padding: 8px 12px;
      font-size: 13px;
      border: 1px solid rgba(244, 63, 94, 0.45);
      background: rgba(244, 63, 94, 0.18);
      color: #FDA4AF;
    }
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 60;
      background: rgba(7, 9, 15, 0.82);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 12px;
    }
    .modal-card {
      width: 100%;
      max-width: 366px;
      max-height: 88dvh;
      overflow-y: auto;
      border-radius: 20px;
      padding: 16px;
    }
    .profile-signature {
      display: block;
      max-width: 100%;
      color: #CBD5E1;
      font-size: 14px;
      overflow-wrap: anywhere;
    }
    .darkroom-paper {
      background-color: #FAF8F4;
      color: #181A20;
      border-radius: 18px;
      padding: 16px;
      width: 100%;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .toast-wrap {
      position: fixed;
      top: 56px;
      left: 12px;
      right: 12px;
      z-index: 80;
      pointer-events: none;
      display: flex;
      justify-content: center;
    }
    .bottom-dock {
      position: fixed;
      left: 0;
      right: 0;
      margin: 0 auto;
      max-width: 366px;
      bottom: 12px;
      z-index: 40;
      border-radius: 9999px;
      padding: 6px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }
    .dock-tab {
      flex: 1;
      border: none;
      background: transparent;
      color: #94A3B8;
      border-radius: 9999px;
      padding: 7px 4px;
      font-size: 11px;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
    }
    .dock-tab.active {
      background: rgba(56, 189, 248, 0.22);
      color: #F8FAFC;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div id="app"></div>
  <script>
  (function () {
    const STORAGE_PREFIX = 'unix.local.v1:';
    const META_PREFIX = 'unix.aura.meta.v1:';
    const DEFAULT_SEMESTER_START = '2026-09-07';
    const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const DAY_ID_SLUGS = ['mon-01', 'tue-02', 'wed-03', 'thu-04', 'fri-05', 'sat-06', 'sun-07'];
    const LEGACY_SEED_IDS = new Set([
      'course-1', 'course-2', 'course-3', 'course-4',
      'material-1', 'material-2', 'material-3', 'material-4',
      'folder-course', 'folder-notice', 'folder-personal',
      'task-1', 'task-2', 'task-3',
    ]);

    function defaultProposals() {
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
          courseId: 'aura-course-cs',
          materialId: 'aura-mat-cs-dp',
          weekday: 5,
          startTime: '10:00',
          endTime: '11:40',
        },
      ];
    }

    function defaultCourses() {
      return [
        { id: 'aura-course-math', title: '实变函数 · 测度与可测函数', teacher: '周致远', room: '教二 208', weekday: 2, start: '10:00', end: '11:40', weeks: '1-20 周', courseCode: 'MATH 108' },
        { id: 'aura-course-econ', title: '宏观经济学 · 期中考试', teacher: '张衡', room: '主楼阶梯 B102', weekday: 4, start: '14:00', end: '16:00', weeks: '1-20 周', courseCode: 'ECON 302' },
        { id: 'aura-course-cs', title: '算法导论 · 动态规划实验', teacher: '陈明轩', room: '计算机实验中心 302', weekday: 4, start: '14:30', end: '16:05', weeks: '1-20 周', courseCode: 'CS 204' },
        { id: 'aura-course-stat', title: '随机过程与概率建模', teacher: '林若曦', room: '教二 301', weekday: 5, start: '09:00', end: '10:35', weeks: '1-20 周', courseCode: 'STAT 211' },
      ];
    }

    function defaultFolders() {
      return [
        { id: 'aura-folder-core', name: '核心大纲与讲义', created: '2026-09-07', archived: false },
        { id: 'aura-folder-exam', name: '考务通知与 OCR 扫描', created: '2026-09-10', archived: false },
      ];
    }

    function defaultMaterials() {
      return [
        {
          id: 'aura-mat-macro',
          title: '宏观经济学_2026秋_完整教学大纲.pdf',
          fileName: '宏观经济学_2026秋_完整教学大纲.pdf',
          courseCode: 'ECON 302',
          type: '课程',
          status: '待确认',
          archived: false,
          folderId: 'aura-folder-core',
          detail: '第14周周四 14:00 期中考试 B102，闭卷形式，涵盖 IS-LM 模型与菲利普斯曲线推导。',
          highlightSnippet: '3. 原定第14周周四 19:00 期中测验，因教室统筹现调整至周四 14:00–16:00，地点变更为 主楼阶梯 B102，请各位同学提前 15 分钟携带校园卡入场核验。',
          highlightPage: 'P.01',
          linkedChangeLabel: '宏观经济学 · 期中考试提前',
          linkedTime: '14:00',
          linkedLocation: '主楼阶梯 B102',
          confidence: 98,
          gradingWeights: [
            { label: '平时研读与随堂测验', weight: '25%' },
            { label: '期中闭卷笔试 (B102)', weight: '35%', highlight: true },
            { label: '期末综合论文答辩', weight: '40%' },
          ],
          taNote: '点击琥珀色激光高亮段落可直接微调并回写时间轴',
        },
        {
          id: 'aura-mat-cs-dp',
          title: 'CS204_Lab05_动态规划实验指南.pdf',
          fileName: 'CS204_Lab05_动态规划实验指南.pdf',
          courseCode: 'CS 204',
          type: '文件',
          status: '待确认',
          archived: false,
          folderId: 'aura-folder-core',
          detail: '如与学院统考冲突，实验课可顺延至周五 10:00-11:40 平行班席位。',
          highlightSnippet: '2. 若同学所修其他主干课程恰逢第14周周四下午期中统考，可免审批直接顺延至周五 10:00–11:40 平行实验席位。',
          highlightPage: 'P.01',
          linkedChangeLabel: '算法导论 · 动态规划实验顺延',
          linkedTime: '周五 10:00',
          linkedLocation: '计算机实验中心 302',
          confidence: 96,
          gradingWeights: [
            { label: '阶段性作业与实验', weight: '40%' },
            { label: '期中/核心测验', weight: '30%', highlight: true },
            { label: '期末综合考核', weight: '30%' },
          ],
          taNote: '点击琥珀色激光高亮段落可直接微调并回写时间轴',
        },
        {
          id: 'aura-mat-stat-markov',
          title: 'STAT211_Ch04_Markov链讲义.pdf',
          fileName: 'STAT211_Ch04_Markov链讲义.pdf',
          courseCode: 'STAT 211',
          type: '文件',
          status: '已归档',
          archived: false,
          folderId: 'aura-folder-core',
          detail: '第4次书面作业延后至 12月6日 23:59 前提交至 Canvas。',
          highlightSnippet: '3. 原定周五提交的第4次书面作业，顺延至周日 12月6日 23:59 截止提交至 Canvas，请附上完整矩阵幂运算过程。',
          highlightPage: 'P.01',
          linkedChangeLabel: '随机过程 · 作业 #4 延后提交',
          linkedTime: '12/06',
          linkedLocation: 'Canvas · 23:59 截止',
          confidence: 97,
          gradingWeights: [
            { label: '阶段性作业与实验', weight: '40%' },
            { label: '期中/核心测验', weight: '30%', highlight: true },
            { label: '期末综合考核', weight: '30%' },
          ],
          taNote: '点击琥珀色激光高亮段落可直接微调并回写时间轴',
        },
        {
          id: 'aura-mat-math-scan',
          title: 'MATH108_考场调整与考点扫描.jpg',
          fileName: 'MATH108_考场调整与考点扫描.jpg',
          courseCode: 'MATH 108',
          type: '通知',
          status: '待确认',
          archived: false,
          folderId: 'aura-folder-exam',
          detail: '实变函数期中答疑及考场由原 教二 208 变更为 教三 105。',
          highlightSnippet: '2. 【紧急变更】因教二阶梯教室检修，本周所有实变函数合班考前串讲与测验场地由 教二 208 统一变更为 教三 105。',
          highlightPage: 'P.01',
          linkedChangeLabel: '实变函数 · 考场换至教三 105',
          linkedTime: '教三 105',
          linkedLocation: '教学三楼 105',
          confidence: 99,
          gradingWeights: [
            { label: '阶段性作业与实验', weight: '40%' },
            { label: '期中/核心测验', weight: '30%', highlight: true },
            { label: '期末综合考核', weight: '30%' },
          ],
          taNote: '点击琥珀色激光高亮段落可直接微调并回写时间轴',
        },
      ];
    }

    function defaultTasks() {
      return [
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
    }

    function defaultDiffs() {
      return [
        { id: 'aura-diff-math-room', title: '实变函数 · 期中教室变更', fromValue: '教二 208', toValue: '教三 105', timestampLabel: '刚刚解析 · 99%', confidence: 99, status: 'pending' },
        { id: 'aura-diff-stat-hw', title: '随机过程作业 #4 截止提交', toValue: '12月6日 23:59', timestampLabel: 'Canvas 自动对齐', confidence: 97, status: 'synced' },
      ];
    }

    function parseLocalDate(value) {
      const m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(String(value || '').trim());
      if (!m) return null;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      return Number.isNaN(d.getTime()) ? null : d;
    }

    function semesterWeekForDate(semesterStart, date) {
      const start = parseLocalDate(semesterStart);
      if (!start) return 13;
      const cd = (v) => Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()) / 86400000;
      return Math.floor((cd(date) - cd(start)) / 7) + 1;
    }

    function weekDates(weekOffset, semesterStart) {
      const start = parseLocalDate(semesterStart) || new Date(2026, 8, 7);
      start.setDate(start.getDate() + weekOffset * 7);
      return WEEKDAYS.map((weekday, idx) => {
        const d = new Date(start);
        d.setDate(start.getDate() + idx);
        return { d, weekday, weekdayIndex: idx + 1, id: DAY_ID_SLUGS[idx] };
      });
    }

    const state = {
      booting: true,
      authStatus: 'checking',
      authTab: 'login',
      authError: '',
      authDisplayName: '',
      authEmail: '',
      authOtp: '',
      authPassword: '',
      showPassword: false,
      otpCountdown: 0,
      otpTimer: null,
      user: null,
      guestProfile: {
        id: 0,
        email: 'guest@unix.local',
        displayName: '本地访客',
        school: 'UniX 离线空间',
        major: 'AURA Chronometer',
        signature: '以空间经纬，校准每一刻学业秩序',
        avatarDataUrl: '',
      },
      courses: [],
      folders: [],
      materials: [],
      tasks: [],
      semesterStart: DEFAULT_SEMESTER_START,
      notificationOn: true,
      proposals: [],
      totalProposals: 0,
      resolvedCount: 0,
      healedNodeIds: [],
      darkroomEdits: {},
      diffs: [],
      activeDayId: 'thu-04',
      weekOffset: 12,
      weekendWindow: false,
      activeFolioId: 'aura-mat-macro',
      vaultCourseFilter: 'ALL',
      vaultQuery: '',
      darkroomZoom: 125,
      darkroomEditing: false,
      darkroomDraft: '',
      darkroomLightboxOpen: false,
      portalMode: 'planner',
      showPicker: false,
      selectedDocIds: [],
      plannerPrompt: '请帮我拆解出需要完成的事项和截止时间',
      plannerDraft: null,
      plannerError: '',
      chatInput: '',
      chatMessages: [],
      chatError: '',
      intakeProcessing: false,
      intakeLabel: '',
      intakeError: '',
      intakePasteOpen: false,
      intakeText: '',
      intakeFolderId: 'none',
      intakeController: null,
      profileOpen: false,
      profileEditMode: false,
      profileError: '',
      profileDraft: null,
      deckEditOpen: false,
      deckEditTime: '',
      deckEditLocation: '',
      dragDx: 0,
      taskLedgerOpen: false,
      taskTab: 'open',
      archiveConfirmTaskId: null,
      feedbackTaskId: null,
      feedbackEmoji: '',
      feedbackComment: '',
      addCourseOpen: false,
      courseFormError: '',
      courseDetailId: null,
      importModalOpen: false,
      importError: '',
      importWarnings: [],
      importPreview: null,
      semesterModalOpen: false,
      semesterDraft: DEFAULT_SEMESTER_START,
      semesterViewYear: 2026,
      semesterViewMonth: 8,
      notifModalOpen: false,
      folderModalMode: null,
      folderTargetId: null,
      folderNameDraft: '',
      folderDeleteId: null,
      materialModalId: null,
      materialFolderDraft: 'unfiled',
      materialDeleteConfirm: false,
      toast: null,
      toastTimer: null,
    };

    function currentUserId() {
      if (state.authStatus === 'authenticated' && state.user && state.user.id != null) {
        return String(state.user.id);
      }
      return 'guest-local';
    }

    function applyDefaultsForMode(isGuest) {
      if (isGuest) {
        state.courses = defaultCourses();
        state.materials = defaultMaterials();
        state.folders = defaultFolders();
        state.tasks = defaultTasks();
        state.proposals = defaultProposals();
        state.totalProposals = state.proposals.length;
        state.diffs = defaultDiffs();
        state.activeFolioId = 'aura-mat-macro';
      } else {
        state.courses = [];
        state.materials = [];
        state.folders = [];
        state.tasks = [];
        state.proposals = [];
        state.totalProposals = 0;
        state.diffs = [];
        state.activeFolioId = '';
      }
      state.semesterStart = DEFAULT_SEMESTER_START;
      state.notificationOn = true;
      state.resolvedCount = 0;
      state.healedNodeIds = [];
      state.darkroomEdits = {};
      state.activeDayId = 'thu-04';
      const wk = semesterWeekForDate(DEFAULT_SEMESTER_START, new Date());
      state.weekOffset = Math.max(0, Math.min(19, wk - 1));
      state.selectedDocIds = state.materials.slice(0, 2).map((m) => m.id);
    }

    function loadWorkspaceFromStorage(userId, isGuest) {
      applyDefaultsForMode(isGuest);
      try {
        const raw = localStorage.getItem(STORAGE_PREFIX + encodeURIComponent(String(userId).trim()));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (
            parsed &&
            typeof parsed === 'object' &&
            !Array.isArray(parsed) &&
            String(parsed.userId) === String(userId).trim() &&
            parsed.hydrated === true &&
            parsed.data &&
            Array.isArray(parsed.data.courses) &&
            Array.isArray(parsed.data.materials) &&
            Array.isArray(parsed.data.folders) &&
            Array.isArray(parsed.data.tasks) &&
            typeof parsed.data.semesterStart === 'string' &&
            typeof parsed.data.notificationOn === 'boolean'
          ) {
            if (parsed.version === 2) {
              state.courses = parsed.data.courses;
              state.materials = parsed.data.materials;
              state.folders = parsed.data.folders;
              state.tasks = parsed.data.tasks;
              state.semesterStart = parsed.data.semesterStart;
              state.notificationOn = parsed.data.notificationOn;
            } else if (parsed.version === 1) {
              const keep = (arr) => arr.filter((x) => !LEGACY_SEED_IDS.has(String(x && x.id)));
              state.courses = keep(parsed.data.courses);
              state.materials = keep(parsed.data.materials);
              state.folders = keep(parsed.data.folders);
              state.tasks = keep(parsed.data.tasks);
              state.semesterStart = parsed.data.semesterStart;
              state.notificationOn = parsed.data.notificationOn;
              saveWorkspaceToStorage();
            }
          }
        }
      } catch {}

      try {
        const metaRaw = localStorage.getItem(META_PREFIX + encodeURIComponent(String(userId).trim()));
        if (metaRaw) {
          const meta = JSON.parse(metaRaw);
          if (Array.isArray(meta.proposals)) state.proposals = meta.proposals;
          if (typeof meta.totalInitialProposals === 'number') state.totalProposals = meta.totalInitialProposals;
          if (typeof meta.resolvedCount === 'number') state.resolvedCount = meta.resolvedCount;
          if (Array.isArray(meta.healedNodeIds)) state.healedNodeIds = meta.healedNodeIds;
          if (meta.darkroomEdits) state.darkroomEdits = meta.darkroomEdits;
          if (Array.isArray(meta.reconcileDiffs)) state.diffs = meta.reconcileDiffs;
          if (meta.activeDayId) state.activeDayId = meta.activeDayId;
          if (meta.activeFolioId !== undefined) state.activeFolioId = meta.activeFolioId;
          if (meta.profile) {
            if (state.authStatus === 'authenticated' && state.user) {
              state.user = Object.assign({}, state.user, meta.profile);
            } else {
              state.guestProfile = Object.assign({}, state.guestProfile, meta.profile);
            }
          }
        }
      } catch {}

      const wk = semesterWeekForDate(state.semesterStart, new Date());
      state.weekOffset = Math.max(0, Math.min(19, wk - 1));
      state.selectedDocIds = state.materials.filter((m) => !m.archived).slice(0, 2).map((m) => m.id);
    }

    function saveWorkspaceToStorage() {
      const uid = currentUserId();
      try {
        localStorage.setItem(STORAGE_PREFIX + encodeURIComponent(uid), JSON.stringify({
          version: 2,
          userId: uid,
          savedAt: new Date().toISOString(),
          hydrated: true,
          data: {
            courses: state.courses,
            materials: state.materials,
            folders: state.folders,
            tasks: state.tasks,
            semesterStart: state.semesterStart,
            notificationOn: state.notificationOn,
          },
        }));
        localStorage.setItem(META_PREFIX + encodeURIComponent(uid), JSON.stringify({
          proposals: state.proposals,
          totalInitialProposals: state.totalProposals,
          resolvedCount: state.resolvedCount,
          healedNodeIds: state.healedNodeIds,
          darkroomEdits: state.darkroomEdits,
          reconcileDiffs: state.diffs,
          activeDayId: state.activeDayId,
          activeFolioId: state.activeFolioId,
          profile: activeProfile(),
        }));
      } catch {}
    }

    function activeProfile() {
      return state.authStatus === 'authenticated' && state.user ? state.user : state.guestProfile;
    }

    function showToast(message, tone) {
      if (state.toastTimer) clearTimeout(state.toastTimer);
      state.toast = { message, tone: tone || 'cyan' };
      render();
      state.toastTimer = setTimeout(() => {
        state.toast = null;
        render();
      }, 3200);
    }

    function friendlyAuthMessage(raw) {
      if (!raw || /NullPointerException|Internal Server Error|Exception|500/i.test(raw)) {
        return '认证服务暂时不可用，请稍后重试；如果验证码已过期，请重新发送。';
      }
      return raw;
    }

    function getRoute() {
      const h = (window.location.hash || '#/').replace(/^#/, '') || '/';
      if (h.startsWith('/timeline')) return { name: 'timeline', path: h };
      if (h.startsWith('/vault')) return { name: 'vault', path: h };
      if (h.startsWith('/reader/')) return { name: 'reader', path: h, id: decodeURIComponent(h.slice('/reader/'.length)) };
      if (h.startsWith('/portal')) return { name: 'portal', path: h };
      if (h === '/' || h === '') return { name: 'review', path: '/' };
      return { name: 'fallback', path: h };
    }

    function navigate(hashPath) {
      window.location.hash = hashPath;
    }

    function escapeHtml(s) {
      return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function parseTimeMins(t) {
      const m = /^(\\d{1,2}):(\\d{2})$/.exec(String(t || '').trim());
      if (!m) return null;
      return Number(m[1]) * 60 + Number(m[2]);
    }

    function parseWeekRange(weeksStr) {
      const m = /(\\d+)\\s*(?:-|至|~)\\s*(\\d+)/.exec(String(weeksStr || ''));
      if (!m) return [1, 20];
      return [Number(m[1]), Number(m[2])];
    }

    function buildTimelineDays() {
      const dates = weekDates(state.weekOffset, state.semesterStart);
      const today = new Date();
      const todayKey = today.getFullYear() + '-' + today.getMonth() + '-' + today.getDate();
      const currentWeekNum = state.weekOffset + 1;

      return dates.map((info) => {
        const { d, weekday, weekdayIndex, id: dayId } = info;
        const dateKey = d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
        const isToday = dateKey === todayKey;
        const activeCourses = state.courses
          .filter((c) => {
            if (Number(c.weekday) !== weekdayIndex) return false;
            const [ws, we] = parseWeekRange(c.weeks);
            return currentWeekNum >= ws && currentWeekNum <= we;
          })
          .slice()
          .sort((a, b) => (parseTimeMins(a.start) || 0) - (parseTimeMins(b.start) || 0));

        const nodes = [];
        const consumed = new Set();
        activeCourses.forEach((c) => {
          if (consumed.has(c.id)) return;
          const s = parseTimeMins(c.start) ?? 540;
          const e = parseTimeMins(c.end) ?? s + 90;
          const overlapping = activeCourses.find((o) => {
            if (o.id === c.id || consumed.has(o.id)) return false;
            const os = parseTimeMins(o.start) ?? 0;
            const oe = parseTimeMins(o.end) ?? os + 90;
            return s < oe && os < e;
          });
          let conflictBranch = null;
          if (overlapping) {
            consumed.add(overlapping.id);
            const branchId = 'conflict-' + dayId + '-' + c.id + '-' + overlapping.id;
            const resolved = state.healedNodeIds.includes(branchId);
            conflictBranch = {
              id: branchId,
              title: '冲突：' + overlapping.title.split('·')[0].trim(),
              originalTime: overlapping.start + ' - ' + overlapping.end,
              suggestedTime: '周五 10:00',
              suggestedDayId: 'fri-05',
              suggestedStart: '10:00',
              suggestedEnd: '11:40',
              conflictCourseId: overlapping.id,
              resolved,
            };
          }
          nodes.push({
            id: 'node-' + dayId + '-' + c.id,
            courseId: c.id,
            start: c.start,
            end: c.end,
            durationMins: Math.max(30, e - s),
            title: c.title,
            location: c.room || '教室待定',
            courseCode: c.courseCode || 'COURSE',
            statusLabel: conflictBranch && !conflictBranch.resolved ? '存在冲突分叉' : '已排入子午线',
            conflictBranch,
          });
        });
        const hasUnresolved = nodes.some((n) => n.conflictBranch && !n.conflictBranch.resolved);
        const suffix = isToday ? '今日脉络' : nodes.length > 0 ? '日程已校准' : '自由呼吸窗';
        return {
          id: dayId,
          weekday,
          weekdayIndex,
          dayNum: String(d.getDate()).padStart(2, '0'),
          dateLabel: (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + weekday + ' · ' + suffix,
          syncRate: hasUnresolved ? '96%' : '100%',
          nodes,
        };
      });
    }

    function filteredMaterials() {
      const q = state.vaultQuery.trim().toLowerCase();
      return state.materials.filter((m) => {
        if (state.vaultCourseFilter === 'ARCHIVED') {
          if (!m.archived) return false;
        } else {
          if (m.archived) return false;
          if (state.vaultCourseFilter === 'UNFILED' && m.folderId !== null) return false;
          else if (state.vaultCourseFilter.startsWith('FOLDER:')) {
            if (m.folderId !== state.vaultCourseFilter.slice(7)) return false;
          } else if (state.vaultCourseFilter !== 'ALL' && state.vaultCourseFilter !== 'UNFILED') {
            if (m.courseCode !== state.vaultCourseFilter) return false;
          }
        }
        if (!q) return true;
        return [m.title, m.fileName, m.courseCode, m.detail, m.highlightSnippet, m.taNote].some((x) =>
          String(x || '').toLowerCase().includes(q),
        );
      });
    }

    function auroraBackgroundForRoute(routeName) {
      if (routeName === 'timeline') return 'radial-gradient(circle at 38% 30%, rgba(16, 185, 129, 0.24), transparent 58%)';
      if (routeName === 'vault') return 'radial-gradient(circle at 52% 28%, rgba(245, 166, 35, 0.22), transparent 56%)';
      if (routeName === 'portal') return 'radial-gradient(circle at 50% 28%, rgba(6, 182, 212, 0.24), transparent 56%)';
      return 'radial-gradient(circle at 46% 32%, rgba(255, 94, 58, 0.28), transparent 58%)';
    }

    function renderAuthGate() {
      const isReg = state.authTab === 'register';
      return \`
        <div class="modal-backdrop" role="presentation">
          <div class="modal-card liquid-glass-strong" role="dialog" aria-modal="true" data-testid="auth-gate-modal">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
              <div>
                <div style="font-size:16px;font-weight:700;">接入空间工作台</div>
                <div style="font-size:12px;color:#94A3B8;">UNIX · AURA V2</div>
              </div>
              <button type="button" class="pill-btn" data-testid="guest-entry-btn" id="btn-guest-entry">免登本地体验</button>
            </div>
            <div style="display:flex;gap:8px;margin-bottom:12px;">
              <button type="button" class="pill-btn" style="flex:1;\${!isReg ? 'background:rgba(56,189,248,0.22);border-color:rgba(56,189,248,0.5);' : ''}" data-testid="auth-login-tab" id="tab-login">邮箱登录</button>
              <button type="button" class="pill-btn" style="flex:1;\${isReg ? 'background:rgba(56,189,248,0.22);border-color:rgba(56,189,248,0.5);' : ''}" data-testid="auth-register-tab" id="tab-register">注册新账号</button>
            </div>
            \${state.authError ? '<div role="alert" style="margin-bottom:10px;padding:8px 10px;border-radius:10px;background:rgba(244,63,94,0.18);color:#FDA4AF;font-size:12px;">' + escapeHtml(state.authError) + '</div>' : ''}
            <form id="auth-form" style="display:flex;flex-direction:column;gap:10px;" novalidate>
              \${isReg ? '<div><label style="font-size:12px;color:#CBD5E1;">显示名称</label><input name="displayName" id="auth-displayname-input" value="' + escapeHtml(state.authDisplayName) + '" placeholder="例如：林同学" /></div>' : ''}
              <div>
                <label style="font-size:12px;color:#CBD5E1;">校园 / 个人邮箱</label>
                <input name="email" id="auth-email-input" type="email" value="\${escapeHtml(state.authEmail)}" placeholder="name@example.com" />
              </div>
              \${isReg ? \`
                <div style="display:flex;gap:8px;align-items:flex-end;">
                  <div style="flex:1;">
                    <label style="font-size:12px;color:#CBD5E1;">邮箱验证码</label>
                    <input name="verificationCode" id="otp-input" maxlength="6" value="\${escapeHtml(state.authOtp)}" placeholder="6 位数字" />
                  </div>
                  <button type="button" class="pill-btn" id="btn-send-code" \${state.otpCountdown > 0 ? 'disabled' : ''}>
                    \${state.otpCountdown > 0 ? state.otpCountdown + 's' : '发送验证码'}
                  </button>
                </div>\` : ''}
              <div>
                <label style="font-size:12px;color:#CBD5E1;">密码</label>
                <div style="display:flex;gap:6px;align-items:center;">
                  <input name="password" id="auth-pwd-input" type="\${state.showPassword ? 'text' : 'password'}" value="\${escapeHtml(state.authPassword)}" placeholder="至少 8 位密码" style="flex:1;" />
                  <button type="button" class="pill-btn" id="btn-toggle-pwd" aria-label="\${state.showPassword ? '隐藏密码' : '显示密码'}">\${state.showPassword ? '隐藏' : '显示'}</button>
                </div>
              </div>
              <button type="submit" class="primary-btn">\${isReg ? '注册并进入' : '登录空间工作台'}</button>
            </form>
          </div>
        </div>
      \`;
    }

    function renderProfileSheet() {
      if (!state.profileOpen) return '';
      const prof = activeProfile();
      const draft = state.profileDraft || prof;
      const isGuest = state.authStatus === 'guest';
      return \`
        <div class="modal-backdrop" role="presentation">
          <section class="modal-card liquid-glass-strong" role="dialog" aria-modal="true" data-testid="profile-sheet">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <div style="font-size:15px;font-weight:700;">\${state.profileEditMode ? '编辑个人资料' : '空间身份与提醒'}</div>
              <button type="button" class="pill-btn" id="btn-close-profile">关闭</button>
            </div>
            \${state.profileError ? '<div role="alert" style="margin-bottom:8px;padding:8px;border-radius:10px;background:rgba(244,63,94,0.2);color:#FDA4AF;font-size:12px;">' + escapeHtml(state.profileError) + '</div>' : ''}
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
              <img src="\${escapeHtml(prof.avatarDataUrl || '')}" alt="\${escapeHtml(prof.displayName)}" style="width:44px;height:44px;border-radius:9999px;object-fit:cover;background:rgba(56,189,248,0.25);" />
              <div style="min-width:0;flex:1;">
                <div style="font-weight:700;">\${escapeHtml(prof.displayName)}</div>
                <div style="font-size:11px;color:#94A3B8;">\${isGuest ? '本地访客' : '云端已连'} · \${escapeHtml(prof.school || '未设置')} · \${escapeHtml(prof.major || '未设置')}</div>
              </div>
            </div>
            \${!state.profileEditMode ? \`
              <div class="liquid-glass" style="border-radius:12px;padding:10px;margin-bottom:10px;">
                <div class="profile-signature variable-font-hover">\${escapeHtml(prof.signature || '')}</div>
              </div>
              <div class="liquid-glass" style="border-radius:12px;padding:10px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div>
                  <div style="font-size:13px;font-weight:600;">静音校园提醒</div>
                  <div style="font-size:11px;color:#94A3B8;">Web 预览模式 · 安装 APK 后启用原生静音通道</div>
                </div>
                <button type="button" role="switch" id="btn-toggle-notif" class="pill-btn" aria-checked="\${state.notificationOn}" aria-label="\${state.notificationOn ? '关闭静音校园提醒' : '开启静音校园提醒'}">\${state.notificationOn ? '已开启' : '已关闭'}</button>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="primary-btn" id="btn-edit-profile">编辑资料</button>
                <button type="button" class="pill-btn" id="btn-sys-notif">系统设置</button>
                <button type="button" class="danger-btn" id="btn-logout">\${isGuest ? '退出访客' : '退出登录'}</button>
              </div>
            \` : \`
              <form id="profile-edit-form" style="display:flex;flex-direction:column;gap:8px;">
                \${draft.avatarDataUrl ? '<img id="profile-avatar-preview" src="' + escapeHtml(draft.avatarDataUrl) + '" alt="头像预览" style="width:44px;height:44px;border-radius:9999px;object-fit:cover;" />' : ''}
                <label style="font-size:12px;">更换头像<input type="file" name="avatar" id="input-avatar" accept="image/*" /></label>
                <label style="font-size:12px;">显示名称<input name="displayName" value="\${escapeHtml(draft.displayName)}" /></label>
                <label style="font-size:12px;">学校<input name="school" value="\${escapeHtml(draft.school || '')}" /></label>
                <label style="font-size:12px;">专业<input name="major" value="\${escapeHtml(draft.major || '')}" /></label>
                <label style="font-size:12px;">个性签名<input name="signature" maxlength="120" value="\${escapeHtml(draft.signature || '')}" /></label>
                <div style="display:flex;gap:8px;margin-top:4px;">
                  <button type="submit" class="primary-btn" style="flex:1;">保存资料</button>
                  <button type="button" class="pill-btn" id="btn-cancel-profile-edit">取消</button>
                </div>
              </form>
            \`}
          </section>
        </div>
      \`;
    }

    function renderReviewPage() {
      const total = Math.max(state.totalProposals, state.resolvedCount + state.proposals.length);
      const step = state.proposals.length > 0 ? Math.min(total, state.resolvedCount + 1) : total;
      const front = state.proposals[0] || null;
      const openTasks = state.tasks.filter((t) => !t.archived && t.nodes.some((n) => !n.completed));
      const doneTasks = state.tasks.filter((t) => !t.archived && t.nodes.length > 0 && t.nodes.every((n) => n.completed));
      const archTasks = state.tasks.filter((t) => t.archived);
      const visibleTasks = state.taskTab === 'archived' ? archTasks : state.taskTab === 'done' ? doneTasks : openTasks;
      const healedAll = state.healedNodeIds.length > 0;

      return \`
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div class="liquid-glass" data-testid="dynamic-island" style="border-radius:9999px;padding:8px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span class="tabular-nums" style="font-size:12px;font-weight:700;color:#38BDF8;">待审 \${step} / \${total}</span>
            <span style="font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">\${front ? escapeHtml(front.shortIslandTitle) : '审阅流队列已清空'}</span>
            <span style="font-size:11px;color:#34D399;">AI \${front ? front.confidence : 100}%</span>
          </div>

          <div data-testid="swipe-deck-3d" style="position:relative;min-height:255px;">
            \${front ? \`
              <div class="liquid-glass-strong" data-testid="front-review-card" id="front-card" style="position:relative;overflow:hidden;border-radius:20px;padding:16px;transform:translateX(\${state.dragDx}px);transition:transform 0.12s ease;">
                <div class="specular-sweep" style="position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.14),transparent);"></div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <span style="font-size:12px;font-weight:700;color:#38BDF8;">\${escapeHtml(front.courseCode)} · \${escapeHtml(front.categoryLabel)}</span>
                  <span style="font-size:11px;color:#F59E0B;">\${escapeHtml(front.deltaLabel)}</span>
                </div>
                <div style="font-size:16px;font-weight:700;margin-bottom:8px;">\${escapeHtml(front.title)}</div>
                <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;" class="tabular-nums">
                  <span style="text-decoration:line-through;color:#94A3B8;font-size:13px;">\${escapeHtml(front.oldTime)}</span>
                  <span>→</span>
                  <span style="font-size:18px;font-weight:700;color:#34D399;">\${escapeHtml(front.newTime)}</span>
                </div>
                <svg width="100%" height="18" viewBox="0 0 300 18" style="display:block;margin-bottom:6px;">
                  <path d="M 8 14 Q 150 2 292 14" fill="none" stroke="#38BDF8" stroke-width="2" stroke-dasharray="6 4" class="marching-dash" />
                </svg>
                <div style="font-size:13px;color:#E2E8F0;margin-bottom:6px;">📍 \${escapeHtml(front.location)}</div>
                <a href="#/reader/\${escapeHtml(front.folioId)}" style="display:inline-block;font-size:12px;color:#7DD3FC;margin-bottom:12px;text-decoration:underline;">\${escapeHtml(front.sourceLabel)}</a>

                \${state.deckEditOpen ? \`
                  <form id="deck-edit-form" style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;">
                    <input aria-label="修改时间" name="proposalTime" value="\${escapeHtml(state.deckEditTime)}" placeholder="时间" />
                    <input aria-label="修改地点" name="proposalLocation" value="\${escapeHtml(state.deckEditLocation)}" placeholder="地点" />
                    <div style="display:flex;gap:6px;">
                      <button type="submit" class="primary-btn" style="flex:1;">保存</button>
                      <button type="button" class="pill-btn" id="btn-cancel-deck-edit">取消</button>
                    </div>
                  </form>
                \` : ''}

                <div style="display:flex;gap:8px;">
                  <button type="button" class="pill-btn" data-testid="proposal-dismiss-btn" id="btn-dismiss" style="flex:1;">忽略</button>
                  <button type="button" class="pill-btn" data-testid="proposal-edit-btn" id="btn-edit-prop">微调</button>
                  <button type="button" class="primary-btn" data-testid="proposal-confirm-btn" id="btn-confirm" style="flex:1;">右滑入表 · 确认更改 →</button>
                </div>
              </div>
            \` : \`
              <div class="liquid-glass" style="border-radius:20px;padding:20px;text-align:center;">
                <div style="font-size:16px;font-weight:700;margin-bottom:6px;">所有空间变更已对齐</div>
                <div style="font-size:12px;color:#94A3B8;margin-bottom:12px;">全部审阅建议已处理完成</div>
                <div style="display:flex;gap:8px;justify-content:center;">
                  <a href="#/timeline" class="primary-btn" style="text-decoration:none;">前往时光轨 ›</a>
                  <button type="button" class="pill-btn" id="btn-reset-deck">重演示队列</button>
                </div>
              </div>
            \`}
          </div>

          <div class="liquid-glass" data-testid="solar-orbit-telemetry" style="border-radius:16px;padding:12px;">
            <div style="font-size:12px;font-weight:600;margin-bottom:6px;">空间影响遥测 · 24H 太阳轨 · \${healedAll ? '轨道畅通 · 无碰撞' : '存在碰撞预警'}</div>
            <div style="display:flex;justify-content:space-between;font-size:11px;color:#94A3B8;" class="tabular-nums">
              <span>08:00</span><span>14:00</span><span>19:00</span><span>22:00</span>
            </div>
          </div>

          <section class="liquid-glass" aria-label="待办事项账本" style="border-radius:16px;padding:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:13px;font-weight:700;">待办节点账本 (\${openTasks.length} 待办)</span>
              <button type="button" class="pill-btn" data-testid="task-ledger-toggle" aria-expanded="\${state.taskLedgerOpen}" id="btn-toggle-ledger">\${state.taskLedgerOpen ? '收起' : '展开'}</button>
            </div>
            \${state.taskLedgerOpen ? \`
              <div style="margin-top:10px;">
                <div role="tablist" style="display:flex;gap:6px;margin-bottom:8px;">
                  <button type="button" role="tab" aria-selected="\${state.taskTab === 'open'}" class="pill-btn" data-task-tab="open">待处理 (\${openTasks.length})</button>
                  <button type="button" role="tab" aria-selected="\${state.taskTab === 'done'}" class="pill-btn" data-task-tab="done">已完成 (\${doneTasks.length})</button>
                  <button type="button" role="tab" aria-selected="\${state.taskTab === 'archived'}" class="pill-btn" data-task-tab="archived">已归档 (\${archTasks.length})</button>
                </div>
                \${visibleTasks.map((t) => {
                  const allDone = t.nodes.length > 0 && t.nodes.every((n) => n.completed);
                  return \`
                    <article class="liquid-glass" data-task-article="\${escapeHtml(t.id)}" style="border-radius:12px;padding:10px;margin-bottom:8px;">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                        <strong style="font-size:13px;">\${escapeHtml(t.title)}</strong>
                      </div>
                      \${t.feedback ? '<div style="font-size:11px;color:#34D399;margin-top:4px;">' + escapeHtml(t.feedback.emoji + ' ' + t.feedback.label + (t.feedback.comment ? ' · ' + t.feedback.comment : '')) + '</div>' : ''}
                      <div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;">
                        \${t.nodes.map((n) => t.archived ? \`
                          <div style="font-size:12px;color:#94A3B8;">\${escapeHtml(n.label)}</div>
                        \` : \`
                          <label style="display:flex;align-items:center;gap:6px;font-size:12px;" class="\${n.completed ? 'completed' : ''}">
                            <input type="checkbox" style="width:auto;" data-task-id="\${escapeHtml(t.id)}" data-node-id="\${escapeHtml(n.id)}" \${n.completed ? 'checked' : ''} />
                            <span class="\${n.completed ? 'line-through' : ''}">\${escapeHtml(n.label)}</span>
                          </label>
                        \`).join('')}
                      </div>
                      \${!t.archived && allDone ? '<div style="margin-top:6px;text-align:right;"><button type="button" class="pill-btn" data-archive-btn="' + escapeHtml(t.id) + '">归档并写反馈</button></div>' : ''}
                      \${t.archived ? '<div style="margin-top:6px;text-align:right;"><button type="button" class="pill-btn" data-restore-btn="' + escapeHtml(t.id) + '">恢复事项</button></div>' : ''}
                    </article>
                  \`;
                }).join('')}
              </div>
            \` : ''}
          </section>
        </div>
      \`;
    }

    function renderTimelinePage() {
      const days = buildTimelineDays();
      const activeDay = days.find((d) => d.id === state.activeDayId) || days[3] || days[0];
      const nodes = activeDay.nodes;
      const conflictCount = nodes.filter((n) => n.conflictBranch && !n.conflictBranch.resolved).length;
      const totalMins = nodes.reduce((s, n) => s + n.durationMins, 0);
      const visibleDays = state.weekendWindow ? days.slice(Math.max(0, days.length - 5)) : days.slice(0, 5);

      return \`
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <div>
              <div style="font-size:15px;font-weight:700;">\${escapeHtml(activeDay.dateLabel)}</div>
              <div style="font-size:12px;color:#34D399;">SYNC \${activeDay.syncRate}</div>
            </div>
            <div style="display:flex;gap:4px;align-items:center;">
              <button type="button" class="pill-btn" aria-label="上一周" id="btn-prev-week" \${state.weekOffset <= 0 ? 'disabled' : ''}>‹</button>
              <select aria-label="选择周次" id="select-week" style="width:auto;padding:4px 8px;">
                \${Array.from({ length: 20 }, (_, i) => '<option value="' + i + '" ' + (state.weekOffset === i ? 'selected' : '') + '>第 ' + (i + 1) + ' 周</option>').join('')}
              </select>
              <button type="button" class="pill-btn" aria-label="下一周" id="btn-next-week" \${state.weekOffset >= 19 ? 'disabled' : ''}>›</button>
            </div>
          </div>

          <div class="liquid-glass" data-testid="orbital-date-wheel" style="border-radius:16px;padding:8px;display:flex;gap:4px;">
            \${visibleDays.map((d) => \`
              <button type="button" data-day-id="\${d.id}" aria-pressed="\${d.id === activeDay.id}" class="pill-btn \${d.id === activeDay.id ? 'bg-emerald-aurora/15' : ''}" style="flex:1;padding:6px 4px;text-align:center;">
                <div style="font-size:10px;color:#94A3B8;">\${d.weekday}</div>
                <div style="font-size:13px;font-weight:700;" class="tabular-nums">\${d.dayNum}</div>
              </button>
            \`).join('')}
          </div>
          <div style="display:flex;justify-content:flex-end;gap:6px;">
            <button type="button" class="pill-btn" id="btn-win-weekdays">周一–周五</button>
            <button type="button" class="pill-btn" id="btn-win-weekend">含周六日</button>
          </div>

          <div class="liquid-glass" data-testid="course-load-ribbon" style="border-radius:16px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:11px;color:#94A3B8;">今日课荷</div>
              <div style="font-size:15px;font-weight:700;" class="tabular-nums">\${(totalMins / 60).toFixed(1)}h</div>
            </div>
            <div style="font-size:12px;color:\${conflictCount > 0 ? '#FDA4AF' : '#34D399'};">
              \${conflictCount > 0 ? conflictCount + ' 冲突' : '0 冲突 · 已平滑'}
            </div>
          </div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="primary-btn" data-testid="add-course-btn" id="btn-add-course">添课</button>
            <button type="button" class="pill-btn" data-testid="import-schedule-btn" id="btn-import-schedule">导入</button>
            <button type="button" class="pill-btn" data-testid="semester-settings-btn" id="btn-semester-settings" aria-label="学期设置">学期</button>
            <button type="button" class="pill-btn" id="btn-open-notif-feed" aria-label="打开课程与待办提醒动态">提醒</button>
          </div>

          <div class="liquid-glass" data-testid="meridian-spine" style="position:relative;border-radius:16px;padding:12px 12px 12px 24px;overflow:hidden;">
            <div class="photon-beam" style="position:absolute;left:10px;top:8px;width:3px;height:48px;border-radius:4px;background:#34D399;"></div>
            \${nodes.length === 0 ? '<div style="font-size:12px;color:#94A3B8;padding:12px 0;">全天自由呼吸窗口</div>' : nodes.map((n) => \`
              <div class="liquid-glass" style="border-radius:12px;padding:10px;margin-bottom:8px;cursor:pointer;" data-course-id="\${escapeHtml(n.courseId)}">
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
                  <span class="tabular-nums" style="color:#38BDF8;">\${escapeHtml(n.start)} - \${escapeHtml(n.end)}</span>
                  <span style="color:#34D399;">\${escapeHtml(n.statusLabel)}</span>
                </div>
                <div style="font-size:14px;font-weight:700;margin:3px 0;">\${escapeHtml(n.title)}</div>
                <div style="font-size:12px;color:#94A3B8;">\${escapeHtml(n.location)}</div>
                \${n.conflictBranch && !n.conflictBranch.resolved ? \`
                  <div style="margin-top:8px;padding-top:8px;border-top:1px dashed rgba(244,63,94,0.4);">
                    <svg width="100%" height="18" viewBox="0 0 260 18"><path d="M 4 14 C 70 2, 190 2, 254 14" fill="none" stroke="#F43F5E" stroke-width="2" stroke-dasharray="6 4" class="marching-dash"/></svg>
                    <button type="button" class="primary-btn" data-testid="heal-conflict-btn" data-heal-day="\${escapeHtml(activeDay.id)}" data-heal-node="\${escapeHtml(n.id)}" style="width:100%;margin-top:4px;">一键挪至周五 10:00</button>
                  </div>
                \` : ''}
                \${n.conflictBranch && n.conflictBranch.resolved ? '<div style="margin-top:6px;font-size:11px;color:#34D399;">冲突支线已愈合：已平移至 周五 10:00</div>' : ''}
              </div>
            \`).join('')}
          </div>
        </div>
      \`;
    }

    function renderVaultPage() {
      const list = filteredMaterials();
      const active = list.find((m) => m.id === state.activeFolioId) || list[list.length - 1] || null;
      const activeFolios = state.materials.filter((m) => !m.archived);
      const unfiledCount = activeFolios.filter((m) => !m.folderId).length;
      const archivedCount = state.materials.filter((m) => m.archived).length;
      const codes = Array.from(new Set(activeFolios.map((m) => m.courseCode).filter(Boolean)));
      const quickJump = activeFolios.slice(0, 2);

      return \`
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;gap:8px;align-items:center;">
            <input data-testid="vault-search-input" id="vault-search" value="\${escapeHtml(state.vaultQuery)}" placeholder="检索课程大纲、公式摘要或原件..." style="flex:1;" />
            <button type="button" class="pill-btn" data-testid="create-folder-btn" id="btn-create-folder" aria-label="新建资料文件夹">新建</button>
          </div>

          <div class="no-scrollbar" style="display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;">
            <button type="button" class="pill-btn" data-course-orb="ALL">全部 (\${activeFolios.length})</button>
            \${codes.map((code) => '<button type="button" class="pill-btn" data-course-orb="' + escapeHtml(code) + '">' + escapeHtml(code) + '</button>').join('')}
            <button type="button" class="pill-btn" data-course-orb="UNFILED">未归档 (\${unfiledCount})</button>
            <button type="button" class="pill-btn" data-course-orb="ARCHIVED">已归档 (\${archivedCount})</button>
          </div>

          \${state.folders.length > 0 ? \`
            <div class="no-scrollbar" style="display:flex;gap:6px;overflow-x:auto;">
              \${state.folders.map((f) => {
                const cnt = activeFolios.filter((m) => m.folderId === f.id).length;
                return \`
                  <div style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">
                    <button type="button" class="pill-btn" data-course-orb="FOLDER:\${escapeHtml(f.id)}">\${escapeHtml(f.name)} \${cnt}</button>
                    <button type="button" class="pill-btn" data-rename-folder="\${escapeHtml(f.id)}" aria-label="重命名文件夹 \${escapeHtml(f.name)}">改</button>
                    <button type="button" class="danger-btn" style="padding:4px 8px;font-size:11px;" data-delete-folder="\${escapeHtml(f.id)}" aria-label="删除文件夹 \${escapeHtml(f.name)}">删</button>
                  </div>
                \`;
              }).join('')}
            </div>
          \` : ''}

          <div data-testid="wallet-folio-fan" style="display:flex;flex-direction:column;gap:8px;">
            \${list.length === 0 ? \`
              <div class="liquid-glass" style="border-radius:16px;padding:16px;text-align:center;font-size:12px;color:#94A3B8;">
                未匹配到符合条件的课程卷宗，请尝试切换光球筛选或前往导入台添加资料。
              </div>
            \` : [...list.filter((m) => !active || m.id !== active.id), ...(active ? [active] : [])].map((m) => {
              const isFront = active && active.id === m.id;
              return \`
                <div class="liquid-glass-strong" data-folio-id="\${escapeHtml(m.id)}" style="position:relative;overflow:hidden;border-radius:16px;padding:12px;cursor:pointer;\${isFront ? 'border-color:rgba(245,158,11,0.65);' : 'opacity:0.86;'}">
                  \${isFront ? '<div class="specular-sweep" style="position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.1),transparent);"></div>' : ''}
                  \${!isFront ? \`
                    <div style="display:flex;justify-content:space-between;font-size:12px;">
                      <span>\${escapeHtml(m.courseCode || 'DOC')} · \${escapeHtml(m.title)}</span>
                    </div>
                  \` : \`
                    <div style="font-size:10px;color:#F5A623;">\${m.archived ? 'ARCHIVED FOLIO' : 'ACTIVE FOLIO'}</div>
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <h2 style="margin:2px 0;font-size:18px;">\${escapeHtml(m.courseCode || 'DOC')}</h2>
                      <button type="button" class="pill-btn" data-open-mat-modal="\${escapeHtml(m.id)}" aria-label="整理或管理 \${escapeHtml(m.fileName || m.title)}">整理</button>
                    </div>
                    <div style="font-size:13px;font-weight:600;">\${escapeHtml(m.fileName || m.title)}</div>
                    <div style="font-size:11px;color:#94A3B8;margin:4px 0;">\${escapeHtml(m.highlightPage || 'P.01')} · 原文溯源高亮</div>
                    <div style="font-size:12px;color:#E2E8F0;margin-bottom:8px;">\${escapeHtml(m.highlightSnippet || m.detail)}</div>
                    <a href="#/reader/\${escapeHtml(m.id)}" class="primary-btn" data-testid="open-darkroom-btn" style="display:inline-block;text-decoration:none;">在暗房精读中打开</a>
                  \`}
                </div>
              \`;
            }).join('')}
          </div>

          <div class="liquid-glass" data-testid="constellation-map" style="border-radius:16px;padding:12px;">
            <div style="font-size:12px;font-weight:700;">\${activeFolios.length} 卷宗 · \${activeFolios.length * 3} 日程已锚定</div>
          </div>

          <div class="liquid-glass" data-testid="ocr-quick-jump" style="border-radius:16px;padding:12px;display:flex;gap:6px;flex-wrap:wrap;">
            \${quickJump.map((f) => '<a href="#/reader/' + escapeHtml(f.id) + '" class="pill-btn" style="text-decoration:none;">' + escapeHtml((f.courseCode || 'DOC') + ' · ' + (f.highlightPage || 'P.01')) + '</a>').join('')}
          </div>
        </div>
      \`;
    }

    function renderDarkroomPage(id) {
      const folio = state.materials.find((m) => m.id === id);
      if (!folio) {
        return \`
          <div data-testid="darkroom-not-found" style="display:flex;flex-direction:column;gap:14px;padding:16px 0;">
            <a href="#/vault" class="pill-btn" style="align-self:flex-start;text-decoration:none;">返回资料匣</a>
            <div class="liquid-glass-strong" style="border-radius:18px;padding:24px;text-align:center;">
              <h1 style="font-size:16px;margin:0 0 8px;">未找到该档案原件</h1>
              <p style="font-size:12px;color:#94A3B8;margin:0 0 14px;">卷宗标识「\${escapeHtml(id)}」不存在或已被移除。</p>
              <a href="#/vault" class="primary-btn" style="display:inline-block;text-decoration:none;">返回资料匣</a>
            </div>
          </div>
        \`;
      }

      const fontSize = state.darkroomZoom === 125 ? '12.5px' : '11px';
      return \`
        <div style="display:flex;flex-direction:column;gap:12px;padding-bottom:24px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <a href="#/vault" class="pill-btn" style="text-decoration:none;">返回资料匣</a>
            <button type="button" class="pill-btn" data-testid="darkroom-zoom-btn" id="btn-darkroom-zoom" aria-label="切换阅读字号缩放">\${state.darkroomZoom}%</button>
          </div>
          <article class="darkroom-paper" data-testid="darkroom-sheet">
            <div style="font-size:11px;color:#64748B;">\${escapeHtml(folio.courseCode || 'ARCHIVE')}</div>
            <h1 style="font-size:16px;margin:4px 0 8px;">\${escapeHtml(folio.title)}</h1>
            \${folio.imageDataUrl ? \`
              <div style="margin-bottom:8px;">
                <button type="button" class="pill-btn" id="btn-open-lightbox-1" style="background:#E2E8F0;color:#181A20;">放大查验</button>
                <button type="button" id="btn-open-lightbox-2" aria-label="打开原始附件大图" style="display:block;border:none;background:none;padding:0;margin-top:6px;">
                  <img src="\${escapeHtml(folio.imageDataUrl)}" alt="原始扫描附件" style="max-height:120px;border-radius:8px;" />
                </button>
              </div>
            \` : ''}
            <div style="font-size:\${fontSize};line-height:1.65;">
              <div data-testid="darkroom-highlight" style="position:relative;overflow:hidden;padding:10px;border-radius:10px;background:rgba(245,158,11,0.16);border-left:3px solid #D97706;margin-bottom:10px;">
                <div class="laser-sweep" style="position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,transparent,rgba(245,158,11,0.35),transparent);"></div>
                \${state.darkroomEditing ? \`
                  <form id="darkroom-edit-form" style="margin-bottom:8px;display:flex;flex-direction:column;gap:6px;">
                    <textarea aria-label="编辑光学高亮段落" id="darkroom-edit-textarea" style="background:#FFFFFF;color:#181A20;border:1px solid #CBD5E1;min-height:70px;">\${escapeHtml(state.darkroomDraft)}</textarea>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="pill-btn" id="btn-cancel-calibrate" style="color:#181A20;background:#E2E8F0;">取消</button>
                      <button type="submit" class="primary-btn" style="background:#D97706;color:#FFFFFF;">保存修订</button>
                    </div>
                  </form>
                \` : '<p style="margin:0;">' + escapeHtml(folio.highlightSnippet || folio.detail) + '</p>'}
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
                  <button type="button" class="pill-btn" data-testid="darkroom-calibrate-btn" id="btn-calibrate" style="background:#FFFBEB;color:#92400E;border-color:#F59E0B;">校准文字</button>
                  <span style="font-size:11px;font-weight:700;color:#B45309;">AI 溯源 · \${folio.confidence || 97}%</span>
                </div>
              </div>
              <div style="font-weight:700;margin-bottom:4px;">考核权重与进度表</div>
              <div style="display:flex;flex-direction:column;gap:4px;margin-bottom:8px;">
                \${(folio.gradingWeights || [{ label: '平时研读与随堂测验', weight: '25%' }, { label: '期中闭卷笔试 (B102)', weight: '35%' }, { label: '期末综合论文答辩', weight: '40%' }]).map((g) => '<div style="display:flex;justify-content:space-between;border-bottom:1px solid #E5E7EB;padding:2px 0;"><span>' + escapeHtml(g.label) + '</span><span>' + escapeHtml(g.weight) + '</span></div>').join('')}
              </div>
              <div style="font-size:11px;color:#475569;">助教批注：\${escapeHtml(folio.taNote || '点击琥珀色激光高亮段落可直接微调并回写时间轴')}</div>
            </div>
          </article>

          <div class="liquid-glass-strong" data-testid="darkroom-inspector-tray" style="margin-top:-24px;border-radius:16px;padding:12px;">
            <div style="font-size:12px;color:#94A3B8;margin-bottom:6px;">\${escapeHtml(folio.linkedChangeLabel || '日程锚点')} · \${escapeHtml(folio.linkedTime || '')} · \${escapeHtml(folio.linkedLocation || '')}</div>
            <div style="display:flex;gap:8px;">
              <a href="#/timeline" class="pill-btn" style="text-decoration:none;">跳转日程</a>
              <button type="button" class="primary-btn" data-testid="darkroom-sync-btn" id="btn-darkroom-sync" style="flex:1;">已验证 · 同步至时光轨</button>
            </div>
          </div>

          \${state.darkroomLightboxOpen ? \`
            <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="原始附件大图预览">
              <div class="modal-card liquid-glass-strong" style="text-align:center;">
                <button type="button" class="pill-btn" id="btn-close-lightbox" aria-label="关闭大图预览" style="margin-bottom:8px;">关闭</button>
                <img src="\${escapeHtml(folio.imageDataUrl)}" alt="原图" style="max-width:100%;max-height:60dvh;border-radius:10px;" />
              </div>
            </div>
          \` : ''}
        </div>
      \`;
    }

    function renderPortalPage() {
      return \`
        <div style="display:flex;flex-direction:column;gap:12px;">
          <input type="file" id="input-intake-file" class="sr-only" aria-label="选择文件上传" accept=".docx,.pdf,.jpg,.jpeg,.png,.webp,.gif,.txt,.md,.markdown" />

          <div class="liquid-glass" style="border-radius:9999px;padding:8px 14px;display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:12px;font-weight:600;">多模态导入台</span>
            \${state.intakeProcessing
              ? '<div style="display:flex;gap:6px;align-items:center;"><span style="font-size:11px;color:#22D3EE;">解析中</span><button type="button" class="danger-btn" style="padding:3px 8px;font-size:11px;" id="btn-cancel-intake">取消</button></div>'
              : '<span style="font-size:11px;color:#34D399;">Store 已就绪</span>'}
          </div>

          <div class="liquid-glass" data-testid="portal-compass-hub" style="border-radius:18px;padding:14px;text-align:center;">
            <svg width="74" height="74" viewBox="0 0 80 80" class="radar-spin" style="display:block;margin:0 auto 8px;">
              <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(6,182,212,0.5)" stroke-width="2" stroke-dasharray="6 4" />
            </svg>
            <div style="display:flex;justify-content:center;gap:6px;font-size:10px;color:#67E8F9;margin-bottom:8px;">
              <span>PDF</span><span>OCR</span><span>DOCX</span>
            </div>
            <button type="button" class="primary-btn" id="btn-compass-upload" style="width:100%;" \${state.intakeProcessing ? 'disabled' : ''}>拖入、拍摄或上传教务通知</button>
            <div style="display:flex;gap:8px;margin-top:8px;">
              <button type="button" class="pill-btn" data-testid="portal-upload-file-btn" id="btn-portal-file" style="flex:1;" \${state.intakeProcessing ? 'disabled' : ''}>上传文件</button>
              <button type="button" class="pill-btn" data-testid="portal-paste-text-btn" id="btn-portal-text" style="flex:1;" \${state.intakeProcessing ? 'disabled' : ''}>粘贴文本</button>
            </div>
          </div>

          \${state.intakeError ? '<div style="padding:8px 12px;border-radius:12px;background:rgba(244,63,94,0.16);color:#FDA4AF;font-size:12px;">' + escapeHtml(state.intakeError) + '</div>' : ''}

          \${state.intakePasteOpen ? \`
            <form id="portal-paste-form" class="liquid-glass-strong" style="border-radius:16px;padding:12px;display:flex;flex-direction:column;gap:8px;">
              <textarea id="input-intake-text" rows="3" placeholder="粘贴教务通知、课程作业要求或考试变更文本...">\${escapeHtml(state.intakeText)}</textarea>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <select aria-label="选择入库文件夹" id="select-intake-folder" style="width:auto;">
                  <option value="none">存入未归档</option>
                  \${state.folders.map((f) => '<option value="' + escapeHtml(f.id) + '">' + escapeHtml(f.name) + '</option>').join('')}
                </select>
                <button type="submit" class="primary-btn" id="btn-submit-paste" \${!state.intakeText.trim() || state.intakeProcessing ? 'disabled' : ''}>解析并入库</button>
              </div>
            </form>
          \` : ''}

          <div class="liquid-glass" data-testid="portal-spectrum-18" style="border-radius:14px;padding:10px;display:flex;align-items:flex-end;justify-content:space-between;height:48px;gap:4px;">
            \${Array.from({ length: 18 }, (_, i) => '<div class="eq-bar" style="flex:1;height:' + (12 + ((i * 7) % 18)) + 'px;background:#22D3EE;border-radius:3px;"></div>').join('')}
          </div>

          <div class="liquid-glass" data-testid="portal-diff-stream" style="position:relative;overflow:hidden;border-radius:16px;padding:12px 12px 12px 22px;">
            <div class="photon-beam" style="position:absolute;left:10px;top:6px;width:3px;height:40px;background:#22D3EE;border-radius:4px;"></div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span style="font-size:12px;font-weight:700;">LIVE RECONCILIATION STREAM (\${state.diffs.length + 1} 节点活跃)</span>
              <a href="#/" style="font-size:12px;color:#38BDF8;">待审阅</a>
            </div>
            \${state.diffs.slice(0, 2).map((d) => \`
              <div style="font-size:12px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
                <strong>\${escapeHtml(d.title)}</strong> · <span style="color:#67E8F9;">\${escapeHtml(d.toValue)}</span>
              </div>
            \`).join('')}
          </div>

          <div class="liquid-glass" style="border-radius:16px;padding:12px;">
            <div style="display:flex;gap:8px;margin-bottom:10px;">
              <button type="button" class="pill-btn" data-testid="planner-mode-tab" id="btn-mode-planner" style="flex:1;\${state.portalMode === 'planner' ? 'background:rgba(6,182,212,0.24);border-color:#22D3EE;' : ''}">规划</button>
              <button type="button" class="pill-btn" data-testid="chat-mode-tab" id="btn-mode-chat" style="flex:1;\${state.portalMode === 'chat' ? 'background:rgba(16,185,129,0.24);border-color:#10B981;' : ''}">对话</button>
            </div>
            <div style="margin-bottom:8px;">
              <button type="button" class="pill-btn" id="btn-toggle-picker">引用卷宗 (\${state.selectedDocIds.length}/\${state.materials.length})</button>
              \${state.showPicker ? \`
                <div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;">
                  \${state.materials.map((m) => \`
                    <button type="button" class="pill-btn" style="text-align:left;" data-pick-mat="\${escapeHtml(m.id)}">\${state.selectedDocIds.includes(m.id) ? '✓ ' : ''}\${escapeHtml(m.title)}</button>
                  \`).join('')}
                </div>
              \` : ''}
            </div>

            \${state.portalMode === 'planner' ? \`
              <form id="planner-form" style="display:flex;flex-direction:column;gap:8px;">
                <textarea id="planner-prompt-input" rows="2" placeholder="输入你想拆解的目标，例如：按时间线提取所有期中考试与作业节点...">\${escapeHtml(state.plannerPrompt)}</textarea>
                <button type="submit" class="primary-btn" id="btn-run-planner" \${state.plannerPrompt.trim() ? '' : 'disabled'}>生成计划草稿</button>
                \${state.plannerError ? '<div style="font-size:12px;color:#FDA4AF;">' + escapeHtml(state.plannerError) + '</div>' : ''}
                \${state.plannerDraft ? \`
                  <div class="liquid-glass-strong" style="border-radius:12px;padding:10px;">
                    <div style="font-size:12px;font-weight:700;margin-bottom:4px;">\${escapeHtml(state.plannerDraft.title)} · DRAFT · \${state.plannerDraft.nodes.length} 节点</div>
                    \${state.plannerDraft.nodes.map((n, i) => '<div style="font-size:12px;">' + (i + 1) + '. ' + escapeHtml(n.name) + ' (' + escapeHtml(n.due) + ')</div>').join('')}
                  </div>
                \` : ''}
              </form>
            \` : \`
              <div style="display:flex;flex-direction:column;gap:8px;">
                <div style="max-height:160px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">
                  \${state.chatMessages.map((m) => '<div style="padding:8px;border-radius:10px;font-size:12px;background:' + (m.role === 'user' ? 'rgba(56,189,248,0.2)' : 'rgba(255,255,255,0.08)') + ';">' + escapeHtml(m.text) + '</div>').join('')}
                </div>
                \${state.chatError ? '<p role="alert" style="font-size:11px;color:#FDA4AF;margin:0;">' + escapeHtml(state.chatError) + '</p>' : ''}
                <form id="chat-form" style="display:flex;gap:6px;">
                  <input id="chat-input" value="\${escapeHtml(state.chatInput)}" placeholder="针对已选资料提问..." />
                  <button type="submit" class="primary-btn" aria-label="发送问题" style="white-space:nowrap;">发送</button>
                </form>
              </div>
            \`}
          </div>
        </div>
      \`;
    }

    function renderModals() {
      let html = renderProfileSheet();

      if (state.archiveConfirmTaskId) {
        html += \`
          <div class="modal-backdrop">
            <div class="modal-card liquid-glass-strong" role="dialog" aria-modal="true">
              <h1 style="font-size:15px;font-weight:700;margin:0 0 6px;">归档这项事项？</h1>
              <div style="font-size:12px;color:#94A3B8;margin-bottom:12px;">所有节点已经完成。归档后会暂停原生提醒调度并转入「已归档」队列。</div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="pill-btn" id="btn-cancel-archive">暂不归档</button>
                <button type="button" class="primary-btn" id="btn-confirm-archive" style="flex:1;">归档并写反馈</button>
              </div>
            </div>
          </div>
        \`;
      }

      if (state.feedbackTaskId) {
        const canSave = Boolean(state.feedbackEmoji) || state.feedbackComment.trim().length > 0;
        html += \`
          <div class="modal-backdrop">
            <form id="feedback-form" class="modal-card liquid-glass-strong" role="dialog" aria-modal="true">
              <h1 style="font-size:15px;font-weight:700;margin:0 0 8px;">归档复盘反馈</h1>
              <div role="radiogroup" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;">
                <label class="pill-btn" style="display:flex;align-items:center;gap:4px;"><input type="radio" name="task-feedback-mood" value="😊" class="sr-only" \${state.feedbackEmoji === '😊' ? 'checked' : ''} /><span>😊 顺利完成</span></label>
                <label class="pill-btn" style="display:flex;align-items:center;gap:4px;"><input type="radio" name="task-feedback-mood" value="🙂" class="sr-only" \${state.feedbackEmoji === '🙂' ? 'checked' : ''} /><span>🙂 还算顺利</span></label>
              </div>
              <textarea name="taskFeedbackComment" id="feedback-comment-input" rows="2" placeholder="例如：下次可提前两天开始整理公式..." style="margin-bottom:10px;">\${escapeHtml(state.feedbackComment)}</textarea>
              <div style="display:flex;gap:8px;">
                <button type="button" class="pill-btn" id="btn-skip-feedback">稍后填写</button>
                <button type="submit" class="primary-btn" id="btn-save-feedback" style="flex:1;" \${canSave ? '' : 'disabled'}>保存反馈</button>
              </div>
            </form>
          </div>
        \`;
      }

      if (state.addCourseOpen) {
        html += \`
          <div class="modal-backdrop">
            <div class="modal-card liquid-glass-strong" role="dialog" aria-modal="true">
              <h1 style="font-size:15px;font-weight:700;margin:0 0 8px;">添加课程至时光轨</h1>
              \${state.courseFormError ? '<p role="alert" style="color:#FDA4AF;font-size:12px;margin-bottom:6px;">' + escapeHtml(state.courseFormError) + '</p>' : ''}
              <form id="add-course-form" style="display:flex;flex-direction:column;gap:8px;" novalidate>
                <input name="courseTitle" placeholder="课程名称" />
                <input name="courseTeacher" placeholder="任课教师" />
                <input name="courseRoom" placeholder="上课地点" />
                <select name="courseWeekday">
                  <option value="1">周一</option><option value="2">周二</option><option value="3">周三</option>
                  <option value="4" selected>周四</option><option value="5">周五</option><option value="6">周六</option><option value="7">周日</option>
                </select>
                <div style="display:flex;gap:6px;">
                  <input type="time" name="courseStart" value="08:00" />
                  <input type="time" name="courseEnd" value="09:40" />
                </div>
                <input name="courseWeeks" value="1-16 周" placeholder="1-16 周" />
                <div style="display:flex;gap:8px;">
                  <button type="button" class="pill-btn" id="btn-close-add-course">取消</button>
                  <button type="submit" class="primary-btn" style="flex:1;">保存课程</button>
                </div>
              </form>
            </div>
          </div>
        \`;
      }

      if (state.courseDetailId) {
        const c = state.courses.find((x) => x.id === state.courseDetailId);
        if (c) {
          html += \`
            <div class="modal-backdrop">
              <div class="modal-card liquid-glass-strong" role="dialog" aria-modal="true">
                <h1 style="font-size:15px;font-weight:700;margin:0 0 6px;">\${escapeHtml(c.title)}</h1>
                <div style="font-size:12px;color:#CBD5E1;margin-bottom:4px;">任课教师：\${escapeHtml(c.teacher || '未填写')}</div>
                <div style="font-size:12px;color:#CBD5E1;margin-bottom:4px;">教室地点：\${escapeHtml(c.room || '未填写')}</div>
                <div style="font-size:12px;color:#CBD5E1;margin-bottom:12px;">时间窗口：\${escapeHtml(c.start)}–\${escapeHtml(c.end)} · \${escapeHtml(c.weeks)}</div>
                <div style="display:flex;gap:8px;">
                  <button type="button" class="danger-btn" id="btn-delete-course" style="flex:1;">删除课程</button>
                  <button type="button" class="pill-btn" id="btn-close-course-detail">关闭</button>
                </div>
              </div>
            </div>
          \`;
        }
      }

      if (state.importModalOpen) {
        html += \`
          <div class="modal-backdrop">
            <div class="modal-card liquid-glass-strong" role="dialog" aria-modal="true">
              <h1 style="font-size:15px;font-weight:700;margin:0 0 8px;">导入课程表</h1>
              <input type="file" name="course-file" id="input-course-file" aria-label="选择课表文件" accept=".json,.csv,.xlsx,.xls" style="margin-bottom:6px;" />
              <input type="file" name="course-screenshot" id="input-course-screenshot" aria-label="选择课表截图" accept="image/*" style="margin-bottom:8px;" />
              \${state.importError ? '<p role="alert" style="color:#FDA4AF;font-size:12px;margin-bottom:6px;">' + escapeHtml(state.importError) + '</p>' : ''}
              \${state.importWarnings.length ? '<p style="color:#FBBF24;font-size:12px;margin-bottom:6px;">' + state.importWarnings.map(escapeHtml).join('<br/>') + '</p>' : ''}
              \${state.importPreview ? \`
                <div class="liquid-glass" style="border-radius:10px;padding:8px;margin-bottom:8px;">
                  \${state.importPreview.map((c) => '<div style="font-size:12px;">' + escapeHtml(c.title) + ' (' + escapeHtml(WEEKDAYS[(c.weekday || 1) - 1]) + ' ' + escapeHtml(c.start) + '–' + escapeHtml(c.end) + ')</div>').join('')}
                </div>
                <button type="button" class="primary-btn" id="btn-confirm-import" style="width:100%;margin-bottom:6px;">确认导入</button>
              \` : ''}
              <button type="button" class="pill-btn" id="btn-close-import" style="width:100%;">取消</button>
            </div>
          </div>
        \`;
      }

      if (state.semesterModalOpen) {
        const y = state.semesterViewYear;
        const m = state.semesterViewMonth;
        const leading = (new Date(y, m, 1).getDay() + 6) % 7;
        const daysInMonth = new Date(y, m + 1, 0).getDate();
        const cells = Array.from({ length: leading + daysInMonth }, (_, i) => (i < leading ? null : i - leading + 1));
        const parsedDraft = parseLocalDate(state.semesterDraft);
        const isMon = parsedDraft ? parsedDraft.getDay() === 1 : true;
        html += \`
          <div class="modal-backdrop">
            <div class="modal-card liquid-glass-strong" role="dialog" aria-modal="true">
              <h1 style="font-size:15px;font-weight:700;margin:0 0 8px;">学期起始日校准</h1>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <button type="button" class="pill-btn" aria-label="上个月" id="btn-sem-prev-m">‹</button>
                <strong style="font-size:12px;">\${y} 年 \${m + 1} 月</strong>
                <button type="button" class="pill-btn" aria-label="下个月" id="btn-sem-next-m">›</button>
              </div>
              <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:8px;">
                \${cells.map((day) => {
                  if (!day) return '<span></span>';
                  const iso = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
                  return '<button type="button" class="pill-btn" style="padding:4px 0;text-align:center;' + (iso === state.semesterDraft ? 'background:rgba(16,185,129,0.35);' : '') + '" data-sem-date="' + iso + '">' + day + '</button>';
                }).join('')}
              </div>
              <div style="font-size:11px;color:\${isMon ? '#34D399' : '#FBBF24'};margin-bottom:10px;">
                \${isMon ? '已选择 ' + state.semesterDraft + '（周一），适合作为第 1 周起始日。' : state.semesterDraft + ' 不是周一，建议调整为对应周一以确保周次对齐。'}
              </div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="pill-btn" id="btn-close-semester">取消</button>
                <button type="button" class="primary-btn" id="btn-save-semester" style="flex:1;">保存设置</button>
              </div>
            </div>
          </div>
        \`;
      }

      if (state.notifModalOpen) {
        const todayIdx = new Date().getDay() || 7;
        const todayCourses = state.courses.filter((c) => Number(c.weekday) === todayIdx);
        const activeTasks = state.tasks.filter((t) => !t.archived && t.nodes.some((n) => !n.completed));
        html += \`
          <div class="modal-backdrop">
            <div class="modal-card liquid-glass-strong" role="dialog" aria-modal="true" aria-labelledby="notification-feed-title">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <h1 id="notification-feed-title" style="font-size:15px;font-weight:700;margin:0;">校园动态与静音提醒</h1>
                <button type="button" class="pill-btn" id="btn-close-notif-feed">关闭</button>
              </div>
              <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;">
                \${todayCourses.map((c) => '<div class="liquid-glass" style="padding:8px;border-radius:10px;font-size:12px;"><strong>下一节 · ' + escapeHtml(c.title) + '</strong><div><button type="button" class="pill-btn" data-feed-course-id="' + escapeHtml(c.id) + '">查看课程详情 ›</button></div></div>').join('')}
                \${activeTasks.map((t) => '<div class="liquid-glass" style="padding:8px;border-radius:10px;font-size:12px;"><strong>待处理 · ' + escapeHtml(t.title) + '</strong></div>').join('')}
              </div>
              <button type="button" class="pill-btn" id="btn-done-notif-feed" style="width:100%;">完成</button>
            </div>
          </div>
        \`;
      }

      if (state.folderModalMode) {
        const disabled = state.folderNameDraft.trim().length === 0;
        html += \`
          <div class="modal-backdrop">
            <form id="folder-name-form" class="modal-card liquid-glass-strong" role="dialog" aria-modal="true">
              <h2 style="font-size:15px;font-weight:700;margin:0 0 8px;">\${state.folderModalMode === 'create' ? '新建资料文件夹' : '重命名文件夹'}</h2>
              <input name="folderName" id="input-folder-name" value="\${escapeHtml(state.folderNameDraft)}" placeholder="例如：期末冲刺讲义" style="margin-bottom:10px;" />
              <div style="display:flex;gap:8px;">
                <button type="button" class="pill-btn" id="btn-close-folder-modal">取消</button>
                <button type="submit" class="primary-btn" id="btn-save-folder" style="flex:1;" \${disabled ? 'disabled' : ''}>\${state.folderModalMode === 'create' ? '创建文件夹' : '保存名称'}</button>
              </div>
            </form>
          </div>
        \`;
      }

      if (state.folderDeleteId) {
        html += \`
          <div class="modal-backdrop">
            <div class="modal-card liquid-glass-strong" role="dialog" aria-modal="true">
              <h2 style="font-size:15px;font-weight:700;margin:0 0 6px;">删除文件夹？</h2>
              <div style="font-size:12px;color:#FBBF24;margin-bottom:10px;">内含资料将自动移至「未归档」，资料本身与精读记录不会被删除。</div>
              <div style="display:flex;gap:8px;">
                <button type="button" class="pill-btn" id="btn-cancel-delete-folder">取消</button>
                <button type="button" class="danger-btn" id="btn-confirm-delete-folder" style="flex:1;">确认删除</button>
              </div>
            </div>
          </div>
        \`;
      }

      if (state.materialModalId) {
        const mat = state.materials.find((m) => m.id === state.materialModalId);
        if (mat) {
          html += \`
            <div class="modal-backdrop">
              <div class="modal-card liquid-glass-strong" role="dialog" aria-modal="true">
                <h2 style="font-size:15px;font-weight:700;margin:0 0 8px;">\${escapeHtml(mat.fileName || mat.title)}</h2>
                \${!state.materialDeleteConfirm ? \`
                  <select aria-label="选择目标文件夹" id="select-mat-folder" style="margin-bottom:10px;">
                    <option value="unfiled" \${state.materialFolderDraft === 'unfiled' ? 'selected' : ''}>未归档资料（根目录）</option>
                    \${state.folders.map((f) => '<option value="' + escapeHtml(f.id) + '" ' + (state.materialFolderDraft === f.id ? 'selected' : '') + '>' + escapeHtml(f.name) + '</option>').join('')}
                  </select>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="danger-btn" id="btn-ask-delete-mat">删除资料</button>
                    <button type="button" class="pill-btn" id="btn-close-mat-modal">取消</button>
                    <button type="button" class="primary-btn" id="btn-save-mat-folder" style="flex:1;">保存整理</button>
                  </div>
                \` : \`
                  <div style="font-size:12px;margin-bottom:10px;">确认删除「\${escapeHtml(mat.fileName || mat.title)}」？此操作无法撤销，关联待办与待审提案将同步清理。</div>
                  <div style="display:flex;gap:8px;">
                    <button type="button" class="pill-btn" id="btn-cancel-delete-mat">返回</button>
                    <button type="button" class="danger-btn" id="btn-confirm-delete-mat" style="flex:1;">确认永久删除</button>
                  </div>
                \`}
              </div>
            </div>
          \`;
        }
      }

      return html;
    }

    function render() {
      const root = document.getElementById('app');
      if (state.booting) {
        root.innerHTML = '<div data-testid="splash-screen" style="position:fixed;inset:0;background-color:#07090F;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:700;letter-spacing:0.08em;">UniX × AURA</div>';
        return;
      }

      if (state.authStatus === 'anonymous' || state.authStatus === 'checking') {
        root.innerHTML = renderAuthGate() + (state.toast ? '<div class="toast-wrap"><div class="liquid-glass-strong" data-testid="quick-toast" style="padding:8px 14px;border-radius:9999px;font-size:12px;">' + escapeHtml(state.toast.message) + '</div></div>' : '');
        bindEvents();
        return;
      }

      const route = getRoute();
      const prof = activeProfile();
      const isDarkroom = route.name === 'reader';
      let viewHtml = '';
      if (route.name === 'timeline') viewHtml = renderTimelinePage();
      else if (route.name === 'vault') viewHtml = renderVaultPage();
      else if (route.name === 'reader') viewHtml = renderDarkroomPage(route.id);
      else if (route.name === 'portal') viewHtml = renderPortalPage();
      else viewHtml = renderReviewPage();

      const reviewActive = route.name === 'review' || route.name === 'fallback';
      const pendingDotHtml = state.proposals.length > 0 && !reviewActive
        ? '<span aria-label="' + state.proposals.length + ' 项待审" style="width:6px;height:6px;border-radius:9999px;background:#FF5E3A;display:inline-block;"></span>'
        : '';

      root.innerHTML = \`
        <div class="shell" style="padding-bottom:\${isDarkroom ? '24px' : '96px'};">
          <div data-testid="ambient-aurora" aria-hidden="true" style="position:fixed;inset:0;z-index:-1;pointer-events:none;background-color:#07090F;">
            <div style="position:absolute;inset:0;background:\${auroraBackgroundForRoute(route.name)};"></div>
          </div>
          <header class="liquid-glass" data-testid="spatial-topbar" style="border-radius:9999px;padding:8px 12px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;">
            <div style="font-size:13px;font-weight:700;">UniX · AURA</div>
            <button type="button" class="pill-btn" data-testid="profile-trigger-btn" id="btn-open-profile" style="display:flex;align-items:center;gap:6px;">
              \${prof.avatarDataUrl ? '<img src="' + escapeHtml(prof.avatarDataUrl) + '" alt="' + escapeHtml(prof.displayName) + '" style="width:18px;height:18px;border-radius:9999px;object-fit:cover;" />' : ''}
              <span>\${escapeHtml(prof.displayName)}</span>
            </button>
          </header>
          <main>\${viewHtml}</main>
          \${!isDarkroom ? \`
            <div data-testid="bottom-dock">
              <nav class="bottom-dock liquid-glass-strong" aria-label="AURA 空间导航坞">
                <button type="button" class="dock-tab \${reviewActive ? 'active' : ''}" data-testid="dock-tab-review" data-nav="#/">
                  审阅流 \${pendingDotHtml}
                </button>
                <button type="button" class="dock-tab \${route.name === 'timeline' ? 'active' : ''}" data-testid="dock-tab-timeline" data-nav="#/timeline">时光轨</button>
                \${route.name === 'timeline' ? '<button type="button" class="pill-btn" data-testid="dock-ai-orb" aria-label="唤起 AI 导入台" data-nav="#/portal" style="background:rgba(6,182,212,0.3);border-color:#22D3EE;font-weight:700;">AI</button>' : ''}
                <button type="button" class="dock-tab \${route.name === 'vault' ? 'active' : ''}" data-testid="dock-tab-vault" data-nav="#/vault">资料匣</button>
                <button type="button" class="dock-tab \${route.name === 'portal' ? 'active' : ''}" data-testid="dock-tab-portal" data-nav="#/portal">导入台</button>
              </nav>
            </div>
          \` : ''}
          \${state.toast ? '<div class="toast-wrap"><div class="liquid-glass-strong" data-testid="quick-toast" style="padding:8px 14px;border-radius:9999px;font-size:12px;">' + escapeHtml(state.toast.message) + '</div></div>' : ''}
          \${renderModals()}
        </div>
      \`;
      bindEvents();
    }

    function confirmFrontProposal() {
      const front = state.proposals.shift();
      if (!front) return;
      state.resolvedCount += 1;
      const matched = state.courses.find((c) => (front.courseId && c.id === front.courseId) || c.courseCode === front.courseCode);
      const nextWeekday = front.weekday || (DAY_ID_SLUGS.indexOf(front.targetDayId) + 1) || 5;
      const nextStart = front.startTime || (/^\\d{1,2}:\\d{2}$/.test(front.newTime) ? front.newTime : '10:00');
      if (matched) {
        matched.room = front.location || matched.room;
        matched.weekday = nextWeekday;
        matched.start = nextStart;
        matched.end = front.endTime || matched.end;
      } else {
        state.courses.push({
          id: 'aura-course-sync-' + Date.now(),
          title: front.title,
          teacher: front.sourceLabel || '',
          room: front.location,
          weekday: nextWeekday,
          start: nextStart,
          end: front.endTime || '11:40',
          weeks: '1-20 周',
          courseCode: front.courseCode,
        });
      }
      saveWorkspaceToStorage();
      showToast('已核准「' + front.title + '」并写入时光轨', 'emerald');
    }

    function dismissFrontProposal() {
      const front = state.proposals.shift();
      if (!front) return;
      state.resolvedCount += 1;
      saveWorkspaceToStorage();
      showToast('已暂缓「' + front.courseCode + '」变更建议', 'amber');
    }

    function ingestParsed(mat, channelLabel) {
      const due = (mat.parseResult && mat.parseResult.fields && mat.parseResult.fields.find((f) => f.value_type === 'date')?.value) || '2026-12-10';
      state.materials.unshift(mat);
      state.activeFolioId = mat.id;
      state.selectedDocIds = state.materials.filter((m) => !m.archived).slice(0, 2).map((m) => m.id);
      state.tasks.unshift({
        id: 'material-task-' + mat.id,
        title: '确认资料：' + mat.title,
        source: mat.title,
        materialId: mat.id,
        archived: false,
        nodes: [
          { id: mat.id + '-confirm', label: '查看并确认资料内容', due: '待确认', completed: false },
          { id: mat.id + '-deadline', label: '截止日期：' + due, due, completed: false },
        ],
      });
      state.diffs.unshift({
        id: 'aura-diff-' + Date.now(),
        title: channelLabel + ' · ' + mat.title,
        toValue: mat.detail.slice(0, 32),
        timestampLabel: '刚刚解析 · 95%',
        confidence: 95,
        status: 'pending',
      });
      state.proposals.unshift({
        id: 'aura-prop-' + Date.now(),
        courseCode: mat.courseCode || 'NEW DOC',
        categoryLabel: channelLabel + ' 识别',
        title: mat.title,
        shortIslandTitle: mat.title.slice(0, 14) + ' · 待确认',
        oldTime: '原始解析',
        newTime: due,
        deltaLabel: '新提取',
        location: mat.fileName || '资料匣已入库',
        sourceLabel: '依据：' + channelLabel + '解析',
        folioId: mat.id,
        confidence: 95,
        targetDayId: state.activeDayId || 'thu-04',
        materialId: mat.id,
      });
      state.totalProposals += 1;
      saveWorkspaceToStorage();
    }

    function bindEvents() {
      const on = (id, ev, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(ev, fn);
      };

      on('tab-login', 'click', () => { state.authTab = 'login'; state.authError = ''; render(); });
      on('tab-register', 'click', () => { state.authTab = 'register'; state.authError = ''; render(); });
      on('btn-guest-entry', 'click', () => {
        state.authStatus = 'guest';
        state.authError = '';
        try { localStorage.setItem('unix.guest.active.v1', '1'); } catch {}
        loadWorkspaceFromStorage('guest-local', true);
        render();
      });
      on('btn-toggle-pwd', 'click', () => { state.showPassword = !state.showPassword; render(); });
      on('auth-displayname-input', 'input', (e) => { state.authDisplayName = e.target.value; });
      on('auth-email-input', 'input', (e) => { state.authEmail = e.target.value; });
      on('auth-pwd-input', 'input', (e) => { state.authPassword = e.target.value; });
      on('otp-input', 'input', (e) => {
        const clean = e.target.value.replace(/\\D/g, '').slice(0, 6);
        e.target.value = clean;
        state.authOtp = clean;
      });
      on('btn-send-code', 'click', async () => {
        const email = document.querySelector('#auth-form input[name="email"]')?.value?.trim() || '';
        if (!email || !email.includes('@')) {
          state.authError = '请先输入有效的邮箱地址';
          render();
          return;
        }
        try {
          const res = await fetch('/unix-auth/api/v1/auth/send-code', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.message || '发送失败');
          state.authError = '';
          state.otpCountdown = Number(data.expiresIn || 60);
          if (state.otpTimer) clearInterval(state.otpTimer);
          state.otpTimer = setInterval(() => {
            state.otpCountdown = Math.max(0, state.otpCountdown - 1);
            if (state.otpCountdown === 0) { clearInterval(state.otpTimer); state.otpTimer = null; }
            const btn = document.getElementById('btn-send-code');
            if (btn) {
              btn.disabled = state.otpCountdown > 0;
              btn.textContent = state.otpCountdown > 0 ? state.otpCountdown + 's' : '发送验证码';
            }
          }, 1000);
          render();
        } catch (err) {
          state.authError = friendlyAuthMessage(err.message);
          render();
        }
      });

      on('auth-form', 'submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const email = String(fd.get('email') || '').trim();
        const password = String(fd.get('password') || '');
        if (!email || !email.includes('@')) {
          state.authError = '请输入有效的邮箱地址';
          render();
          return;
        }
        if (state.authTab === 'register') {
          const displayName = String(fd.get('displayName') || '').trim();
          const code = String(fd.get('verificationCode') || '').replace(/\\D/g, '');
          if (!displayName) { state.authError = '请填写显示名称'; render(); return; }
          if (password.length < 8) { state.authError = '密码至少需要 8 位'; render(); return; }
          if (!/^\\d{6}$/.test(code)) { state.authError = '请输入 6 位邮箱验证码'; render(); return; }
          try {
            const res = await fetch('/unix-auth/api/v1/auth/register', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email, displayName, code, password }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.message || '注册失败');
            state.user = data.user;
            state.authStatus = 'authenticated';
            state.authError = '';
            loadWorkspaceFromStorage(data.user.id, false);
            render();
          } catch (err) {
            state.authError = friendlyAuthMessage(err.message);
            render();
          }
        } else {
          if (password.length < 8) { state.authError = '密码至少需要 8 位'; render(); return; }
          try {
            const res = await fetch('/unix-auth/api/v1/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email, password }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.message || '登录失败');
            state.user = data.user;
            state.authStatus = 'authenticated';
            state.authError = '';
            loadWorkspaceFromStorage(data.user.id, false);
            render();
          } catch (err) {
            state.authError = friendlyAuthMessage(err.message);
            render();
          }
        }
      });

      on('btn-open-profile', 'click', () => { state.profileOpen = true; state.profileEditMode = false; state.profileError = ''; render(); });
      on('btn-close-profile', 'click', () => { state.profileOpen = false; render(); });
      on('btn-edit-profile', 'click', () => { state.profileEditMode = true; state.profileDraft = Object.assign({}, activeProfile()); state.profileError = ''; render(); });
      on('btn-cancel-profile-edit', 'click', () => { state.profileEditMode = false; state.profileDraft = null; state.profileError = ''; render(); });
      on('btn-toggle-notif', 'click', () => {
        state.notificationOn = !state.notificationOn;
        saveWorkspaceToStorage();
        showToast(state.notificationOn ? '已开启静音课程与DDL提醒' : '已暂停静音提醒同步', state.notificationOn ? 'emerald' : 'amber');
      });
      on('btn-sys-notif', 'click', () => showToast('请在系统设置 → 应用通知中开启 UniX 提醒权限', 'amber'));
      on('btn-logout', 'click', async () => {
        await fetch('/unix-auth/api/v1/auth/logout', { method: 'POST' }).catch(() => undefined);
        try { localStorage.removeItem('unix.guest.active.v1'); } catch {}
        state.authStatus = 'anonymous';
        state.user = null;
        state.profileOpen = false;
        render();
      });
      on('input-avatar', 'change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) { state.profileError = '头像必须是图片文件'; render(); return; }
        if (file.size > 8 * 1024 * 1024) { state.profileError = '图片不能超过 8MB'; render(); return; }
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = 256;
            canvas.height = 256;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, 256, 256);
            ctx.drawImage(img, 0, 0, 256, 256);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
            state.profileDraft = Object.assign({}, state.profileDraft || activeProfile(), { avatarDataUrl: dataUrl });
            state.profileError = '';
            render();
          };
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
      });
      on('profile-edit-form', 'submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const displayName = String(fd.get('displayName') || '').trim();
        const school = String(fd.get('school') || '').trim();
        const major = String(fd.get('major') || '').trim();
        const signature = String(fd.get('signature') || '').slice(0, 120);
        const avatarDataUrl = (state.profileDraft && state.profileDraft.avatarDataUrl) || activeProfile().avatarDataUrl || '';
        if (!displayName) { state.profileError = '请填写显示名称'; render(); return; }
        const payload = { displayName, school, major, signature, avatarDataUrl };
        if (state.authStatus === 'authenticated') {
          try {
            const res = await fetch('/unix-auth/api/v1/auth/me', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.message || '保存失败');
            state.user = Object.assign({}, state.user, payload, data.user || {});
          } catch (err) {
            state.profileError = err.message || '保存失败';
            render();
            return;
          }
        } else {
          state.guestProfile = Object.assign({}, state.guestProfile, payload);
        }
        state.profileEditMode = false;
        state.profileDraft = null;
        state.profileError = '';
        saveWorkspaceToStorage();
        showToast(state.authStatus === 'guest' ? '本地资料已更新' : '个人资料已同步至云端', 'emerald');
      });

      document.querySelectorAll('[data-nav]').forEach((btn) => {
        btn.addEventListener('click', () => navigate(btn.getAttribute('data-nav')));
      });

      on('btn-confirm', 'click', confirmFrontProposal);
      on('btn-dismiss', 'click', dismissFrontProposal);
      on('btn-edit-prop', 'click', () => {
        const front = state.proposals[0];
        if (!front) return;
        state.deckEditOpen = !state.deckEditOpen;
        state.deckEditTime = front.newTime;
        state.deckEditLocation = front.location;
        render();
      });
      on('btn-cancel-deck-edit', 'click', () => { state.deckEditOpen = false; render(); });
      on('deck-edit-form', 'submit', (e) => {
        e.preventDefault();
        const front = state.proposals[0];
        if (!front) return;
        const fd = new FormData(e.target);
        const nt = String(fd.get('proposalTime') || '').trim();
        const nl = String(fd.get('proposalLocation') || '').trim();
        if (nt) { front.newTime = nt; if (/^\\d{1,2}:\\d{2}$/.test(nt)) front.startTime = nt; }
        if (nl) front.location = nl;
        state.deckEditOpen = false;
        saveWorkspaceToStorage();
        showToast('已微调待审时段至 ' + front.newTime, 'cyan');
      });
      on('btn-reset-deck', 'click', () => {
        state.proposals = defaultProposals();
        state.totalProposals = state.proposals.length;
        state.resolvedCount = 0;
        saveWorkspaceToStorage();
        showToast('已重置待审变更队列', 'cyan');
      });

      const cardEl = document.getElementById('front-card');
      if (cardEl) {
        let dragging = false;
        let startX = 0;
        const onMove = (ev) => {
          if (!dragging) return;
          state.dragDx = ev.clientX - startX;
          cardEl.style.transform = 'translateX(' + state.dragDx + 'px)';
        };
        const onUp = () => {
          if (!dragging) return;
          dragging = false;
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          const dx = state.dragDx;
          state.dragDx = 0;
          if (dx > 85) confirmFrontProposal();
          else if (dx < -85) dismissFrontProposal();
          else render();
        };
        cardEl.addEventListener('mousedown', (ev) => {
          if (ev.target.closest('button, a, input, form')) return;
          dragging = true;
          startX = ev.clientX;
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });
      }

      on('btn-toggle-ledger', 'click', () => { state.taskLedgerOpen = !state.taskLedgerOpen; render(); });
      document.querySelectorAll('[data-task-tab]').forEach((b) => {
        b.addEventListener('click', () => { state.taskTab = b.getAttribute('data-task-tab'); render(); });
      });
      document.querySelectorAll('input[data-task-id]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const tid = cb.getAttribute('data-task-id');
          const nid = cb.getAttribute('data-node-id');
          const task = state.tasks.find((t) => t.id === tid);
          if (!task) return;
          const node = task.nodes.find((n) => n.id === nid);
          if (node) node.completed = cb.checked;
          const allDone = task.nodes.length > 0 && task.nodes.every((n) => n.completed);
          if (allDone && !task.archived) state.archiveConfirmTaskId = task.id;
          saveWorkspaceToStorage();
          render();
        });
      });
      document.querySelectorAll('[data-archive-btn]').forEach((b) => {
        b.addEventListener('click', () => { state.archiveConfirmTaskId = b.getAttribute('data-archive-btn'); render(); });
      });
      document.querySelectorAll('[data-restore-btn]').forEach((b) => {
        b.addEventListener('click', () => {
          const tid = b.getAttribute('data-restore-btn');
          const task = state.tasks.find((t) => t.id === tid);
          if (task) task.archived = false;
          saveWorkspaceToStorage();
          showToast('已恢复任务至活跃队列', 'cyan');
        });
      });
      on('btn-confirm-archive', 'click', () => {
        const task = state.tasks.find((t) => t.id === state.archiveConfirmTaskId);
        if (task) {
          task.archived = true;
          state.feedbackTaskId = task.id;
        }
        state.archiveConfirmTaskId = null;
        state.feedbackEmoji = '';
        state.feedbackComment = '';
        saveWorkspaceToStorage();
        render();
      });
      on('btn-cancel-archive', 'click', () => { state.archiveConfirmTaskId = null; render(); });
      document.querySelectorAll('input[name="task-feedback-mood"]').forEach((r) => {
        r.addEventListener('change', () => {
          state.feedbackEmoji = r.value;
          const btn = document.getElementById('btn-save-feedback');
          if (btn) btn.disabled = !(Boolean(state.feedbackEmoji) || state.feedbackComment.trim().length > 0);
        });
      });
      on('feedback-comment-input', 'input', (e) => {
        state.feedbackComment = e.target.value;
        const btn = document.getElementById('btn-save-feedback');
        if (btn) btn.disabled = !(Boolean(state.feedbackEmoji) || state.feedbackComment.trim().length > 0);
      });
      on('feedback-form', 'submit', (e) => {
        e.preventDefault();
        const task = state.tasks.find((t) => t.id === state.feedbackTaskId);
        if (task) {
          task.feedback = {
            emoji: state.feedbackEmoji,
            label: state.feedbackEmoji === '😊' ? '顺利完成' : '复盘备注',
            comment: state.feedbackComment.trim(),
            createdAt: new Date().toISOString(),
          };
        }
        state.feedbackTaskId = null;
        saveWorkspaceToStorage();
        showToast('已记录任务反馈与复盘心情', 'emerald');
      });
      on('btn-skip-feedback', 'click', () => { state.feedbackTaskId = null; render(); });

      document.querySelectorAll('[data-day-id]').forEach((b) => {
        b.addEventListener('click', () => { state.activeDayId = b.getAttribute('data-day-id'); render(); });
      });
      on('btn-win-weekdays', 'click', () => { state.weekendWindow = false; render(); });
      on('btn-win-weekend', 'click', () => { state.weekendWindow = true; render(); });
      on('btn-prev-week', 'click', () => { state.weekOffset = Math.max(0, state.weekOffset - 1); render(); });
      on('btn-next-week', 'click', () => { state.weekOffset = Math.min(19, state.weekOffset + 1); render(); });
      on('select-week', 'change', (e) => { state.weekOffset = Math.min(19, Math.max(0, Number(e.target.value) || 0)); render(); });
      document.querySelectorAll('[data-heal-day]').forEach((b) => {
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const days = buildTimelineDays();
          const day = days.find((d) => d.id === b.getAttribute('data-heal-day'));
          const node = day && day.nodes.find((n) => n.id === b.getAttribute('data-heal-node'));
          if (!node || !node.conflictBranch) return;
          const branch = node.conflictBranch;
          const c = state.courses.find((x) => x.id === branch.conflictCourseId);
          if (c) { c.weekday = 5; c.start = '10:00'; c.end = '11:40'; }
          if (!state.healedNodeIds.includes(branch.id)) state.healedNodeIds.push(branch.id);
          saveWorkspaceToStorage();
          showToast('冲突支线已愈合 · 已顺延至 ' + branch.suggestedTime, 'emerald');
        });
      });

      on('btn-add-course', 'click', () => { state.addCourseOpen = true; state.courseFormError = ''; render(); });
      on('btn-close-add-course', 'click', () => { state.addCourseOpen = false; render(); });
      on('add-course-form', 'submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = String(fd.get('courseTitle') || '').trim();
        const start = String(fd.get('courseStart') || '').trim();
        const end = String(fd.get('courseEnd') || '').trim();
        if (!title) { state.courseFormError = '请填写课程名称'; render(); return; }
        const sm = parseTimeMins(start);
        const em = parseTimeMins(end);
        if (sm == null || em == null || em <= sm) { state.courseFormError = '结束时间必须晚于开始时间'; render(); return; }
        const wd = Number(fd.get('courseWeekday') || 4);
        state.courses.push({
          id: 'aura-course-' + Date.now(),
          title,
          teacher: String(fd.get('courseTeacher') || '').trim(),
          room: String(fd.get('courseRoom') || '').trim(),
          weekday: wd,
          start,
          end,
          weeks: String(fd.get('courseWeeks') || '1-16 周').trim(),
          courseCode: title.slice(0, 6).toUpperCase(),
        });
        state.activeDayId = DAY_ID_SLUGS[Math.max(0, Math.min(6, wd - 1))];
        state.addCourseOpen = false;
        saveWorkspaceToStorage();
        showToast('已添加课程「' + title + '」', 'emerald');
      });

      document.querySelectorAll('[data-course-id], [data-feed-course-id]').forEach((el) => {
        el.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-heal-day]')) return;
          const cid = el.getAttribute('data-course-id') || el.getAttribute('data-feed-course-id');
          if (cid) { state.courseDetailId = cid; state.notifModalOpen = false; render(); }
        });
      });
      on('btn-close-course-detail', 'click', () => { state.courseDetailId = null; render(); });
      on('btn-delete-course', 'click', () => {
        state.courses = state.courses.filter((c) => c.id !== state.courseDetailId);
        state.courseDetailId = null;
        saveWorkspaceToStorage();
        showToast('已从时光轨移除该课程', 'amber');
      });

      on('btn-import-schedule', 'click', () => { state.importModalOpen = true; state.importError = ''; state.importWarnings = []; state.importPreview = null; render(); });
      on('btn-close-import', 'click', () => { state.importModalOpen = false; render(); });
      on('input-course-screenshot', 'change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        state.importError = '';
        state.importPreview = null;
        try {
          const fd = new FormData();
          fd.append('file', file);
          const res = await fetch('/zhixiaoyuan-ai/api/v1/parse-timetable', { method: 'POST', body: fd });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.status === '失败' || !Array.isArray(data.courses) || data.courses.length === 0) {
            state.importError = (data.warnings && data.warnings[0]) || data.message || '没有识别出课程，请换一张更清晰的截图';
          } else {
            state.importPreview = data.courses;
          }
        } catch {
          state.importError = '课表解析服务异常';
        }
        render();
      });
      on('input-course-file', 'change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        state.importError = '';
        state.importWarnings = [];
        state.importPreview = null;
        const name = file.name.toLowerCase();
        if (name.endsWith('.json')) {
          try {
            const parsed = JSON.parse(await file.text());
            const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed && parsed.courses) ? parsed.courses : null;
            if (!arr) throw new Error('bad');
            state.importPreview = arr;
          } catch {
            state.importError = 'JSON 文件格式不正确';
          }
          render();
          return;
        }
        if (name.endsWith('.csv')) {
          const lines = (await file.text()).split(/\\r?\\n/).map((l) => l.trim()).filter(Boolean);
          if (lines.length < 2) { state.importError = '表格至少需要一行表头和一行课程'; render(); return; }
          const weekdayMap = { '周一': 1, '周二': 2, '周三': 3, '周四': 4, '周五': 5, '周六': 6, '周日': 7 };
          const valid = [];
          let skipped = 0;
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map((s) => s.trim());
            const title = cols[0];
            const wd = weekdayMap[cols[1]] || Number(cols[1]);
            const start = cols[2];
            const end = cols[3];
            const room = cols[4] || '';
            const sm = parseTimeMins(start);
            const em = parseTimeMins(end);
            if (!title || !wd || sm == null || em == null || em <= sm) skipped += 1;
            else valid.push({ title, weekday: wd, start, end, room, weeks: '1-16 周' });
          }
          if (skipped > 0) state.importWarnings.push(skipped + ' 行缺少课程名、星期或时间，已跳过');
          if (valid.length === 0) state.importError = '没有可导入的有效课程行';
          else state.importPreview = valid;
          render();
          return;
        }
        state.importError = '暂不支持该文件类型，请选择 JSON、CSV 或 XLSX';
        render();
      });
      on('btn-confirm-import', 'click', () => {
        if (!Array.isArray(state.importPreview)) return;
        for (const c of state.importPreview) {
          state.courses.push({
            id: 'aura-import-' + Date.now() + '-' + Math.random().toString(16).slice(2, 6),
            title: c.title,
            teacher: c.teacher || '',
            room: c.room || '',
            weekday: Number(c.weekday || 1),
            start: c.start,
            end: c.end,
            weeks: c.weeks || '1-16 周',
          });
        }
        state.importModalOpen = false;
        state.importPreview = null;
        saveWorkspaceToStorage();
        showToast('已导入课程至时光轨', 'emerald');
      });

      on('btn-semester-settings', 'click', () => {
        state.semesterModalOpen = true;
        state.semesterDraft = state.semesterStart;
        const p = parseLocalDate(state.semesterStart) || new Date(2026, 8, 7);
        state.semesterViewYear = p.getFullYear();
        state.semesterViewMonth = p.getMonth();
        render();
      });
      on('btn-close-semester', 'click', () => { state.semesterModalOpen = false; render(); });
      on('btn-sem-prev-m', 'click', () => {
        const d = new Date(state.semesterViewYear, state.semesterViewMonth - 1, 1);
        state.semesterViewYear = d.getFullYear();
        state.semesterViewMonth = d.getMonth();
        render();
      });
      on('btn-sem-next-m', 'click', () => {
        const d = new Date(state.semesterViewYear, state.semesterViewMonth + 1, 1);
        state.semesterViewYear = d.getFullYear();
        state.semesterViewMonth = d.getMonth();
        render();
      });
      document.querySelectorAll('[data-sem-date]').forEach((b) => {
        b.addEventListener('click', () => { state.semesterDraft = b.getAttribute('data-sem-date'); render(); });
      });
      on('btn-save-semester', 'click', () => {
        state.semesterStart = state.semesterDraft;
        state.semesterModalOpen = false;
        saveWorkspaceToStorage();
        showToast('已更新学期起始日：' + state.semesterStart, 'cyan');
      });

      on('btn-open-notif-feed', 'click', () => { state.notifModalOpen = true; render(); });
      on('btn-close-notif-feed', 'click', () => { state.notifModalOpen = false; render(); });
      on('btn-done-notif-feed', 'click', () => { state.notifModalOpen = false; render(); });

      on('vault-search', 'input', (e) => {
        const pos = e.target.selectionStart;
        state.vaultQuery = e.target.value;
        render();
        const el = document.getElementById('vault-search');
        if (el) { el.focus(); if (pos != null) el.setSelectionRange(pos, pos); }
      });
      document.querySelectorAll('[data-course-orb]').forEach((b) => {
        b.addEventListener('click', () => { state.vaultCourseFilter = b.getAttribute('data-course-orb'); render(); });
      });
      on('btn-create-folder', 'click', () => { state.folderModalMode = 'create'; state.folderNameDraft = ''; render(); });
      document.querySelectorAll('[data-rename-folder]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-rename-folder');
          const f = state.folders.find((x) => x.id === id);
          state.folderModalMode = 'rename';
          state.folderTargetId = id;
          state.folderNameDraft = f ? f.name : '';
          render();
        });
      });
      on('input-folder-name', 'input', (e) => {
        state.folderNameDraft = e.target.value;
        const btn = document.getElementById('btn-save-folder');
        if (btn) btn.disabled = state.folderNameDraft.trim().length === 0;
      });
      on('folder-name-form', 'submit', (e) => {
        e.preventDefault();
        const name = state.folderNameDraft.trim();
        if (!name) return;
        if (state.folderModalMode === 'create') {
          const nf = { id: 'aura-folder-' + Date.now(), name, created: new Date().toISOString().slice(0, 10), archived: false };
          state.folders.push(nf);
          state.vaultCourseFilter = 'FOLDER:' + nf.id;
        } else if (state.folderModalMode === 'rename') {
          const f = state.folders.find((x) => x.id === state.folderTargetId);
          if (f) f.name = name;
        }
        state.folderModalMode = null;
        saveWorkspaceToStorage();
        render();
      });
      on('btn-close-folder-modal', 'click', () => { state.folderModalMode = null; render(); });
      document.querySelectorAll('[data-delete-folder]').forEach((b) => {
        b.addEventListener('click', () => { state.folderDeleteId = b.getAttribute('data-delete-folder'); render(); });
      });
      on('btn-confirm-delete-folder', 'click', () => {
        const fid = state.folderDeleteId;
        state.folders = state.folders.filter((f) => f.id !== fid);
        state.materials.forEach((m) => { if (m.folderId === fid) m.folderId = null; });
        if (state.vaultCourseFilter === 'FOLDER:' + fid) state.vaultCourseFilter = 'ALL';
        state.folderDeleteId = null;
        saveWorkspaceToStorage();
        render();
      });
      on('btn-cancel-delete-folder', 'click', () => { state.folderDeleteId = null; render(); });
      document.querySelectorAll('[data-folio-id]').forEach((el) => {
        el.addEventListener('click', (ev) => {
          if (ev.target.closest('button, a')) return;
          state.activeFolioId = el.getAttribute('data-folio-id');
          render();
        });
      });
      document.querySelectorAll('[data-open-mat-modal]').forEach((b) => {
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const mid = b.getAttribute('data-open-mat-modal');
          const m = state.materials.find((x) => x.id === mid);
          state.materialModalId = mid;
          state.materialFolderDraft = (m && m.folderId) || 'unfiled';
          state.materialDeleteConfirm = false;
          render();
        });
      });
      on('btn-close-mat-modal', 'click', () => { state.materialModalId = null; render(); });
      on('select-mat-folder', 'change', (e) => { state.materialFolderDraft = e.target.value; });
      on('btn-save-mat-folder', 'click', () => {
        const mat = state.materials.find((m) => m.id === state.materialModalId);
        if (mat) {
          mat.folderId = state.materialFolderDraft === 'unfiled' ? null : state.materialFolderDraft;
          if (mat.archived && mat.folderId !== null) { mat.archived = false; mat.status = '待确认'; }
        }
        state.materialModalId = null;
        saveWorkspaceToStorage();
        render();
      });
      on('btn-ask-delete-mat', 'click', () => { state.materialDeleteConfirm = true; render(); });
      on('btn-cancel-delete-mat', 'click', () => { state.materialDeleteConfirm = false; render(); });
      on('btn-confirm-delete-mat', 'click', () => {
        const mid = state.materialModalId;
        state.materials = state.materials.filter((m) => m.id !== mid);
        state.tasks = state.tasks.filter((t) => t.materialId !== mid);
        state.proposals = state.proposals.filter((p) => p.materialId !== mid && p.folioId !== mid);
        state.materialModalId = null;
        state.materialDeleteConfirm = false;
        saveWorkspaceToStorage();
        showToast('已删除资料及关联待办', 'amber');
      });

      on('btn-darkroom-zoom', 'click', () => { state.darkroomZoom = state.darkroomZoom === 125 ? 100 : 125; render(); });
      on('btn-calibrate', 'click', () => {
        const route = getRoute();
        const folio = state.materials.find((m) => m.id === route.id);
        if (!folio) return;
        state.darkroomEditing = true;
        state.darkroomDraft = folio.highlightSnippet || folio.detail;
        render();
      });
      on('btn-cancel-calibrate', 'click', () => { state.darkroomEditing = false; render(); });
      on('darkroom-edit-form', 'submit', (e) => {
        e.preventDefault();
        const route = getRoute();
        const folio = state.materials.find((m) => m.id === route.id);
        const nextText = (document.getElementById('darkroom-edit-textarea')?.value || '').trim();
        if (folio && nextText) {
          folio.highlightSnippet = nextText;
          folio.detail = nextText;
        }
        state.darkroomEditing = false;
        saveWorkspaceToStorage();
        showToast('暗房原件光学高亮摘要已更新', 'amber');
      });
      on('btn-open-lightbox-1', 'click', () => { state.darkroomLightboxOpen = true; render(); });
      on('btn-open-lightbox-2', 'click', () => { state.darkroomLightboxOpen = true; render(); });
      on('btn-close-lightbox', 'click', () => { state.darkroomLightboxOpen = false; render(); });
      on('btn-darkroom-sync', 'click', () => {
        const route = getRoute();
        const folio = state.materials.find((m) => m.id === route.id);
        if (folio) {
          folio.status = '已归档';
          saveWorkspaceToStorage();
          showToast('已验证「' + (folio.courseCode || '资料') + '」溯源原件并锁定至时光轨', 'emerald');
        }
      });

      on('btn-compass-upload', 'click', () => { document.getElementById('input-intake-file')?.click(); });
      on('btn-portal-file', 'click', () => { document.getElementById('input-intake-file')?.click(); });
      on('btn-portal-text', 'click', () => { state.intakeError = ''; state.intakePasteOpen = !state.intakePasteOpen; render(); });
      on('btn-cancel-intake', 'click', () => {
        if (state.intakeController) state.intakeController.abort();
        state.intakeController = null;
        state.intakeProcessing = false;
        state.intakeError = '已取消本次光学/云端解析请求';
        render();
      });
      on('input-intake-file', 'change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        const allowed = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'docx', 'txt', 'md', 'markdown', 'json'];
        if (!allowed.includes(ext)) {
          state.intakeError = '暂不支持该文件类型，请选择 DOCX、PDF、图片或文本文件';
          render();
          return;
        }
        let imageDataUrl;
        if (file.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
          imageDataUrl = await new Promise((res) => {
            const r = new FileReader();
            r.onload = () => res(r.result);
            r.onerror = () => res(undefined);
            r.readAsDataURL(file);
          });
        }
        const ctrl = new AbortController();
        state.intakeController = ctrl;
        state.intakeProcessing = true;
        state.intakeError = '';
        render();
        let parseResult;
        let detail = file.name + ' 已保留原始文件（离线/待确认解析）';
        try {
          const fd = new FormData();
          fd.append('input_type', imageDataUrl ? 'image' : 'file');
          fd.append('file', file, file.name);
          const resp = await fetch('/zhixiaoyuan-ai/api/v1/parse', { method: 'POST', body: fd, signal: ctrl.signal });
          if (resp.ok) {
            parseResult = await resp.json();
            if (parseResult && Array.isArray(parseResult.fields)) {
              detail = parseResult.fields.map((f) => f.field_name + ': ' + f.value).join('\\n') || detail;
            }
          }
        } catch (err) {
          if (ctrl.signal.aborted) return;
        }
        if (ctrl.signal.aborted) return;
        state.intakeProcessing = false;
        state.intakeController = null;
        const mat = {
          id: 'aura-mat-' + Date.now(),
          title: file.name,
          fileName: file.name,
          courseCode: 'DOC-' + (state.materials.length + 1),
          type: '文件',
          status: '待确认',
          archived: false,
          folderId: null,
          imageDataUrl,
          detail,
          highlightSnippet: detail,
          highlightPage: 'P.01',
          parseResult,
        };
        ingestParsed(mat, imageDataUrl ? '光学扫描' : '文件解析');
        showToast('已导入「' + file.name + '」并生成审阅与待办', 'cyan');
      });

      on('input-intake-text', 'input', (e) => {
        state.intakeText = e.target.value;
        const btn = document.getElementById('btn-submit-paste');
        if (btn) btn.disabled = !state.intakeText.trim() || state.intakeProcessing;
      });
      on('select-intake-folder', 'change', (e) => { state.intakeFolderId = e.target.value; });
      on('portal-paste-form', 'submit', async (e) => {
        e.preventDefault();
        const trimmed = state.intakeText.trim();
        if (!trimmed || state.intakeProcessing) return;
        const ctrl = new AbortController();
        state.intakeController = ctrl;
        state.intakeProcessing = true;
        state.intakeError = '';
        render();
        let parseResult;
        let detail = trimmed;
        try {
          const fd = new FormData();
          fd.append('input_type', 'text');
          fd.append('text', trimmed);
          const resp = await fetch('/zhixiaoyuan-ai/api/v1/parse', { method: 'POST', body: fd, signal: ctrl.signal });
          if (resp.ok) {
            parseResult = await resp.json();
            if (parseResult && Array.isArray(parseResult.fields)) {
              detail = parseResult.fields.map((f) => f.field_name + ': ' + f.value).join('\\n') || trimmed;
            }
          }
        } catch {
          if (ctrl.signal.aborted) return;
        }
        if (ctrl.signal.aborted) return;
        state.intakeProcessing = false;
        state.intakeController = null;
        const titleLine = trimmed.split(/\\r?\\n/)[0].slice(0, 26) || '文本速记记录';
        const mat = {
          id: 'aura-mat-' + Date.now(),
          title: titleLine,
          fileName: titleLine,
          courseCode: 'DOC-' + (state.materials.length + 1),
          type: '文本',
          status: '待确认',
          archived: false,
          folderId: state.intakeFolderId === 'none' ? null : state.intakeFolderId,
          rawText: trimmed,
          detail,
          highlightSnippet: detail,
          highlightPage: 'P.01',
          parseResult,
        };
        state.intakeText = '';
        state.intakePasteOpen = false;
        ingestParsed(mat, '文本速记');
        showToast('已通过「文本速记」解析并推入审阅流', 'cyan');
      });

      on('btn-mode-planner', 'click', () => { state.portalMode = 'planner'; render(); });
      on('btn-mode-chat', 'click', () => { state.portalMode = 'chat'; render(); });
      on('btn-toggle-picker', 'click', () => { state.showPicker = !state.showPicker; render(); });
      document.querySelectorAll('[data-pick-mat]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.getAttribute('data-pick-mat');
          if (state.selectedDocIds.includes(id)) state.selectedDocIds = state.selectedDocIds.filter((x) => x !== id);
          else state.selectedDocIds.push(id);
          render();
        });
      });
      on('planner-prompt-input', 'input', (e) => {
        state.plannerPrompt = e.target.value;
        const btn = document.getElementById('btn-run-planner');
        if (btn) btn.disabled = !state.plannerPrompt.trim();
      });
      on('planner-form', 'submit', async (e) => {
        e.preventDefault();
        state.plannerError = '';
        try {
          const docs = state.selectedDocIds.map((id) => {
            const m = state.materials.find((x) => x.id === id);
            return { document_id: id, title: m ? m.title : id };
          });
          const res = await fetch('/zhixiaoyuan-ai/api/v1/plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ request_type: 'plan', question: state.plannerPrompt, documents: docs }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.message || '规划失败');
          state.plannerDraft = data;
          render();
        } catch (err) {
          state.plannerError = err.message || '规划失败';
          render();
        }
      });
      on('chat-input', 'input', (e) => { state.chatInput = e.target.value; });
      on('chat-form', 'submit', async (e) => {
        e.preventDefault();
        const q = state.chatInput.trim();
        if (!q) return;
        state.chatMessages.push({ role: 'user', text: q });
        state.chatInput = '';
        state.chatError = '';
        render();
        try {
          const docs = state.selectedDocIds.map((id) => ({ document_id: id }));
          const res = await fetch('/zhixiaoyuan-ai/api/v1/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ request_type: 'chat', question: q, documents: docs }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.message || '请求失败');
          state.chatMessages.push({ role: 'assistant', text: data.answer || '' });
        } catch (err) {
          state.chatError = err.message || '服务异常';
          state.chatMessages.push({ role: 'assistant', text: '无法完成回答：' + state.chatError });
        }
        render();
      });
    }

    window.addEventListener('hashchange', render);
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        const input = document.getElementById('vault-search');
        if (input) { e.preventDefault(); input.focus(); }
      }
    });

    (async function boot() {
      render();
      const minWait = new Promise((r) => setTimeout(r, 320));
      let authedUser = null;
      try {
        const res = await fetch('/unix-auth/api/v1/auth/me');
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (data && data.user) authedUser = data.user;
        }
      } catch {}
      await minWait;
      state.booting = false;
      if (authedUser) {
        state.user = authedUser;
        state.authStatus = 'authenticated';
        try { localStorage.removeItem('unix.guest.active.v1'); } catch {}
        loadWorkspaceFromStorage(authedUser.id, false);
      } else if (localStorage.getItem('unix.guest.active.v1') === '1') {
        state.authStatus = 'guest';
        loadWorkspaceFromStorage('guest-local', true);
      } else {
        state.authStatus = 'anonymous';
      }
      render();
    })();
  })();
  </script>
</body>
</html>`;

export async function startSelfCheckServer() {
  const port = await getFreePort();
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/' || reqPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(HARNESS_HTML);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      }),
  };
}
