import { motion, useReducedMotion } from 'motion/react';
import { BookOpen, ChevronRight, FolderOpen, MoreHorizontal, Sparkles } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import type { FolioItem, MaterialFolder } from '../types/aura';
import { setFolioMorphOrigin } from '../utils/morphHandoff';
import { triggerSensory } from '../utils/sensory';

export interface WalletFolioFanProps {
  readonly folios: FolioItem[];
  readonly totalFoliosCount?: number;
  readonly activeFolioId: string;
  readonly folders?: MaterialFolder[];
  readonly onSelectFolio: (id: string) => void;
  readonly onManageFolio?: (folio: FolioItem) => void;
  readonly onResetFilter?: () => void;
}

const ACCENT_STYLES: Record<FolioItem['accent'], { dot: string; rim: string; bg: string }> = {
  cyan: {
    dot: 'bg-cyan-aurora',
    rim: 'border-cyan-aurora/35',
    bg: 'from-cyan-aurora/15 via-surface-glass to-surface-elevated',
  },
  violet: {
    dot: 'bg-violet-aurora',
    rim: 'border-violet-aurora/35',
    bg: 'from-violet-aurora/15 via-surface-glass to-surface-elevated',
  },
  crimson: {
    dot: 'bg-primary',
    rim: 'border-primary/35',
    bg: 'from-primary/15 via-surface-glass to-surface-elevated',
  },
  amber: {
    dot: 'bg-secondary',
    rim: 'border-secondary/50',
    bg: 'from-secondary/18 via-surface-glass to-surface-elevated',
  },
};

function badgeFromFileName(fileName: string, hasImage?: boolean): string {
  const ext = fileName.split('.').pop()?.trim().toUpperCase();
  if (ext && ext !== fileName.toUpperCase() && ext.length <= 4) return ext;
  return hasImage ? 'IMG' : 'DOC';
}

