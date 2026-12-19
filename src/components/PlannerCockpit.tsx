import { motion } from 'motion/react';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  Loader2,
  MessageSquare,
  Paperclip,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AgentMessage, ChatReply, MaterialItem, PlanPreview } from '../types/aura';
import { triggerSensory } from '../utils/sensory';

export interface PlannerCockpitProps {
  readonly materials: MaterialItem[];
  readonly onRunPlanner: (
    question: string,
    selectedMaterialIds?: string[],
    signal?: AbortSignal,
  ) => Promise<PlanPreview>;
  readonly onRunChat: (
    question: string,
    selectedMaterialIds?: string[],
    signal?: AbortSignal,
  ) => Promise<ChatReply>;
}

const PLAN_PRESETS = [
  '请帮我拆解出需要完成的事项和截止时间',
  '识别资料中冲突或提前的考试安排',
];

const CHAT_PRESETS = [
  '期中考试允许携带计算器吗？',
  '概括目前所有待确认课程的变更要点',
];

export function PlannerCockpit({
  materials,
  onRunPlanner,
  onRunChat,
}: Readonly<PlannerCockpitProps>) {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<'planner' | 'chat'>('planner');
  const [showPicker, setShowPicker] = useState(false);

  const activeMaterials = useMemo(() => materials.filter((m) => !m.archived), [materials]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    activeMaterials.slice(0, 2).map((m) => m.id),
  );
  const hasAutoInitializedRef = useRef(activeMaterials.length > 0);
  const mountedRef = useRef(true);

  // Sync default selection once when active materials first arrive; preserve deliberate empty selection thereafter
  useEffect(() => {
    setSelectedIds((prev) => {
      const valid = prev.filter((id) => activeMaterials.some((m) => m.id === id));
      if (!hasAutoInitializedRef.current && activeMaterials.length > 0) {
        hasAutoInitializedRef.current = true;
        return activeMaterials.slice(0, 2).map((m) => m.id);
      }
      if (valid.length === prev.length) return prev;
      return valid;
    });
  }, [activeMaterials]);

  // Planner state
  const [planQuestion, setPlanQuestion] = useState(PLAN_PRESETS[0]);
  const [planLoading, setPlanLoading] = useState(false);
  const [planPreview, setPlanPreview] = useState<PlanPreview | null>(null);
  const [planError, setPlanError] = useState('');
  const planAbortRef = useRef<AbortController | null>(null);

  // Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<AgentMessage[]>([]);
  const [chatError, setChatError] = useState('');
  const chatAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const planController = planAbortRef.current;
      planAbortRef.current = null;
      planController?.abort();

      const chatController = chatAbortRef.current;
      chatAbortRef.current = null;
      chatController?.abort();
    };
  }, []);

  const toggleMaterialId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleRunPlan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const prompt = planQuestion.trim();
    if (!prompt || planLoading) return;

    planAbortRef.current?.abort();
    const controller = new AbortController();
    planAbortRef.current = controller;
    setPlanError('');
    setPlanLoading(true);

    try {
      const result = await onRunPlanner(prompt, selectedIds, controller.signal);
      if (mountedRef.current && planAbortRef.current === controller) {
        setPlanPreview(result);
      }
    } catch (err) {
      if (!mountedRef.current || planAbortRef.current !== controller) return;
      if (controller.signal.aborted) {
        setPlanError('已取消规划生成请求');
      } else {
        setPlanError(
          err instanceof Error ? err.message : '云端规划服务暂不可用，请稍后重试',
        );
      }
    } finally {
      if (mountedRef.current && planAbortRef.current === controller) {
        planAbortRef.current = null;
        setPlanLoading(false);
      }
    }
  };

  const handleSendChat = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const prompt = chatInput.trim();
    if (!prompt || chatLoading) return;

    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    setChatMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: prompt },
    ]);
    setChatInput('');
    setChatError('');
    setChatLoading(true);

    try {
      const reply = await onRunChat(prompt, selectedIds, controller.signal);
      if (mountedRef.current && chatAbortRef.current === controller) {
        setChatMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: 'assistant', text: reply.answer },
        ]);
      }
    } catch (err) {
      if (!mountedRef.current || chatAbortRef.current !== controller) return;
      if (controller.signal.aborted) {
        setChatError('已取消对话请求');
      } else {
        const msg =
          err instanceof Error ? err.message : '云端对话服务暂不可用，请稍后重试';
        setChatError(msg);
        setChatMessages((prev) => [
          ...prev,
          { id: `e-${Date.now()}`, role: 'assistant', text: `无法完成回答：${msg}` },
        ]);
      }
    } finally {
      if (mountedRef.current && chatAbortRef.current === controller) {
        chatAbortRef.current = null;
        setChatLoading(false);
      }
    }
  };

  return (
    <div className="kinetic-glass-strong rounded-monolith border border-specular-border-hot p-3.5">
      {/* Dual-Mode Header & Tab Switcher */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            triggerSensory('tick');
            setExpanded((v) => !v);
          }}
          aria-expanded={expanded}
          className="flex min-w-0 items-center gap-2 text-left"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-cyan-aurora/40 bg-cyan-aurora/15 text-cyan-aurora">
            <Bot className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <h2 className="truncate text-xs font-bold text-on-surface">
                {expanded
                  ? mode === 'planner'
                    ? 'AI 计划拆解台'
                    : '卷宗上下文问答'
                  : 'AI 计划与卷宗问答'}
              </h2>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-on-surface-variant transition-transform duration-200 ${
                  expanded ? 'rotate-180' : ''
                }`}
              />
            </div>
            <span className="block truncate text-[10px] text-on-surface-variant">
              {expanded
                ? '引用已导入卷宗生成草稿或即时问答'
                : '点击右侧「规划」或「对话」立即展开'}
            </span>
          </div>
        </button>

        <div className="relative flex shrink-0 items-center rounded-full border border-white/15 bg-surface/75 p-0.5">
          <button
            type="button"
            data-testid="planner-mode-tab"
            onClick={() => {
              triggerSensory('tick');
              setMode('planner');
              setExpanded(true);
            }}
            className={`relative z-10 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
              expanded && mode === 'planner' ? 'text-on-surface' : 'text-on-surface-variant'
            }`}
          >
            {expanded && mode === 'planner' && (
              <motion.span
                layoutId="portal-cockpit-tab"
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                className="absolute inset-0 -z-10 rounded-full border border-cyan-aurora/45 bg-cyan-aurora/20"
              />
            )}
            <Sparkles className="h-3 w-3 text-cyan-aurora" />
            <span>规划</span>
          </button>

          <button
            type="button"
            data-testid="chat-mode-tab"
            onClick={() => {
              triggerSensory('tick');
              setMode('chat');
              setExpanded(true);
            }}
            className={`relative z-10 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
              expanded && mode === 'chat' ? 'text-on-surface' : 'text-on-surface-variant'
            }`}
          >
            {expanded && mode === 'chat' && (
              <motion.span
                layoutId="portal-cockpit-tab"
                transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                className="absolute inset-0 -z-10 rounded-full border border-emerald-aurora/45 bg-emerald-aurora/20"
              />
            )}
            <MessageSquare className="h-3 w-3 text-emerald-aurora" />
            <span>对话</span>
          </button>
        </div>
      </div>

      {expanded && (
        <>
      {/* Context Material Picker Toggle */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowPicker((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-surface/65 px-2.5 py-1 text-[10.5px] text-on-surface-variant hover:border-cyan-aurora/45 hover:text-on-surface"
        >
          <Paperclip className="h-3 w-3 text-cyan-aurora" />
          <span>引用卷宗 ({selectedIds.length}/{materials.length})</span>
        </button>
        <span className="font-mono text-[10px] text-on-surface-muted">
          {selectedIds.length > 0 ? '已挂载检索上下文' : '全量活跃资料'}
        </span>
      </div>

      {showPicker && (
        <div className="mt-2 max-h-32 space-y-1 overflow-y-auto rounded-2xl border border-white/12 bg-surface/80 p-2">
          {materials.length === 0 ? (
            <p className="py-1 text-center text-[11px] text-on-surface-muted">
              暂无资料，请先在上方导入通知或讲义。
            </p>
          ) : (
            materials.map((mat) => {
              const checked = selectedIds.includes(mat.id);
              return (
                <button
                  key={mat.id}
                  type="button"
                  onClick={() => toggleMaterialId(mat.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1 text-left text-[11px] hover:bg-white/5"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? 'border-cyan-aurora bg-cyan-aurora text-surface'
                          : 'border-white/25'
                      }`}
                    >
                      {checked && <Check className="h-2.5 w-2.5" />}
                    </span>
                    <span className="truncate text-on-surface">{mat.title}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[9.5px] text-on-surface-muted">
                    {mat.courseCode || mat.type}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Mode 1: AI Planner */}
      {mode === 'planner' ? (
        <div className="mt-2.5 space-y-2.5">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {PLAN_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setPlanQuestion(preset)}
                className="shrink-0 rounded-full border border-white/10 bg-surface/60 px-2.5 py-1 text-[10px] text-on-surface-variant hover:border-cyan-aurora/40 hover:text-on-surface"
              >
                {preset}
              </button>
            ))}
          </div>

          <form onSubmit={handleRunPlan} className="space-y-2">
            <textarea
              rows={2}
              value={planQuestion}
              onChange={(e) => setPlanQuestion(e.target.value)}
              placeholder="输入你想拆解的目标，例如：按时间线提取所有期中考试与作业节点..."
              className="w-full rounded-2xl border border-white/15 bg-surface/75 p-2.5 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-cyan-aurora/60"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] text-on-surface-variant">
                生成草稿供人工核准，不会自动覆盖课表
              </span>
              {planLoading ? (
                <button
                  type="button"
                  onClick={() => planAbortRef.current?.abort()}
                  className="inline-flex items-center gap-1 rounded-full border border-primary/45 bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary"
                >
                  <X className="h-3.5 w-3.5" />
                  取消请求
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!planQuestion.trim()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-aurora to-emerald-aurora px-3.5 py-1.5 text-xs font-bold text-surface shadow-glow-cyan disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  生成计划草稿
                </button>
              )}
            </div>
          </form>

          {planLoading && (
            <div className="flex items-center gap-2 rounded-2xl border border-cyan-aurora/30 bg-cyan-aurora/10 px-3 py-2 text-xs text-cyan-aurora">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>正在分析所选卷宗并构建时间节点...</span>
            </div>
          )}

          {planError && (
            <div className="flex items-start gap-2 rounded-2xl border border-primary/35 bg-primary/10 px-3 py-2 text-xs text-primary">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{planError}</span>
            </div>
          )}

          {planPreview && (
            <div className="space-y-2 rounded-2xl border border-emerald-aurora/30 bg-surface/80 p-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-on-surface">{planPreview.title}</h3>
                <span className="rounded-full border border-amber-gold/35 bg-secondary/15 px-2 py-0.5 font-mono text-[9.5px] text-amber-gold">
                  DRAFT · {planPreview.nodes.length} 节点
                </span>
              </div>

              {planPreview.warnings.length > 0 && (
                <p className="text-[11px] text-amber-gold">
                  {planPreview.warnings.join(' · ')}
                </p>
              )}

              <div className="space-y-1.5">
                {planPreview.nodes.map((node, idx) => (
                  <div
                    key={node.node_id || idx}
                    className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-surface-elevated/90 px-2.5 py-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-on-surface">
                        {idx + 1}. {node.name}
                      </p>
                      {node.conflict && (
                        <p className="mt-0.5 text-[10px] text-primary">
                          冲突提示：{node.conflict}
                        </p>
                      )}
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-cyan-aurora tabular-nums">
                      <CalendarClock className="h-3 w-3" />
                      {node.due || '待确认'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Mode 2: AI Document Chat */
        <div className="mt-2.5 space-y-2.5">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {CHAT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setChatInput(preset)}
                className="shrink-0 rounded-full border border-white/10 bg-surface/60 px-2.5 py-1 text-[10px] text-on-surface-variant hover:border-emerald-aurora/40 hover:text-on-surface"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="max-h-48 space-y-2 overflow-y-auto rounded-2xl border border-white/10 bg-surface/65 p-2.5">
            {chatMessages.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-on-surface-muted">
                基于所选卷宗内容提问，UniX 会给出带原文依据的回答。
              </p>
            ) : (
              chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-cyan-aurora/20 text-on-surface border border-cyan-aurora/35'
                        : 'bg-surface-elevated text-on-surface/90 border border-white/10'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))
            )}
            {chatLoading && (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-aurora">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>UniX 正在检索卷宗并作答...</span>
              </div>
            )}
          </div>

          {chatError && (
            <p className="text-[11px] text-primary" role="alert">
              {chatError}
            </p>
          )}

          <form onSubmit={handleSendChat} className="flex items-center gap-2">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="针对已选资料提问..."
              className="min-w-0 flex-1 rounded-full border border-white/15 bg-surface/80 px-3.5 py-2 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-emerald-aurora/60"
            />
            {chatLoading ? (
              <button
                type="button"
                aria-label="取消对话请求"
                onClick={() => chatAbortRef.current?.abort()}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-primary/45 bg-primary/15 text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!chatInput.trim()}
                aria-label="发送问题"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-aurora text-surface shadow-glow-emerald disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </form>
        </div>
      )}
        </>
      )}
    </div>
  );
}
