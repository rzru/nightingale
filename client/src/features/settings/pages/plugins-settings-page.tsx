import { useRef } from 'react';
import { useNavigate } from 'react-router';

import { PluginsManager } from '@/features/plugins/components/plugins-manager';
import { getSettingsStops } from '@/features/settings/components/constants';
import { SettingsPageShell } from '@/features/settings/components/settings-page-shell';
import { useSettingsNavigation } from '@/features/settings/hooks/use-settings-navigation';

const PLUGINS_STOPS = getSettingsStops('plugins', false, false);

export const PluginsSettingsPage = () => {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const close = (): void => {
    void navigate('/');
  };
  const { syncFocusFromElement } = useSettingsNavigation({
    containerRef,
    enabled: true,
    stops: PLUGINS_STOPS,
    onBack: close,
    onAdjust: () => false,
  });

  return (
    <SettingsPageShell
      tab="plugins"
      containerRef={containerRef}
      syncFocusFromElement={syncFocusFromElement}
    >
      <PluginsManager />
    </SettingsPageShell>
  );
};
