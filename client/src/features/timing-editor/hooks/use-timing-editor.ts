import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useSaveTranscriptTimingMutation } from '@/features/lyrics/mutations/use-save-transcript-timing-mutation';
import { useAudioPlayer } from '@/features/playback/hooks/use-audio-player';
import type { Transcript } from '@/types/Transcript';

import {
  addWord as addWordState,
  buildEditorState,
  deleteLine as deleteLineState,
  deleteWord as deleteWordState,
  moveLine as moveLineState,
  moveWord as moveWordState,
  updateWordText as updateWordTextState,
  resizeLine as resizeLineState,
  resizeWord as resizeWordState,
  toSegments,
  type EditorLine,
  type EditorState,
} from '../lib/timing-model';

type ResizeWordChange = [side: 'left' | 'right', delta: number, baseState?: EditorState];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

type UndoSnapshot = {
  lines: EditorLine[];
  duration: number;
};

type EditorShortcut = 'undo' | 'redo' | 'escape' | 'play';

function modifierShortcut(event: KeyboardEvent): EditorShortcut | null {
  const modifier = event.ctrlKey || event.metaKey;
  if (!modifier) {
    return null;
  }
  const key = event.key.toLowerCase();
  if (key === 'z') {
    return event.shiftKey ? 'redo' : 'undo';
  }
  return key === 'y' ? 'redo' : null;
}

function editorShortcut(event: KeyboardEvent): EditorShortcut | null {
  const modified = modifierShortcut(event);
  if (modified !== null) {
    return modified;
  }
  if (event.key === 'Escape') {
    return 'escape';
  }
  if (event.altKey || !(event.code === 'Space' || event.key === ' ')) {
    return null;
  }
  return event.repeat ? null : 'play';
}

const snapshotOf = (state: EditorState): UndoSnapshot => ({
  lines: state.lines,
  duration: state.duration,
});