export function WalletFolioFan({
  folios,
  totalFoliosCount,
  activeFolioId,
  folders = [],
  onSelectFolio,
  onManageFolio,
  onResetFilter,
}: Readonly<WalletFolioFanProps>) {
  const reducedMotion = useReducedMotion();
  const frontCardRef = useRef<HTMLDivElement>(null);

  const ordered = [
    ...folios.filter((f) => f.id !== activeFolioId),
    ...folios.filter((f) => f.id === activeFolioId),
  ];

  if (ordered.length === 0) {
    const isTrulyEmpty = totalFoliosCount === 0;
    return (
      <div
        data-testid="wallet-folio-fan"
        className="kinetic-glass rounded-folio p-6 text-center text-xs text-on-surface-variant"
      >
        <p>
          {isTrulyEmpty
            ? '资料匣当前干净为空，可在导入台上传课件、大纲或拍照识别，或在校园页将待交作业推入归档。'
            : '未匹配到符合条件的课程卷宗，请尝试切换光球筛选或前往导入台添加资料。'}
        </p>
        <div className="mt-3 flex items-center justify-center gap-2">
          {!isTrulyEmpty && onResetFilter && (
            <button
              type="button"
              onClick={onResetFilter}
              className="rounded-full border border-white/15 bg-surface/70 px-3.5 py-1.5 text-[11px] font-medium text-on-surface"
            >
              重置筛选
            </button>
          )}
          <Link
            to="/portal"
            className="rounded-full bg-cyan-aurora/20 px-3.5 py-1.5 text-[11px] font-semibold text-cyan-aurora"
          >
            前往导入台
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="wallet-folio-fan" className="relative pt-1 pb-2">
      <div className="flex flex-col">
        {ordered.map((folio, idx) => {
          const isFront = idx === ordered.length - 1;
          const palette = ACCENT_STYLES[folio.accent];
          const shrinkScale = isFront
            ? 1
            : Math.max(0.91, 0.94 + Math.min(idx, 3) * 0.02);
          const folderName = folio.folderId
            ? folders.find((fl) => fl.id === folio.folderId)?.name
            : null;
          const fileTag = badgeFromFileName(folio.fileName, Boolean(folio.imageDataUrl));

          return (
            <motion.div
              key={folio.id}
              ref={isFront ? frontCardRef : undefined}
              initial={false}
              animate={{
                scale: shrinkScale,
                y: 0,
              }}
              whileTap={!isFront ? { scale: shrinkScale * 0.985 } : undefined}
              transition={
                reducedMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 360, damping: 30 }
              }
              style={{
                marginTop: idx === 0 ? 0 : isFront ? -14 : -18,
                zIndex: idx + 1,
                willChange: 'transform',
              }}
              data-folio-front={isFront ? 'true' : 'false'}
              className={`prism-folio-card relative overflow-hidden rounded-folio border bg-gradient-to-br shadow-monolith ${palette.rim} ${palette.bg} ${
                isFront ? 'p-4' : 'cursor-pointer px-4 pt-3 pb-6'
              }`}
              onClick={() => {
                if (!isFront) {
                  triggerSensory('tick');
                  onSelectFolio(folio.id);
                }
              }}
            >
              {isFront && (
                <>
                  <div
                    aria-hidden="true"
                    className="specular-sweep pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/10 to-transparent"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 right-0 flex h-11 w-11 items-start justify-end bg-ivory-sheet pt-1.5 pr-1.5 font-mono text-[8.5px] font-bold leading-none text-ivory-ink shadow-md"
                    style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }}
                  >
                    {fileTag}
                  </div>
                </>
              )}

              {!isFront ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 truncate">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${palette.dot}`} />
                    <span className="font-mono font-semibold text-on-surface">
                      {folio.courseCode}
                    </span>
                    <span className="truncate text-on-surface-variant">· {folio.courseTag}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-secondary">
                    {folio.pageSummary}
                  </span>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="pr-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full ${palette.dot}`} />
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-surface/60 px-2.5 py-0.5 text-[11px] text-on-surface-variant">
                        <FolderOpen className="h-3 w-3 text-cyan-aurora" />
                        {folio.archived ? '已归档' : folderName ?? '未归档'}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <h2 className="font-display text-2xl font-bold tracking-tight text-on-surface">
                        {folio.courseCode}
                      </h2>
                      {onManageFolio && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerSensory('tick');
                            onManageFolio(folio);
                          }}
                          aria-label={`整理或管理 ${folio.fileName}`}
                          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-surface/65 px-2.5 py-1 text-[10.5px] font-medium text-on-surface-variant transition-colors hover:border-secondary/45 hover:text-on-surface"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                          <span>整理</span>
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-sm font-medium text-on-surface/90">
                      {folio.fileName}
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-surface/65 px-3 py-1 text-xs text-on-surface-variant">
                    <Sparkles className="h-3.5 w-3.5 text-secondary" />
                    <span>
                      已提取 <strong className="text-on-surface">{folio.extractedCount}</strong> 项日程 ·{' '}
                      <span className="font-mono font-semibold text-secondary">
                        {folio.confidence}%
                      </span>
                    </span>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-surface/75 p-3">
                    <div className="mb-1 flex items-center justify-between text-[11px] text-on-surface-variant">
                      <span>{folio.highlightPage} · 原文摘录</span>
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed text-on-surface/90">
                      <span className="rounded bg-secondary/25 px-1.5 py-0.5 font-medium text-amber-gold">
                        {folio.highlightSnippet.slice(0, 22)}
                      </span>
                      {folio.highlightSnippet.slice(22)}
                    </p>
                  </div>

                  <Link
                    to={`/reader/${folio.id}`}
                    data-testid="open-darkroom-btn"
                    onClick={() => {
                      const rect = frontCardRef.current?.getBoundingClientRect();
                      if (rect) {
                        setFolioMorphOrigin(folio.id, rect, folio.accent);
                      }
                      triggerSensory('morph');
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-secondary to-amber-gold px-4 py-2.5 text-sm font-bold text-on-secondary shadow-glow-amber transition-transform active:scale-95"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>在暗房精读中打开</span>
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
