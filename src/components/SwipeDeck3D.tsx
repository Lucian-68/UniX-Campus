import {
  animate,
  motion,
  type MotionValue,
  type PanInfo,
  useIsPresent,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Layers,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router-dom';
import { parseClockMinutes } from '../state/useAuraStore';
import type { ReviewProposal, Task, TimelineDay } from '../types/aura';
import { triggerSensory } from '../utils/sensory';
import { subscribeActiveTabChange } from '../utils/navDirection';

export interface SwipeDeck3DProps {
  readonly proposals: ReviewProposal[];
  readonly days: TimelineDay[];
  readonly tasks: Task[];
  readonly onConfirm: (id: string) => void;
  readonly onDismiss: (id: string) => void;
  readonly onUpdateTime: (id: string, nextTime: string, nextLocation: string) => void;
  readonly onReset: () => void;
}

interface FlyingCardSnapshot {
  readonly key: string;
  readonly proposal: ReviewProposal;
  readonly startX: number;
  readonly direction: 1 | -1;
  readonly velocity: number;
}

const DECK_HINT_KEY = 'unix_deck_hint_seen_v1';

const DEPTH_RIMS = [
  'border-secondary/45 text-amber-gold',
  'border-cyan-aurora/45 text-cyan-aurora',
];

const BURST_VECTORS = [
  { tx: '-88px', ty: '-72px', color: '#10B981', size: 7 },
  { tx: '-42px', ty: '-98px', color: '#06B6D4', size: 6 },
  { tx: '18px', ty: '-104px', color: '#FFD166', size: 8 },
  { tx: '76px', ty: '-74px', color: '#10B981', size: 6 },
  { tx: '108px', ty: '-22px', color: '#06B6D4', size: 7 },
  { tx: '96px', ty: '42px', color: '#FFD166', size: 6 },
  { tx: '48px', ty: '86px', color: '#10B981', size: 7 },
  { tx: '-24px', ty: '92px', color: '#06B6D4', size: 6 },
  { tx: '-84px', ty: '52px', color: '#FFD166', size: 7 },
  { tx: '-106px', ty: '-12px', color: '#10B981', size: 6 },
] as const;

const ORBIT_START_MINS = 8 * 60;
const ORBIT_END_MINS = 22 * 60;
const ORBIT_SPAN_MINS = ORBIT_END_MINS - ORBIT_START_MINS;

function clampOrbitPercent(mins: number): number {
  return Math.max(0, Math.min(92, ((mins - ORBIT_START_MINS) / ORBIT_SPAN_MINS) * 100));
}

function clampWidthPercent(durationMins: number): number {
  return Math.max(6, Math.min(28, (durationMins / ORBIT_SPAN_MINS) * 100));
}

function formatMinutesLabel(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, mins));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatCountdown(targetWeekday: number, targetStartMins: number): string {
  const now = new Date();
  const currentWeekday = now.getDay() === 0 ? 7 : now.getDay();
  const currentMins = now.getHours() * 60 + now.getMinutes();
  let diffMins = (targetWeekday - currentWeekday) * 1440 + (targetStartMins - currentMins);
  if (diffMins <= 0) {
    diffMins += 7 * 1440;
  }
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  if (hours >= 48) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `${days}d ${remHours}h`;
  }
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

/**
 * Pure GPU-composited flying exit card ghost.
 * Decouples visual card flight from live React queue state so rapid swipes & clicks
 * launch simultaneous smooth trajectories with zero layout reflow or constraint fight.
 */
