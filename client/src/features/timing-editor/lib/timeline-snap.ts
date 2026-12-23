import { SNAP_DISTANCE_PX } from './timeline-constants';
import type { EditorState } from './timing-model';

export type DragKind = 'move' | 'resize-left' | 'resize-right';

export type DragOperation = {
  kind: DragKind;
  index: number;
  startClientX: number;
  snapshot: EditorState;
  pointerId: number;
  target: HTMLElement;
  moved: boolean;
};

type SnapResult = {
  delta: number;
  distance: number;
};

type SnapContext = {
  targets: number[];
  threshold: number;
};

function draggedItemBounds(
  snapshot: EditorState,
  index: number,
): { start: number; end: number } | null {
  if (snapshot.mode === 'lines') {
    const line = snapshot.lines.at(index);
    return line === undefined ? null : { start: line.start, end: line.end };
  }
  const line = snapshot.lines.at(snapshot.activeLineIndex);
  const word = line?.words.at(index);
  return word === undefined ? null : { start: word.start, end: word.end };
}

function collectSnapTargets(snapshot: EditorState, index: number, cursorTime: number): number[] {
  const targets = [cursorTime];
  if (snapshot.mode === 'lines') {
    snapshot.lines.forEach((line, lineIndex) => {
      if (lineIndex !== index) {
        targets.push(line.start, line.end);
      }
    });
    return targets;
  }
  const line = snapshot.lines.at(snapshot.activeLineIndex);
  if (line === undefined) {
    return targets;
  }
  targets.push(line.start, line.end);
  line.words.forEach((word, wordIndex) => {
    if (wordIndex !== index) {
      targets.push(word.start, word.end);
    }
  });
  return targets;
}

function findSnap(edgeTime: number, delta: number, context: SnapContext): SnapResult | null {
  const candidate = edgeTime + delta;
  let best: SnapResult | null = null;
  for (const target of context.targets) {
    const distance = Math.abs(candidate - target);
    if (distance > context.threshold) {
      continue;
    }
    if (best === null || distance < best.distance) {
      best = { delta: target - edgeTime, distance };
    }
  }
  return best;
}

function snapMoveDelta(
  bounds: { start: number; end: number },
  delta: number,
  context: SnapContext,
): number {
  const startSnap = findSnap(bounds.start, delta, context);
  const endSnap = findSnap(bounds.end, delta, context);
  if (startSnap === null) {
    return endSnap?.delta ?? delta;
  }
  if (endSnap === null) {
    return startSnap.delta;
  }
  return startSnap.distance <= endSnap.distance ? startSnap.delta : endSnap.delta;
}

export function snapDragDelta(
  drag: DragOperation,
  delta: number,
  cursorTime: number,
  pps: number,
): number {
  const bounds = draggedItemBounds(drag.snapshot, drag.index);
  if (bounds === null) {
    return delta;
  }
  const context: SnapContext = {
    targets: collectSnapTargets(drag.snapshot, drag.index, cursorTime),
    threshold: SNAP_DISTANCE_PX / Math.max(pps, 0.001),
  };
  if (drag.kind === 'resize-left') {
    return findSnap(bounds.start, delta, context)?.delta ?? delta;
  }
  if (drag.kind === 'resize-right') {
    return findSnap(bounds.end, delta, context)?.delta ?? delta;
  }
  return snapMoveDelta(bounds, delta, context);
}
