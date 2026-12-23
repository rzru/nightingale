import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { clampPlaybackScale, DEFAULT_PLAYBACK_SCALE } from '@/features/playback/lib/display-scale';
import {
  LYRICS_BACKDROP_DEFAULT,
  LYRICS_SUNG_DEFAULT,
  LYRICS_UNSUNG_DEFAULT,
  lyricsColorsFromConfig,
  rgbaString,
  type RgbaColor,
} from '@/features/playback/lib/lyrics-colors';
import { BackgroundSettings } from '@/features/settings/components/background-settings';
import {
  DEFAULTS,
  LYRICS_HORIZONTAL_POSITIONS,
  LYRICS_ROMANIZATION_MODES,
  LYRICS_VERTICAL_POSITIONS,
  NAV,
  PLAYBACK_MODES,
  PLAYBACK_SCALE_MAX,
  PLAYBACK_SCALE_MIN,
  PLAYBACK_SCALE_STEP,
  getSettingsStops,
} from '@/features/settings/components/constants';
import { LyricsColorPicker } from '@/features/settings/components/lyrics-color-picker';
import { PlaybackPreview } from '@/features/settings/components/playback-preview';
import {
  Hint,
  SettingsButtonGroup,
  SettingsSection,
  SettingsSelect,
} from '@/features/settings/components/settings-controls';
import { SettingsPageShell } from '@/features/settings/components/settings-page-shell';
import { useSettingsNavigation } from '@/features/settings/hooks/use-settings-navigation';
import { t } from '@/i18n';
import { Field, FieldGroup } from '@/shared/components/ui/field';
import { Label } from '@/shared/components/ui/label';
import { Slider } from '@/shared/components/ui/slider';
import { useConfig } from '@/shared/config/use-config';
import { useConfigMutation } from '@/shared/config/use-config-mutation';
import type { AppConfig } from '@/types/AppConfig';

const PLAYBACK_STOPS = getSettingsStops('playback', false, false);

const playbackSettings = (config: AppConfig | undefined) => {
  const lyricsColors = lyricsColorsFromConfig(config);

  if (!config) {
    return {
      mode: DEFAULTS.playback_mode,
      masterVolume: DEFAULTS.master_volume,
      lyricsVertical: DEFAULTS.lyrics_vertical_position,
      lyricsHorizontal: DEFAULTS.lyrics_horizontal_position,
      lyricsScale: DEFAULT_PLAYBACK_SCALE,
      pitchGraphScale: DEFAULT_PLAYBACK_SCALE,
      lyricsRomanizationMode: DEFAULTS.lyrics_romanization_mode,
      lyricsBackdropColor: lyricsColors.backdrop,
      lyricsUnsungColor: lyricsColors.unsung,
      lyricsSungColor: lyricsColors.sung,
    };
  }

  return {
    mode: config.playback_mode ?? DEFAULTS.playback_mode,
    masterVolume: config.master_volume ?? DEFAULTS.master_volume,
    lyricsVertical: config.lyrics_vertical_position ?? DEFAULTS.lyrics_vertical_position,
    lyricsHorizontal: config.lyrics_horizontal_position ?? DEFAULTS.lyrics_horizontal_position,
    lyricsScale: clampPlaybackScale(config.lyrics_scale),
    pitchGraphScale: clampPlaybackScale(config.pitch_graph_scale),
    lyricsRomanizationMode: config.lyrics_romanization_mode ?? DEFAULTS.lyrics_romanization_mode,
    lyricsBackdropColor: lyricsColors.backdrop,
    lyricsUnsungColor: lyricsColors.unsung,
    lyricsSungColor: lyricsColors.sung,
  };
};

const pendingValue = <T,>(input: T | null, saved: T): T => input ?? saved;

function useLyricsColorInputs(colors: { backdrop: RgbaColor; unsung: RgbaColor; sung: RgbaColor }) {
  const [backdropInput, setBackdropInput] = useState<RgbaColor | null>(null);
  const [unsungInput, setUnsungInput] = useState<RgbaColor | null>(null);
  const [sungInput, setSungInput] = useState<RgbaColor | null>(null);

  return {
    backdrop: backdropInput ?? colors.backdrop,
    unsung: unsungInput ?? colors.unsung,
    sung: sungInput ?? colors.sung,
    setBackdrop: setBackdropInput,
    setUnsung: setUnsungInput,
    setSung: setSungInput,
  };
}

