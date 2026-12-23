import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import {
  ALIGN_BACKENDS,
  ASR_ENGINES,
  DEFAULTS,
  MODELS,
  SEPARATORS,
  VOCAL_THRESHOLD_MAX,
  VOCAL_THRESHOLD_STEP,
  getAnalysisNav,
  getSettingsStops,
} from '@/features/settings/components/constants';
import {
  Hint,
  NumberButtonGroup,
  SettingsSection,
  SettingsSelect,
} from '@/features/settings/components/settings-controls';
import { SettingsPageShell } from '@/features/settings/components/settings-page-shell';
import { useSettingsNavigation } from '@/features/settings/hooks/use-settings-navigation';
import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { ButtonGroup } from '@/shared/components/ui/button-group';
import { Field, FieldGroup } from '@/shared/components/ui/field';
import { Label } from '@/shared/components/ui/label';
import { Slider } from '@/shared/components/ui/slider';
import { useConfig } from '@/shared/config/use-config';
import { useConfigMutation } from '@/shared/config/use-config-mutation';
import type { AppConfig } from '@/types/AppConfig';

const analysisSettings = (config: AppConfig | undefined) => {
  if (!config) {
    return {
      asrEngine: DEFAULTS.asr_engine,
      separator: DEFAULTS.separator,
      whisperModel: DEFAULTS.whisper_model,
      beamSize: DEFAULTS.beam_size,
      alignBackend: DEFAULTS.align_backend,
      autoAnalyze: DEFAULTS.auto_analyze,
      batchSize: DEFAULTS.batch_size,
      vocalThreshold: DEFAULTS.vocal_detection_threshold_pct,
    };
  }

  return {
    asrEngine: config.asr_engine ?? DEFAULTS.asr_engine,
    separator: config.separator ?? DEFAULTS.separator,
    whisperModel: config.whisper_model ?? DEFAULTS.whisper_model,
    beamSize: config.beam_size ?? DEFAULTS.beam_size,
    alignBackend: config.align_backend ?? DEFAULTS.align_backend,
    autoAnalyze: config.auto_analyze === true,
    batchSize: config.batch_size ?? DEFAULTS.batch_size,
    vocalThreshold: config.vocal_detection_threshold_pct ?? DEFAULTS.vocal_detection_threshold_pct,
  };
};

