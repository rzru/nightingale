import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { useLocation } from 'react-router';

import { useMenuFocus } from '@/features/menu/providers/menu-focus-context';
import { settingsTabFromPath } from '@/features/settings/components/constants';
import {
  Sidebar as ShadCnSidebar,
  SidebarFooter,
  SidebarProvider,
} from '@/shared/components/ui/sidebar';
import { useLatestRef } from '@/shared/hooks/use-latest-ref';

import { Actions } from './actions';
import { Header } from './header';
import { SidebarContent, type SidebarCallback, type SidebarSubCallback } from './sidebar-content';
import { SidebarDivider } from './sidebar-divider';
import { Stats } from './stats';

const REMOTE_SLOT_INDEX = 0;
const THEME_SLOT_INDEX = REMOTE_SLOT_INDEX + 1;
const FOLDER_SLOT_INDEX = THEME_SLOT_INDEX + 1;
const MAIN_NAV_BASE_INDEX = FOLDER_SLOT_INDEX + 1;
const SETTINGS_NAV_BASE_INDEX = THEME_SLOT_INDEX + 1;

export const Sidebar = ({ children }: PropsWithChildren<{}>) => {
  const location = useLocation();
  const settingsTab = settingsTabFromPath(location.pathname);
  const { focus, actionsRef, setFocus } = useMenuFocus();
  const [navigationCallbacks, setNavigationCallbacks] = useState<SidebarCallback[]>([]);

  const focusRef = useLatestRef(focus);
  const remoteCallbackRef = useRef<SidebarCallback | null>(null);
  const themeCallbackRef = useRef<SidebarCallback | null>(null);
  const folderCallbackRef = useRef<SidebarSubCallback | null>(null);
  const cacheCallbackRef = useRef<SidebarSubCallback | null>(null);
  const actionsCallbackRef = useRef<SidebarCallback | null>(null);

  const settingsActive = settingsTab !== null;
  const navBaseIndex = settingsActive ? SETTINGS_NAV_BASE_INDEX : MAIN_NAV_BASE_INDEX;
  const cacheSlotIndex = navBaseIndex + navigationCallbacks.length;
  const actionsSlotIndex = cacheSlotIndex + 1;
  const sidebarCount = actionsSlotIndex + 1;

  const registerRemoteCallback = useCallback((callback: (() => void) | null) => {
    remoteCallbackRef.current = callback;
  }, []);

  const registerThemeCallback = useCallback((callback: (() => void) | null) => {
    themeCallbackRef.current = callback;
  }, []);

  const registerNavigationCallbacks = useCallback((callbacks: SidebarCallback[]) => {
    setNavigationCallbacks(callbacks);
  }, []);

  const registerFolderCallback = useCallback((callback: SidebarSubCallback | null) => {
    folderCallbackRef.current = callback;
  }, []);

  const registerCacheCallback = useCallback((callback: SidebarSubCallback | null) => {
    cacheCallbackRef.current = callback;
  }, []);

  const registerActionsCallback = useCallback((callback: SidebarCallback | null) => {
    actionsCallbackRef.current = callback;
  }, []);

  const sidebarCallbacks = useMemo(
    () => [
      () => remoteCallbackRef.current?.(),
      () => themeCallbackRef.current?.(),
      ...(settingsActive
        ? []
        : [() => folderCallbackRef.current?.(focusRef.current.sidebarSubIndex)]),
      ...navigationCallbacks,
      () => cacheCallbackRef.current?.(focusRef.current.sidebarSubIndex),
      () => actionsCallbackRef.current?.(),
    ],
    [focusRef, navigationCallbacks, settingsActive],
  );
  const confirmSidebarSlot = useCallback(
    (index: number) => sidebarCallbacks.at(index)?.(),
    [sidebarCallbacks],
  );

  const clampSidebarFocus = useCallback(() => {
    setFocus((prev) => {
      const sidebarIndex = Math.min(prev.sidebarIndex, sidebarCount - 1);
      return sidebarIndex === prev.sidebarIndex ? prev : { ...prev, sidebarIndex };
    });
  }, [setFocus, sidebarCount]);

  useEffect(() => {
    const actions = actionsRef.current;
    actions.sidebarCount = sidebarCount;
    actions.onConfirmSidebar = confirmSidebarSlot;
    clampSidebarFocus();

    return () => {
      actions.onConfirmSidebar = null;
      actions.sidebarCount = 0;
    };
  }, [actionsRef, clampSidebarFocus, confirmSidebarSlot, sidebarCount]);

  return (
    <SidebarProvider>
      <ShadCnSidebar>
        <Header
          remoteIndex={REMOTE_SLOT_INDEX}
          registerRemoteCallback={registerRemoteCallback}
          themeIndex={THEME_SLOT_INDEX}
          registerThemeCallback={registerThemeCallback}
        />

        <SidebarContent
          settingsTab={settingsTab}
          baseIndex={navBaseIndex}
          registerCallbacks={registerNavigationCallbacks}
          folderFocusedSidebarIndex={FOLDER_SLOT_INDEX}
          registerFolderCallback={registerFolderCallback}
        />

        <SidebarFooter>
          <Stats
            cacheFocusedSidebarIndex={cacheSlotIndex}
            registerCacheCallback={registerCacheCallback}
          />
          <SidebarDivider />
          <Actions
            focusedSidebarIndex={actionsSlotIndex}
            registerCallback={registerActionsCallback}
          />
        </SidebarFooter>
      </ShadCnSidebar>
      {children}
    </SidebarProvider>
  );
};