function FlyingProposalGhost({
  snapshot,
  onDone,
}: Readonly<{ snapshot: FlyingCardSnapshot; onDone: (key: string) => void }>) {
  const { proposal, startX, direction, velocity } = snapshot;
  const startRotate = Math.max(-16, Math.min(16, (startX / 220) * 16));
  const exitX = direction * 490;
  const exitRotate = direction * 22;
  const speed = Math.max(Math.abs(velocity), 520) * direction;

  useEffect(() => {
    const timer = window.setTimeout(() => onDone(snapshot.key), 280);
    return () => window.clearTimeout(timer);
  }, [onDone, snapshot.key]);

  return (
    <motion.div
      data-testid="exiting-review-card"
      aria-hidden="true"
      initial={{
        x: startX,
        y: 0,
        rotateZ: startRotate,
        rotateY: direction * 8,
        opacity: 1,
        scale: 1.01,
      }}
      animate={{
        x: exitX,
        y: direction > 0 ? -18 : 14,
        rotateZ: exitRotate,
        rotateY: direction * 18,
        opacity: 0,
        scale: 0.94,
      }}
      transition={{
        x: { type: 'spring', stiffness: 260, damping: 24, velocity: speed },
        y: { duration: 0.24, ease: 'easeOut' },
        rotateZ: { duration: 0.24, ease: 'easeOut' },
        rotateY: { duration: 0.24, ease: 'easeOut' },
        opacity: { duration: 0.2, ease: 'easeOut' },
      }}
      style={{ zIndex: 35, willChange: 'transform, opacity' }}
      className={`kinetic-glass-strong pointer-events-none absolute inset-x-0 top-0 flex h-[298px] w-full flex-col justify-between overflow-hidden rounded-monolith border-2 p-4 ${
        direction > 0 ? 'border-emerald-aurora' : 'border-primary'
      }`}
    >
      <div
        className={`pointer-events-none absolute inset-0 ${
          direction > 0 ? 'bg-emerald-aurora/12' : 'bg-primary/12'
        }`}
      />
      <span
        className={`absolute top-4 inline-flex items-center gap-1 rounded-full border bg-surface/92 px-3 py-1 font-display text-xs font-bold tracking-wider ${
          direction > 0
            ? 'left-4 border-emerald-aurora/75 text-emerald-aurora shadow-glow-emerald'
            : 'right-4 border-primary/75 text-primary shadow-glow-crimson'
        }`}
      >
        {direction > 0 ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
        {direction > 0 ? '确认入表' : '暂缓跳过'}
      </span>

      <div className="relative z-10 opacity-75">
        <span className="font-mono text-xs font-medium tracking-wider text-primary uppercase">
          {proposal.courseCode} · {proposal.categoryLabel}
        </span>
        <h2 className="mt-1.5 line-clamp-2 font-display text-xl font-bold leading-snug text-on-surface">
          {proposal.title}
        </h2>
      </div>

      <div className="relative z-10 rounded-2xl border border-white/10 bg-surface/80 px-4 py-2.5 opacity-80">
        <div className="flex items-end justify-between gap-2">
          <span className="font-display text-xl font-semibold text-on-surface-variant line-through tabular-nums">
            {proposal.oldTime}
          </span>
          <span className="rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-primary tabular-nums">
            {proposal.deltaLabel}
          </span>
          <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
            {proposal.newTime}
          </span>
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-1.5 text-xs text-on-surface-variant opacity-75">
        <MapPin className="h-3.5 w-3.5 text-secondary" />
        <span className="truncate">{proposal.location}</span>
      </div>
    </motion.div>
  );
}

interface FrontProposalCardProps {
  readonly proposal: ReviewProposal;
  readonly dragX: MotionValue<number>;
  readonly onThrow: (proposal: ReviewProposal, direction: 1 | -1, startX: number, velocity: number) => void;
}

function FrontProposalCard({
  proposal,
  dragX,
  onThrow,
}: Readonly<FrontProposalCardProps>) {
  const isPresent = useIsPresent();
  const reducedMotion = useReducedMotion();
  const crossedThresholdRef = useRef(false);
  const hintControlsRef = useRef<ReturnType<typeof animate> | null>(null);
  const [dragging, setDragging] = useState(false);

  const rotateZ = useTransform(dragX, [-220, 0, 220], [-15, -1.0, 15]);
  const confirmStampOpacity = useTransform(dragX, [24, 92], [0, 1]);
  const confirmStampScale = useTransform(dragX, [24, 92], [0.84, 1.04]);
  const dismissStampOpacity = useTransform(dragX, [-92, -24], [1, 0]);
  const dismissStampScale = useTransform(dragX, [-92, -24], [1.04, 0.84]);
  const sheenX = useTransform(dragX, [-200, 200], [-120, 120]);
  const sheenOpacity = useTransform(dragX, [-160, 0, 160], [0.45, 0.08, 0.45]);

  // Reset dragX immediately when a new proposal promotes to front
  useEffect(() => {
    crossedThresholdRef.current = false;
    dragX.set(0);

    // First-time gentle right-peek gesture demo (1.05s), skipped under reduced-motion
    let hintTimer: number | null = null;
    if (!reducedMotion && typeof window !== 'undefined') {
      try {
        if (window.localStorage.getItem(DECK_HINT_KEY) !== '1') {
          hintTimer = window.setTimeout(() => {
            window.localStorage.setItem(DECK_HINT_KEY, '1');
            hintControlsRef.current = animate(dragX, [0, 12, 0], {
              duration: 0.95,
              ease: [0.34, 1.2, 0.64, 1],
            });
          }, 480);
        }
      } catch {
        // Ignore storage errors
      }
    }

    return () => {
      if (hintTimer !== null) window.clearTimeout(hintTimer);
      hintControlsRef.current?.stop();
    };
  }, [dragX, proposal.id, reducedMotion]);

  const handleDrag = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const crossed = Math.abs(info.offset.x) > 72;
    if (crossed && !crossedThresholdRef.current) {
      crossedThresholdRef.current = true;
      triggerSensory('tick');
    } else if (!crossed && crossedThresholdRef.current) {
      crossedThresholdRef.current = false;
    }
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    setDragging(false);
    const projected = info.offset.x + info.velocity.x * 0.16;
    const currentX = dragX.get();
    if (projected > 92 || info.offset.x > 82 || info.velocity.x > 340) {
      if (!crossedThresholdRef.current) triggerSensory('confirm');
      onThrow(proposal, 1, currentX, info.velocity.x);
    } else if (projected < -92 || info.offset.x < -82 || info.velocity.x < -340) {
      if (!crossedThresholdRef.current) triggerSensory('tick');
      onThrow(proposal, -1, currentX, info.velocity.x);
    } else {
      animate(dragX, 0, {
        type: 'spring',
        stiffness: 490,
        damping: 35,
        mass: 0.72,
        velocity: info.velocity.x,
      });
    }
  };

  return (
    <motion.div
      data-testid={isPresent ? 'front-review-card' : 'exiting-review-card'}
      aria-hidden={!isPresent || undefined}
      style={{
        x: dragX,
        rotateZ,
        zIndex: 20,
        willChange: 'transform, opacity',
        contain: 'layout style paint',
        pointerEvents: !isPresent ? 'none' : 'auto',
      }}
      drag="x"
      dragDirectionLock
      dragMomentum={false}
      onPointerDown={() => {
        hintControlsRef.current?.stop();
      }}
      onDragStart={() => {
        setDragging(true);
      }}
      onDrag={handleDrag}
      onDragEnd={handleDragEnd}
      initial={reducedMotion ? false : { scale: 0.95, opacity: 0.72, y: 18 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.76 }}
      whileDrag={{ cursor: 'grabbing', scale: 1.012 }}
      className="kinetic-glass-strong absolute inset-x-0 top-0 flex h-[298px] w-full cursor-grab select-none touch-pan-y flex-col justify-between overflow-hidden rounded-monolith border border-specular-border-hot p-4"
    >
      {/* Perpetual GPU specular sheen paused during drag for locked 120fps fling */}
      {!dragging && (
        <div
          aria-hidden="true"
          className="specular-sweep pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/10 to-transparent"
        />
      )}
      <motion.div
        aria-hidden="true"
        style={{ x: sheenX, opacity: sheenOpacity }}
        className="pointer-events-none absolute -inset-y-10 left-1/3 w-36 -skew-x-12 bg-gradient-to-r from-transparent via-white/20 to-transparent"
      />

      {/* Swipe-right confirm border & directional stamp */}
      <motion.div
        style={{ opacity: confirmStampOpacity }}
        className="pointer-events-none absolute inset-0 rounded-monolith border-2 border-emerald-aurora bg-emerald-aurora/10"
      >
        <motion.span
          style={{ scale: confirmStampScale }}
          className="absolute top-4 left-4 inline-flex items-center gap-1 rounded-full border border-emerald-aurora/70 bg-surface/90 px-3 py-1 font-display text-xs font-bold tracking-wider text-emerald-aurora shadow-glow-emerald"
        >
          <Check className="h-3.5 w-3.5" />
          确认入表
        </motion.span>
      </motion.div>

      {/* Swipe-left dismiss border & directional stamp */}
      <motion.div
        style={{ opacity: dismissStampOpacity }}
        className="pointer-events-none absolute inset-0 rounded-monolith border-2 border-primary bg-primary/10"
      >
        <motion.span
          style={{ scale: dismissStampScale }}
          className="absolute top-4 right-4 inline-flex items-center gap-1 rounded-full border border-primary/70 bg-surface/90 px-3 py-1 font-display text-xs font-bold tracking-wider text-primary shadow-glow-crimson"
        >
          <X className="h-3.5 w-3.5" />
          暂缓跳过
        </motion.span>
      </motion.div>

      <div className="relative z-10">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 truncate font-mono text-xs font-medium tracking-wider text-primary uppercase">
            <span className="h-2 w-2 shrink-0 rounded-full bg-primary shadow-glow-crimson" />
            <span className="truncate">
              {proposal.courseCode} · {proposal.categoryLabel}
            </span>
          </span>
          <span className="shrink-0 rounded-full border border-white/10 bg-surface/75 px-2.5 py-0.5 font-mono text-[10px] text-on-surface-variant">
            AI {proposal.confidence}%
          </span>
        </div>
        <h2 className="mt-1.5 line-clamp-2 font-display text-xl font-bold leading-snug text-on-surface">
          {proposal.title}
        </h2>
      </div>

      <div className="relative z-10 rounded-2xl border border-white/10 bg-surface/80 px-4 py-2.5">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-[10px] text-on-surface-variant">调整前</span>
            <span className="block truncate font-display text-xl font-semibold text-on-surface-variant line-through tabular-nums">
              {proposal.oldTime}
            </span>
          </div>

          <div className="flex shrink-0 flex-col items-center pb-0.5">
            <span className="mb-1 rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-primary tabular-nums">
              {proposal.deltaLabel}
            </span>
            <svg className="h-5 w-20" viewBox="0 0 96 20" aria-hidden="true">
              <path
                d="M 6 16 Q 48 2 90 14"
                fill="none"
                stroke="#F5A623"
                strokeWidth="2.2"
                strokeDasharray="5 4"
                strokeLinecap="round"
                className="marching-dash"
              />
              <circle cx="90" cy="14" r="3.2" fill="#FF5E3A" />
            </svg>
          </div>

          <div className="min-w-0 text-right">
            <span className="block text-[10px] text-primary">调整后</span>
            <span className="block truncate font-display text-2xl font-bold text-on-surface tabular-nums">
              {proposal.newTime}
            </span>
          </div>
        </div>
      </div>

      <div className="relative z-10 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-white/10 bg-surface/75 px-3 py-1 text-xs text-on-surface">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-secondary" />
            <span className="truncate">{proposal.location}</span>
          </span>
          {proposal.conflictNote && (
            <span className="truncate font-mono text-[10px] text-primary/90">
              {proposal.conflictNote}
            </span>
          )}
        </div>

        <Link
          to={proposal.folioId ? `/reader/${proposal.folioId}` : '/vault'}
          onClick={() => triggerSensory('morph')}
          className="flex items-center justify-between rounded-xl border border-secondary/35 bg-secondary/12 px-3 py-1.5 text-xs font-medium text-amber-gold transition-colors hover:bg-secondary/20"
        >
          <span className="flex min-w-0 items-center gap-2">
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-secondary" />
            <span className="truncate">{proposal.sourceLabel}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-secondary" />
        </Link>
      </div>
    </motion.div>
  );
}

