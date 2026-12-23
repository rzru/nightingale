import { useEffect, useRef, useState } from 'react';

import { t } from '@/i18n';
import { cn } from '@/shared/utils/cn';

import { formatTime } from '../lib/format-time';
import { RESIZE_HANDLE_PX } from '../lib/timing-model';
import type { SegmentHandlers, SegmentView } from './timeline-types';

function WordEditor({
  initialValue,
  label,
  onCommit,
  onEnd,
}: {
  initialValue: string;
  label: string;
  onCommit: (text: string) => void;
  onEnd: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target === inputRef.current) {
        return;
      }
      inputRef.current?.blur();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  const finish = (commit: boolean): void => {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;
    if (commit) {
      onCommit(value);
    }
    onEnd();
  };

  return (
    <input
      ref={inputRef}
      value={value}
      aria-label={label}
      className="h-full w-full bg-transparent px-2.5 text-xs leading-none text-foreground outline-none"
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(true)}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          finish(true);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          finish(false);
        }
      }}
    />
  );
}

export function TimelineSegment({
  view,
  handlers,
}: {
  view: SegmentView;
  handlers: SegmentHandlers;
}) {
  const { item, index, left, right, active, lineMode, connectedPrev, connectedNext, editing } =
    view;
  const label = lineMode
    ? t('timingEditor.line', { value1: index + 1 })
    : t('timingEditor.word', { value1: index + 1 });
  const borderClasses = cn(
    active ? 'border-primary/70' : 'border-primary/30',
    connectedNext && 'border-r-0',
  );
  const radiusClasses = cn(
    connectedPrev ? 'rounded-l-none' : 'rounded-l-[5px]',
    connectedNext ? 'rounded-r-none' : 'rounded-r-[5px]',
  );
  const tintClasses = active ? 'bg-primary/25' : 'bg-primary/10 group-hover:bg-primary/20';
  const width = Math.max(right - left, 12);

  if (!lineMode && editing) {
    return (
      <div
        className={cn(
          'absolute top-1/2 flex h-10 -translate-y-1/2 items-center overflow-hidden border bg-card ring-2 ring-ring',
          radiusClasses,
          borderClasses,
        )}
        style={{ left, width }}
      >
        <WordEditor
          initialValue={item.text}
          label={label}
          onCommit={(text) => handlers.onCommitText(index, text)}
          onEnd={handlers.onEndEdit}
        />
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={`${formatTime(item.start)} – ${formatTime(item.end)}`}
        className={cn(
          'group absolute top-1/2 flex h-10 -translate-y-1/2 cursor-pointer items-center overflow-hidden border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          radiusClasses,
          borderClasses,
        )}
        style={{ left, width }}
        onPointerDown={(event) => handlers.onStartDrag(event, 'move', index)}
        onPointerMove={handlers.onPointerMove}
        onPointerUp={handlers.onPointerUp}
        onPointerCancel={handlers.onPointerCancel}
        onKeyDown={(event) => handlers.onKeyDown(event, index)}
        onClick={(event) => {
          event.stopPropagation();
          handlers.onClick(index);
        }}
        onDoubleClick={(event) => {
          if (lineMode) {
            return;
          }
          event.stopPropagation();
          handlers.onEditText(index);
        }}
      >
        <span className={cn('pointer-events-none absolute inset-0', tintClasses)} aria-hidden />
        <span className="pointer-events-none relative block truncate px-2.5 text-xs leading-none text-foreground/90">
          {item.text}
        </span>
      </button>
      <div
        className="absolute top-1/2 z-10 h-10 w-1.5 -translate-y-1/2 cursor-ew-resize"
        style={{ left: left - RESIZE_HANDLE_PX / 2 }}
        onPointerDown={(event) => handlers.onStartDrag(event, 'resize-left', index)}
        onPointerMove={handlers.onPointerMove}
        onPointerUp={handlers.onPointerUp}
        onPointerCancel={handlers.onPointerCancel}
        aria-hidden
      />
      <div
        className="absolute top-1/2 z-10 h-10 w-1.5 -translate-y-1/2 cursor-ew-resize"
        style={{ left: left + width - RESIZE_HANDLE_PX / 2 }}
        onPointerDown={(event) => handlers.onStartDrag(event, 'resize-right', index)}
        onPointerMove={handlers.onPointerMove}
        onPointerUp={handlers.onPointerUp}
        onPointerCancel={handlers.onPointerCancel}
        aria-hidden
      />
    </>
  );
}
