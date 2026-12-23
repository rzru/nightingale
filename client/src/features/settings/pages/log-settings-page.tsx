import { useRef } from 'react';
import { useNavigate } from 'react-router';

import { getSettingsStops } from '@/features/settings/components/constants';
import { LogViewer } from '@/features/settings/components/log-viewer';
import { SettingsPageShell } from '@/features/settings/components/settings-page-shell';
import { useSettingsNavigation } from '@/features/settings/hooks/use-settings-navigation';

const LOG_STOPS = getSettingsStops('log', false, false);

export const LogSettingsPage = () => {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const close = (): void => {
    void navigate('/');
  };
  const { syncFocusFromElement } = useSettingsNavigation({
    containerRef,
    enabled: true,
    stops: LOG_STOPS,
    onBack: close,
    onAdjust: () => false,
  });

  return (
    <SettingsPageShell
      tab="log"
      containerRef={containerRef}
      syncFocusFromElement={syncFocusFromElement}
    >
      <LogViewer />
    </SettingsPageShell>
  );
};