export function SwipeDeck3D({
  proposals,
  days,
  tasks,
  onConfirm,
  onDismiss,
  onUpdateTime,
  onReset,
}: Readonly<SwipeDeck3DProps>) {
  const reducedMotion = useReducedMotion();
  const [editing, setEditing] = useState(false);
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [draftTime, setDraftTime] = useState('');
  const [draftLocation, setDraftLocation] = useState('');
  const [burstKey, setBurstKey] = useState(0);
  const [flyingCards, setFlyingCards] = useState<FlyingCardSnapshot[]>([]);
  const flyingCountRef = useRef(0);
  flyingCountRef.current = flyingCards.length;

  useEffect(() => {
    return subscribeActiveTabChange((tab) => {
      if (flyingCountRef.current > 0 && tab !== '/') {
        setFlyingCards([]);
      }
    });
  }, []);

  const sharedDragX = useMotionValue(0);

  // Depth cards rise smoothly in sync with front card drag progress (pure GPU transform!)
  const depth1Y = useTransform(sharedDragX, [-160, 0, 160], [6, 24, 6]);
  const depth1Scale = useTransform(sharedDragX, [-160, 0, 160], [0.995, 0.96, 0.995]);
  const depth2Y = useTransform(sharedDragX, [-160, 0, 160], [26, 46, 26]);
  const depth2Scale = useTransform(sharedDragX, [-160, 0, 160], [0.96, 0.925, 0.96]);

  const front = proposals[0];
  const isEditingFront = Boolean(front && editing && editingProposalId === front.id);

  const removeFlyingCard = useCallback((key: string) => {
    setFlyingCards((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const handleThrowProposal = useCallback(
    (proposal: ReviewProposal, direction: 1 | -1, startX: number, velocity: number) => {
      if (direction > 0) {
        triggerSensory('confirm');
        setBurstKey((k) => k + 1);
      } else {
        triggerSensory('dismiss');
      }

      if (!reducedMotion) {
        const key = `${proposal.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        setFlyingCards((prev) => [
          ...prev.slice(-2),
          { key, proposal, startX, direction, velocity },
        ]);
      }

      sharedDragX.set(0);
      if (direction > 0) {
        onConfirm(proposal.id);
      } else {
        onDismiss(proposal.id);
      }
    },
    [onConfirm, onDismiss, reducedMotion, sharedDragX],
  );

  const telemetry = useMemo(() => {
    if (!front) return null;
    const targetDay = days.find((d) => d.id === front.targetDayId) ?? days[0];
    const targetWeekday = targetDay?.weekdayIndex ?? front.weekday ?? 4;

    const newStartMins =
      parseClockMinutes(front.startTime || '') ??
      parseClockMinutes(front.newTime) ??
      14 * 60;
    const newEndMins =
      parseClockMinutes(front.endTime || '') ?? Math.min(22 * 60, newStartMins + 90);
    const oldStartMins = parseClockMinutes(front.oldTime);
    const effectiveEndMins = Math.max(newStartMins + 45, newEndMins);
    const durationMins = effectiveEndMins - newStartMins;

    const existingSlots = (targetDay?.nodes ?? []).map((node) => {
      const s = parseClockMinutes(node.start) ?? 9 * 60;
      const e = parseClockMinutes(node.end) ?? s + 90;
      return {
        id: node.id,
        courseId: node.courseId,
        courseCode: node.courseCode,
        start: node.start,
        startMins: s,
        endMins: e,
        leftPct: clampOrbitPercent(s),
        widthPct: clampWidthPercent(e - s),
        conflictBranch: node.conflictBranch,
      };
    });

    const directCollision = existingSlots.find(
      (slot) =>
        slot.courseId !== front.courseId &&
        slot.startMins < effectiveEndMins &&
        newStartMins < slot.endMins,
    );
    const branchCollision = existingSlots.find(
      (slot) => slot.conflictBranch && !slot.conflictBranch.resolved,
    );

    const collisionLabel = directCollision
      ? `与 ${directCollision.courseCode} (${directCollision.start}) 冲突`
      : branchCollision?.conflictBranch
        ? `与 ${branchCollision.conflictBranch.title.replace('冲突：', '')} 冲突`
        : front.conflictNote
          ? front.conflictNote
          : `${targetDay?.weekday ?? '当天'}时段空闲 · 轨道畅通`;

    const hasCollision = Boolean(directCollision || branchCollision || front.conflictNote);

    const impactedCourseCount = Math.max(
      1,
      (targetDay?.nodes.length ?? 0) + (branchCollision ? 1 : 0),
    );
    const linkedTasksCount = tasks.filter(
      (t) =>
        !t.archived &&
        ((front.materialId && t.materialId === front.materialId) ||
          (front.folioId && t.materialId === front.folioId)),
    ).length;

    return {
      targetDayLabel: targetDay?.weekday ?? '本周',
      newStartMins,
      oldStartMins,
      newLeftPct: clampOrbitPercent(newStartMins),
      newWidthPct: clampWidthPercent(durationMins),
      oldLeftPct: oldStartMins !== null ? clampOrbitPercent(oldStartMins) : null,
      existingSlots,
      collisionLabel,
      hasCollision,
      countdownLabel: formatCountdown(targetWeekday, newStartMins),
      impactLabel:
        linkedTasksCount > 0
          ? `${impactedCourseCount} 课 · ${linkedTasksCount} 待办`
          : `${impactedCourseCount} 门课程`,
      newClockLabel: formatMinutesLabel(newStartMins),
      oldClockLabel: oldStartMins !== null ? formatMinutesLabel(oldStartMins) : null,
    };
  }, [days, front, tasks]);

  const totalDayConflicts = useMemo(
    () =>
      days.reduce(
        (sum, day) =>
          sum + day.nodes.filter((n) => n.conflictBranch && !n.conflictBranch.resolved).length,
        0,
      ),
    [days],
  );

  const openEditor = () => {
    if (!front) return;
    triggerSensory('tick');
    setDraftTime(front.newTime);
    setDraftLocation(front.location);
    setEditingProposalId(front.id);
    setEditing((v) => (editingProposalId === front.id ? !v : true));
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!front) return;
    triggerSensory('confirm');
    onUpdateTime(
      front.id,
      draftTime.trim() || front.newTime,
      draftLocation.trim() || front.location,
    );
    setEditing(false);
    setEditingProposalId(null);
  };

  if (!front) {
    return (
      <div
        data-testid="swipe-deck-3d"
        className="relative flex flex-1 flex-col items-center justify-center py-4 text-center"
      >
        <div className="kinetic-glass-strong flex w-full flex-col items-center gap-4 rounded-monolith border border-specular-border-hot p-7">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-emerald-aurora/40 bg-emerald-aurora/15 text-emerald-aurora shadow-glow-emerald">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold text-on-surface">
              所有空间变更已对齐
            </h2>
            <p className="text-xs text-on-surface-variant">
              当前队列已清空，课表待解决冲突数为 {totalDayConflicts} 项。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <Link
              to="/timeline"
              onClick={() => triggerSensory('tick')}
              className="rounded-full bg-emerald-aurora px-5 py-2.5 text-xs font-semibold text-on-secondary shadow-glow-emerald transition-transform active:scale-95"
            >
              前往今日课表 ›
            </Link>
            <button
              type="button"
              onClick={() => {
                triggerSensory('undo');
                onReset();
              }}
              className="kinetic-glass flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs text-on-surface-variant transition-colors hover:text-on-surface active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重演示队列
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="swipe-deck-3d" className="flex flex-col gap-2.5 pt-2">
      {/* 3D Z-Axis Deck Stage (unconstrained free drag + GPU ghost flyers + starburst + depth promotion) */}
      <div className="relative mx-auto h-[348px] w-full [perspective:1200px]">
        {/* Aurora Starburst Particle Layer on Confirm */}
        {burstKey > 0 && !reducedMotion && (
          <div
            key={burstKey}
            data-testid="aurora-starburst"
            aria-hidden="true"
            className="pointer-events-none absolute top-[44%] left-1/2 z-40"
          >
            {BURST_VECTORS.map((p, idx) => (
              <span
                key={idx}
                className="burst-particle absolute rounded-full"
                style={
                  {
                    width: p.size,
                    height: p.size,
                    backgroundColor: p.color,
                    boxShadow: `0 0 10px ${p.color}`,
                    '--tx': p.tx,
                    '--ty': p.ty,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        {proposals.slice(1, 3).map((depthCard, idx) => {
          const depth = idx + 1;
          const rimClass = DEPTH_RIMS[idx] ?? 'border-white/15 text-on-surface-variant';
          return (
            <motion.div
              key={depthCard.id}
              aria-hidden="true"
              className={`kinetic-glass pointer-events-none absolute inset-x-2 top-0 flex h-[296px] flex-col justify-end rounded-monolith border px-4 pb-3 ${rimClass}`}
              style={{
                y: depth === 1 ? depth1Y : depth2Y,
                scale: depth === 1 ? depth1Scale : depth2Scale,
                rotate: depth === 1 ? -1.4 : 1.1,
                opacity: 1 - depth * 0.16,
                zIndex: 10 - depth,
              }}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 truncate font-mono font-semibold">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {depthCard.courseCode} · {depthCard.title}
                </span>
                <span className="shrink-0 font-mono text-[10px] opacity-80 tabular-nums">
                  {depth + 1} / {proposals.length}
                </span>
              </div>
            </motion.div>
          );
        })}

        <FrontProposalCard
          key={front.id}
          proposal={front}
          dragX={sharedDragX}
          onThrow={handleThrowProposal}
        />

        {flyingCards.map((snapshot) => (
          <FlyingProposalGhost
            key={snapshot.key}
            snapshot={snapshot}
            onDone={removeFlyingCard}
          />
        ))}
      </div>

      {/* Clear, Plain-Language Day Impact Strip */}
      {telemetry && (
        <div
          data-testid="solar-orbit-telemetry"
          className="kinetic-glass rounded-2xl border border-white/12 p-3"
        >
          <div className="flex items-center justify-between gap-2 text-[10.5px]">
            <span className="shrink-0 font-medium text-on-surface-variant">
              当天时间分布 · 碰撞预览
            </span>
            <span
              className={`inline-flex min-w-0 items-center gap-1 truncate font-mono text-[10px] ${
                telemetry.hasCollision ? 'text-primary' : 'text-emerald-aurora'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  telemetry.hasCollision ? 'bg-primary' : 'bg-emerald-aurora'
                }`}
              />
              <span className="truncate">{telemetry.collisionLabel}</span>
            </span>
          </div>

          <div className="relative mt-2 pt-1.5">
            <div className="relative h-2 rounded-full bg-surface-elevated">
              {telemetry.existingSlots.map((slot) => (
                <div
                  key={slot.id}
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 rounded-full bg-cyan-aurora/25"
                  style={{
                    left: `${slot.leftPct}%`,
                    width: `${slot.widthPct}%`,
                  }}
                />
              ))}

              {telemetry.oldLeftPct !== null && (
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 rounded-full border border-dashed border-on-surface-muted/70"
                  style={{
                    left: `${telemetry.oldLeftPct}%`,
                    width: `${telemetry.newWidthPct}%`,
                  }}
                />
              )}

              <div
                aria-hidden="true"
                className="absolute -top-0.5 -bottom-0.5 rounded-full bg-gradient-to-r from-primary to-secondary shadow-glow-crimson"
                style={{
                  left: `${telemetry.newLeftPct}%`,
                  width: `${telemetry.newWidthPct}%`,
                }}
              />
              <span
                aria-hidden="true"
                className="absolute -top-1 h-3.5 w-3.5 rounded-full border-2 border-surface bg-amber-gold"
                style={{
                  left: `calc(${telemetry.newLeftPct}% + 6px)`,
                }}
              />
            </div>

            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-on-surface-muted tabular-nums">
              <span>08:00</span>
              <span className="font-semibold text-primary">
                {telemetry.targetDayLabel} {telemetry.newClockLabel}
              </span>
              {telemetry.oldClockLabel && telemetry.oldClockLabel !== telemetry.newClockLabel ? (
                <span className="line-through">{telemetry.oldClockLabel}</span>
              ) : (
                <span>15:00</span>
              )}
              <span>22:00</span>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
            <div className="flex items-center justify-between gap-1 rounded-xl border border-white/10 bg-surface/65 px-2.5 py-1.5">
              <span className="inline-flex shrink-0 items-center gap-1 text-on-surface-variant">
                <Clock className="h-3 w-3 text-secondary" />
                距该日程
              </span>
              <span className="truncate font-mono font-semibold text-amber-gold tabular-nums">
                {telemetry.countdownLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-xl border border-white/10 bg-surface/65 px-2.5 py-1.5">
              <span className="inline-flex shrink-0 items-center gap-1 text-on-surface-variant">
                <Layers className="h-3 w-3 text-primary" />
                涉及项
              </span>
              <span className="truncate font-mono font-semibold text-primary tabular-nums">
                {telemetry.impactLabel}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Expandable Inline Edit Form */}
      {isEditingFront && (
        <form
          onSubmit={handleSaveEdit}
          className="kinetic-glass-strong flex items-center gap-2 rounded-2xl p-2 text-xs"
        >
          <input
            aria-label="修改时间"
            name="proposalTime"
            value={draftTime}
            onChange={(e) => setDraftTime(e.target.value)}
            placeholder="时间"
            className="w-20 rounded-lg border border-white/15 bg-surface px-2 py-1.5 font-mono text-on-surface outline-none focus:border-secondary"
          />
          <input
            aria-label="修改地点"
            name="proposalLocation"
            value={draftLocation}
            onChange={(e) => setDraftLocation(e.target.value)}
            placeholder="地点"
            className="min-w-0 flex-1 rounded-lg border border-white/15 bg-surface px-2 py-1.5 text-on-surface outline-none focus:border-secondary"
          />
          <button
            type="submit"
            className="shrink-0 rounded-lg bg-secondary px-3 py-1.5 font-semibold text-on-secondary transition-transform active:scale-95"
          >
            保存
          </button>
        </form>
      )}

      {/* 3-Part Tactile Gesture Controls */}
      <div className="flex items-center justify-between gap-2.5 pt-0.5">
        <button
          type="button"
          data-testid="proposal-dismiss-btn"
          onClick={() => handleThrowProposal(front, -1, 0, -720)}
          className="kinetic-glass flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-full border border-primary/35 text-primary shadow-glow-crimson transition-transform active:scale-95"
        >
          <X className="h-4 w-4" />
          <span className="text-[9px]">忽略</span>
        </button>

        <button
          type="button"
          data-testid="proposal-confirm-btn"
          onClick={() => handleThrowProposal(front, 1, 0, 720)}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-primary to-secondary px-4 text-sm font-semibold text-on-primary shadow-glow-crimson transition-transform active:scale-95"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>右滑入表 · 确认更改 →</span>
        </button>

        <button
          type="button"
          data-testid="proposal-edit-btn"
          onClick={openEditor}
          aria-expanded={isEditingFront}
          className={`kinetic-glass flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-full border transition-transform active:scale-95 ${
            isEditingFront
              ? 'border-secondary/60 text-amber-gold'
              : 'border-white/15 text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span className="text-[9px]">微调</span>
        </button>
      </div>
    </div>
  );
}
