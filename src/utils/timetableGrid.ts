export interface GridSectionSlot {
  readonly section: number;
  readonly start: string;
  readonly end: string;
}

const DEFAULT_CHANGAN_SECTIONS: readonly GridSectionSlot[] = [
  { section: 1, start: '08:30', end: '09:15' },
  { section: 2, start: '09:25', end: '10:10' },
  { section: 3, start: '10:30', end: '11:15' },
  { section: 4, start: '11:25', end: '12:10' },
  { section: 5, start: '12:20', end: '13:05' },
  { section: 6, start: '13:05', end: '13:50' },
  { section: 7, start: '14:00', end: '14:45' },
  { section: 8, start: '14:55', end: '15:40' },
  { section: 9, start: '16:00', end: '16:45' },
  { section: 10, start: '16:55', end: '17:40' },
  { section: 11, start: '19:00', end: '19:45' },
  { section: 12, start: '19:55', end: '20:40' },
  { section: 13, start: '20:40', end: '21:25' },
];

export interface GridCourseInput {
  readonly id: string;
  readonly courseId?: string;
  readonly title: string;
  readonly room: string;
  readonly teacher?: string;
  readonly start: string;
  readonly end: string;
  readonly weekday: number;
  readonly courseCode?: string;
  readonly hasExplicitConflict?: boolean;
}

export interface GridCoursePlacement extends GridCourseInput {
  readonly startSection: number;
  readonly endSection: number;
  readonly span: number;
  readonly laneIndex: number;
  readonly laneCount: number;
  readonly hasConflict: boolean;
  readonly paletteIndex: number;
  readonly isExam: boolean;
}

export interface GridCoursePalette {
  readonly name: string;
  readonly accentHex: string;
  readonly cardClass: string;
  readonly barClass: string;
  readonly metaClass: string;
}

/**
 * Six calibrated Obsidian Liquid-Glass tile palettes for dark `#07090F` surfaces.
 * Uses only standard Tailwind 3 opacity tokens (/15, /20, /40, /45) so borders
 * never silently fall back to solid white `currentColor`.
 */
export const GRID_COURSE_PALETTES: readonly GridCoursePalette[] = [
  {
    name: 'cyan',
    accentHex: '#06B6D4',
    cardClass: 'border-cyan-aurora/40 bg-cyan-aurora/15 text-on-surface',
    barClass: 'bg-cyan-aurora',
    metaClass: 'text-cyan-aurora',
  },
  {
    name: 'emerald',
    accentHex: '#10B981',
    cardClass: 'border-emerald-aurora/40 bg-emerald-aurora/15 text-on-surface',
    barClass: 'bg-emerald-aurora',
    metaClass: 'text-emerald-aurora',
  },
  {
    name: 'amber',
    accentHex: '#F5A623',
    cardClass: 'border-secondary/45 bg-secondary/15 text-on-surface',
    barClass: 'bg-secondary',
    metaClass: 'text-amber-gold',
  },
  {
    name: 'violet',
    accentHex: '#8B5CF6',
    cardClass: 'border-violet-aurora/45 bg-violet-aurora/15 text-on-surface',
    barClass: 'bg-violet-aurora',
    metaClass: 'text-violet-aurora',
  },
  {
    name: 'coral',
    accentHex: '#FF5E3A',
    cardClass: 'border-primary/45 bg-primary/15 text-on-surface',
    barClass: 'bg-primary',
    metaClass: 'text-primary',
  },
  {
    name: 'rose',
    accentHex: '#F43F5E',
    cardClass: 'border-rose-400/45 bg-rose-500/15 text-on-surface',
    barClass: 'bg-rose-400',
    metaClass: 'text-rose-300',
  },
] as const;

