import type { Segment, Transcript, Word } from '@/types/Transcript';

export const MIN_DURATION = 0.05;

export const RESIZE_HANDLE_PX = 6;
export const KEY_STEP_S = 0.05;
export const KEY_SHIFT_STEP_S = 0.25;
export const KEY_FINE_STEP_S = 0.01;

export type EditorWord = {
  word: string;
  start: number;
  end: number;
  score?: number;
  estimated?: boolean;
  reading?: string;
};

export type EditorLine = {
  text: string;
  start: number;
  end: number;
  words: EditorWord[];
};

export type EditorState = {
  lines: EditorLine[];
  duration: number;
  mode: 'lines' | 'words';
  activeLineIndex: number;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function buildEditorState(transcript: Transcript, duration: number): EditorState {
  return {
    lines: transcript.segments.map((segment) => ({
      text: segment.text,
      start: segment.start,
      end: segment.end,
      words: segment.words.map((word) => ({
        word: word.word,
        start: word.start,
        end: word.end,
        ...(word.score === undefined ? {} : { score: word.score }),
        ...(word.estimated === undefined ? {} : { estimated: word.estimated }),
        ...(word.reading === undefined ? {} : { reading: word.reading }),
      })),
    })),
    duration,
    mode: 'lines',
    activeLineIndex: 0,
  };
}

function clampWordsToLine(line: EditorLine): EditorLine {
  let previous = line.start;
  const words = line.words.map((word) => {
    const start = clamp(word.start, previous, line.end);
    const end = clamp(word.end, start, line.end);
    previous = end;
    if (start === word.start && end === word.end) {
      return word;
    }
    return Object.assign({}, word, { start, end });
  });
  return { ...line, words };
}

function neighborStartLimit(previous: EditorLine | undefined): number {
  return previous === undefined ? 0 : previous.start + MIN_DURATION;
}

function neighborEndLimit(next: EditorLine | undefined, duration: number): number {
  return next === undefined ? duration : next.end - MIN_DURATION;
}

function shiftLine(line: EditorLine, shift: number): EditorLine {
  return {
    ...line,
    start: line.start + shift,
    end: line.end + shift,
    words: line.words.map((word) => ({
      ...word,
      start: word.start + shift,
      end: word.end + shift,
    })),
  };
}

function trimLineEnd(line: EditorLine, end: number): EditorLine {
  return end < line.end ? clampWordsToLine({ ...line, end }) : line;
}

function trimLineStart(line: EditorLine, start: number): EditorLine {
  return start > line.start ? clampWordsToLine({ ...line, start }) : line;
}

export function moveLine(state: EditorState, index: number, delta: number): EditorState {
  const current = state.lines.at(index);
  if (current === undefined) {
    return state;
  }

  const previous = index > 0 ? state.lines[index - 1] : undefined;
  const next = index < state.lines.length - 1 ? state.lines[index + 1] : undefined;
  const lower = neighborStartLimit(previous);
  const upper = neighborEndLimit(next, state.duration);
  const shift = clamp(delta, lower - current.start, upper - current.end);
  const newStart = current.start + shift;
  const newEnd = current.end + shift;

  const lines = state.lines.map((line, lineIndex) => {
    if (lineIndex === index) {
      return shiftLine(line, shift);
    }
    if (lineIndex === index - 1) {
      return trimLineEnd(line, newStart);
    }
    if (lineIndex === index + 1) {
      return trimLineStart(line, newEnd);
    }
    return line;
  });

  return { ...state, lines };
}

export function resizeLine(
  state: EditorState,
  index: number,
  side: 'left' | 'right',
  delta: number,
): EditorState {
  const current = state.lines.at(index);
  if (current === undefined) {
    return state;
  }

  const lines =
    side === 'left'
      ? resizeLineLeft(state.lines, index, delta)
      : resizeLineRight(state.lines, index, delta, state.duration);
  return { ...state, lines };
}

function resizeLineLeft(lines: EditorLine[], index: number, delta: number): EditorLine[] {
  const current = lines[index];
  const previous = index > 0 ? lines[index - 1] : undefined;
  const lower = neighborStartLimit(previous);
  const newStart = clamp(current.start + delta, lower, current.end - MIN_DURATION);

  return lines.map((line, lineIndex) => {
    if (lineIndex === index) {
      return clampWordsToLine({ ...line, start: newStart });
    }
    if (lineIndex === index - 1) {
      return trimLineEnd(line, newStart);
    }
    return line;
  });
}

function resizeLineRight(
  lines: EditorLine[],
  index: number,
  delta: number,
  duration: number,
): EditorLine[] {
  const current = lines[index];
  const next = index + 1 < lines.length ? lines[index + 1] : undefined;
  const lower = current.start + MIN_DURATION;
  const upper = neighborEndLimit(next, duration);
  const newEnd = clamp(current.end + delta, lower, upper);

  return lines.map((line, lineIndex) => {
    if (lineIndex === index) {
      return clampWordsToLine({ ...line, end: newEnd });
    }
    if (lineIndex === index + 1) {
      return trimLineStart(line, newEnd);
    }
    return line;
  });
}

export function deleteLine(state: EditorState, index: number): EditorState {
  if (state.lines.length <= 1 || state.lines.at(index) === undefined) {
    return state;
  }
  const lines = state.lines.filter((_, lineIndex) => lineIndex !== index);
  const activeLineIndex =
    index < state.activeLineIndex
      ? state.activeLineIndex - 1
      : Math.min(state.activeLineIndex, lines.length - 1);
  return { ...state, lines, activeLineIndex };
}

export function deleteWord(state: EditorState, lineIndex: number, wordIndex: number): EditorState {
  const line = state.lines.at(lineIndex);
  if (line === undefined || line.words.at(wordIndex) === undefined) {
    return state;
  }
  const words = line.words.filter((_, index) => index !== wordIndex);
  const lines = state.lines.map((entry, index) =>
    index === lineIndex ? { ...entry, words } : entry,
  );
  const mode = state.mode === 'words' && words.length === 0 ? 'lines' : state.mode;
  return { ...state, lines, mode };
}

const NEW_WORD_DURATION = 0.5;

export function wordInsertionIndex(line: EditorLine, time: number): number | null {
  const clamped = clamp(time, line.start, line.end);
  if (line.words.some((word) => clamped >= word.start && clamped <= word.end)) {
    return null;
  }
  const rawIndex = line.words.findIndex((word) => word.start >= clamped);
  const index = rawIndex === -1 ? line.words.length : rawIndex;
  const previousEnd = index > 0 ? line.words[index - 1].end : line.start;
  const nextStart = index < line.words.length ? line.words[index].start : line.end;
  if (clamped < previousEnd || nextStart - previousEnd < MIN_DURATION) {
    return null;
  }
  return index;
}

export function addWord(state: EditorState, lineIndex: number, time: number): EditorState {
  const line = state.lines.at(lineIndex);
  if (line === undefined) {
    return state;
  }
  const index = wordInsertionIndex(line, time);
  if (index === null) {
    return state;
  }
  const clamped = clamp(time, line.start, line.end);
  const previousEnd = index > 0 ? line.words[index - 1].end : line.start;
  const nextStart = index < line.words.length ? line.words[index].start : line.end;
  const start = clamp(clamped, previousEnd, nextStart - MIN_DURATION);
  const end = Math.min(nextStart, start + NEW_WORD_DURATION);
  const newWord: EditorWord = { word: '', start, end };
  const words = [...line.words.slice(0, index), newWord, ...line.words.slice(index)];
  return {
    ...state,
    lines: state.lines.map((entry, entryIndex) =>
      entryIndex === lineIndex ? { ...entry, words } : entry,
    ),
  };
}

export function updateWordText(
  state: EditorState,
  lineIndex: number,
  wordIndex: number,
  text: string,
): EditorState {
  const line = state.lines.at(lineIndex);
  const current = line?.words.at(wordIndex);
  const trimmed = text.trim();
  if (line === undefined || current === undefined || trimmed === '' || trimmed === current.word) {
    return state;
  }
  const words = line.words.map((word, index) =>
    index === wordIndex ? Object.assign({}, word, { word: trimmed }) : word,
  );
  return {
    ...state,
    lines: state.lines.map((entry, index) => (index === lineIndex ? { ...entry, words } : entry)),
  };
}

export function moveWord(
  state: EditorState,
  lineIndex: number,
  wordIndex: number,
  delta: number,
): EditorState {
  const line = state.lines.at(lineIndex);
  const current = line?.words.at(wordIndex);
  if (line === undefined || current === undefined) {
    return state;
  }

  const previous = wordIndex > 0 ? line.words[wordIndex - 1] : undefined;
  const next = wordIndex < line.words.length - 1 ? line.words[wordIndex + 1] : undefined;
  const lower = previous === undefined ? line.start : previous.start + MIN_DURATION;
  const upper = next === undefined ? line.end : next.end - MIN_DURATION;
  const minShift = lower - current.start;
  const maxShift = upper - current.end;
  const shift = clamp(delta, minShift, maxShift);
  const newStart = current.start + shift;
  const newEnd = current.end + shift;

  const words = line.words.map((word, index) => {
    if (index === wordIndex) {
      return Object.assign({}, word, { start: newStart, end: newEnd });
    }
    if (previous !== undefined && index === wordIndex - 1 && newStart < word.end) {
      return Object.assign({}, word, { end: newStart });
    }
    if (next !== undefined && index === wordIndex + 1 && newEnd > word.start) {
      return Object.assign({}, word, { start: newEnd });
    }
    return word;
  });

  return {
    ...state,
    lines: state.lines.map((entry, index) => (index === lineIndex ? { ...entry, words } : entry)),
  };
}

export function resizeWord(
  state: EditorState,
  lineIndex: number,
  wordIndex: number,
  ...change: [side: 'left' | 'right', delta: number]
): EditorState {
  const [side, delta] = change;
  const line = state.lines.at(lineIndex);
  if (line === undefined || line.words.at(wordIndex) === undefined) {
    return state;
  }

  const words =
    side === 'left'
      ? resizeWordLeft(line, wordIndex, delta)
      : resizeWordRight(line, wordIndex, delta);
  return {
    ...state,
    lines: state.lines.map((entry, index) => (index === lineIndex ? { ...entry, words } : entry)),
  };
}

function resizeWordLeft(line: EditorLine, index: number, delta: number): EditorWord[] {
  const current = line.words[index];
  const previous = index > 0 ? line.words[index - 1] : undefined;
  const lower = previous === undefined ? line.start : previous.start + MIN_DURATION;
  const newStart = clamp(current.start + delta, lower, current.end - MIN_DURATION);

  return line.words.map((word, wordIndex) => {
    if (wordIndex === index) {
      return { ...word, start: newStart };
    }
    if (previous !== undefined && wordIndex === index - 1 && newStart < word.end) {
      return { ...word, end: newStart };
    }
    return word;
  });
}

function resizeWordRight(line: EditorLine, index: number, delta: number): EditorWord[] {
  const current = line.words[index];
  const next = index + 1 < line.words.length ? line.words[index + 1] : undefined;
  const upper = next === undefined ? line.end : next.end - MIN_DURATION;
  const newEnd = clamp(current.end + delta, current.start + MIN_DURATION, upper);

  return line.words.map((word, wordIndex) => {
    if (wordIndex === index) {
      return { ...word, end: newEnd };
    }
    if (next !== undefined && wordIndex === index + 1 && newEnd > word.start) {
      return { ...word, start: newEnd };
    }
    return word;
  });
}

const toWord = (word: EditorWord): Word => ({
  word: word.word,
  start: word.start,
  end: word.end,
  ...(word.score === undefined ? {} : { score: word.score }),
  ...(word.estimated === undefined ? {} : { estimated: word.estimated }),
  ...(word.reading === undefined ? {} : { reading: word.reading }),
});

export function toSegments(state: EditorState): Segment[] {
  return state.lines.map((line) => ({
    text: line.text,
    start: line.start,
    end: line.end,
    words: line.words.map(toWord),
  }));
}
