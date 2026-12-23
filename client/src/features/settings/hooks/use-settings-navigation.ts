import type { RefObject } from 'react';
import { useMemo } from 'react';

import { useDialog } from '@/features/menu/hooks/use-dialog';
import { DIALOG_FOCUSABLE_SELECTOR, useDialogNav } from '@/features/menu/hooks/use-dialog-nav';
import { useMenuFocus } from '@/features/menu/providers/menu-focus-context';
import { cn } from '@/shared/utils/cn';

const FOCUS_RING = 'relative z-10 ring-2 ring-primary';
const NO_FOCUS_RING = 'focus-visible:ring-0 focus-visible:border-transparent';

type SettingsAdjustDirection = 'left' | 'right';

function getVisibleFocusables(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetWidth > 0 || el.offsetHeight > 0,
  );
}

function segmentSlotFromFlatIndex(segmentSizes: readonly number[], flatIndex: number) {
  let cursor = 0;

  for (let segment = 0; segment < segmentSizes.length; segment++) {
    const size = segmentSizes[segment] ?? 0;
    if (flatIndex < cursor + size) {
      return { segment, slot: flatIndex - cursor };
    }
    cursor += size;
  }

  return null;
}

type UseSettingsNavigationOptions = {
  containerRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  stops: number[];
  onBack: () => void;
  onAdjust: (segment: number, direction: SettingsAdjustDirection) => boolean;
};

export function useSettingsNavigation({
  containerRef,
  enabled,
  stops,
  onBack,
  onAdjust,
}: UseSettingsNavigationOptions) {
  const { mode } = useDialog();
  const { focus, setFocus } = useMenuFocus();
  const itemCount = useMemo(() => stops.reduce((sum, size) => sum + size, 0), [stops]);
  const active = enabled && mode === null && focus.panel !== 'sidebar';

  const { isFocused, focusSegment } = useDialogNav({
    open: active,
    itemCount,
    stops,
    onBack,
    containerRef,
    onAction: (segment, slot, action) => {
      if (!action.left && !action.right) {
        return false;
      }
      if (onAdjust(segment, action.right ? 'right' : 'left')) {
        return true;
      }
      if (action.left) {
        const slotCount = stops[segment] ?? 1;
        if (slotCount > 1 && slot > 0) {
          return false;
        }
        setFocus((previous) => ({
          ...previous,
          active: true,
          panel: 'sidebar',
          actionsFocused: false,
          source: 'nav',
        }));
        return true;
      }
      return false;
    },
  });

  const getFocusClassName = (segment: number, slot = 0) => {
    return cn(NO_FOCUS_RING, isFocused(segment, slot) && FOCUS_RING);
  };

  const syncFocusFromElement = (target: EventTarget | null) => {
    if (
      !containerRef.current ||
      !(target instanceof Element) ||
      !containerRef.current.contains(target)
    ) {
      return;
    }

    setFocus((previous) =>
      previous.active && previous.panel === 'songList' && previous.source === 'mouse'
        ? previous
        : {
            ...previous,
            active: true,
            panel: 'songList',
            actionsFocused: false,
            source: 'mouse',
          },
    );

    const focusable = target.closest<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR);
    if (!focusable) {
      return;
    }

    const flatIndex = getVisibleFocusables(containerRef.current).indexOf(focusable);
    if (flatIndex < 0) {
      return;
    }

    const next = segmentSlotFromFlatIndex(stops, flatIndex);
    if (next) {
      focusSegment(next.segment, next.slot);
    }
  };

  return {
    getFocusClassName,
    syncFocusFromElement,
  };
}
