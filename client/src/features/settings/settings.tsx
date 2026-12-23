import type { ComponentType } from 'react';
import { useParams } from 'react-router';

import { parseSettingsTab, type SettingsTab } from '@/features/settings/components/constants';
import { useSettingsResetVersion } from '@/features/settings/hooks/use-settings-reset';
import { AnalysisSettingsPage } from '@/features/settings/pages/analysis-settings-page';
import { GeneralSettingsPage } from '@/features/settings/pages/general-settings-page';
import { LogSettingsPage } from '@/features/settings/pages/log-settings-page';
import { PlaybackSettingsPage } from '@/features/settings/pages/playback-settings-page';
import { PluginsSettingsPage } from '@/features/settings/pages/plugins-settings-page';

const SETTINGS_PAGES: Record<SettingsTab, ComponentType> = {
  general: GeneralSettingsPage,
  playback: PlaybackSettingsPage,
  analysis: AnalysisSettingsPage,
  plugins: PluginsSettingsPage,
  log: LogSettingsPage,
};

export const SettingsPage = () => {
  const { tab } = useParams();
  const [resetVersion] = useSettingsResetVersion();
  const Page = SETTINGS_PAGES[parseSettingsTab(tab)];
  return <Page key={resetVersion} />;
};