export function parseTimeToMinutes(clock: string): number | null {
  const m = String(clock || '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/**
 * Maps a course `start`..`end` clock range (e.g. `08:30`–`10:10`) onto the closest
 * NWPU 13-section vertical span `[startSection, endSection]` (1-indexed, inclusive).
 */
export function courseToSectionSpan(
  start: string,
  end: string,
  bellTable: readonly GridSectionSlot[] = DEFAULT_CHANGAN_SECTIONS,
): { startSection: number; endSection: number } {
  const slots = bellTable.length > 0 ? bellTable : DEFAULT_CHANGAN_SECTIONS;
  const sMins = parseTimeToMinutes(start);
  const eMins = parseTimeToMinutes(end);
  if (sMins === null) {
    return { startSection: 1, endSection: 2 };
  }

  let bestStart = slots[0].section;
  let bestStartDiff = Infinity;
  for (const slot of slots) {
    const slotStart = parseTimeToMinutes(slot.start) ?? 0;
    const diff = Math.abs(slotStart - sMins);
    if (diff < bestStartDiff) {
      bestStartDiff = diff;
      bestStart = slot.section;
    }
  }

  const targetEnd = eMins !== null && eMins > sMins ? eMins : sMins + 95;
  let bestEnd = bestStart;
  let bestEndDiff = Infinity;
  for (const slot of slots) {
    if (slot.section < bestStart) continue;
    const slotEnd = parseTimeToMinutes(slot.end) ?? 0;
    const diff = Math.abs(slotEnd - targetEnd);
    if (diff < bestEndDiff) {
      bestEndDiff = diff;
      bestEnd = slot.section;
    }
  }

  const maxSec = slots[slots.length - 1].section;
  const clampedStart = Math.max(1, Math.min(maxSec, bestStart));
  const clampedEnd = Math.max(clampedStart, Math.min(maxSec, bestEnd));
  return { startSection: clampedStart, endSection: clampedEnd };
}

/**
 * Deterministic palette index from course title so recurring sessions of the same
 * course across the week always share identical color coding.
 */
export function pickCoursePaletteIndex(title: string): number {
  const normalized = String(title || '')
    .replace(/^【[^】]+】/, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % GRID_COURSE_PALETTES.length;
}

/**
 * Compact NWPU campus classroom labels cleanly so they stay sharp inside narrow
 * 5-day / 7-day phone grid tiles.
 */
export function compactRoomLabel(room: string): string {
  const raw = String(room || '').trim();
  if (!raw) return '教室待定';
  const isYouyi = /友谊/.test(raw);
  const isChaoyang = /朝阳|东校区/.test(raw);
  let cleaned = raw
    .replace(/^长安校区\s*/g, '')
    .replace(/^友谊校区\s*/g, '')
    .replace(/^昌平校区\s*/g, '')
    .replace(/^朝阳校区\s*/g, '')
    .replace(/^东校区\s*/g, '')
    .replace(/教学西楼\s*/g, '教西')
    .replace(/教学东楼\s*/g, '教东')
    .replace(/北区第一教学楼\s*/g, '北一教')
    .replace(/北区第二教学楼\s*/g, '北二教')
    .replace(/北区第三教学楼\s*/g, '北三教')
    .replace(/北区一教\s*/g, '北一教')
    .replace(/北区二教\s*/g, '北二教')
    .replace(/北区三教\s*/g, '北三教')
    .replace(/教学楼\s*/g, '教楼')
    .replace(/([A-Za-z])座\s*/g, '$1')
    .replace(/启真楼\s*/g, '启真')
    .replace(/启翔楼\s*/g, '启翔')
    .replace(/航空楼\s*/g, '航空')
    .replace(/自动化学院\s*/g, '自院')
    .replace(/老图书馆\s*/g, '老图')
    .replace(/科教楼\s*/g, '科教')
    .replace(/实验楼\s*/g, '实验')
    .replace(/化实楼\s*/g, '化实')
    .replace(/\s+/g, '');
  if (isYouyi && !cleaned.startsWith('友谊')) {
    cleaned = `友谊·${cleaned}`;
  } else if (isChaoyang && !cleaned.startsWith('朝阳')) {
    cleaned = `朝阳·${cleaned}`;
  }
  return cleaned;
}

/**
 * Lays out all courses for a single weekday column, splitting colliding courses into
 * side-by-side lanes (`laneIndex / laneCount`) so conflicting courses remain readable.
 */
export function layoutDayGridBlocks(
  items: readonly GridCourseInput[],
  bellTable: readonly GridSectionSlot[] = DEFAULT_CHANGAN_SECTIONS,
  paletteMap?: ReadonlyMap<string, number>,
): GridCoursePlacement[] {
  if (items.length === 0) return [];

  const base = items
    .map((item) => {
      const { startSection, endSection } = courseToSectionSpan(item.start, item.end, bellTable);
      const isExam = /^【.*考.*】/.test(item.title) || item.courseCode === 'EXAM';
      const normalizedTitle = String(item.title || '')
        .replace(/^【[^】]+】/, '')
        .replace(/[（(][^）)]*[）)]/g, '')
        .trim();
      const mappedIdx = paletteMap?.get(normalizedTitle);
      return {
        ...item,
        startSection,
        endSection,
        span: endSection - startSection + 1,
        isExam,
        paletteIndex: isExam
          ? 4
          : mappedIdx !== undefined
            ? mappedIdx
            : pickCoursePaletteIndex(item.title),
      };
    })
    .sort((a, b) => a.startSection - b.startSection || b.span - a.span || a.title.localeCompare(b.title));

  // Partition into overlap clusters (connected components of intersecting section intervals)
  const clusters: Array<typeof base> = [];
  for (const block of base) {
    const lastCluster = clusters[clusters.length - 1];
    if (!lastCluster) {
      clusters.push([block]);
      continue;
    }
    const clusterMaxEnd = Math.max(...lastCluster.map((b) => b.endSection));
    if (block.startSection <= clusterMaxEnd) {
      lastCluster.push(block);
    } else {
      clusters.push([block]);
    }
  }

  const placed: GridCoursePlacement[] = [];
  for (const cluster of clusters) {
    const laneEndSec: number[] = [];
    const assigned: Array<{ block: (typeof base)[number]; laneIndex: number }> = [];

    for (const block of cluster) {
      let chosenLane = laneEndSec.findIndex((endSec) => endSec < block.startSection);
      if (chosenLane === -1) {
        chosenLane = laneEndSec.length;
        laneEndSec.push(block.endSection);
      } else {
        laneEndSec[chosenLane] = block.endSection;
      }
      assigned.push({ block, laneIndex: chosenLane });
    }

    const laneCount = Math.max(1, laneEndSec.length);
    for (const { block, laneIndex } of assigned) {
      placed.push({
        ...block,
        laneIndex,
        laneCount,
        hasConflict: Boolean(block.hasExplicitConflict) || laneCount > 1,
      });
    }
  }

  return placed;
}

/**
 * Computes the vertical percentage (0..100) for a live current-time laser bar across
 * the 13-section bell axis, or null when outside teaching hours.
 */
export function computeCurrentTimeAxisPercent(
  now: Date,
  bellTable: readonly GridSectionSlot[] = DEFAULT_CHANGAN_SECTIONS,
): number | null {
  if (bellTable.length === 0) return null;
  const mins = now.getHours() * 60 + now.getMinutes();
  const firstStart = parseTimeToMinutes(bellTable[0].start);
  const lastEnd = parseTimeToMinutes(bellTable[bellTable.length - 1].end);
  if (firstStart === null || lastEnd === null || mins < firstStart || mins > lastEnd) {
    return null;
  }

  const totalSlots = bellTable.length;
  for (let i = 0; i < totalSlots; i += 1) {
    const slotStart = parseTimeToMinutes(bellTable[i].start) ?? firstStart;
    const slotEnd = parseTimeToMinutes(bellTable[i].end) ?? slotStart + 45;
    if (mins >= slotStart && mins <= slotEnd) {
      const frac = (mins - slotStart) / Math.max(1, slotEnd - slotStart);
      return ((i + frac) / totalSlots) * 100;
    }
    const nextSlot = bellTable[i + 1];
    if (nextSlot) {
      const nextStart = parseTimeToMinutes(nextSlot.start) ?? slotEnd;
      if (mins > slotEnd && mins < nextStart) {
        return ((i + 1) / totalSlots) * 100;
      }
    }
  }
  return null;
}
