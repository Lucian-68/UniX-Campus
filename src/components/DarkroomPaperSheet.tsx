import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  CalendarCheck2,
  Check,
  Clock,
  Edit3,
  Image as ImageIcon,
  MapPin,
  Maximize2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { FolioItem, Task } from '../types/aura';
import { consumeFolioMorphOrigin } from '../utils/morphHandoff';
import { triggerSensory } from '../utils/sensory';

export interface DarkroomPaperSheetProps {
  readonly folio: FolioItem;
  readonly linkedTasks?: Task[];
  readonly onUpdateParagraph: (folioId: string, idx: number, text: string) => void;
  readonly onVerifySync: (folioId: string) => void;
  readonly onToggleTaskNode?: (taskId: string, nodeId: string) => void;
}

const DEFAULT_GRADING_WEIGHTS = [
  { label: '平时作业', weight: '20%', highlight: false },
  { label: '期中测验', weight: '35%', highlight: true },
  { label: '期末论文', weight: '45%', highlight: false },
];

export function DarkroomPaperSheet({
  folio,
  linkedTasks = [],
  onUpdateParagraph,
  onVerifySync,
  onToggleTaskNode,
}: Readonly<DarkroomPaperSheetProps>) {
  const reducedMotion = useReducedMotion();
  const sheetRef = useRef<HTMLElement>(null);
  const morphX = useMotionValue(0);
  const morphY = useMotionValue(0);
  const morphScaleX = useMotionValue(1);
  const morphScaleY = useMotionValue(1);
  const morphRotateX = useMotionValue(0);
  const morphOpacity = useMotionValue(1);

  const [zoom, setZoom] = useState<'100%' | '125%'>('125%');
  const [editing, setEditing] = useState<boolean>(false);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);

  // Shared-Element FLIP Morph from WalletFolioFan card into Archival Ivory Paper Sheet
  useLayoutEffect(() => {
    const origin = consumeFolioMorphOrigin(folio.id);
    if (reducedMotion) return;

    const el = sheetRef.current;
    if (origin && el) {
      const dest = el.getBoundingClientRect();
      if (dest.width > 0 && dest.height > 0) {
        const dx = origin.left + origin.width / 2 - (dest.left + dest.width / 2);
        const dy = origin.top + origin.height / 2 - (dest.top + dest.height / 2);
        const sx = Math.max(0.55, Math.min(1.05, origin.width / dest.width));
        const sy = Math.max(0.38, Math.min(1.05, origin.height / dest.height));

        morphX.set(dx);
        morphY.set(dy);
        morphScaleX.set(sx);
        morphScaleY.set(sy);
        morphRotateX.set(7);
        morphOpacity.set(0.86);

        const spring = { type: 'spring' as const, stiffness: 320, damping: 30, mass: 0.9 };
        animate(morphX, 0, spring);
        animate(morphY, 0, spring);
        animate(morphScaleX, 1, spring);
        animate(morphScaleY, 1, spring);
        animate(morphRotateX, 0, spring);
        animate(morphOpacity, 1, { duration: 0.22, ease: 'easeOut' });
        return;
      }
    }

    // Standard deep-link crisp paper unfold
    morphY.set(14);
    morphOpacity.set(0.7);
    animate(morphY, 0, { type: 'spring', stiffness: 360, damping: 30 });
    animate(morphOpacity, 1, { duration: 0.22, ease: 'easeOut' });
  }, [folio.id, morphOpacity, morphRotateX, morphScaleX, morphScaleY, morphX, morphY, reducedMotion]);
  const safeHighlightIndex =
    folio.paragraphs.length > 0
      ? Math.max(0, Math.min(folio.highlightedParagraphIndex, folio.paragraphs.length - 1))
      : -1;
  const highlightedText =
    safeHighlightIndex >= 0 ? (folio.paragraphs[safeHighlightIndex] ?? '') : '';
  const [draft, setDraft] = useState<string>(highlightedText);

  useEffect(() => {
    if (!editing) {
      setDraft(highlightedText);
    }
  }, [editing, folio.id, highlightedText]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLightboxOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const saveEdit = () => {
    if (draft.trim()) {
      const targetIndex = safeHighlightIndex >= 0 ? safeHighlightIndex : 0;
      onUpdateParagraph(folio.id, targetIndex, draft.trim());
    }
    setEditing(false);
  };

  const weights =
    folio.gradingWeights && folio.gradingWeights.length > 0
      ? folio.gradingWeights
      : DEFAULT_GRADING_WEIGHTS;

  const taskNodes = linkedTasks.flatMap((task) =>
    task.nodes.map((node) => ({ taskId: task.id, taskTitle: task.title, node })),
  );

  const lightboxContent = (
    <AnimatePresence>
      {lightboxOpen && folio.imageDataUrl && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label="原始附件大图预览"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 pt-safe pb-safe"
        >
          <button
            type="button"
            aria-label="关闭大图预览"
            onClick={() => setLightboxOpen(false)}
            className="absolute inset-0 cursor-default"
          />
          <div className="relative z-10 flex max-h-full max-w-full flex-col items-center">
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="关闭大图"
              className="liquid-glass-strong mb-3 self-end rounded-full p-2 text-on-surface"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={folio.imageDataUrl}
              alt={`${folio.documentTitle} 原图`}
              className="max-h-[78dvh] max-w-full rounded-2xl border border-white/15 object-contain shadow-monolith"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className="relative flex min-h-[100dvh] flex-col justify-between px-3.5 pt-safe pb-safe">
      {/* Floating Obsidian Bezel Controls */}
      <div className="relative z-20 flex items-center justify-between gap-2 pb-2.5">
        <Link
          to="/vault"
          onClick={() => triggerSensory('tick')}
          className="liquid-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-on-surface transition-colors hover:border-specular-border-hot"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回资料匣
        </Link>

        <span className="liquid-glass truncate rounded-full px-3 py-1.5 font-mono text-[11px] text-on-surface-variant tabular-nums">
          {folio.courseCode} · {folio.highlightPage} / {folio.pageSummary}
        </span>

        <button
          type="button"
          data-testid="darkroom-zoom-btn"
          onClick={() => {
            triggerSensory('tick');
            setZoom((z) => (z === '125%' ? '100%' : '125%'));
          }}
          aria-label="切换阅读字号缩放"
          className="liquid-glass rounded-full border border-secondary/35 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-gold tabular-nums"
        >
          {zoom}
        </button>
      </div>

      {/* Warm Archival Ivory Paper Sheet (#FAF8F4) with GPU FLIP Morph */}
      <motion.article
        ref={sheetRef}
        data-testid="darkroom-sheet"
        style={{
          x: morphX,
          y: morphY,
          scaleX: morphScaleX,
          scaleY: morphScaleY,
          rotateX: morphRotateX,
          opacity: morphOpacity,
          transformPerspective: 1100,
          willChange: 'transform, opacity',
        }}
        className="relative z-10 flex-1 overflow-hidden rounded-3xl bg-ivory-sheet px-4 pt-3.5 pb-24 text-ivory-ink shadow-monolith"
      >
        {(folio.archiveCode || folio.department) && (
          <div className="flex items-center justify-between text-[11px] text-ivory-ink/55">
            <span className="truncate">{folio.department || folio.courseCode}</span>
            <span className="shrink-0 font-mono text-[10px]">{folio.highlightPage}</span>
          </div>
        )}

        <h1 className="mt-1.5 text-base font-bold leading-snug text-ivory-ink">
          {folio.documentTitle}
        </h1>
        <h2 className="mt-2 flex items-center gap-2 text-xs font-bold text-ivory-ink/90">
          <span className="h-3 w-1 rounded-full bg-secondary" />
          {folio.sectionHeading}
        </h2>

        {/* Optional Original Scan / Attachment Preview with Lightbox Trigger */}
        {folio.imageDataUrl && (
          <div className="mt-2.5 overflow-hidden rounded-2xl border border-ivory-ink/15 bg-white/75 p-2">
            <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-ivory-ink/75">
              <span className="inline-flex items-center gap-1 font-mono font-medium">
                <ImageIcon className="h-3 w-3 text-secondary" />
                原始图像附件
              </span>
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="inline-flex items-center gap-1 rounded-full bg-ivory-ink/10 px-2 py-0.5 font-medium text-ivory-ink hover:bg-ivory-ink/15"
              >
                <Maximize2 className="h-2.5 w-2.5" />
                放大查验
              </button>
            </div>
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="打开原始附件大图"
              className="block w-full overflow-hidden rounded-xl"
            >
              <img
                src={folio.imageDataUrl}
                alt={`${folio.documentTitle} 原始扫描附件`}
                className="max-h-36 w-full object-cover"
              />
            </button>
          </div>
        )}

        {/* Paragraphs with Amber Laser Highlight & Inline Calibration */}
        <div
          className={`mt-2.5 space-y-2 leading-relaxed ${
            zoom === '125%' ? 'text-[12.5px]' : 'text-[11px]'
          }`}
        >
          {folio.paragraphs.length === 0 ? (
            <div
              data-testid="darkroom-highlight"
              className="relative overflow-hidden rounded-xl border border-secondary/50 bg-secondary/15 p-3 shadow-sm"
            >
              <div
                aria-hidden="true"
                className="laser-sweep pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-secondary/35 to-transparent"
              />
              <span
                aria-hidden="true"
                className="absolute top-2 bottom-2 left-0 w-1 rounded-r bg-secondary"
              />
              {editing ? (
                <div className="relative z-10 space-y-2">
                  <textarea
                    aria-label="编辑光学高亮段落"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={4}
                    className="w-full rounded-lg border border-ivory-ink/20 bg-white/90 p-2 text-xs text-ivory-ink outline-none focus:border-secondary"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="rounded-lg border border-ivory-ink/20 px-2.5 py-1 text-[11px] text-ivory-ink/70"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={saveEdit}
                      className="rounded-lg bg-ivory-ink px-3 py-1 text-[11px] font-semibold text-ivory-sheet"
                    >
                      保存修订
                    </button>
                  </div>
                </div>
              ) : (
                <p className="relative z-10 pl-2 font-medium text-ivory-ink/75">
                  {folio.highlightSnippet || '暂无光学提取段落，点击「校准文字」补充原文内容。'}
                </p>
              )}

              <div className="relative z-10 mt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="darkroom-calibrate-btn"
                  onClick={() => {
                    setDraft(folio.highlightSnippet || '');
                    setEditing(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-ivory-ink/10 px-2.5 py-1 text-[10px] font-medium text-ivory-ink hover:bg-ivory-ink/20"
                >
                  <Edit3 className="h-3 w-3" />
                  校准文字
                </button>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 font-mono text-[10px] font-medium text-amber-gold shadow">
                  <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
                  AI 溯源 · {folio.confidence}%
                </span>
              </div>
            </div>
          ) : (
            folio.paragraphs.map((paragraph, idx) => {
              const isHighlighted = idx === safeHighlightIndex;
              if (!isHighlighted) {
                return (
                  <p key={idx} className="text-ivory-ink/80">
                    {paragraph}
                  </p>
                );
              }

              return (
                <div
                  key={idx}
                  data-testid="darkroom-highlight"
                  className="relative overflow-hidden rounded-xl border border-secondary/50 bg-secondary/15 p-3 shadow-sm"
                >
                  <div
                    aria-hidden="true"
                    className="laser-sweep pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-secondary/35 to-transparent"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-2 bottom-2 left-0 w-1 rounded-r bg-secondary"
                  />
                  {editing ? (
                    <div className="relative z-10 space-y-2">
                      <textarea
                        aria-label="编辑光学高亮段落"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        rows={4}
                        className="w-full rounded-lg border border-ivory-ink/20 bg-white/90 p-2 text-xs text-ivory-ink outline-none focus:border-secondary"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditing(false)}
                          className="rounded-lg border border-ivory-ink/20 px-2.5 py-1 text-[11px] text-ivory-ink/70"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={saveEdit}
                          className="rounded-lg bg-ivory-ink px-3 py-1 text-[11px] font-semibold text-ivory-sheet"
                        >
                          保存修订
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="relative z-10 pl-2 font-medium text-ivory-ink">{paragraph}</p>
                  )}

                  <div className="relative z-10 mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      data-testid="darkroom-calibrate-btn"
                      onClick={() => {
                        setDraft(paragraph);
                        setEditing(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-ivory-ink/10 px-2.5 py-1 text-[10px] font-medium text-ivory-ink hover:bg-ivory-ink/20"
                    >
                      <Edit3 className="h-3 w-3" />
                      校准文字
                    </button>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 font-mono text-[10px] font-medium text-amber-gold shadow">
                      <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
                      AI 溯源 · {folio.confidence}%
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Authentic Printed Syllabus Grading Table */}
        <div className="mt-3 border-t border-ivory-ink/12 pt-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-ivory-ink">考核权重与进度表</span>
            <span className="font-mono text-[10px] text-on-surface-muted">WEIGHT · 100%</span>
          </div>
          <div className="mt-1.5 divide-y divide-ivory-ink/10 rounded-xl border border-ivory-ink/12 bg-white/60">
            {weights.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between px-3 py-1.5 text-[11px]"
              >
                <span className="flex items-center gap-2 text-ivory-ink/85">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      row.highlight ? 'bg-secondary' : 'bg-ivory-ink/30'
                    }`}
                  />
                  {row.label}
                </span>
                <span
                  className={`font-mono text-[10.5px] tabular-nums ${
                    row.highlight ? 'font-bold text-ivory-ink' : 'text-ivory-ink/70'
                  }`}
                >
                  {row.weight}
                </span>
              </div>
            ))}
          </div>

          {/* Linked Extracted Task Checklist */}
          {taskNodes.length > 0 && (
            <div className="mt-2.5 rounded-xl border border-ivory-ink/12 bg-white/70 p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
                <span className="font-bold text-ivory-ink">已提取事项核对清单</span>
                <span className="font-mono text-[9.5px] text-on-surface-muted tabular-nums">
                  {taskNodes.filter((item) => item.node.completed).length}/{taskNodes.length} 已完成
                </span>
              </div>
              <div className="space-y-1">
                {taskNodes.map(({ taskId, node }) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => onToggleTaskNode?.(taskId, node.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11px] transition-colors hover:bg-ivory-ink/5"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          node.completed
                            ? 'border-emerald-aurora bg-emerald-aurora text-white'
                            : 'border-ivory-ink/30 bg-white'
                        }`}
                      >
                        {node.completed && <Check className="h-2.5 w-2.5" />}
                      </span>
                      <span
                        className={`truncate ${
                          node.completed ? 'text-ivory-ink/45 line-through' : 'text-ivory-ink/90'
                        }`}
                      >
                        {node.label}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-on-surface-muted tabular-nums">
                      {node.due}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-2 rounded-lg border border-secondary/30 bg-secondary/12 px-2.5 py-1.5 text-[10.5px] italic text-ivory-ink/85">
            助教批注：{folio.taNote || '点击琥珀色激光高亮段落可直接微调并回写时间轴'}
          </div>
        </div>
      </motion.article>

      {/* Overlapping Liquid-Glass Inspector Tray */}
      <div
        data-testid="darkroom-inspector-tray"
        className="liquid-glass-strong relative z-30 -mt-16 rounded-folio border border-specular-border-hot p-3.5 shadow-monolith"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-gold">
            <Sparkles className="h-3.5 w-3.5" />
            时间轴关联捕获
          </div>
          {folio.status && (
            <span className="rounded-full border border-white/15 bg-surface/65 px-2 py-0.5 font-mono text-[9.5px] text-on-surface-variant">
              {folio.status}
            </span>
          )}
        </div>
        <h3 className="mt-1 font-display text-[15px] font-bold text-on-surface">
          {folio.linkedChangeLabel}
        </h3>

        <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span className="inline-flex items-center gap-1 rounded-full border border-secondary/35 bg-secondary/12 px-2.5 py-1 text-amber-gold tabular-nums">
            <Clock className="h-3 w-3" />
            {folio.linkedTime}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-cyan-aurora/35 bg-cyan-aurora/10 px-2.5 py-1 text-cyan-aurora">
            <MapPin className="h-3 w-3" />
            {folio.linkedLocation}
          </span>
        </div>

        <div className="mt-3 flex items-center gap-2.5">
          <Link
            to="/timeline"
            className="liquid-glass rounded-full px-4 py-2 text-xs font-medium text-on-surface transition-colors hover:border-specular-border-hot"
          >
            跳转日程
          </Link>
          <button
            type="button"
            data-testid="darkroom-sync-btn"
            onClick={() => {
              triggerSensory('confirm');
              onVerifySync(folio.id);
            }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-emerald-aurora px-4 py-2 text-xs font-bold text-on-secondary shadow-glow-emerald transition-transform active:scale-95"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>已验证 · 同步至时光轨</span>
            <CalendarCheck2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Image Attachment Lightbox */}
      {typeof document !== 'undefined'
        ? createPortal(lightboxContent, document.body)
        : lightboxContent}
    </div>
  );
}