export const AnalysisSettingsPage = () => {
  const navigate = useNavigate();
  const { data: config } = useConfig();
  const { mutate } = useConfigMutation();

  const containerRef = useRef<HTMLDivElement>(null);
  const analysis = analysisSettings(config);
  const [vocalThresholdPctInput, setVocalThresholdPct] = useState<number | null>(null);
  const vocalThresholdPct = vocalThresholdPctInput ?? analysis.vocalThreshold;
  const asrEngine = analysis.asrEngine;
  const isParakeet = asrEngine === 'parakeet';
  const analysisNav = getAnalysisNav(isParakeet);
  const modelOptions = useMemo(() => MODELS.map((model) => ({ value: model, label: model })), []);
  const vocalThresholdDisplayPct = Math.round(vocalThresholdPct * 100);
  const batchSize = analysis.batchSize;
  const beamSize = analysis.beamSize;

  const close = (): void => {
    void navigate('/');
  };

  const updateVocalThreshold = (pct: number) => {
    setVocalThresholdPct(pct);
    mutate({ vocal_detection_threshold_pct: pct });
  };

  const stops = useMemo(() => getSettingsStops('analysis', isParakeet, false), [isParakeet]);

  const { getFocusClassName, syncFocusFromElement } = useSettingsNavigation({
    containerRef,
    enabled: true,
    stops,
    onBack: close,
    onAdjust: (segment, direction) => {
      if (segment !== analysisNav.vocalThreshold) {
        return false;
      }
      const delta = direction === 'right' ? VOCAL_THRESHOLD_STEP : -VOCAL_THRESHOLD_STEP;
      updateVocalThreshold(Math.min(VOCAL_THRESHOLD_MAX, Math.max(0, vocalThresholdPct + delta)));
      return true;
    },
  });

  return (
    <SettingsPageShell
      tab="analysis"
      containerRef={containerRef}
      syncFocusFromElement={syncFocusFromElement}
    >
      <FieldGroup>
        <SettingsSection title={t('settings.sections.vocalSeparation')} />
        <Field>
          <Label htmlFor="separator-1">{t('settings.vocalSeparator')}</Label>
          <Hint>{t('settings.howVocalsAreSplitFromTheMusic')}</Hint>
          <SettingsSelect
            id="settings.separator1"
            label={t('settings.separator')}
            placeholder={t('settings.selectASeparator')}
            value={analysis.separator}
            options={SEPARATORS}
            triggerClassName={getFocusClassName(analysisNav.separator)}
            onValueChange={(separator) => mutate({ separator })}
          />
        </Field>

        <SettingsSection title={t('settings.sections.transcription')} />
        <Field>
          <Label htmlFor="asr-engine-1">{t('settings.transcriptionModel')}</Label>
          <Hint>{t('settings.turnsTheVocalsIntoLyrics')}</Hint>
          <SettingsSelect
            id="settings.asrEngine1"
            label={t('settings.asrEngine')}
            placeholder={t('settings.selectAnEngine')}
            value={asrEngine}
            options={ASR_ENGINES}
            triggerClassName={getFocusClassName(analysisNav.asrEngine)}
            onValueChange={(asr_engine) => mutate({ asr_engine })}
          />
        </Field>

        {!isParakeet && (
          <>
            <Field>
              <Label htmlFor="model-1">{t('settings.modelSize')}</Label>
              <Hint>{t('settings.smallerModelsAreFasterButDescription')}</Hint>
              <SettingsSelect
                id="settings.model1"
                label={t('settings.modelSize')}
                placeholder={t('settings.selectAModelSize')}
                value={analysis.whisperModel}
                options={modelOptions}
                triggerClassName={getFocusClassName(analysisNav.whisperModel)}
                onValueChange={(whisper_model) => mutate({ whisper_model })}
              />
            </Field>

            <Field>
              <Label>{t('settings.beamSize')}</Label>
              <Hint>{t('settings.higherValuesImproveAccuracyAtDescription')}</Hint>
              <NumberButtonGroup
                name="beam_size"
                value={beamSize}
                segment={analysisNav.beamSize}
                getFocusClassName={getFocusClassName}
                onChange={(beam_size) => mutate({ beam_size })}
              />
            </Field>
          </>
        )}

        <Field>
          <Label htmlFor="align-backend-1">{t('settings.alignmentModel')}</Label>
          <Hint>{t('settings.howEachWordIsTimedDescription')}</Hint>
          <SettingsSelect
            id="settings.alignBackend1"
            label={t('settings.forcedAlignment')}
            placeholder={t('settings.selectAnAlignmentBackend')}
            value={analysis.alignBackend}
            options={ALIGN_BACKENDS}
            triggerClassName={getFocusClassName(analysisNav.alignBackend)}
            onValueChange={(align_backend) => mutate({ align_backend })}
          />
        </Field>

        <SettingsSection title={t('settings.sections.processing')} />
        <Field>
          <Label>{t('settings.autoAnalyze')}</Label>
          <Hint>{t('settings.automaticallyQueueEveryUnanalyzedSongDescription')}</Hint>
          <ButtonGroup>
            <Button
              variant={analysis.autoAnalyze ? 'outline' : 'default'}
              onClick={() => mutate({ auto_analyze: false })}
              className={getFocusClassName(analysisNav.autoAnalyze, 0)}
            >
              {t('common.states.off')}
            </Button>
            <Button
              variant={analysis.autoAnalyze ? 'default' : 'outline'}
              onClick={() => mutate({ auto_analyze: true })}
              className={getFocusClassName(analysisNav.autoAnalyze, 1)}
            >
              {t('common.states.on')}
            </Button>
          </ButtonGroup>
        </Field>

        <Field>
          <Label>{t('settings.vocalDetectionSensitivity')}</Label>
          <Hint>
            {t('settings.howLoudTheVocalsMustDescription', {
              value1: vocalThresholdDisplayPct,
            })}
          </Hint>
          <Slider
            min={0}
            max={Math.round(VOCAL_THRESHOLD_MAX * 100)}
            step={1}
            value={[vocalThresholdDisplayPct]}
            onValueChange={([pct]) => updateVocalThreshold(pct / 100)}
            className={getFocusClassName(analysisNav.vocalThreshold)}
          />
        </Field>

        <Field>
          <Label>{t('settings.batchSize')}</Label>
          <Hint>{t('settings.higherValuesUseMoreMemoryDescription')}</Hint>
          <NumberButtonGroup
            name="batch_size"
            value={batchSize}
            segment={analysisNav.batchSize}
            getFocusClassName={getFocusClassName}
            onChange={(batch_size) => mutate({ batch_size })}
          />
        </Field>
      </FieldGroup>
    </SettingsPageShell>
  );
};
