import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

import type { TimelineItem } from '../lib/timeline-geometry';
import type { DragKind } from '../lib/timeline-snap';

export type SelectionRect = {
  startX: number;
  currentX: number;
};

export type PanGesture = {
  kind: 'pan';
  pointerId: number;
  captureTarget: HTMLElement;
  startClientX: number;
  startScrollLeft: number;
};

export type ZoomGesture = {
  kind: 'zoom';
  pointerId: number;
  captureTarget: HTMLElement;
  startX: number;
  currentX: number;
};

export type TrackGesture = PanGesture | ZoomGesture;

export type PendingAnchor = {
  time: number;
  viewportOffset: number;
};

export type PointerGestureHandlers = {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
};

export type SegmentView = {
  item: TimelineItem;
  index: number;
  left: number;
  right: number;
  active: boolean;
  lineMode: boolean;
  connectedPrev: boolean;
  connectedNext: boolean;
  editing: boolean;
};

export type SegmentHandlers = {
  onStartDrag: (event: ReactPointerEvent<HTMLElement>, kind: DragKind, index: number) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => void;
  onClick: (index: number) => void;
  onEditText: (index: number) => void;
  onCommitText: (index: number, text: string) => void;
  onEndEdit: () => void;
};
