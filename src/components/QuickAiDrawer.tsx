import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  Cpu,
  Image as ImageIcon,
  Loader2,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';
import {
  getActiveEngineSummary,
  loadAiConfig,
  requestOpenAiSettings,
  subscribeAiConfig,
  type AiEngineConfig,
} from '../services/aiProvider';
import {
  askChat,
  parseScheduleScreenshot,
  type PlannerDocument,
} from '../services/unixApi';
import {
  plannerDocumentFromMaterial,
  useAuraStore,
} from '../state/useAuraStore';
import type { ImportedCourse } from '../types/aura';
import { recordTabNavigation } from '../utils/navDirection';
import { triggerSensory } from '../utils/sensory';

export interface QuickAiDrawerProps {
  readonly open: boolean;
  readonly isVault?: boolean;
  readonly onClose: () => void;
}

interface QuickMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
}

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function QuickAiDrawer({ open, isVault = false, onClose }: Readonly<QuickAiDrawerProps>) {
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const { workspace, actions } = useAuraStore();
  const { dragY, gripHandlers } = useSheetSwipeDismiss({ open, onClose });
  const [aiConfig, setAiConfig] = useState<AiEngineConfig>(() => loadAiConfig());
  const [messages, setMessages] = useState<QuickMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [parsedCourses, setParsedCourses] = useState<ImportedCourse[] | null>(null);
  const [scanning, setScanning] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => subscribeAiConfig(setAiConfig), []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (document.querySelector('dialog[open]')) return;
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, busy]);

  // Build context-grounded documents tailored to the active page (/timeline vs /vault)
  const contextDocs: PlannerDocument[] = useMemo(() => {
    const docs: PlannerDocument[] = [];
    if (!isVault) {
      const activeDay =
        workspace.days.find((d) => d.id === workspace.activeDayId) ?? workspace.days[0];
      const daySummaryLines = workspace.courses.map(
        (c) =>
          `${WEEKDAYS[c.weekday - 1] || '周一'} ${c.start}-${c.end}《${c.title}》${
            c.room ? ` 教室:${c.room}` : ''
          }${c.teacher ? ` 教师:${c.teacher}` : ''} (${c.weeks})`,
      );
      const dayHasConflict = Boolean(
        activeDay?.nodes.some((n) => n.conflictBranch && !n.conflictBranch.resolved),
      );
      const conflictSummary = dayHasConflict
        ? `当前选中日（${activeDay?.weekday || '今日'}）存在时间冲突节点，建议在时光轨点击「一键冲突自愈」。`
        : `当前选中日（${activeDay?.weekday || '今日'}）排课无重叠冲突。`;
      const pendingTasks = workspace.tasks
        .filter((t) => !t.archived)
        .slice(0, 6)
        .map((t) => `待办：${t.title}`);

      docs.push({
        document_id: 'live-timeline-context',
        title: `当前时光轨课表（共 ${workspace.courses.length} 门）`,
        text: [conflictSummary, ...daySummaryLines, ...pendingTasks].join('\n'),
        source_refs: [{ document_id: 'live-timeline-context' }],
      });
    }

    const activeFolio = workspace.materials.find(
      (m) => m.id === workspace.activeFolioId,
    );
    const otherMaterials = workspace.materials
      .filter((m) => !m.archived && m.id !== workspace.activeFolioId)
      .slice(0, isVault ? 4 : 2);
    const orderedMaterials = activeFolio
      ? [activeFolio, ...otherMaterials]
      : otherMaterials;

    orderedMaterials.forEach((mat) => {
      docs.push(plannerDocumentFromMaterial(mat));
    });

    return docs;
  }, [
    isVault,
    workspace.activeDayId,
    workspace.activeFolioId,
    workspace.courses,
    workspace.days,
    workspace.materials,
    workspace.tasks,
  ]);

  const quickPrompts = isVault
    ? [
        '总结当前卷宗核心要点',
        '提取全部考试时间与地点',
        '期中考试允许带计算器吗？',
      ]
    : [
        '分析今日排课与冲突',
        '帮我找本周空闲自习时段',
        '总结当前未完成待办',
      ];

  const engineSummary = getActiveEngineSummary(aiConfig);

  const sendQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || busy) return;
    setErrorMsg('');
    setInput('');
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: q },
    ]);
    setBusy(true);
    triggerSensory('tick');

    try {
      const reply = await askChat(q, contextDocs);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: reply.answer,
        },
      ]);
      triggerSensory('confirm');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'AI 响应异常，请检查网络或配置你的直连 API Key',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleQuickFile = async (file: File) => {
    setErrorMsg('');
    setParsedCourses(null);
    setScanning(true);
    try {
      if (!isVault) {
        const res = await parseScheduleScreenshot(file);
        const mapped: ImportedCourse[] = res.courses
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
        if (!mapped.length) {
          setErrorMsg(res.warnings[0] || '未能在截图中识别到有效课程，可尝试配置视觉 API 或粘贴课表文本');
          return;
        }
        setParsedCourses(mapped);
        triggerSensory('confirm');
      } else {
        const created = await actions.triggerIntakeUpload(file);
        setMessages((prev) => [
          ...prev,
          {
            id: `sys-${Date.now()}`,
            role: 'assistant',
            text: `已将「${created.title}」解析并存入资料匣，可直接在下方针对这份新资料提问。`,
          },
        ]);
        triggerSensory('confirm');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : '识别失败，请点击右上角引擎标签配置支持视觉的模型 Key',
      );
    } finally {
      setScanning(false);
    }
  };

  const handleGotoPortal = () => {
    triggerSensory('morph');
    onClose();
    recordTabNavigation(isVault ? '/vault' : '/timeline', '/portal');
    navigate('/portal');
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex min-h-[100dvh] w-full items-end justify-center overflow-hidden bg-surface/65 backdrop-blur-sm"
        >
          <button
            type="button"
            aria-label="关闭页内 AI 快捷助手"
            onClick={onClose}
            className="absolute inset-0 cursor-default"
          />

          <motion.section
            data-testid="quick-ai-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-ai-drawer-title"
            style={{ y: dragY }}
            initial={reducedMotion ? { opacity: 0 } : { y: 42, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { y: 36, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="liquid-glass-strong relative z-10 flex max-h-[78dvh] w-full max-w-[390px] flex-col overflow-hidden rounded-t-monolith border-t border-cyan-aurora/35 px-4 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] shadow-monolith"
          >
            <div
              {...gripHandlers}
              className="-mx-4 -mt-3 mb-2 cursor-grab touch-none px-4 pt-3 pb-1.5 active:cursor-grabbing"
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-white/25" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-cyan-aurora" />
                <h2
                  id="quick-ai-drawer-title"
                  className="truncate text-[15px] font-bold text-on-surface"
                >
                  {isVault ? '资料助手' : '课表助手'}
                </h2>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  data-testid="quick-ai-goto-portal"
                  onClick={handleGotoPortal}
                  className="inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10.5px] font-medium text-on-surface-variant transition-colors hover:border-cyan-aurora/45 hover:text-cyan-aurora"
                >
                  导入台
                  <ArrowUpRight className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭"
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant hover:text-on-surface"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Engine & Context Toolbar */}
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-surface/65 px-2.5 py-1.5">
              <button
                type="button"
                data-testid="quick-ai-engine-chip"
                onClick={() => requestOpenAiSettings()}
                className="flex min-w-0 items-center gap-1.5 text-[10.5px] text-cyan-aurora hover:underline"
              >
                <Cpu className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">引擎：{engineSummary.label}</span>
              </button>

              <button
                type="button"
                data-testid="quick-ai-upload-btn"
                disabled={scanning}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-aurora/40 bg-emerald-aurora/12 px-2.5 py-1 text-[10.5px] font-medium text-emerald-aurora hover:bg-emerald-aurora/20 disabled:opacity-50"
              >
                {scanning ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : isVault ? (
                  <Upload className="h-3 w-3" />
                ) : (
                  <ImageIcon className="h-3 w-3" />
                )}
                {scanning ? '识别中...' : isVault ? '识图入库' : '截图识课表'}
              </button>

              <input
                ref={fileInputRef}
                type="file"
                aria-label={isVault ? '上传资料或截图入库' : '选择课表截图识别'}
                accept={isVault ? '.pdf,.docx,.txt,.md,image/*' : 'image/*'}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleQuickFile(file);
                }}
              />
            </div>

            {/* Inline Parsed Courses Preview (when scanning timetable inside Timeline drawer) */}
            {parsedCourses && parsedCourses.length > 0 && (
              <div className="mt-2.5 space-y-2 rounded-2xl border border-emerald-aurora/35 bg-emerald-aurora/10 p-2.5">
                <div className="flex items-center justify-between text-xs">
                  <strong className="flex items-center gap-1 text-emerald-aurora">
                    <CalendarPlus className="h-3.5 w-3.5" />
                    识别到 {parsedCourses.length} 门课程
                  </strong>
                  <button
                    type="button"
                    onClick={() => {
                      actions.importCourses(parsedCourses, 'merge');
                      setParsedCourses(null);
                      triggerSensory('confirm');
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-aurora px-2.5 py-1 text-[10.5px] font-bold text-on-secondary"
                  >
                    <Check className="h-3 w-3" />
                    写入课表
                  </button>
                </div>
                <ul className="max-h-24 space-y-1 overflow-y-auto text-[11px]">
                  {parsedCourses.map((c, idx) => (
                    <li
                      key={`${c.title}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-surface/70 px-2 py-1"
                    >
                      <span className="truncate text-on-surface">{c.title}</span>
                      <span className="shrink-0 font-mono text-[10px] text-cyan-aurora tabular-nums">
                        {WEEKDAYS[c.weekday - 1]} {c.start}–{c.end}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Quick Prompt Pills */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={busy}
                  onClick={() => void sendQuestion(prompt)}
                  className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] text-on-surface-variant transition-colors hover:border-cyan-aurora/45 hover:text-on-surface disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Conversation Stream */}
            <div
              ref={listRef}
              className="mt-2.5 min-h-[112px] max-h-[34dvh] flex-1 space-y-2 overflow-y-auto rounded-2xl border border-white/10 bg-surface/55 p-2.5"
            >
              {messages.length === 0 ? (
                <div className="flex h-full min-h-[92px] flex-col items-center justify-center px-3 text-center">
                  <p className="text-xs font-medium text-on-surface">
                    {isVault
                      ? `已挂载当前卷宗与 ${Math.max(0, contextDocs.length)} 份资料上下文`
                      : `已同步 ${workspace.courses.length} 门课表与 ${workspace.tasks.filter((t) => !t.archived).length} 项待办`}
                  </p>
                  <p className="mt-1 text-[10.5px] text-on-surface-muted">
                    点击上方快捷问题或直接提问，不会离开当前页面。
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-cyan-aurora/20 text-on-surface border border-cyan-aurora/35'
                          : 'bg-surface-elevated/90 text-on-surface border border-white/10'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                ))
              )}

              {busy && (
                <div className="flex items-center gap-2 px-2 py-1 text-xs text-cyan-aurora">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>正在结合当前页面上下文分析...</span>
                </div>
              )}
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/15 px-3 py-1.5 text-[11px] text-primary"
              >
                <span className="min-w-0 truncate">{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => requestOpenAiSettings()}
                  className="shrink-0 font-mono text-[10px] text-cyan-aurora underline"
                >
                  配置 AI
                </button>
              </div>
            )}

            {/* Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendQuestion(input);
              }}
              className="mt-2.5 flex items-center gap-2 pb-1"
            >
              <input
                type="text"
                data-testid="quick-ai-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  isVault ? '针对当前资料提问...' : '问问今日课表、冲突或复习安排...'
                }
                className="min-w-0 flex-1 rounded-full border border-white/15 bg-surface/80 px-3.5 py-2 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-cyan-aurora/60"
              />
              <button
                type="submit"
                data-testid="quick-ai-send-btn"
                disabled={!input.trim() || busy}
                aria-label="发送快捷提问"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-cyan-aurora to-emerald-aurora text-on-secondary shadow-glow-cyan transition-transform active:scale-95 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
