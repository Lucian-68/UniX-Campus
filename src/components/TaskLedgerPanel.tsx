import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Inbox,
  MessageSquarePlus,
  RotateCcw,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Task, TaskFeedback } from '../types/aura';

export type TaskLedgerTab = 'open' | 'done' | 'archived';

export interface TaskLedgerPanelProps {
  readonly tasks: Task[];
  readonly onToggleTaskNode: (taskId: string, nodeId: string) => void;
  readonly onArchiveTask: (taskId: string, archived?: boolean) => void;
  readonly onRestoreTask: (taskId: string) => void;
  readonly onSubmitFeedback: (
    taskId: string,
    feedback: Omit<TaskFeedback, 'createdAt'> & { createdAt?: string },
  ) => void;
}

const FEEDBACK_OPTIONS = [
  { emoji: '😊', label: '顺利完成' },
  { emoji: '🙂', label: '还算顺利' },
  { emoji: '😐', label: '比较平淡' },
  { emoji: '😵‍💫', label: '过程较难' },
] as const;

function formatTaskDue(due: string): string {
  const normalized = due.trim();
  if (!normalized) return '日期待确认';
  return normalized.replace('T', ' ').replace(/-/g, '.');
}

function useNativeModalDialog(open: boolean, onClose: () => void) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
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

    // Fallback light-dismiss for runtimes without <dialog closedby="any">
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

  return dialogRef;
}

