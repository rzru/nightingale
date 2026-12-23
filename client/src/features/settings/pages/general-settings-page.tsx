import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { setFullScreen, isFullScreen as tauriIsFullScreen } from '@/bridge/fullScreen';
import { openUrl } from '@/bridge/opener';
import {
  DEFAULTS,
  NAV,
  MIC_LATENCY_MAX,
  MIC_LATENCY_STEP,
  MIC_MONITOR_GAIN_MAX,
  MIC_MONITOR_GAIN_STEP,
  getSettingsStops,
} from '@/features/settings/components/constants';
import { MicrophoneSettings } from '@/features/settings/components/microphone-settings';
import {
  Hint,
  SettingsSection,
  SettingsSelect,
} from '@/features/settings/components/settings-controls';
import { SettingsPageShell } from '@/features/settings/components/settings-page-shell';
import { useSettingsNavigation } from '@/features/settings/hooks/use-settings-navigation';
import { LANGUAGE_OPTIONS, t, useTranslation } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { ButtonGroup } from '@/shared/components/ui/button-group';
import { Field, FieldGroup } from '@/shared/components/ui/field';
import { Label } from '@/shared/components/ui/label';
import { useConfig } from '@/shared/config/use-config';
import { useConfigMutation } from '@/shared/config/use-config-mutation';
import { cn } from '@/shared/utils/cn';
import type { AppConfig } from '@/types/AppConfig';

const TRANSLATIONS_URL =
  'https://github.com/rzru/nightingale/tree/master/client/src/i18n/translations#readme';

const generalSettings = (config: AppConfig | undefined) => {
  if (!config) {
    return {
      fullscreen: undefined,
      preferredMic: null,
      combineMultiChannel: true,
      micMonitorGain: DEFAULTS.mic_monitor_gain,
      micLatency: DEFAULTS.mic_latency_compensation_sec,
    };
  }

  return {
    fullscreen: config.fullscreen,
    preferredMic: config.preferred_mic,
    combineMultiChannel: config.combine_multi_channel ?? true,
    micMonitorGain: config.mic_monitor_gain ?? DEFAULTS.mic_monitor_gain,
    micLatency: config.mic_latency_compensation_sec ?? DEFAULTS.mic_latency_compensation_sec,
  };
};

export const GeneralSettingsPage = () => {
  const navigate = useNavigate();
  const { data: config } = useConfig();
  const { mutate } = useConfigMutation();
  const { preference, setLanguage } = useTranslation();

  const containerRef = useRef<HTMLDivElement>(null);
  const [hasMultiChannelInput, setHasMultiChannelInput] = useState(false);
  const general = generalSettings(config);
  const [isFullScreen, setIsFullScreen] = useState<boolean | null | undefined>(general.fullscreen);
  const [micMonitorGainInput, setMicMonitorGain] = useState<number | null>(null);
  const micMonitorGain = micMonitorGainInput ?? general.micMonitorGain;
  const [micLatencySecInput, setMicLatencySec] = useState<number | null>(null);
  const micLatencySec = micLatencySecInput ?? general.micLatency;

  const close = (): void => {
    void navigate('/');
  };

  useEffect(() => {
    const updateIsFullScreen = async () => {
      setIsFullScreen(await tauriIsFullScreen());
    };

    void updateIsFullScreen();
  }, []);

  const updateMicMonitorGain = (gain: number) => {
    setMicMonitorGain(gain);
    mutate({ mic_monitor_gain: gain });
  };

  const updateMicLatency = (latencySec: number) => {
    setMicLatencySec(latencySec);
    mutate({ mic_latency_compensation_sec: latencySec });
  };

  const updateLanguage = (language: string) => {
    setLanguage(language);
    mutate({ language: language === 'system' ? null : language });
  };

  const toggleWindowMode = (fullscreen: boolean) => {
    setIsFullScreen(fullscreen);
    void setFullScreen(fullscreen);
    mutate({ fullscreen });
  };

  const stops = useMemo(
    () => getSettingsStops('general', false, hasMultiChannelInput),
    [hasMultiChannelInput],
  );

  const { getFocusClassName, syncFocusFromElement } = useSettingsNavigation({
    containerRef,
    enabled: true,
    stops,
    onBack: close,
    onAdjust: (segment, direction) => {
      if (segment === NAV.general.micMonitorGain) {
        const delta = direction === 'right' ? MIC_MONITOR_GAIN_STEP : -MIC_MONITOR_GAIN_STEP;
        updateMicMonitorGain(Math.min(MIC_MONITOR_GAIN_MAX, Math.max(0, micMonitorGain + delta)));
        return true;
      }
      if (segment === NAV.general.micLatency) {
        const delta = direction === 'right' ? MIC_LATENCY_STEP : -MIC_LATENCY_STEP;
        updateMicLatency(Math.min(MIC_LATENCY_MAX, Math.max(0, micLatencySec + delta)));
        return true;
      }
      return false;
    },
  });

  return (
    <SettingsPageShell
      tab="general"
      containerRef={containerRef}
      syncFocusFromElement={syncFocusFromElement}
    >
      <FieldGroup>
        <SettingsSection title={t('settings.sections.application')} />
        <Field>
          <Label>{t('settings.window')}</Label>
          <ButtonGroup>
            <Button
              variant={isFullScreen === true ? 'outline' : 'default'}
              onClick={() => toggleWindowMode(false)}
              className={getFocusClassName(NAV.general.window, 0)}
            >
              {t('settings.windowed')}
            </Button>
            <Button
              variant={isFullScreen === false ? 'outline' : 'default'}
              onClick={() => toggleWindowMode(true)}
              className={getFocusClassName(NAV.general.window, 1)}
            >
              {t('settings.fullscreen')}
            </Button>
          </ButtonGroup>
        </Field>

        <Field>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="interface-language">{t('settings.language.interfaceLabel')}</Label>
            <Button
              variant="link"
              className={cn('h-auto px-0 leading-none', getFocusClassName(NAV.general.language, 1))}
              onClick={() => void openUrl(TRANSLATIONS_URL)}
            >
              {t('settings.language.contribute')}
            </Button>
          </div>
          <Hint>{t('settings.language.description')}</Hint>
          <SettingsSelect
            id="interface-language"
            label={t('settings.language.label')}
            placeholder={t('settings.language.placeholder')}
            value={preference}
            options={LANGUAGE_OPTIONS}
            triggerClassName={getFocusClassName(NAV.general.language, 0)}
            onValueChange={updateLanguage}
          />
        </Field>

        <SettingsSection title={t('settings.sections.microphone')} />
        <MicrophoneSettings
          savedMicId={general.preferredMic}
          combineMultiChannel={general.combineMultiChannel}
          monitorGain={micMonitorGain}
          latencySec={micLatencySec}
          getFocusClassName={getFocusClassName}
          onMultiChannelAvailabilityChange={setHasMultiChannelInput}
          onMonitorGainChange={updateMicMonitorGain}
          onLatencyChange={updateMicLatency}
        />
      </FieldGroup>
    </SettingsPageShell>
  );
};
