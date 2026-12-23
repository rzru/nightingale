import { useCallback } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';

import { EXIT_SUPPORTED } from '@/bridge/exit';
import { EditLyricsDialog } from '@/features/lyrics/components';
import { SelectLanguageDialog } from '@/features/lyrics/components/language';
import { ViewLyricsDialog } from '@/features/lyrics/components/view-lyrics';
import { ClearCacheDialog } from '@/features/menu/components/clear-cache';
import { DonateDialog } from '@/features/menu/components/donate';
import { ExitDialog } from '@/features/menu/components/exit';
import { InfoDialog } from '@/features/menu/components/info';
import { Sidebar } from '@/features/menu/components/sidebar/sidebar';
import { useDialog, type DialogMode } from '@/features/menu/hooks/use-dialog';
import { useMenuNav } from '@/features/menu/hooks/use-menu-nav';
import { QueuePlaybackListener } from '@/features/playback-queue/components/queue-playback-listener';
import { PluginSettingsDialog } from '@/features/plugins/components/plugin-settings-dialog';
import { CreateProfileDialog } from '@/features/profiles/components/create';
import { LeaderboardsDialog } from '@/features/profiles/components/leaderboards';
import { SelectProfileDialog } from '@/features/profiles/components/select';
import { settingsTabFromPath } from '@/features/settings/components/constants';
import { RestoreDefaultsDialog } from '@/features/settings/components/restore-defaults-dialog';
import { Setup } from '@/features/setup/components/setup';
import { useShouldRunSetup } from '@/features/setup/hooks/use-should-run-setup';
import { FolderConnectDialog } from '@/features/sources/components/folder-connect';
import { JellyfinConnectDialog } from '@/features/sources/components/jellyfin-connect';
import { NavidromeConnectDialog } from '@/features/sources/components/navidrome-connect';
import { PlexConnectDialog } from '@/features/sources/components/plex-connect';
import { UpdateDialog } from '@/features/updates/components';
import { SidebarInset } from '@/shared/components/ui/sidebar';

const SourceDialogs = ({ mode }: { mode: DialogMode }) => (
  <>
    {mode === 'folder-connect' && <FolderConnectDialog />}
    {mode === 'jellyfin-connect' && <JellyfinConnectDialog />}
    {mode === 'navidrome-connect' && <NavidromeConnectDialog />}
    {mode === 'plex-connect' && <PlexConnectDialog />}
  </>
);

export const MenuLayout = () => {
  const { mode, setMode } = useDialog();
  const { shouldRunSetup } = useShouldRunSetup();
  const location = useLocation();
  const navigate = useNavigate();

  const isSettingsPage = settingsTabFromPath(location.pathname) !== null;
  const isContentPage = location.pathname !== '/';
  const overlayOpen = (!isSettingsPage && isContentPage) || mode !== null || shouldRunSetup;

  const onBack = useCallback(() => {
    if (isSettingsPage) {
      void navigate('/');
      return;
    }

    setMode((prev) => {
      if (prev === null) {
        // Web mode has no app to exit; swallow the back input rather than
        // surfacing a dialog whose confirm action can't do anything useful.
        return EXIT_SUPPORTED ? 'exit' : null;
      }

      if (prev === 'exit') {
        return null;
      }

      return prev;
    });
  }, [isSettingsPage, navigate, setMode]);

  useMenuNav({ overlayOpen, onBack, settingsPage: isSettingsPage });

  return (
    <Sidebar>
      {EXIT_SUPPORTED && <ExitDialog />}
      <CreateProfileDialog />
      <SelectProfileDialog />
      <InfoDialog />
      <LeaderboardsDialog />
      <UpdateDialog />
      <DonateDialog />
      <SelectLanguageDialog />
      <EditLyricsDialog />
      <ViewLyricsDialog />
      <ClearCacheDialog />
      <RestoreDefaultsDialog />
      <SourceDialogs mode={mode} />
      <PluginSettingsDialog />
      <QueuePlaybackListener />
      <Setup />
      <SidebarInset>
        <Outlet />
      </SidebarInset>
    </Sidebar>
  );
};
