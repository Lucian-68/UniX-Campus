import { memo } from 'react';
import { Link } from 'react-router-dom';
import { RollingNumber } from './RollingNumber';

export interface DynamicIslandStatusProps {
  readonly currentIndex: number;
  readonly totalCount: number;
  readonly title: string;
  readonly confidence: number;
}

export const DynamicIslandStatus = memo(function DynamicIslandStatus({
  currentIndex,
  totalCount,
  title,
  confidence,
}: Readonly<DynamicIslandStatusProps>) {
  const ratio = totalCount > 0 ? Math.max(0, Math.min(1, currentIndex / totalCount)) : 1;
  const circumference = 2 * Math.PI * 9;
  const strokeOffset = circumference * (1 - ratio);

  return (
    <div
      data-testid="dynamic-island"
      className="prism-surface-card mx-auto flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-full px-3.5 py-2"
    >
      <Link
        to="/"
        className="flex shrink-0 items-center gap-2 text-on-surface transition-opacity hover:opacity-90"
        title="待办审阅进度"
      >
        <svg className="h-5 w-5 -rotate-90" viewBox="0 0 24 24" aria-hidden="true">
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="2.6"
          />
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="none"
            stroke="#FF5E3A"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeOffset}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        </svg>
        <span className="font-mono text-xs font-medium tracking-tight text-on-surface">
          待审 <RollingNumber value={currentIndex} /> / <RollingNumber value={totalCount} />
        </span>
      </Link>

      <span className="min-w-0 truncate text-xs font-medium text-on-surface/90">
        {title}
      </span>

      <span className="shrink-0 rounded-full border border-primary/35 bg-primary/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-primary">
        AI <RollingNumber value={confidence} />%
      </span>
    </div>
  );
});
