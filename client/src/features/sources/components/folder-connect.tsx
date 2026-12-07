import { FolderIcon } from 'lucide-react';

import { useDialog } from '@/features/menu/hooks/use-dialog';
import {
  SourceDialogFooter,
  SourceDisconnectWarning,
  type SourceFooterAction,
} from '@/features/sources/components/source-disconnect';
import { useSourceDisconnect } from '@/features/sources/hooks/use-source-disconnect';
import { getSourceEntry } from '@/features/sources/lib/library-source';
import { useSelectFolderSource } from '@/features/sources/mutations/use-source-mutations';
import { t } from '@/i18n';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Separator } from '@/shared/components/ui/separator';
import { useConfig } from '@/shared/config/use-config';

export const FolderConnectDialog = () => {
  const { mode, close } = useDialog();
  const { data: config } = useConfig();
  const selectFolder = useSelectFolderSource();
  const open = mode === 'folder-connect';
  const current = getSourceEntry(config, 'folder');
  const disconnect = useSourceDisconnect(current, close);
  const chooseFolder = () =>
    selectFolder.mutate(undefined, {
      onSuccess: (next) => {
        if (next) {
          close();
        }
      },
    });

  const footerActions: SourceFooterAction[] = [
    {
      key: 'cancel',
      label: t('common.actions.cancel'),
      onClick: close,
      variant: 'outline',
      disabled: selectFolder.isPending,
    },
    {
      key: 'choose',
      label: t(
        current ? 'sources.folderConnect.changeFolder' : 'sources.folderConnect.chooseFolder',
      ),
      onClick: chooseFolder,
      icon: <FolderIcon />,
      disabled: selectFolder.isPending,
    },
  ];
  if (current) {
    footerActions.push({
      key: 'disconnect',
      label: t('sources.disconnect.action'),
      onClick: disconnect.begin,
      variant: 'destructive',
      disabled: selectFolder.isPending,
    });
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('sources.folderConnect.title')}</DialogTitle>
          <DialogDescription>{t('sources.folderConnect.description')}</DialogDescription>
        </DialogHeader>
        <Separator />
        {current ? (
          <p className="text-xs text-muted-foreground">
            {t('sources.current.connectedTo', { source: current.label })}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{t('sources.folderConnect.noFolder')}</p>
        )}
        {disconnect.confirming && current && <SourceDisconnectWarning entry={current} />}
        <SourceDialogFooter
          open={open}
          onBack={close}
          confirming={disconnect.confirming}
          pending={disconnect.pending}
          onCancelDisconnect={disconnect.cancel}
          onConfirmDisconnect={disconnect.confirm}
          actions={footerActions}
        />
      </DialogContent>
    </Dialog>
  );
};
