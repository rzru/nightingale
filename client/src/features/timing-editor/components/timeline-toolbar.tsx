import {
  ArrowLeftIcon,
  MinusIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  RotateCwIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from 'lucide-react';

import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';

import type { EditorState } from '../lib/timing-model';

export type TimelineToolbarView = {
  mode: EditorState['mode'];
  isPlaying: boolean;
  currentTime: number;
  playbackRate: number;
  canZoomOut: boolean;
  canZoomIn: boolean;
};

export type TimelineToolbarHandlers = {
  onExitWordView: () => void;
  onPlayPause: () => void;
  onSeek: (time: number) => void;
  onPlaybackRateChange: (rate: number) => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
};

function OneSecondIcon({ direction }: { direction: 'back' | 'forward' }) {
  const Icon = direction === 'back' ? RotateCcwIcon : RotateCwIcon;
  return (
    <span className="relative inline-flex items-center justify-center">
      <Icon className="size-3.5" aria-hidden />
      <span className="pointer-events-none absolute text-[7px] font-semibold leading-none">1</span>
    </span>
  );
}

function PlaybackSpeedControl({
  rate,
  onChange,
}: {
  rate: number;
  onChange: (rate: number) => void;
}) {
  const change = (delta: number): void => {
    onChange(Math.min(1, Math.max(0.2, Math.round((rate + delta) * 10) / 10)));
  };
  const label = t('timingEditor.playbackSpeed');
  const slowerLabel = t('common.actions.decreaseLabel', { label });
  const fasterLabel = t('common.actions.increaseLabel', { label });

  return (
    <div className="flex items-center">
      <Button
        variant="ghost"
        size="icon-xs"
        onClick={() => change(-0.1)}
        disabled={rate <= 0.2}
        aria-label={slowerLabel}
        title={slowerLabel}
      >
        <MinusIcon className="size-3" aria-hidden />
      </Button>
      <span className="w-7 text-center text-xs tabular-nums text-foreground/80">
        {rate.toFixed(1)}×
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        onClick={() => change(0.1)}
        disabled={rate >= 1}
        aria-label={fasterLabel}
        title={fasterLabel}
      >
        <PlusIcon className="size-3" aria-hidden />
      </Button>
    </div>
  );
}

export function TimelineToolbar({
  view,
  handlers,
}: {
  view: TimelineToolbarView;
  handlers: TimelineToolbarHandlers;
}) {
  return (
    <div className="absolute top-2 right-2 z-40 flex items-center gap-0.5 rounded-md border border-border bg-card/90 p-0.5 shadow-sm backdrop-blur-sm">
      {view.mode === 'words' ? (
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={handlers.onExitWordView}
          aria-label={t('timingEditor.backToLines')}
          title={t('timingEditor.backToLines')}
        >
          <ArrowLeftIcon className="size-3.5" aria-hidden />
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => handlers.onSeek(view.currentTime - 1)}
        aria-label={t('playback.playbackTransportControls.jump1SecondBack')}
        title={t('playback.playbackTransportControls.jump1SecondBack')}
      >
        <OneSecondIcon direction="back" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={handlers.onPlayPause}
        aria-label={view.isPlaying ? t('common.actions.pause') : t('common.actions.play')}
        title={view.isPlaying ? t('common.actions.pause') : t('common.actions.play')}
      >
        {view.isPlaying ? (
          <PauseIcon className="size-3.5" aria-hidden />
        ) : (
          <PlayIcon className="size-3.5" aria-hidden />
        )}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => handlers.onSeek(view.currentTime + 1)}
        aria-label={t('playback.playbackTransportControls.jump1SecondForward')}
        title={t('playback.playbackTransportControls.jump1SecondForward')}
      >
        <OneSecondIcon direction="forward" />
      </Button>
      <div className="mx-0.5 h-5 w-px bg-border" aria-hidden />
      <PlaybackSpeedControl rate={view.playbackRate} onChange={handlers.onPlaybackRateChange} />
      <div className="mx-0.5 h-5 w-px bg-border" aria-hidden />
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={handlers.onZoomOut}
        disabled={!view.canZoomOut}
        aria-label={t('timingEditor.zoomOut')}
        title={t('timingEditor.zoomOut')}
      >
        <ZoomOutIcon className="size-3.5" aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={handlers.onZoomIn}
        disabled={!view.canZoomIn}
        aria-label={t('timingEditor.zoomIn')}
        title={t('timingEditor.zoomIn')}
      >
        <ZoomInIcon className="size-3.5" aria-hidden />
      </Button>
    </div>
  );
}
