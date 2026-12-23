import { TICK_STEPS } from './timeline-constants';
import type { EditorState } from './timing-model';

export type GridLevel = 'fine' | 'minor' | 'medium' | 'major';

export type GridLine = {
  time: number;
  level: GridLevel;
};

export type TimelineItem = {
  key: string;
  text: string;
  start: number;
  end: number;
  hasWords: boolean;
};

export type TimeWindow = {
  start: number;
  end: number;
};

export function tickStep(visibleSpan: number): number {
  let step = TICK_STEPS[0];
  for (const candidate of TICK_STEPS) {
    if (visibleSpan / candidate >= 5) {
      step = candidate;
    }
  }
  return step;
}

export function tickLevel(tick: number): GridLevel {
  if (tick % 60 === 0) {
    return 'major';
  }
  if (tick % 10 === 0) {
    return 'medium';
  }
  return 'minor';
}

function secondLevel(tick: number): GridLevel {
  if (tick % 60 === 0) {
    return 'major';
  }
  if (tick % 10 === 0) {
    return 'medium';
  }
  return 'fine';
}

export function getTicks(winStart: number, winEnd: number, visibleSpan: number): number[] {
  const step = tickStep(visibleSpan);
  const first = Math.ceil(winStart / step) * step;
  const ticks: number[] = [];
  for (let tick = first; tick <= winEnd + 0.0001; tick += step) {
    ticks.push(Number(tick.toFixed(3)));
  }
  return ticks;
}

export function getGridLines(start: number, end: number, labelTicks: number[]): GridLine[] {
  const lines = new Map<number, GridLevel>();
  const firstSecond = Math.ceil(start);
  for (let value = firstSecond; value <= end + 0.0001; value += 1) {
    const time = Number(value.toFixed(3));
    lines.set(time, secondLevel(time));
  }
  for (const tick of labelTicks) {
    if (!lines.has(tick)) {
      lines.set(tick, tickLevel(tick));
    }
  }
  return [...lines.entries()]
    .toSorted((a, b) => a[0] - b[0])
    .map(([time, level]) => ({ time, level }));
}

export function getWindow(state: EditorState): TimeWindow {
  if (state.mode === 'lines') {
    return { start: 0, end: state.duration };
  }
  const line = state.lines.at(state.activeLineIndex);
  if (line === undefined) {
    return { start: 0, end: state.duration };
  }
  const pad = Math.max(1, (line.end - line.start) * 0.2);
  return {
    start: Math.max(0, line.start - pad),
    end: Math.min(state.duration, line.end + pad),
  };
}

export function getItems(state: EditorState): TimelineItem[] {
  if (state.mode === 'lines') {
    return state.lines.map((line, index) => ({
      key: `line-${index}-${line.text}`,
      text: line.text,
      start: line.start,
      end: line.end,
      hasWords: line.words.length > 0,
    }));
  }

  const line = state.lines.at(state.activeLineIndex);
  if (line === undefined) {
    return [];
  }
  return line.words.map((word, index) => ({
    key: `word-${index}-${word.word}`,
    text: word.word,
    start: word.start,
    end: word.end,
    hasWords: false,
  }));
}
