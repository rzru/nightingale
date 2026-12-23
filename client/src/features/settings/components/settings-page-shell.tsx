import type { ReactNode, RefObject } from 'react';

import { settingsTabOption, type SettingsTab } from '@/features/settings/components/constants';
import { t } from '@/i18n';

import { PageHeader } from './settings-controls';

type SettingsPageShellProps = {
  tab: SettingsTab;
  containerRef: RefObject<HTMLDivElement | null>;
  syncFocusFromElement: (target: EventTarget | null) => void;
  children: ReactNode;
};

export function SettingsPageShell({
  tab,
  containerRef,
  syncFocusFromElement,
  children,
}: SettingsPageShellProps) {
  const tabOption = settingsTabOption(tab);

  return (
    <div
      ref={containerRef}
      className="h-full overflow-y-auto px-4 pb-5 pt-14 sm:px-6 md:pt-5 lg:px-8"
      onMouseMoveCapture={(event) => syncFocusFromElement(event.target)}
      onFocusCapture={(event) => syncFocusFromElement(event.target)}
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-5">
        <PageHeader title={t(tabOption.label)} description={t(tabOption.description)} />
        {children}
      </div>
    </div>
  );
}
