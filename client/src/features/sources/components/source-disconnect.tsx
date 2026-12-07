import { TriangleAlertIcon } from 'lucide-react';
import { useRef, type ComponentProps, type ReactNode } from 'react';

import { useDialogNav } from '@/features/menu/hooks/use-dialog-nav';
import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { DialogFooter } from '@/shared/components/ui/dialog';
import { cn } from '@/shared/utils/cn';
import type { LibrarySourceEntry } from '@/types/LibrarySourceEntry';

export const SourceDisconnectWarning = ({ entry }: { entry: LibrarySourceEntry }) => (
  <div className="flex items-start gap-2 text-xs text-muted-foreground">
    <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden="true" />
    <div className="space-y-1">
      <p className="font-medium text-destructive">
        {t('sources.disconnect.title', { source: entry.label })}
      </p>
      <p>{t('sources.disconnect.description')}</p>
    </div>
  </div>
);

export type SourceFooterAction = {
  key: string;
  label: ReactNode;
  onClick: () => void;
  icon?: ReactNode;
  variant?: ComponentProps<typeof Button>['variant'];
  disabled?: boolean;
};

type SourceDialogFooterProps = {
  open: boolean;
  onBack: () => void;
  confirming: boolean;
  pending: boolean;
  onCancelDisconnect: () => void;
  onConfirmDisconnect: () => void;
  actions: SourceFooterAction[];
};

const focusRing = (focusedIndex: number, index: number): string =>
  cn(
    'focus-visible:ring-0 focus-visible:border-transparent',
    focusedIndex === index && 'ring-2 ring-primary',
  );

export const SourceDialogFooter = ({
  open,
  onBack,
  confirming,
  pending,
  onCancelDisconnect,
  onConfirmDisconnect,
  actions,
}: SourceDialogFooterProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const { focusedIndex } = useDialogNav({
    open,
    itemCount: confirming ? 2 : actions.length,
    onConfirm: (index) => {
      if (confirming) {
        if (index === 0) {
          onCancelDisconnect();
        } else if (!pending) {
          onConfirmDisconnect();
        }
        return;
      }
      actions[index]?.onClick();
    },
    onBack,
    containerRef,
  });

  return (
    <DialogFooter>
      <div ref={containerRef} className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {confirming ? (
          <>
            <Button
              variant="outline"
              onClick={onCancelDisconnect}
              disabled={pending}
              className={focusRing(focusedIndex, 0)}
            >
              {t('common.actions.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={onConfirmDisconnect}
              disabled={pending}
              className={focusRing(focusedIndex, 1)}
            >
              {t('sources.disconnect.confirm')}
            </Button>
          </>
        ) : (
          actions.map((action, index) => (
            <Button
              key={action.key}
              variant={action.variant}
              disabled={action.disabled}
              onClick={action.onClick}
              className={focusRing(focusedIndex, index)}
            >
              {action.icon}
              {action.label}
            </Button>
          ))
        )}
      </div>
    </DialogFooter>
  );
};
