import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import {
  DEFAULT_LINE_PPS,
  DEFAULT_WORD_PPS,
  MAX_PX_PER_SECOND,
  MIN_SELECTION_SPAN_S,
  SELECTION_CLICK_THRESHOLD_PX,
  TOUCH_EPSILON,
  ZOOM_FACTOR,
} from '../lib/timeline-constants';
import { getGridLines, getItems, getTicks, getWindow } from '../lib/timeline-geometry';
import { arrowDelta } from '../lib/timeline-keyboard';
import { type DragOperation, snapDragDelta } from '../lib/timeline-snap';
import { type EditorState, wordInsertionIndex } from '../lib/timing-model';
import { TimelineRuler, TimelineGrid } from './timeline-ruler';
import { TimelineSegment } from './timeline-segment';
import { TimelineToolbar } from './timeline-toolbar';
import type {
  PanGesture,
  PendingAnchor,
  SelectionRect,
  TrackGesture,
  ZoomGesture,
} from './timeline-types';

type TimingTimelineProps = {
  state: EditorState;
  currentTime: number;
  isPlaying: boolean;
  onPlayPause: () => void;
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  onExitWordView: () => void;
  onSeek: (time: number) => void;
  onMoveLine: (index: number, delta: number, baseState?: EditorState) => void;
  onResizeLine: (
    index: number,
    side: 'left' | 'right',
    delta: number,
    baseState?: EditorState,
  ) => void;
  onEnterWordView: (index: number) => void;
  onDeleteLine: (index: number) => void;
  onDeleteWord: (lineIndex: number, wordIndex: number) => void;
  onUpdateWordText: (lineIndex: number, wordIndex: number, text: string) => void;
  onAddWord: (lineIndex: number, time: number) => void;
  onMoveWord: (
    lineIndex: number,
    wordIndex: number,
    delta: number,
    baseState?: EditorState,
  ) => void;
  onResizeWord: (
    lineIndex: number,
    wordIndex: number,
    ...change: ['left' | 'right', number, EditorState?]
  ) => void;
};

function clampTrackX(track: HTMLElement, clientX: number): number {
  const rect = track.getBoundingClientRect();
  return Math.min(rect.width, Math.max(0, clientX - rect.left));
}

