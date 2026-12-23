import {
  AudioLinesIcon,
  MonitorPlayIcon,
  PuzzleIcon,
  ScrollTextIcon,
  SlidersHorizontalIcon,
  type LucideIcon,
} from 'lucide-react';

import { DEFAULT_PLAYBACK_SCALE } from '@/features/playback/lib/display-scale';
import {
  LYRICS_BACKDROP_DEFAULT,
  LYRICS_SUNG_DEFAULT,
  LYRICS_UNSUNG_DEFAULT,
  rgbaString,
} from '@/features/playback/lib/lyrics-colors';
import {
  DEFAULT_MIC_LATENCY_COMPENSATION_SEC,
  MAX_MIC_LATENCY_COMPENSATION_SEC,
} from '@/features/playback/lib/pitch/constants';
import type { TranslationKey } from '@/i18n';
import type { AppConfig } from '@/types/AppConfig';

export { PLAYBACK_SCALE_MAX, PLAYBACK_SCALE_MIN } from '@/features/playback/lib/display-scale';

export type SettingsTab = 'general' | 'playback' | 'analysis' | 'plugins' | 'log';
export type SettingsOption = {
  value: string;
  label: TranslationKey;
  description?: TranslationKey;
};

export type SettingsTabOption = {
  value: SettingsTab;
  label: TranslationKey;
  description: TranslationKey;
  icon: LucideIcon;
};

export const SETTINGS_TABS: SettingsTabOption[] = [
  {
    value: 'general',
    label: 'settings.constants.general',
    description: 'settings.tabDescriptions.general',
    icon: SlidersHorizontalIcon,
  },
  {
    value: 'playback',
    label: 'settings.constants.playback',
    description: 'settings.tabDescriptions.playback',
    icon: MonitorPlayIcon,
  },
  {
    value: 'analysis',
    label: 'settings.constants.analysis',
    description: 'settings.tabDescriptions.analysis',
    icon: AudioLinesIcon,
  },
  {
    value: 'plugins',
    label: 'settings.constants.plugins',
    description: 'settings.tabDescriptions.plugins',
    icon: PuzzleIcon,
  },
  {
    value: 'log',
    label: 'settings.constants.log',
    description: 'settings.tabDescriptions.log',
    icon: ScrollTextIcon,
  },
];

export const parseSettingsTab = (value: string | null | undefined): SettingsTab =>
  SETTINGS_TABS.find((option) => option.value === value)?.value ?? 'general';

export const settingsTabOption = (tab: SettingsTab): SettingsTabOption =>
  SETTINGS_TABS.find((option) => option.value === tab) ?? SETTINGS_TABS[0];

export const settingsTabFromPath = (pathname: string): SettingsTab | null => {
  const match = /^\/settings(?:\/([^/]+))?\/?$/.exec(pathname);
  return match === null ? null : parseSettingsTab(match.at(1));
};

export const SEPARATORS: SettingsOption[] = [
  {
    value: 'karaoke',
    label: 'settings.constants.uvrKaraoke',
    description: 'settings.constants.usuallySeparatesMoreCleanlyButDescription',
  },
  {
    value: 'demucs',
    label: 'settings.constants.demucs',
    description: 'settings.constants.smootherAndMoreConsistentWithDescription',
  },
];

export const ASR_ENGINES: SettingsOption[] = [
  {
    value: 'whisper',
    label: 'settings.constants.whisper',
    description: 'settings.constants.worksInAnyLanguageAndDescription',
  },
  {
    value: 'parakeet',
    label: 'settings.constants.parakeetV3Experimental',
    description: 'settings.constants.muchFasterAndProducesItsDescription',
  },
];

export const ALIGN_BACKENDS: SettingsOption[] = [
  {
    value: 'whisperx',
    label: 'settings.constants.whisperx',
    description: 'settings.constants.theReliableDefaultTimingWordsDescription',
  },
  {
    value: 'ctc',
    label: 'settings.constants.ctcForcedAlignmentExperimental',
    description: 'settings.constants.calculatesWordStartEndPointsDescription',
  },
  {
    value: 'qwen',
    label: 'settings.constants.qwenForcedAlignmentExperimental',
    description: 'settings.constants.aFastAiModelCoveringDescription',
  },
  {
    value: 'wav2vec2_bert_2pass',
    label: 'settings.constants.wav2vec2BertTwoPassAlignmentExperimental',
    description: 'settings.constants.splitsTheSongAtNaturalDescription',
  },
];

export const MODELS = ['large-v3', 'large-v3-turbo', 'medium', 'small', 'base', 'tiny'];

export const PLAYBACK_MODES: SettingsOption[] = [
  {
    value: 'classic',
    label: 'settings.constants.classicMode',
    description: 'settings.constants.playbackReplacesTheMenuInDescription',
  },
  {
    value: 'session',
    label: 'settings.constants.sessionMode',
    description: 'settings.constants.playbackUsesASeparateWindowDescription',
  },
];

export const LYRICS_VERTICAL_POSITIONS: SettingsOption[] = [
  { value: 'bottom', label: 'settings.constants.bottom' },
  { value: 'center', label: 'settings.constants.center' },
  { value: 'top', label: 'settings.constants.top' },
];

