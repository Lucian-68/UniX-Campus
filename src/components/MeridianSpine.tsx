import { motion } from 'motion/react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  MapPin,
  Plus,
  Upload,
  Users,
  Wand2,
  Wind,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { parseClockMinutes } from '../state/useAuraStore';
import type { TimelineNode } from '../types/aura';
import { triggerSensory } from '../utils/sensory';

export interface MeridianSpineProps {
  readonly dayId: string;
  readonly nodes: TimelineNode[];
  readonly onHealConflict: (dayId: string, nodeId: string, sourceRect?: DOMRect) => void;
  readonly onSelectNode: (node: TimelineNode) => void;
  readonly onOpenAddCourse: () => void;
  readonly onOpenImport: () => void;
}

const NODE_ACCENT: Record<TimelineNode['tone'], { dot: string; badge: string; border: string }> = {
  cyan: {
    dot: 'bg-cyan-aurora shadow-glow-cyan',
    badge: 'text-cyan-aurora border-cyan-aurora/35 bg-cyan-aurora/10',
    border: 'border-cyan-aurora/20',
  },
  emerald: {
    dot: 'bg-emerald-aurora shadow-glow-emerald',
    badge: 'text-emerald-aurora border-emerald-aurora/40 bg-emerald-aurora/12',
    border: 'border-emerald-aurora/25',
  },
  amber: {
    dot: 'bg-secondary shadow-glow-amber',
    badge: 'text-amber-gold border-secondary/35 bg-secondary/12',
    border: 'border-secondary/25',
  },
  violet: {
    dot: 'bg-violet-aurora',
    badge: 'text-violet-aurora border-violet-aurora/35 bg-violet-aurora/12',
    border: 'border-violet-aurora/20',
  },
  crimson: {
    dot: 'bg-primary shadow-glow-crimson',
    badge: 'text-primary border-primary/35 bg-primary/12',
    border: 'border-primary/25',
  },
};