export const TimingTimeline = ({
  state,
  currentTime,
  isPlaying,
  onPlayPause,
  playbackRate,
  onPlaybackRateChange,
  onExitWordView,
  onSeek,
  onMoveLine,
  onResizeLine,
  onEnterWordView,
  onDeleteLine,
  onDeleteWord,
  onUpdateWordText,
  onAddWord,
  onMoveWord,
  onResizeWord,
}: TimingTimelineProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragOperation | null>(null);
  const suppressClickRef = useRef(false);
  const pendingAnchorRef = useRef<PendingAnchor | null>(null);
  const lastViewKeyRef = useRef<string | null>(null);
  const lineScrollLeftRef = useRef(0);
  const trackGestureRef = useRef<TrackGesture | null>(null);
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [editingWordIndex, setEditingWordIndex] = useState<number | null>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(800);
  const [linePps, setLinePps] = useState(DEFAULT_LINE_PPS);
  const [wordPps, setWordPps] = useState(DEFAULT_WORD_PPS);

  useEffect(() => {
    const node = scrollRef.current;
    if (node === null) {
      return undefined;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries.at(0);
      if (entry !== undefined && entry.contentRect.width > 0) {
        setViewportWidth(entry.contentRect.width);
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const win = getWindow(state);
  const span = Math.max(win.end - win.start, 0.001);
  const items = getItems(state);
  const activeLine = state.mode === 'words' ? state.lines.at(state.activeLineIndex) : undefined;
  const storedPps = state.mode === 'lines' ? linePps : wordPps;
  const fitPps = Math.max(viewportWidth / span, 0.001);
  const maxPps = Math.max(MAX_PX_PER_SECOND, fitPps);
  const effectivePps = Math.min(maxPps, Math.max(storedPps, fitPps));
  const contentWidth = Math.max(span * effectivePps, viewportWidth);
  const visibleSpan = viewportWidth / effectivePps;
  const canZoomOut = effectivePps > fitPps + 0.01;
  const canZoomIn = effectivePps < maxPps - 0.01;
  const toPx = (time: number): number => (time - win.start) * effectivePps;
  const viewKey = state.mode === 'words' ? `words-${state.activeLineIndex}` : 'lines';
  const visibleStart = win.start + scrollLeft / effectivePps;
  const visibleEnd = Math.min(win.end, visibleStart + visibleSpan);
  const margin = visibleSpan * 0.25;
  const tickStart = Math.max(win.start, visibleStart - margin);
  const tickEnd = Math.min(win.end, visibleEnd + margin);
  const labelTicks = getTicks(tickStart, tickEnd, visibleSpan);
  const gridLines = getGridLines(tickStart, tickEnd, labelTicks);

  const zoomTo = (nextPps: number): void => {
    const node = scrollRef.current;
    if (node !== null) {
      pendingAnchorRef.current = {
        time: win.start + (node.scrollLeft + node.clientWidth / 2) / effectivePps,
        viewportOffset: node.clientWidth / 2,
      };
    }
    if (state.mode === 'lines') {
      setLinePps(nextPps);
    } else {
      setWordPps(nextPps);
    }
  };

  const zoomBy = (factor: number): void => {
    zoomTo(Math.min(maxPps, Math.max(fitPps, effectivePps * factor)));
  };

  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    const node = scrollRef.current;
    if (anchor === null || node === null) {
      return;
    }
    pendingAnchorRef.current = null;
    const target = (anchor.time - win.start) * effectivePps - anchor.viewportOffset;
    node.scrollLeft = Math.max(0, target);
  }, [effectivePps, win.start]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node === null) {
      return undefined;
    }
    const onWheel = (event: WheelEvent): void => {
      if (event.deltaY === 0) {
        return;
      }
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const offset = Math.min(node.clientWidth, Math.max(0, event.clientX - rect.left));
      const anchorTime = win.start + (node.scrollLeft + offset) / effectivePps;
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const nextPps = Math.min(maxPps, Math.max(fitPps, effectivePps * Math.exp(-delta * 0.0015)));
      if (Math.abs(nextPps - effectivePps) < 0.001) {
        return;
      }
      pendingAnchorRef.current = { time: anchorTime, viewportOffset: offset };
      if (state.mode === 'lines') {
        setLinePps(nextPps);
      } else {
        setWordPps(nextPps);
      }
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [effectivePps, fitPps, maxPps, state.mode, win.start]);

  useLayoutEffect(() => {
    const previousViewKey = lastViewKeyRef.current;
    if (previousViewKey === viewKey) {
      return;
    }
    lastViewKeyRef.current = viewKey;
    const node = scrollRef.current;
    if (node === null) {
      return;
    }
    node.scrollLeft = viewKey === 'lines' ? lineScrollLeftRef.current : 0;
  }, [viewKey]);

  const applyDrag = (drag: DragOperation, delta: number): void => {
    const snapped = snapDragDelta(drag, delta, currentTime, effectivePps);
    if (drag.kind === 'move') {
      if (state.mode === 'words') {
        onMoveWord(state.activeLineIndex, drag.index, snapped, drag.snapshot);
      } else {
        onMoveLine(drag.index, snapped, drag.snapshot);
      }
      return;
    }
    const side = drag.kind === 'resize-left' ? 'left' : 'right';
    if (state.mode === 'words') {
      onResizeWord(state.activeLineIndex, drag.index, side, snapped, drag.snapshot);
    } else {
      onResizeLine(drag.index, side, snapped, drag.snapshot);
    }
  };

  const startDrag = (
    event: ReactPointerEvent<HTMLElement>,
    kind: DragOperation['kind'],
    index: number,
  ): void => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    suppressClickRef.current = false;
    dragRef.current = {
      kind,
      index,
      startClientX: event.clientX,
      snapshot: state,
      pointerId: event.pointerId,
      target: event.currentTarget,
      moved: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>): void => {
    const drag = dragRef.current;
    if (drag === null || event.pointerId !== drag.pointerId) {
      return;
    }
    const dx = event.clientX - drag.startClientX;
    if (dx === 0) {
      return;
    }
    drag.moved = true;
    applyDrag(drag, dx / effectivePps);
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>): void => {
    const drag = dragRef.current;
    if (drag === null || event.pointerId !== drag.pointerId) {
      return;
    }
    if (drag.target.hasPointerCapture(event.pointerId)) {
      drag.target.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    if (drag.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
  };

  const saveLineScroll = (): void => {
    const node = scrollRef.current;
    if (node !== null) {
      lineScrollLeftRef.current = node.scrollLeft;
    }
  };

  const handleItemClick = (index: number): void => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (state.mode === 'lines') {
      const item = items.at(index);
      if (item?.hasWords === true) {
        saveLineScroll();
        setEditingWordIndex(null);
        onEnterWordView(index);
      }
    }
  };

  const handleEditWordText = (index: number): void => {
    setEditingWordIndex(index);
  };

  const handleCommitWordText = (index: number, text: string): void => {
    if (state.mode === 'words') {
      onUpdateWordText(state.activeLineIndex, index, text);
    }
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number): void => {
    const delta = arrowDelta(event);
    if (delta !== null) {
      event.preventDefault();
      if (state.mode === 'words') {
        onMoveWord(state.activeLineIndex, index, delta);
      } else {
        onMoveLine(index, delta);
      }
      return;
    }
    if (event.key === 'Enter') {
      if (state.mode === 'lines') {
        if (items.at(index)?.hasWords === true) {
          event.preventDefault();
          saveLineScroll();
          setEditingWordIndex(null);
          onEnterWordView(index);
        }
        return;
      }
      event.preventDefault();
      setEditingWordIndex(index);
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      if (state.mode === 'words') {
        onDeleteWord(state.activeLineIndex, index);
      } else {
        onDeleteLine(index);
      }
    }
  };

  const startTrackGesture = (event: ReactPointerEvent<HTMLElement>): void => {
    const track = trackRef.current;
    const scroll = scrollRef.current;
    if (track === null || scroll === null) {
      return;
    }
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    if (event.button !== 0 && event.button !== 2) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    if (event.button === 2) {
      const x = clampTrackX(track, event.clientX);
      trackGestureRef.current = {
        kind: 'zoom',
        pointerId: event.pointerId,
        captureTarget: event.currentTarget,
        startX: x,
        currentX: x,
      };
      setSelection({ startX: x, currentX: x });
      return;
    }
    trackGestureRef.current = {
      kind: 'pan',
      pointerId: event.pointerId,
      captureTarget: event.currentTarget,
      startClientX: event.clientX,
      startScrollLeft: scroll.scrollLeft,
    };
    setSelection(null);
  };

  const handleTrackDoubleClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (state.mode !== 'words' || event.target !== event.currentTarget) {
      return;
    }
    const line = state.lines.at(state.activeLineIndex);
    if (line === undefined) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const time = win.start + ((event.clientX - rect.left) / rect.width) * span;
    const index = wordInsertionIndex(line, time);
    if (index === null) {
      return;
    }
    event.preventDefault();
    onAddWord(state.activeLineIndex, time);
    setEditingWordIndex(index);
  };

  const handleTrackPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) {
      return;
    }
    startTrackGesture(event);
  };

  const handleTrackPointerMove = (event: ReactPointerEvent<HTMLElement>): void => {
    const gesture = trackGestureRef.current;
    if (gesture === null || event.pointerId !== gesture.pointerId) {
      return;
    }
    if (gesture.kind === 'pan') {
      const scroll = scrollRef.current;
      if (scroll !== null) {
        scroll.scrollLeft = gesture.startScrollLeft - (event.clientX - gesture.startClientX);
      }
      return;
    }
    const track = trackRef.current;
    if (track === null) {
      return;
    }
    const x = clampTrackX(track, event.clientX);
    gesture.currentX = x;
    setSelection({ startX: gesture.startX, currentX: x });
  };

  const finishPan = (
    gesture: PanGesture,
    event: ReactPointerEvent<HTMLElement>,
    track: HTMLDivElement,
    rect: DOMRect,
  ): void => {
    const dx = event.clientX - gesture.startClientX;
    if (Math.abs(dx) < SELECTION_CLICK_THRESHOLD_PX) {
      const x = clampTrackX(track, event.clientX);
      onSeek(win.start + (x / rect.width) * span);
    }
  };

  const finishZoom = (
    gesture: ZoomGesture,
    event: ReactPointerEvent<HTMLElement>,
    track: HTMLDivElement,
    rect: DOMRect,
  ): void => {
    const endX = clampTrackX(track, event.clientX);
    const dx = endX - gesture.startX;
    if (Math.abs(dx) < SELECTION_CLICK_THRESHOLD_PX) {
      onSeek(win.start + (endX / rect.width) * span);
      return;
    }
    const leftTime = win.start + (Math.min(gesture.startX, endX) / rect.width) * span;
    const rightTime = win.start + (Math.max(gesture.startX, endX) / rect.width) * span;
    const selectedSpan = Math.max(rightTime - leftTime, MIN_SELECTION_SPAN_S);
    const nextPps = Math.min(maxPps, Math.max(fitPps, viewportWidth / selectedSpan));
    if (nextPps <= effectivePps + 0.001) {
      return;
    }
    pendingAnchorRef.current = {
      time: (leftTime + rightTime) / 2,
      viewportOffset: viewportWidth / 2,
    };
    if (state.mode === 'lines') {
      setLinePps(nextPps);
    } else {
      setWordPps(nextPps);
    }
  };

  const handleTrackPointerUp = (event: ReactPointerEvent<HTMLElement>): void => {
    const gesture = trackGestureRef.current;
    const track = trackRef.current;
    if (gesture === null || track === null || event.pointerId !== gesture.pointerId) {
      return;
    }
    if (gesture.captureTarget.hasPointerCapture(event.pointerId)) {
      gesture.captureTarget.releasePointerCapture(event.pointerId);
    }
    trackGestureRef.current = null;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    if (gesture.kind === 'pan') {
      finishPan(gesture, event, track, rect);
      return;
    }
    setSelection(null);
    finishZoom(gesture, event, track, rect);
  };

  const handleTrackPointerCancel = (event: ReactPointerEvent<HTMLElement>): void => {
    const gesture = trackGestureRef.current;
    if (gesture === null || event.pointerId !== gesture.pointerId) {
      return;
    }
    if (gesture.captureTarget.hasPointerCapture(event.pointerId)) {
      gesture.captureTarget.releasePointerCapture(event.pointerId);
    }
    trackGestureRef.current = null;
    setSelection(null);
  };

  const segmentHandlers = {
    onStartDrag: startDrag,
    onPointerMove: handlePointerMove,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onKeyDown: handleKeyDown,
    onClick: handleItemClick,
    onEditText: handleEditWordText,
    onCommitText: handleCommitWordText,
    onEndEdit: () => setEditingWordIndex(null),
  };

  return (
    <div className="relative select-none">
      <div
        ref={scrollRef}
        className="themed-scrollbar overflow-x-auto overflow-y-hidden"
        onScroll={(event) => setScrollLeft(event.currentTarget.scrollLeft)}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div className="relative" style={{ width: contentWidth }}>
          <div
            ref={trackRef}
            className="relative h-28 cursor-grab overflow-hidden bg-muted/15 active:cursor-grabbing"
            onPointerDown={handleTrackPointerDown}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={handleTrackPointerUp}
            onPointerCancel={handleTrackPointerCancel}
            onDoubleClick={handleTrackDoubleClick}
          >
            <TimelineGrid lines={gridLines} toPx={toPx} />
            {activeLine !== undefined && (
              <div
                className="pointer-events-none absolute top-1/2 h-10 -translate-y-1/2 rounded-[5px] border border-border bg-card"
                style={{
                  left: toPx(activeLine.start),
                  width: Math.max(toPx(activeLine.end) - toPx(activeLine.start), 12),
                }}
              />
            )}
            {items.map((item, index) => (
              <TimelineSegment
                key={item.key}
                view={{
                  item,
                  index,
                  left: toPx(item.start),
                  right: toPx(item.end),
                  active: currentTime >= item.start && currentTime <= item.end,
                  lineMode: state.mode === 'lines',
                  connectedPrev:
                    index > 0 && Math.abs(items[index - 1].end - item.start) <= TOUCH_EPSILON,
                  connectedNext:
                    index < items.length - 1 &&
                    Math.abs(item.end - items[index + 1].start) <= TOUCH_EPSILON,
                  editing: state.mode === 'words' && editingWordIndex === index,
                }}
                handlers={segmentHandlers}
              />
            ))}
            {selection !== null && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 z-20 rounded-xs border border-primary/70 bg-primary/15"
                style={{
                  left: Math.min(selection.startX, selection.currentX),
                  width: Math.abs(selection.currentX - selection.startX),
                }}
              />
            )}
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-primary"
              style={{ left: toPx(currentTime) }}
            />
          </div>
          <TimelineRuler
            ticks={labelTicks}
            winStart={win.start}
            span={span}
            width={contentWidth}
            handlers={{
              onPointerDown: startTrackGesture,
              onPointerMove: handleTrackPointerMove,
              onPointerUp: handleTrackPointerUp,
              onPointerCancel: handleTrackPointerCancel,
            }}
          />
        </div>
      </div>
      <TimelineToolbar
        view={{
          mode: state.mode,
          isPlaying,
          currentTime,
          playbackRate,
          canZoomOut,
          canZoomIn,
        }}
        handlers={{
          onExitWordView: () => {
            setEditingWordIndex(null);
            onExitWordView();
          },
          onPlayPause,
          onSeek,
          onPlaybackRateChange,
          onZoomOut: () => zoomBy(1 / ZOOM_FACTOR),
          onZoomIn: () => zoomBy(ZOOM_FACTOR),
        }}
      />
    </div>
  );
};