export const LYRICS_HORIZONTAL_POSITIONS: SettingsOption[] = [
  { value: 'left', label: 'settings.constants.left' },
  { value: 'center', label: 'settings.constants.center' },
  { value: 'right', label: 'settings.constants.right' },
];

export const LYRICS_ROMANIZATION_MODES: SettingsOption[] = [
  { value: 'enabled', label: 'settings.constants.enabled' },
  { value: 'disabled', label: 'settings.constants.disabled' },
];

export const DEFAULTS = {
  separator: 'karaoke',
  asr_engine: 'whisper',
  align_backend: 'whisperx',
  vocal_detection_threshold_pct: 0.15,
  whisper_model: 'large-v3',
  beam_size: 8,
  batch_size: 8,
  mic_monitor_gain: 0.65,
  mic_latency_compensation_sec: DEFAULT_MIC_LATENCY_COMPENSATION_SEC,
  combine_multi_channel: true,
  multiplayer_combine_multi_channel: true,
  auto_analyze: false,
  master_volume: 1,
  last_background: { kind: 'built_in_shader', id: 'plasma' },
  playback_mode: 'classic',
  lyrics_vertical_position: 'bottom',
  lyrics_horizontal_position: 'center',
  lyrics_scale: DEFAULT_PLAYBACK_SCALE,
  pitch_graph_scale: DEFAULT_PLAYBACK_SCALE,
  lyrics_romanization_mode: 'enabled',
  lyrics_backdrop_color: rgbaString(LYRICS_BACKDROP_DEFAULT),
  lyrics_unsung_color: rgbaString(LYRICS_UNSUNG_DEFAULT),
  lyrics_sung_color: rgbaString(LYRICS_SUNG_DEFAULT),
} satisfies Pick<
  AppConfig,
  | 'separator'
  | 'asr_engine'
  | 'align_backend'
  | 'vocal_detection_threshold_pct'
  | 'whisper_model'
  | 'beam_size'
  | 'batch_size'
  | 'mic_monitor_gain'
  | 'mic_latency_compensation_sec'
  | 'combine_multi_channel'
  | 'multiplayer_combine_multi_channel'
  | 'auto_analyze'
  | 'master_volume'
  | 'last_background'
  | 'playback_mode'
  | 'lyrics_vertical_position'
  | 'lyrics_horizontal_position'
  | 'lyrics_scale'
  | 'pitch_graph_scale'
  | 'lyrics_romanization_mode'
  | 'lyrics_backdrop_color'
  | 'lyrics_unsung_color'
  | 'lyrics_sung_color'
>;

export const MIC_MONITOR_GAIN_STEP = 0.01;
export const MIC_MONITOR_GAIN_MAX = 2;
export const MIC_LATENCY_STEP = 0.005;
export const MIC_LATENCY_MAX = MAX_MIC_LATENCY_COMPENSATION_SEC;
export const PLAYBACK_SCALE_STEP = 0.05;
// Vocal-detection threshold is stored as a fraction of peak RMS (0-1) but shown
// as a percentage. Capped at 60% since anything higher trims almost everything.
export const VOCAL_THRESHOLD_STEP = 0.01;
export const VOCAL_THRESHOLD_MIN = 0;
export const VOCAL_THRESHOLD_MAX = 0.6;
export const NUMBER_PICKER_SIZE = 16;

export const NAV = {
  general: {
    window: 0,
    language: 1,
    microphone: 2,
    micMonitorGain: 3,
    micLatency: 4,
    micTest: 5,
  },
  playback: {
    background: 0,
    mode: 1,
    masterVolume: 2,
    pitchGraphScale: 3,
    lyricsVerticalPosition: 4,
    lyricsHorizontalPosition: 5,
    lyricsScale: 6,
    lyricsRomanizationMode: 7,
    lyricsBackdropColor: 8,
    lyricsUnsungColor: 9,
    lyricsSungColor: 10,
  },
} as const;

// The Whisper-only "Model size" + "Beam Size" fields sit right after the
// transcription model, so every later field shifts by two segments when
// Parakeet hides them. Fields that aren't rendered map to -1 so focus rings
// never match them.
export function getAnalysisNav(isParakeet: boolean) {
  return isParakeet
    ? {
        separator: 0,
        asrEngine: 1,
        whisperModel: -1,
        beamSize: -1,
        alignBackend: 2,
        autoAnalyze: 3,
        vocalThreshold: 4,
        batchSize: 5,
      }
    : {
        separator: 0,
        asrEngine: 1,
        whisperModel: 2,
        beamSize: 3,
        alignBackend: 4,
        autoAnalyze: 5,
        vocalThreshold: 6,
        batchSize: 7,
      };
}

export function getSettingsStops(
  tab: SettingsTab,
  isParakeet: boolean,
  hasMultiChannelInput: boolean,
) {
  if (tab === 'general') {
    return [2, 2, hasMultiChannelInput ? 2 : 1, 1, 2, 2];
  }
  if (tab === 'playback') {
    return [2, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1];
  }
  if (tab === 'plugins' || tab === 'log') {
    return [1];
  }

  return isParakeet
    ? [1, 1, 1, 2, 1, NUMBER_PICKER_SIZE]
    : [1, 1, 1, NUMBER_PICKER_SIZE, 1, 2, 1, NUMBER_PICKER_SIZE];
}
