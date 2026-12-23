import type { SettingsTab } from '@/features/settings/components/constants';

import { MainNavigation } from './main-navigation';
import { SettingsNavigation } from './settings-navigation';

export type SidebarCallback = () => void;
export type SidebarSubCallback = (subIndex: number) => void;

type SidebarContentProps = {
  settingsTab: SettingsTab | null;
  baseIndex: number;
  registerCallbacks: (callbacks: SidebarCallback[]) => void;
  folderFocusedSidebarIndex: number;
  registerFolderCallback: (callback: SidebarSubCallback | null) => void;
};

export const SidebarContent = ({
  settingsTab,
  baseIndex,
  registerCallbacks,
  folderFocusedSidebarIndex,
  registerFolderCallback,
}: SidebarContentProps) =>
  settingsTab === null ? (
    <MainNavigation
      baseIndex={baseIndex}
      registerCallbacks={registerCallbacks}
      folderFocusedSidebarIndex={folderFocusedSidebarIndex}
      registerFolderCallback={registerFolderCallback}
    />
  ) : (
    <SettingsNavigation
      activeTab={settingsTab}
      baseIndex={baseIndex}
      registerCallbacks={registerCallbacks}
    />
  );