export const PlaybackSettingsPage = () => {
  const navigate = useNavigate();
  const { data: config } = useConfig();
  const { mutate } = useConfigMutation();

  const containerRef = useRef<HTMLDivElement>(null);
  const [backgroundDialogOpen, setBackgroundDialogOpen] = useState(false);
  const playback = playbackSettings(config);
  const [masterVolumeInput, setMasterVolume] = useState<number | null>(null);
  const masterVolume = masterVolumeInput ?? playback.masterVolume;
  const [lyricsVerticalInput, setLyricsVertical] = useState<string | null>(null);
  const lyricsVertical = pendingValue(lyricsVerticalInput, playback.lyricsVertical);
  const [lyricsHorizontalInput, setLyricsHorizontal] = useState<string | null>(null);
  const lyricsHorizontal = pendingValue(lyricsHorizontalInput, playback.lyricsHorizontal);
  const [lyricsScaleInput, setLyricsScale] = useState<number | null>(null);
  const lyricsScale = pendingValue(lyricsScaleInput, playback.lyricsScale);
  const [pitchGraphScaleInput, setPitchGraphScale] = useState<number | null>(null);
  const pitchGraphScale = pendingValue(pitchGraphScaleInput, playback.pitchGraphScale);
  const [lyricsRomanizationModeInput, setLyricsRomanizationMode] = useState<string | null>(null);
  const lyricsRomanizationMode = pendingValue(
    lyricsRomanizationModeInput,
    playback.lyricsRomanizationMode,
  );
  const lyricsColors = useLyricsColorInputs({
    backdrop: playback.lyricsBackdropColor,
    unsung: playback.lyricsUnsungColor,
    sung: playback.lyricsSungColor,
  });

  const close = (): void => {
    void navigate('/');
  };

  const masterVolumePct = Math.round(masterVolume * 100);
  const lyricsScalePct = Math.round(lyricsScale * 100);
  const pitchGraphScalePct = Math.round(pitchGraphScale * 100);

  const updateMasterVolume = (volume: number) => {
    setMasterVolume(volume);
    mutate({ master_volume: volume });
  };

  const updateLyricsScale = (scale: number) => {
    setLyricsScale(scale);
    mutate({ lyrics_scale: scale });
  };

  const commitLyricsBackdropColor = (color: RgbaColor) => {
    lyricsColors.setBackdrop(color);
    mutate({ lyrics_backdrop_color: rgbaString(color) });
  };

  const commitLyricsUnsungColor = (color: RgbaColor) => {
    lyricsColors.setUnsung(color);
    mutate({ lyrics_unsung_color: rgbaString(color) });
  };

  const commitLyricsSungColor = (color: RgbaColor) => {
    lyricsColors.setSung(color);
    mutate({ lyrics_sung_color: rgbaString(color) });
  };

  const updatePitchGraphScale = (scale: number) => {
    setPitchGraphScale(scale);
    mutate({ pitch_graph_scale: scale });
  };

  const { getFocusClassName, syncFocusFromElement } = useSettingsNavigation({
    containerRef,
    enabled: !backgroundDialogOpen,
    stops: PLAYBACK_STOPS,
    onBack: close,
    onAdjust: (segment, direction) => {
      if (segment === NAV.playback.masterVolume) {
        const delta = direction === 'right' ? 0.01 : -0.01;
        updateMasterVolume(Math.min(1, Math.max(0, masterVolume + delta)));
        return true;
      }

      const delta = direction === 'right' ? PLAYBACK_SCALE_STEP : -PLAYBACK_SCALE_STEP;
      if (segment === NAV.playback.lyricsScale) {
        updateLyricsScale(
          Math.min(PLAYBACK_SCALE_MAX, Math.max(PLAYBACK_SCALE_MIN, lyricsScale + delta)),
        );
        return true;
      }
      if (segment === NAV.playback.pitchGraphScale) {
        updatePitchGraphScale(
          Math.min(PLAYBACK_SCALE_MAX, Math.max(PLAYBACK_SCALE_MIN, pitchGraphScale + delta)),
        );
        return true;
      }
      return false;
    },
  });

  return (
    <SettingsPageShell
      tab="playback"
      containerRef={containerRef}
      syncFocusFromElement={syncFocusFromElement}
    >
      <div className="space-y-5">
        <div className="w-[65%]">
          <PlaybackPreview
            lyricsVerticalPosition={lyricsVertical}
            lyricsHorizontalPosition={lyricsHorizontal}
            lyricsScale={lyricsScale}
            pitchGraphScale={pitchGraphScale}
            lyricsColors={{
              backdrop: lyricsColors.backdrop,
              unsung: lyricsColors.unsung,
              sung: lyricsColors.sung,
            }}
          />
        </div>

        <FieldGroup>
          <SettingsSection title={t('settings.sections.background')} />
          <BackgroundSettings
            selectClassName={getFocusClassName(NAV.playback.background, 0)}
            manageClassName={getFocusClassName(NAV.playback.background, 1)}
            onDialogOpenChange={setBackgroundDialogOpen}
          />

          <SettingsSection title={t('settings.sections.playback')} />
          <Field>
            <Label htmlFor="playback-mode-1">{t('settings.playbackMode')}</Label>
            <Hint>{t('settings.chooseWhetherPlaybackReplacesTheDescription')}</Hint>
            <SettingsSelect
              id="settings.playbackMode1"
              label={t('settings.playbackMode')}
              placeholder={t('settings.selectPlaybackMode')}
              value={playback.mode}
              options={PLAYBACK_MODES}
              triggerClassName={getFocusClassName(NAV.playback.mode)}
              onValueChange={(playback_mode) => mutate({ playback_mode })}
            />
          </Field>

          <Field>
            <Label>{t('settings.masterVolume')}</Label>
            <Hint>{t('settings.overallPlaybackVolumeValue1', { value1: masterVolumePct })}</Hint>
            <Slider
              min={0}
              max={100}
              step={1}
              value={[masterVolumePct]}
              onValueChange={([pct]) => updateMasterVolume(pct / 100)}
              className={getFocusClassName(NAV.playback.masterVolume)}
            />
          </Field>

          <Field>
            <Label>{t('settings.pitchGraphScale')}</Label>
            <Hint>
              {t('settings.sizeOfPitchGraphDuringPlaybackValue1', {
                value1: pitchGraphScalePct,
              })}
            </Hint>
            <Slider
              min={PLAYBACK_SCALE_MIN * 100}
              max={PLAYBACK_SCALE_MAX * 100}
              step={PLAYBACK_SCALE_STEP * 100}
              value={[pitchGraphScalePct]}
              onValueChange={([pct]) => updatePitchGraphScale(pct / 100)}
              className={getFocusClassName(NAV.playback.pitchGraphScale)}
            />
          </Field>

          <SettingsSection title={t('settings.sections.lyrics')} />
          <Field>
            <Label htmlFor="lyrics-vertical-position-1">
              {t('settings.lyricsVerticalPosition')}
            </Label>
            <Hint>{t('settings.topMovesPlaybackHudAndDescription')}</Hint>
            <SettingsSelect
              id="settings.lyricsVerticalPosition1"
              label={t('settings.lyricsVerticalPosition')}
              placeholder={t('settings.selectVerticalPosition')}
              value={lyricsVertical}
              options={LYRICS_VERTICAL_POSITIONS}
              triggerClassName={getFocusClassName(NAV.playback.lyricsVerticalPosition)}
              onValueChange={(lyrics_vertical_position) => {
                setLyricsVertical(lyrics_vertical_position);
                mutate({ lyrics_vertical_position });
              }}
            />
          </Field>

          <Field>
            <Label htmlFor="lyrics-horizontal-position-1">
              {t('settings.lyricsHorizontalPosition')}
            </Label>
            <Hint>{t('settings.alignLyricsLeftCenterOrDescription')}</Hint>
            <SettingsSelect
              id="settings.lyricsHorizontalPosition1"
              label={t('settings.lyricsHorizontalPosition')}
              placeholder={t('settings.selectHorizontalPosition')}
              value={lyricsHorizontal}
              options={LYRICS_HORIZONTAL_POSITIONS}
              triggerClassName={getFocusClassName(NAV.playback.lyricsHorizontalPosition)}
              onValueChange={(lyrics_horizontal_position) => {
                setLyricsHorizontal(lyrics_horizontal_position);
                mutate({ lyrics_horizontal_position });
              }}
            />
          </Field>

          <Field>
            <Label>{t('settings.lyricsScale')}</Label>
            <Hint>
              {t('settings.sizeOfLyricsDuringPlaybackValue1', { value1: lyricsScalePct })}
            </Hint>
            <Slider
              min={PLAYBACK_SCALE_MIN * 100}
              max={PLAYBACK_SCALE_MAX * 100}
              step={PLAYBACK_SCALE_STEP * 100}
              value={[lyricsScalePct]}
              onValueChange={([pct]) => updateLyricsScale(pct / 100)}
              className={getFocusClassName(NAV.playback.lyricsScale)}
            />
          </Field>

          <Field>
            <Label>{t('settings.romanizeLyrics')}</Label>
            <Hint>{t('settings.whetherToShowRomanizedLyricsDescription')}</Hint>
            <SettingsButtonGroup
              value={lyricsRomanizationMode}
              options={LYRICS_ROMANIZATION_MODES}
              segment={NAV.playback.lyricsRomanizationMode}
              getFocusClassName={getFocusClassName}
              onChange={(lyrics_romanization_mode) => {
                setLyricsRomanizationMode(lyrics_romanization_mode);
                mutate({ lyrics_romanization_mode });
              }}
            />
          </Field>

          <div className="grid items-start gap-4 sm:grid-cols-3">
            <Field className="min-w-0">
              <Label htmlFor="lyrics-backdrop-color">{t('settings.lyricsColors.backdrop')}</Label>
              <Hint>{t('settings.lyricsColors.backdropDescription')}</Hint>
              <LyricsColorPicker
                id="lyrics-backdrop-color"
                label={t('settings.lyricsColors.backdrop')}
                value={lyricsColors.backdrop}
                defaultValue={LYRICS_BACKDROP_DEFAULT}
                triggerClassName={getFocusClassName(NAV.playback.lyricsBackdropColor)}
                onChange={lyricsColors.setBackdrop}
                onCommit={commitLyricsBackdropColor}
              />
            </Field>

            <Field className="min-w-0">
              <Label htmlFor="lyrics-unsung-color">{t('settings.lyricsColors.unsung')}</Label>
              <Hint>{t('settings.lyricsColors.unsungDescription')}</Hint>
              <LyricsColorPicker
                id="lyrics-unsung-color"
                label={t('settings.lyricsColors.unsung')}
                value={lyricsColors.unsung}
                defaultValue={LYRICS_UNSUNG_DEFAULT}
                triggerClassName={getFocusClassName(NAV.playback.lyricsUnsungColor)}
                onChange={lyricsColors.setUnsung}
                onCommit={commitLyricsUnsungColor}
              />
            </Field>

            <Field className="min-w-0">
              <Label htmlFor="lyrics-sung-color">{t('settings.lyricsColors.sung')}</Label>
              <Hint>{t('settings.lyricsColors.sungDescription')}</Hint>
              <LyricsColorPicker
                id="lyrics-sung-color"
                label={t('settings.lyricsColors.sung')}
                value={lyricsColors.sung}
                defaultValue={LYRICS_SUNG_DEFAULT}
                triggerClassName={getFocusClassName(NAV.playback.lyricsSungColor)}
                onChange={lyricsColors.setSung}
                onCommit={commitLyricsSungColor}
              />
            </Field>
          </div>
        </FieldGroup>
      </div>
    </SettingsPageShell>
  );
};