export function TaskLedgerPanel({
  tasks,
  onToggleTaskNode,
  onArchiveTask,
  onRestoreTask,
  onSubmitFeedback,
}: Readonly<TaskLedgerPanelProps>) {
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<TaskLedgerTab>('open');
  const [archiveConfirmTask, setArchiveConfirmTask] = useState<Task | null>(null);
  const [feedbackTask, setFeedbackTask] = useState<Task | null>(null);
  const [selectedEmoji, setSelectedEmoji] = useState('');
  const [comment, setComment] = useState('');

  const archiveDialogRef = useNativeModalDialog(Boolean(archiveConfirmTask), () =>
    setArchiveConfirmTask(null),
  );
  const feedbackDialogRef = useNativeModalDialog(Boolean(feedbackTask), () =>
    setFeedbackTask(null),
  );

  const counts = useMemo(() => {
    const open = tasks.filter(
      (t) => !t.archived && t.nodes.some((n) => !n.completed),
    ).length;
    const done = tasks.filter(
      (t) => !t.archived && t.nodes.length > 0 && t.nodes.every((n) => n.completed),
    ).length;
    const archived = tasks.filter((t) => t.archived).length;
    return { open, done, archived };
  }, [tasks]);

  const shownTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (tab === 'archived') return task.archived;
      if (tab === 'done') {
        return !task.archived && task.nodes.length > 0 && task.nodes.every((n) => n.completed);
      }
      return !task.archived && task.nodes.some((n) => !n.completed);
    });
  }, [tab, tasks]);

  const handleToggleNode = (task: Task, nodeId: string) => {
    if (task.archived) return;
    const target = task.nodes.find((n) => n.id === nodeId);
    if (!target) return;
    const willCompleteAll =
      !target.completed &&
      task.nodes.every((n) => (n.id === nodeId ? true : n.completed));

    onToggleTaskNode(task.id, nodeId);

    if (willCompleteAll) {
      setArchiveConfirmTask({
        ...task,
        nodes: task.nodes.map((n) => (n.id === nodeId ? { ...n, completed: true } : n)),
      });
    }
  };

  const openFeedbackFor = (task: Task) => {
    setSelectedEmoji(task.feedback?.emoji ?? '');
    setComment(task.feedback?.comment ?? '');
    setFeedbackTask(task);
  };

  const handleConfirmArchive = () => {
    if (!archiveConfirmTask) return;
    const target = archiveConfirmTask;
    onArchiveTask(target.id, true);
    setArchiveConfirmTask(null);
    openFeedbackFor(target);
  };

  const handleSaveFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackTask) return;
    const chosen = FEEDBACK_OPTIONS.find((opt) => opt.emoji === selectedEmoji);
    if (!selectedEmoji && !comment.trim()) return;
    onSubmitFeedback(feedbackTask.id, {
      emoji: selectedEmoji,
      label: chosen?.label ?? '复盘备注',
      comment: comment.trim(),
    });
    setFeedbackTask(null);
  };

  const selectedFeedbackOption = FEEDBACK_OPTIONS.find((opt) => opt.emoji === selectedEmoji);

  return (
    <section className="mt-2.5" aria-label="待办事项账本">
      <button
        type="button"
        data-testid="task-ledger-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="liquid-glass flex w-full items-center justify-between gap-2 rounded-2xl border border-white/12 px-3.5 py-2.5 text-left shadow-monolith transition-colors hover:border-cyan-aurora/40"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-cyan-aurora/35 bg-cyan-aurora/12 text-cyan-aurora">
            <Inbox className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-on-surface">待办节点账本</span>
              <span className="rounded-full border border-cyan-aurora/35 bg-cyan-aurora/12 px-1.5 py-0.5 font-mono text-[10px] text-cyan-aurora tabular-nums">
                {counts.open} 待办
              </span>
            </div>
            <p className="truncate font-mono text-[10px] text-on-surface-variant tabular-nums">
              待处理 {counts.open} · 已完成 {counts.done} · 已归档 {counts.archived}
            </p>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] text-on-surface-variant">
          {expanded ? '收起' : '展开'}
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            <div className="liquid-glass mt-2 rounded-2xl border border-white/12 p-3 shadow-monolith">
              <div
                role="tablist"
                aria-label="待办事项状态"
                className="grid grid-cols-3 gap-1 rounded-full border border-white/10 bg-surface/65 p-1"
              >
                {(
                  [
                    { id: 'open', label: `待处理 (${counts.open})` },
                    { id: 'done', label: `已完成 (${counts.done})` },
                    { id: 'archived', label: `已归档 (${counts.archived})` },
                  ] as const
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      id={`task-ledger-tab-${item.id}`}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(item.id)}
                      className={`relative rounded-full py-1.5 font-mono text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-b-2 border-cyan-aurora bg-white/12 text-on-surface'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div
                role="tabpanel"
                aria-labelledby={`task-ledger-tab-${tab}`}
                className="mt-2.5 space-y-2"
              >
                {shownTasks.map((task) => {
                  const allCompleted =
                    task.nodes.length > 0 && task.nodes.every((n) => n.completed);
                  return (
                    <article
                      key={task.id}
                      className="rounded-xl border border-white/10 bg-surface/65 p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-xs font-semibold text-on-surface">
                            {task.title}
                          </h3>
                          <p className="mt-0.5 truncate font-mono text-[10px] text-on-surface-muted">
                            来源：{task.source}
                          </p>
                        </div>
                        {task.materialId && (
                          <Link
                            to={`/reader/${task.materialId}`}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-secondary/35 bg-secondary/10 px-2 py-0.5 font-mono text-[10px] text-amber-gold hover:bg-secondary/20"
                          >
                            <BookOpen className="h-3 w-3" />
                            原件
                          </Link>
                        )}
                      </div>

                      <div className="mt-2 space-y-1.5">
                        {task.nodes.map((node) =>
                          task.archived ? (
                            <div
                              key={node.id}
                              aria-label={`${node.label}，已归档，仅供查看`}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-surface-elevated/60 px-2.5 py-1.5 text-[11px] text-on-surface-variant"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-emerald-aurora/40 bg-emerald-aurora/15 text-emerald-aurora">
                                  {node.completed ? (
                                    <Check className="h-2.5 w-2.5" />
                                  ) : (
                                    <Archive className="h-2.5 w-2.5" />
                                  )}
                                </span>
                                <span className={node.completed ? 'line-through opacity-75' : ''}>
                                  {node.label}
                                </span>
                              </span>
                              <time className="shrink-0 font-mono text-[10px] text-on-surface-muted tabular-nums">
                                {formatTaskDue(node.due)}
                              </time>
                            </div>
                          ) : (
                            <label
                              key={node.id}
                              className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-white/10 bg-surface-elevated/75 px-2.5 py-1.5 text-[11px] transition-colors hover:border-cyan-aurora/35"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={node.completed}
                                  onChange={() => handleToggleNode(task, node.id)}
                                  className="sr-only"
                                />
                                <span
                                  aria-hidden="true"
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                    node.completed
                                      ? 'border-emerald-aurora bg-emerald-aurora text-on-secondary'
                                      : 'border-white/25 bg-surface text-transparent'
                                  }`}
                                >
                                  <Check className="h-2.5 w-2.5" />
                                </span>
                                <span
                                  className={`truncate ${
                                    node.completed
                                      ? 'text-on-surface-muted line-through'
                                      : 'text-on-surface'
                                  }`}
                                >
                                  {node.label}
                                </span>
                              </span>
                              <time className="shrink-0 font-mono text-[10px] text-cyan-aurora tabular-nums">
                                {formatTaskDue(node.due)}
                              </time>
                            </label>
                          ),
                        )}
                      </div>

                      {task.feedback && (
                        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-aurora/25 bg-emerald-aurora/10 px-2.5 py-1 text-[10.5px] text-emerald-aurora">
                          <span className="truncate">
                            {task.feedback.emoji || '📝'} {task.feedback.label}
                            {task.feedback.comment ? ` · ${task.feedback.comment}` : ''}
                          </span>
                        </div>
                      )}

                      <div className="mt-2 flex items-center justify-end gap-2">
                        {!task.archived && allCompleted && (
                          <button
                            type="button"
                            onClick={() => setArchiveConfirmTask(task)}
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-aurora/40 bg-emerald-aurora/15 px-2.5 py-1 text-[10.5px] font-medium text-emerald-aurora transition-transform active:scale-95"
                          >
                            <Archive className="h-3 w-3" />
                            归档并写反馈
                          </button>
                        )}
                        {task.archived && (
                          <>
                            <button
                              type="button"
                              onClick={() => openFeedbackFor(task)}
                              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10.5px] text-on-surface-variant hover:text-on-surface"
                            >
                              <MessageSquarePlus className="h-3 w-3" />
                              {task.feedback ? '更新反馈' : '写反馈'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRestoreTask(task.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-cyan-aurora/40 bg-cyan-aurora/15 px-2.5 py-1 text-[10.5px] font-medium text-cyan-aurora transition-transform active:scale-95"
                            >
                              <RotateCcw className="h-3 w-3" />
                              恢复事项
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}

                {shownTasks.length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/15 bg-surface/40 px-3 py-5 text-center text-xs text-on-surface-variant">
                    {tab === 'archived'
                      ? '暂无已归档事项，完成所有节点后可归档并记录反馈。'
                      : tab === 'done'
                        ? '暂无已完成事项，勾选节点后将自动归入此处。'
                        : '当前没有待处理节点，导入新资料后会自动生成。'}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Archive Confirm Native Modal Dialog */}
      <dialog
        ref={archiveDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="archive-confirm-title"
        className="liquid-glass-strong m-auto w-[calc(100%-2rem)] max-w-[360px] overscroll-contain rounded-monolith border border-specular-border-hot p-5 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
      >
        {archiveConfirmTask && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-aurora/40 bg-emerald-aurora/15 text-emerald-aurora">
                  <CheckCircle2 className="h-4 w-4" />
                </span>
                <div>
                  <h1 id="archive-confirm-title" className="text-sm font-bold text-on-surface">
                    归档这项事项？
                  </h1>
                  <p className="mt-0.5 text-xs text-on-surface-variant">
                    {archiveConfirmTask.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArchiveConfirmTask(null)}
                aria-label="关闭"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-on-surface-variant">
              所有节点已经完成。归档后会暂停原生提醒调度并转入「已归档」队列。
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setArchiveConfirmTask(null)}
                className="rounded-full border border-white/15 bg-surface/65 px-4 py-2 text-xs font-medium text-on-surface-variant"
              >
                暂不归档
              </button>
              <button
                type="button"
                onClick={handleConfirmArchive}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-aurora to-cyan-aurora px-4 py-2 text-xs font-bold text-on-secondary shadow-glow-emerald"
              >
                <Archive className="h-3.5 w-3.5" />
                归档并写反馈
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Task Feedback Native Modal Dialog */}
      <dialog
        ref={feedbackDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="task-feedback-title"
        className="liquid-glass-strong m-auto w-[calc(100%-2rem)] max-w-[360px] overscroll-contain rounded-monolith border border-specular-border-hot p-5 text-on-surface shadow-monolith backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-surface/80 backdrop:backdrop-blur-sm"
      >
        {feedbackTask && (
          <form onSubmit={handleSaveFeedback} className="space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-[10px] tracking-widest text-emerald-aurora uppercase">
                  TASK RETROSPECTIVE
                </span>
                <h1 id="task-feedback-title" className="text-sm font-bold text-on-surface">
                  归档复盘反馈
                </h1>
                <p className="mt-0.5 truncate text-xs text-on-surface-variant">
                  {feedbackTask.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeedbackTask(null)}
                aria-label="关闭"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-on-surface-variant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-on-surface-variant">
                这次处理得怎么样？
              </legend>
              <div className="grid grid-cols-2 gap-2" role="radiogroup">
                {FEEDBACK_OPTIONS.map((option) => {
                  const selected = selectedEmoji === option.emoji;
                  return (
                    <label
                      key={option.emoji}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                        selected
                          ? 'border-emerald-aurora/60 bg-emerald-aurora/15 text-on-surface'
                          : 'border-white/10 bg-surface/65 text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <input
                        type="radio"
                        name="task-feedback-mood"
                        value={option.emoji}
                        checked={selected}
                        onChange={() => setSelectedEmoji(option.emoji)}
                        className="sr-only"
                      />
                      <span aria-hidden="true">{option.emoji}</span>
                      <span>{option.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <label className="block">
              <span className="text-xs font-medium text-on-surface-variant">
                写一句备注（可选）
              </span>
              <textarea
                name="taskFeedbackComment"
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="例如：下次可提前两天开始整理公式..."
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-surface/75 px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-muted outline-none focus:border-emerald-aurora/60"
              />
            </label>

            <p className="text-[10.5px] text-on-surface-muted">
              {selectedFeedbackOption
                ? `已选择「${selectedFeedbackOption.label}」，反馈仅保存在本地工作区。`
                : '请选择状态或输入备注后保存，也可稍后填写。'}
            </p>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setFeedbackTask(null)}
                className="rounded-full border border-white/15 bg-surface/65 px-4 py-2 text-xs font-medium text-on-surface-variant"
              >
                稍后填写
              </button>
              <button
                type="submit"
                disabled={!selectedEmoji && !comment.trim()}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-aurora to-cyan-aurora px-4 py-2 text-xs font-bold text-on-secondary shadow-glow-emerald disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
                保存反馈
              </button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
