import {
  BoxIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  Trash2Icon,
  VideoIcon,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo } from 'react';

import { useDialog, type ClearCacheTarget } from '@/features/menu/hooks/use-dialog';
import { useMenuFocus } from '@/features/menu/providers/menu-focus-context';
import { t, type TranslationKey } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip';
import { useLatestRef } from '@/shared/hooks/use-latest-ref';
import { cn } from '@/shared/utils/cn';

type CacheButton = {
  icon: LucideIcon;
  label: TranslationKey;
  target: ClearCacheTarget;
};

type CacheControl = {
  key: string;
  icon: LucideIcon;
  label: TranslationKey;
  onClick: () => void;
  expanded?: boolean;
};

type CacheActionsProps = {
  focusedSidebarIndex: number;
  registerCallback: (callback: ((subIndex: number) => void) | null) => void;
  open: boolean;
  onToggle: () => void;
};

export const CacheActions = ({
  focusedSidebarIndex,
  registerCallback,
  open,
  onToggle,
}: CacheActionsProps) => {
  const { focus, actionsRef } = useMenuFocus();
  const { setMode } = useDialog();

  const buttons = useMemo<CacheButton[]>(
    () => [
      { icon: Trash2Icon, label: 'menu.sidebar.cacheActions.clearAllCache', target: 'all' },
      { icon: VideoIcon, label: 'menu.sidebar.cacheActions.clearVideosCache', target: 'videos' },
      { icon: BoxIcon, label: 'menu.sidebar.cacheActions.clearModelsCache', target: 'models' },
    ],
    [],
  );

  const setModeRef = useLatestRef(setMode);

  const toggleControl: CacheControl = {
    key: 'toggle',
    icon: open ? ChevronDownIcon : ChevronUpIcon,
    label: open ? 'menu.sidebar.cacheActions.hideActions' : 'menu.sidebar.cacheActions.showActions',
    onClick: onToggle,
    expanded: open,
  };
  const clearControls: CacheControl[] = buttons.map((button) => ({
    key: button.target,
    icon: button.icon,
    label: button.label,
    onClick: () => setModeRef.current({ mode: 'clear-cache', target: button.target }),
  }));
  const controls: CacheControl[] = open ? [...clearControls, toggleControl] : [toggleControl];
  const controlsRef = useLatestRef(controls);
  const controlCount = controls.length;

  useEffect(() => {
    const map = actionsRef.current.sidebarSubCountByIndex;
    map.set(focusedSidebarIndex, controlCount);

    registerCallback((subIndex: number) => {
      controlsRef.current.at(subIndex)?.onClick();
    });

    return () => {
      map.delete(focusedSidebarIndex);
      registerCallback(null);
    };
  }, [actionsRef, controlCount, controlsRef, focusedSidebarIndex, registerCallback]);

  const isSidebarActive = focus.active && focus.panel === 'sidebar';
  const isClusterFocused = isSidebarActive && focus.sidebarIndex === focusedSidebarIndex;

  return (
    <div
      data-sidebar-nav-index={focusedSidebarIndex}
      className="flex shrink-0 items-center gap-0.5"
    >
      {controls.map((control, index) => {
        const Icon = control.icon;
        const isButtonFocused = isClusterFocused && focus.sidebarSubIndex === index;

        return (
          <Tooltip key={control.key}>
            <TooltipTrigger asChild>
              <Button
                tabIndex={-1}
                variant="ghost"
                size="icon-xs"
                aria-label={t(control.label)}
                aria-expanded={control.expanded}
                onClick={control.onClick}
                data-sidebar-sub-index={index}
                className={cn(
                  'text-sidebar-foreground/70 hover:bg-transparent hover:text-sidebar-foreground/70 focus-visible:ring-0 focus-visible:border-transparent dark:hover:bg-transparent',
                  isButtonFocused && 'ring-2 ring-primary bg-sidebar-accent',
                )}
              >
                <Icon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t(control.label)}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
};
