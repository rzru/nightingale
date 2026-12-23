import { useEffect, useMemo, useState } from 'react';

import { LyricsDisplay } from '@/features/playback/components/lyrics-display';
import { ShaderVisualizer } from '@/features/playback/components/shader-visualizer';
import { composeCustomFragment } from '@/features/playback/components/shaders';
import type { AudioPlayer } from '@/features/playback/hooks/use-audio-player';
import { lyricsColorsFromConfig } from '@/features/playback/lib/lyrics-colors';
import {
  PlaybackTransportBridge,
  type PlaybackTransportActions,
  type PlaybackTransportState,
} from '@/features/playback/providers';
import { splitLongSegments } from '@/features/playback/utils/transcript-segments';
import { useConfig } from '@/shared/config/use-config';
import type { Segment } from '@/types/Transcript';

import neutralFragment from '../lib/neutral-background.glsl?raw';

type TimingPreviewProps = {
  segments: Segment[];
  player: AudioPlayer;
};

const NEUTRAL_FRAGMENT = composeCustomFragment(neutralFragment);

export const TimingPreview = ({ segments, player }: TimingPreviewProps) => {
  const { data: config } = useConfig();
  const displaySegments = useMemo(() => splitLongSegments(segments), [segments]);
  const lyricsColors = useMemo(() => lyricsColorsFromConfig(config), [config]);
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const transportState = useMemo<PlaybackTransportState>(
    () => ({
      isReady: player.isReady,
      isPlaying: player.isPlaying,
      isFinished: player.isFinished,
      paused: false,
      duration: player.duration,
      guideVolume: player.guideVolume,
      masterVolume: player.masterVolume,
      guideAvailable: player.guideAvailable,
      error: player.error,
    }),
    [player],
  );

  const transportActions = useMemo<PlaybackTransportActions>(
    () => ({
      subscribe: player.subscribe,
      getCurrentTime: player.getCurrentTime,
      seek: player.seek,
      setGuideVolume: player.setGuideVolume,
      setMasterVolume: player.setMasterVolume,
      getVocalsBuffer: player.getVocalsBuffer,
      getScoringBuffer: player.getScoringBuffer,
      getAudioContext: player.getAudioContext,
      startPlayback: player.play,
      pauseAudio: player.pause,
      handlePause: player.pause,
      handleContinue: player.play,
      handleExit: player.cleanup,
    }),
    [player],
  );

  return (
    <div className="absolute inset-0 overflow-hidden bg-background">
      {reducedMotion ? (
        <div className="absolute inset-0 bg-gradient-to-br from-primary/20 via-background to-secondary" />
      ) : (
        <ShaderVisualizer
          shaderIndex={0}
          customFragment={NEUTRAL_FRAGMENT}
          isPlaying={player.isPlaying}
          className="absolute inset-0 dark:brightness-75"
        />
      )}
      <PlaybackTransportBridge state={transportState} actions={transportActions}>
        <LyricsDisplay
          segments={displaySegments}
          verticalPosition={config?.lyrics_vertical_position}
          horizontalPosition={config?.lyrics_horizontal_position}
          scale={config?.lyrics_scale}
          romanizationMode={config?.lyrics_romanization_mode ?? 'enabled'}
          colors={lyricsColors}
        />
      </PlaybackTransportBridge>
    </div>
  );
};
