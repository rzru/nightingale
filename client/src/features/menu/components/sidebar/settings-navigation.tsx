import { ArrowLeftIcon, RotateCcwIcon } from 'lucide-react';
import { useCallback, useEffect } from 'react';
import { Link, useNavigate } from 'react-router';

import { useDialog } from '@/features/menu/hooks/use-dialog';
import { useMenuFocus } from '@/features/menu/providers/menu-focus-context';
import { SETTINGS_TABS, type SettingsTab } from '@/features/settings/components/constants';
import { t } from '@/i18n';
import {
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/shared/components/ui/sidebar';
import { useIsMobile } from '@/shared/hooks/use-is-mobile';
import { cn } from '@/shared/utils/cn';

import { SidebarDivider } from './sidebar-divider';

type SettingsNavigationProps = {
  activeTab: SettingsTab;
  baseIndex: number;
  registerCallbacks: (callbacks: (() => void)[]) => void;
};

export const SettingsNavigation = ({
  activeTab,
  baseIndex,
  registerCallbacks,
}: SettingsNavigationProps) => {
  const { setOpen } = useSidebar();
  const { setMode } = useDialog();
  const { focus } = useMenuFocus();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const closeMobile = useCallback(() => {
    if (isMobile) {
      setOpen(false);
    }
  }, [isMobile, setOpen]);

  useEffect(() => {
    const callbacks = [
      () => {
        closeMobile();
        void navigate('/');
      },
      ...SETTINGS_TABS.map(({ value }) => () => {
        closeMobile();
        void navigate(`/settings/${value}`);
      }),
      () => setMode('restore-defaults'),
    ];
    registerCallbacks(callbacks);
    return () => registerCallbacks([]);
  }, [closeMobile, navigate, registerCallbacks, setMode]);

  const isSidebarActive = focus.active && focus.panel === 'sidebar';
  const isFocused = (index: number) => isSidebarActive && focus.sidebarIndex === index;
  const backIndex = baseIndex;
  const restoreIndex = baseIndex + SETTINGS_TABS.length + 1;

  return (
    <SidebarContent>
      <SidebarGroup>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              data-sidebar-nav-index={backIndex}
              className={cn(
                'text-sidebar-foreground/70',
                isFocused(backIndex) && 'bg-sidebar-accent ring-2 ring-primary',
              )}
            >
              <Link to="/" onClick={closeMobile}>
                <ArrowLeftIcon />
                <span>{t('settings.navigation.backToSongs')}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>

      <SidebarDivider />

      <SidebarGroup>
        <SidebarMenu>
          {SETTINGS_TABS.map(({ value, label, icon: Icon }, tabIndex) => {
            const valueIsActive = value === activeTab;
            const index = baseIndex + 1 + tabIndex;
            return (
              <SidebarMenuItem key={value}>
                <SidebarMenuButton
                  asChild
                  isActive={valueIsActive}
                  data-sidebar-nav-index={index}
                  className={cn(isFocused(index) && 'bg-sidebar-accent ring-2 ring-primary')}
                >
                  <Link
                    to={`/settings/${value}`}
                    aria-current={valueIsActive ? 'page' : undefined}
                    onClick={closeMobile}
                  >
                    <Icon />
                    <span>{t(label)}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroup>

      <SidebarDivider />

      <SidebarGroup>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              data-sidebar-nav-index={restoreIndex}
              onClick={() => setMode('restore-defaults')}
              className={cn(
                'text-destructive hover:bg-destructive/10 hover:text-destructive hover:ring-destructive/30 focus-visible:ring-destructive/30',
                isFocused(restoreIndex) && 'bg-destructive/10 ring-2 ring-destructive/60',
              )}
            >
              <RotateCcwIcon />
              <span>{t('settings.restoreDefaults')}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
    </SidebarContent>
  );
};
