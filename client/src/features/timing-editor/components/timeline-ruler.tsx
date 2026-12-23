import { cn } from '@/shared/utils/cn';

import { formatTime } from '../lib/format-time';
import { type GridLevel, type GridLine, tickLevel } from '../lib/timeline-geometry';
import type { PointerGestureHandlers } from './timeline-types';

const GRID_LINE_CLASSES: Record<GridLevel, string> = {
  major: 'w-px bg-foreground/25',
  medium: 'w-px bg-foreground/15',
  minor: 'w-px bg-border/60',
  fine: 'w-px bg-foreground/5',
};

const RULER_LINE_CLASSES: Record<GridLevel, string> = {
  major: 'h-2 w-px bg-foreground/30',
  medium: 'h-2 w-px bg-foreground/20',
  minor: 'h-2 w-px bg-border',
  fine: 'h-2 w-px bg-border/60',
};

const RULER_LABEL_CLASSES: Record<GridLevel, string> = {
  major: 'font-medium text-foreground/85',
  medium: 'text-foreground/65',
  minor: 'text-muted-foreground',
  fine: 'text-muted-foreground/70',
};

export function TimelineGrid({
  lines,
  toPx,
}: {
  lines: GridLine[];
  toPx: (time: number) => number;
}) {
  return (
    <>
      {lines.map((line) => (
        <div
          key={`${line.level}-${line.time}`}
          className={cn(
            'pointer-events-none absolute top-0 bottom-0',
            GRID_LINE_CLASSES[line.level],
          )}
          style={{ left: toPx(line.time) }}
        />
      ))}
    </>
  );
}

export function TimelineRuler({
  ticks,
  winStart,
  span,
  width,
  handlers,
}: {
  ticks: number[];
  winStart: number;
  span: number;
  width: number;
  handlers: PointerGestureHandlers;
}) {
  return (
    <div
      className="relative h-9 cursor-grab border-t border-border bg-muted/20 active:cursor-grabbing"
      {...handlers}
    >
      {ticks.map((tick) => {
        const level = tickLevel(tick);
        return (
          <div
            key={tick}
            className="pointer-events-none absolute top-0 bottom-0"
            style={{ left: ((tick - winStart) / span) * width }}
          >
            <div className={RULER_LINE_CLASSES[level]} />
            <span
              className={cn(
                'mt-1 block whitespace-nowrap pl-1 font-mono text-[10px] leading-none',
                RULER_LABEL_CLASSES[level],
              )}
            >
              {formatTime(tick)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