export function MeridianSpine({
  dayId,
  nodes,
  onHealConflict,
  onSelectNode,
  onOpenAddCourse,
  onOpenImport,
}: Readonly<MeridianSpineProps>) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const nowLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  // Place the NOW sonar beacon chronologically before the first upcoming node, or at the tail.
  const firstUpcomingIdx = nodes.findIndex((node) => {
    const startMins = parseClockMinutes(node.start);
    return startMins !== null && startMins > nowMins;
  });
  const beaconIndex = firstUpcomingIdx === -1 ? nodes.length : firstUpcomingIdx;

  return (
    <div data-testid="meridian-spine" className="relative pl-12 pt-3 pb-4">
      {/* Continuous glowing fiber-optic meridian spine */}
      <div
        aria-hidden="true"
        className="absolute top-3 bottom-4 left-[42px] w-[2px] overflow-hidden rounded-full bg-gradient-to-b from-cyan-aurora via-emerald-aurora to-cyan-aurora/25 shadow-glow-cyan"
      >
        <div className="photon-beam h-10 w-full rounded-full bg-gradient-to-b from-transparent via-white to-transparent" />
      </div>

      {nodes.length === 0 ? (
        <div className="relative pl-4 pt-2">
          <span className="absolute -left-[48px] top-4 font-mono text-[11px] text-emerald-aurora tabular-nums">
            {nowLabel}
          </span>
          <span className="absolute -left-[11px] top-4 h-3 w-3 rounded-full bg-emerald-aurora ring-4 ring-surface shadow-glow-emerald" />

          <div className="kinetic-glass rounded-2xl border border-emerald-aurora/25 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-aurora">
              <Wind className="h-4 w-4" />
              <span>全天自由呼吸窗口</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-on-surface-variant">
              本日暂无排课，可手动添加或导入课表。
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenAddCourse}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-aurora px-3.5 py-1.5 text-[11px] font-semibold text-on-secondary shadow-glow-emerald transition-transform active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" />
                手动添加课程
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className="kinetic-glass inline-flex items-center gap-1 rounded-full border border-cyan-aurora/35 px-3.5 py-1.5 text-[11px] font-medium text-cyan-aurora transition-transform active:scale-95"
              >
                <Upload className="h-3.5 w-3.5" />
                导入课表
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {nodes.map((node, index) => {
            const style = NODE_ACCENT[node.tone];
            const prevNode = index > 0 ? nodes[index - 1] : undefined;
            const showBeaconHere = beaconIndex === index;

            return (
              <div key={node.id} className="relative mb-3">
                {node.gapBeforeLabel && (
                  <div className="relative mb-2.5 flex items-center gap-2 py-0.5 pl-4 text-xs text-emerald-aurora/90">
                    <span className="absolute -left-[46px] font-mono text-[10px] text-on-surface-muted tabular-nums">
                      {prevNode?.end ?? '10:00'}
                    </span>
                    <span className="absolute -left-[9px] h-2 w-2 rounded-full bg-emerald-aurora/60" />
                    <Wind className="h-3.5 w-3.5 shrink-0 text-emerald-aurora" />
                    <span>{node.gapBeforeLabel}</span>
                  </div>
                )}

                {showBeaconHere && (
                  <div className="relative mb-3 flex items-center gap-2.5 pl-4">
                    <span className="absolute -left-[48px] font-mono text-[11px] font-bold text-emerald-aurora tabular-nums">
                      {nowLabel}
                    </span>
                    <motion.span
                      animate={{ scale: [1, 1.8, 1], opacity: [0.6, 0, 0.6] }}
                      transition={{ duration: 2.2, repeat: Infinity }}
                      className="absolute -left-[13px] h-4 w-4 rounded-full border border-emerald-aurora"
                    />
                    <span className="absolute -left-[11px] h-3 w-3 rounded-full bg-emerald-aurora shadow-glow-emerald" />
                    <span className="rounded-full bg-emerald-aurora px-2.5 py-0.5 font-mono text-[10px] font-bold text-on-secondary shadow-glow-emerald">
                      NOW {nowLabel}
                    </span>
                    <span className="h-[1px] flex-1 bg-gradient-to-r from-emerald-aurora/80 to-transparent" />
                  </div>
                )}

                <div className="relative pl-4">
                  <span className="absolute -left-[48px] top-3 font-mono text-[11px] text-cyan-aurora/90 tabular-nums">
                    {node.start}
                  </span>
                  <span
                    className={`absolute -left-[11px] top-3 h-3 w-3 rounded-full ring-4 ring-surface ${style.dot}`}
                  />

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      triggerSensory('tick');
                      onSelectNode(node);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        triggerSensory('tick');
                        onSelectNode(node);
                      }
                    }}
                    className={`kinetic-glass relative cursor-pointer overflow-hidden rounded-2xl border ${style.border} p-3.5 text-left transition-colors hover:border-white/25`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-cyan-aurora tabular-nums">
                        {node.start} - {node.end}
                      </span>
                      {node.statusLabel && node.statusLabel !== '已排入子午线' && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${style.badge}`}
                        >
                          {node.statusLabel}
                        </span>
                      )}
                    </div>

                    <h3 className="mt-1 font-display text-[15px] font-bold text-on-surface">
                      {node.title}
                    </h3>

                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-on-surface-variant">
                      <span className="flex min-w-0 items-center gap-1.5">
                        {node.title.includes('讨论班') ? (
                          <Users className="h-3.5 w-3.5 shrink-0 text-cyan-aurora" />
                        ) : (
                          <BookOpen className="h-3.5 w-3.5 shrink-0 text-cyan-aurora" />
                        )}
                        <span className="truncate">{node.subtitle}</span>
                      </span>
                      {node.folioId && (
                        <Link
                          to={`/reader/${node.folioId}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerSensory('morph');
                          }}
                          className="shrink-0 font-mono text-[10px] text-amber-gold hover:underline"
                        >
                          原件 ›
                        </Link>
                      )}
                    </div>

                    <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[10px] text-on-surface-muted">
                      <MapPin className="h-3 w-3 shrink-0 text-secondary" />
                      <span className="truncate">{node.location}</span>
                    </div>
                  </div>

                  {node.conflictBranch && !node.conflictBranch.resolved && (
                    <div className="relative mt-2.5 ml-3">
                      <svg
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-4 -left-7 h-16 w-8"
                        viewBox="0 0 32 64"
                      >
                        <path
                          d="M 4 0 C 4 24, 24 22, 24 52"
                          fill="none"
                          stroke="#FF5E3A"
                          strokeWidth="2.2"
                          strokeDasharray="5 4"
                          strokeLinecap="round"
                          className="marching-dash"
                        />
                      </svg>

                      <div className="rounded-2xl border border-primary/40 bg-primary/10 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            {node.conflictBranch.title}
                          </span>
                          <span className="font-mono text-[11px] text-primary/90 tabular-nums">
                            {node.conflictBranch.originalTime}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-on-surface-variant">
                          与「{node.title.split('·')[0].trim()}」时间重叠 · 待一键挪至
                          {node.conflictBranch.suggestedTime}
                        </p>
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            data-testid="heal-conflict-btn"
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              onHealConflict(dayId, node.id, rect);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-primary to-secondary px-4 py-1.5 text-xs font-semibold text-on-primary shadow-glow-crimson transition-transform active:scale-95"
                          >
                            <Wand2 className="h-3.5 w-3.5" />
                            一键挪至{node.conflictBranch.suggestedTime}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {node.conflictBranch?.resolved && (
                    <div className="mt-2 ml-3 flex items-center justify-between rounded-xl border border-emerald-aurora/35 bg-emerald-aurora/10 px-3 py-2 text-[11px] text-emerald-aurora">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        冲突支线已愈合：已平移至 {node.conflictBranch.suggestedTime}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {beaconIndex === nodes.length && (
            <div className="relative mt-1 flex items-center gap-2.5 pl-4">
              <span className="absolute -left-[48px] font-mono text-[11px] font-bold text-emerald-aurora tabular-nums">
                {nowLabel}
              </span>
              <motion.span
                animate={{ scale: [1, 1.8, 1], opacity: [0.6, 0, 0.6] }}
                transition={{ duration: 2.2, repeat: Infinity }}
                className="absolute -left-[13px] h-4 w-4 rounded-full border border-emerald-aurora"
              />
              <span className="absolute -left-[11px] h-3 w-3 rounded-full bg-emerald-aurora shadow-glow-emerald" />
              <span className="rounded-full bg-emerald-aurora px-2.5 py-0.5 font-mono text-[10px] font-bold text-on-secondary shadow-glow-emerald">
                NOW {nowLabel}
              </span>
              <span className="h-[1px] flex-1 bg-gradient-to-r from-emerald-aurora/80 to-transparent" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