export const useTimingEditor = (
  fileHash: string,
  transcript: Transcript,
  song: { title: string; duration_secs: number },
) => {
  const player = useAudioPlayer(fileHash, { guide: 1, master: 1 }, true);
  const saveMutation = useSaveTranscriptTimingMutation();
  const [state, setState] = useState<EditorState>(() =>
    buildEditorState(transcript, song.duration_secs),
  );
  const [currentTime, setCurrentTime] = useState(0);
  const [dirty, setDirty] = useState(false);
  const undoStackRef = useRef<UndoSnapshot[]>([]);
  const redoStackRef = useRef<UndoSnapshot[]>([]);
  const lastDragBaseRef = useRef<EditorState | null>(null);

  const {
    subscribe,
    cleanup,
    duration: playerDuration,
    isPlaying,
    seek: seekPlayer,
    pause: pausePlayer,
    play: playPlayer,
  } = player;
  const duration = playerDuration > 0 ? playerDuration : song.duration_secs;
  const editorState = useMemo<EditorState>(
    () => (state.duration === duration ? state : { ...state, duration }),
    [duration, state],
  );
  const activeLine =
    editorState.mode === 'words' ? editorState.lines.at(state.activeLineIndex) : undefined;
  const activeStart = activeLine?.start;
  const activeEnd = activeLine?.end;

  useEffect(() => subscribe(setCurrentTime), [subscribe]);

  useEffect(() => () => cleanup(), [cleanup]);

  useEffect(() => {
    if (activeStart === undefined || activeEnd === undefined) {
      return;
    }
    if (isPlaying && currentTime >= activeEnd) {
      pausePlayer();
      seekPlayer(activeEnd);
      return;
    }
    if (currentTime < activeStart || currentTime > activeEnd) {
      if (isPlaying) {
        pausePlayer();
      }
      seekPlayer(Math.min(activeEnd, Math.max(activeStart, currentTime)));
    }
  }, [activeEnd, activeStart, currentTime, isPlaying, pausePlayer, seekPlayer]);

  const seek = useCallback(
    (time: number): void => {
      const start = activeStart ?? 0;
      const end = activeEnd ?? duration;
      seekPlayer(Math.min(end, Math.max(start, time)));
    },
    [activeEnd, activeStart, duration, seekPlayer],
  );

  const togglePlay = useCallback((): void => {
    if (isPlaying) {
      pausePlayer();
      return;
    }
    const start = activeStart ?? 0;
    const end = activeEnd ?? duration;
    const resumeFrom = currentTime >= end - 0.001 || currentTime < start ? start : currentTime;
    if (resumeFrom !== currentTime) {
      seekPlayer(resumeFrom);
    }
    playPlayer();
  }, [
    activeEnd,
    activeStart,
    currentTime,
    duration,
    isPlaying,
    pausePlayer,
    playPlayer,
    seekPlayer,
  ]);

  const runAction = useCallback(
    (update: (previous: EditorState) => EditorState, baseState?: EditorState): void => {
      const base = baseState ?? editorState;
      const normalized = base.duration === duration ? base : { ...base, duration };
      const next = update(normalized);
      if (next === normalized) {
        return;
      }
      if (baseState !== undefined) {
        if (lastDragBaseRef.current !== baseState) {
          lastDragBaseRef.current = baseState;
          undoStackRef.current.push(snapshotOf(baseState));
          redoStackRef.current = [];
        }
      } else {
        lastDragBaseRef.current = null;
        undoStackRef.current.push(snapshotOf(base));
        redoStackRef.current = [];
      }
      setState(next);
      setDirty(true);
    },
    [duration, editorState],
  );

  const moveLine = useCallback(
    (index: number, delta: number, baseState?: EditorState): void => {
      runAction((previous) => moveLineState(previous, index, delta), baseState);
    },
    [runAction],
  );

  const resizeLine = useCallback(
    (index: number, side: 'left' | 'right', delta: number, baseState?: EditorState): void => {
      runAction((previous) => resizeLineState(previous, index, side, delta), baseState);
    },
    [runAction],
  );

  const deleteLine = useCallback(
    (index: number): void => {
      runAction((previous) => deleteLineState(previous, index));
    },
    [runAction],
  );

  const deleteWord = useCallback(
    (lineIndex: number, wordIndex: number): void => {
      runAction((previous) => deleteWordState(previous, lineIndex, wordIndex));
    },
    [runAction],
  );

  const moveWord = useCallback(
    (lineIndex: number, wordIndex: number, delta: number, baseState?: EditorState): void => {
      runAction((previous) => moveWordState(previous, lineIndex, wordIndex, delta), baseState);
    },
    [runAction],
  );

  const resizeWord = useCallback(
    (lineIndex: number, wordIndex: number, ...change: ResizeWordChange): void => {
      const [side, delta, baseState] = change;
      runAction(
        (previous) => resizeWordState(previous, lineIndex, wordIndex, side, delta),
        baseState,
      );
    },
    [runAction],
  );

  const addWord = useCallback(
    (lineIndex: number, time: number): void => {
      runAction((previous) => addWordState(previous, lineIndex, time));
    },
    [runAction],
  );

  const updateWordText = useCallback(
    (lineIndex: number, wordIndex: number, text: string): void => {
      runAction((previous) => updateWordTextState(previous, lineIndex, wordIndex, text));
    },
    [runAction],
  );

  const enterWordView = useCallback((lineIndex: number): void => {
    setState((previous) => {
      const line = previous.lines.at(lineIndex);
      if (line === undefined || line.words.length === 0) {
        return previous;
      }
      return { ...previous, mode: 'words', activeLineIndex: lineIndex };
    });
  }, []);

  const exitWordView = useCallback((): void => {
    setState((previous) => (previous.mode === 'lines' ? previous : { ...previous, mode: 'lines' }));
  }, []);

  const undo = useCallback((): void => {
    const snapshot = undoStackRef.current.pop();
    if (snapshot === undefined) {
      return;
    }
    lastDragBaseRef.current = null;
    redoStackRef.current.push(snapshotOf(editorState));
    setState((previous) => ({
      ...previous,
      lines: snapshot.lines,
      duration: snapshot.duration,
    }));
    setDirty(true);
  }, [editorState]);

  const redo = useCallback((): void => {
    const snapshot = redoStackRef.current.pop();
    if (snapshot === undefined) {
      return;
    }
    lastDragBaseRef.current = null;
    undoStackRef.current.push(snapshotOf(editorState));
    setState((previous) => ({
      ...previous,
      lines: snapshot.lines,
      duration: snapshot.duration,
    }));
    setDirty(true);
  }, [editorState]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isEditableTarget(event.target)) {
        return;
      }
      const shortcut = editorShortcut(event);
      if (shortcut === null) {
        return;
      }
      if (shortcut === 'escape' && editorState.mode !== 'words') {
        return;
      }
      event.preventDefault();
      if (shortcut === 'undo') {
        undo();
      } else if (shortcut === 'redo') {
        redo();
      } else if (shortcut === 'escape') {
        exitWordView();
      } else {
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorState.mode, exitWordView, redo, togglePlay, undo]);

  const handleSave = useCallback(async (): Promise<void> => {
    try {
      await saveMutation.mutateAsync({
        hash: fileHash,
        segments: toSegments(state),
        title: song.title,
      });
      setDirty(false);
    } catch {
      /* useSaveTranscriptTimingMutation reports the failure via toast. */
    }
  }, [fileHash, saveMutation, song.title, state]);

  return {
    state: editorState,
    currentTime,
    duration,
    player,
    isPlaying,
    dirty,
    saving: saveMutation.isLoading,
    handleSave,
    seek,
    togglePlay,
    moveLine,
    resizeLine,
    deleteLine,
    deleteWord,
    updateWordText,
    addWord,
    undo,
    redo,
    moveWord,
    resizeWord,
    enterWordView,
    exitWordView,
  };
};

export type TimingEditorController = ReturnType<typeof useTimingEditor>;
