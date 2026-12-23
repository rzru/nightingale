import { FolderIcon, SettingsIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { openUrl } from '@/bridge/opener';
import { selectPluginFolderPath } from '@/bridge/plugins';
import { useDialog } from '@/features/menu/hooks/use-dialog';
import { useDialogNav } from '@/features/menu/hooks/use-dialog-nav';
import { useAddPlugin, useRemovePlugin } from '@/features/plugins/mutations/use-plugin-mutations';
import { usePlugins } from '@/features/plugins/queries/use-plugins';
import { SettingsSection } from '@/features/settings/components/settings-controls';
import { t } from '@/i18n';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog';
import { Button } from '@/shared/components/ui/button';
import { ButtonGroup } from '@/shared/components/ui/button-group';
import { Field, FieldGroup } from '@/shared/components/ui/field';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';
import { cn } from '@/shared/utils/cn';
import type { PluginDescriptor } from '@/types/PluginDescriptor';

const PLUGIN_TEMPLATE_URL = 'https://github.com/rzru/nightingale/tree/master/plugin-template';
const RING = 'ring-2 ring-primary';
const NO_FOCUS_RING = 'focus-visible:ring-0 focus-visible:border-transparent';

const focusClass = (open: boolean, focusedIndex: number, index: number): string =>
  cn(NO_FOCUS_RING, open && focusedIndex === index && RING);

const RemovePluginDialog = ({
  plugin,
  pending,
  onClose,
  onConfirm,
}: {
  plugin: PluginDescriptor | undefined;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) => {
  const open = plugin !== undefined;
  const { focusedIndex } = useDialogNav({
    open,
    itemCount: 2,
    onBack: onClose,
    onConfirm: (index) => {
      if (index === 0) {
        onClose();
      } else if (!pending) {
        onConfirm();
      }
    },
  });

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {plugin === undefined
              ? ''
              : t('plugins.removeConfirmTitle', { value1: plugin.manifest.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t('plugins.removeConfirmDescription')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onClose} className={focusClass(open, focusedIndex, 0)}>
            {t('common.actions.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={onConfirm}
            className={focusClass(open, focusedIndex, 1)}
          >
            {t('common.actions.remove')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export const PluginsManager = () => {
  const { data: plugins = [], isLoading } = usePlugins();
  const { setMode } = useDialog();
  const addPlugin = useAddPlugin();
  const removePlugin = useRemovePlugin();
  const [githubUrl, setGithubUrl] = useState('');
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);
  const removePluginDescriptor = plugins.find((plugin) => plugin.manifest.id === removeTarget);

  const handleAddLink = () => {
    const trimmed = githubUrl.trim();
    if (trimmed === '') {
      return;
    }
    addPlugin.mutate(trimmed, {
      onSuccess: () => setGithubUrl(''),
    });
  };

  const chooseFolder = async () => {
    try {
      const folder = await selectPluginFolderPath();
      if (folder !== undefined) {
        addPlugin.mutate(folder);
      }
    } catch (error: unknown) {
      toast.error(
        t('plugins.folderPickerFailed', {
          value1: error instanceof Error ? error.message : t('common.errors.unknown'),
        }),
      );
    }
  };

  const confirmRemove = () => {
    if (removeTarget === null) {
      return;
    }
    removePlugin.mutate(removeTarget, {
      onSuccess: () => setRemoveTarget(null),
    });
  };

  const busy = addPlugin.isPending || removePlugin.isPending;

  return (
    <div className="space-y-4">
      <p className="text-xs leading-normal text-muted-foreground">
        {t('plugins.description')}{' '}
        <Button
          variant="link"
          className="h-auto p-0 text-xs leading-none"
          onClick={() => void openUrl(PLUGIN_TEMPLATE_URL)}
        >
          {t('plugins.templateLink')}
        </Button>
      </p>
      <SettingsSection title={t('settings.sections.pluginsInstall')} />
      <FieldGroup>
        <Field>
          <Label htmlFor="plugin-github-link">{t('plugins.addPathLabel')}</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="plugin-github-link"
              className="flex-1"
              value={githubUrl}
              placeholder={t('plugins.addPathPlaceholder')}
              disabled={busy}
              onChange={(event) => setGithubUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  handleAddLink();
                }
              }}
            />
            <div className="flex gap-2">
              <Button onClick={handleAddLink} disabled={busy || githubUrl.trim() === ''}>
                {t('plugins.add')}
              </Button>
              <Button variant="outline" onClick={() => void chooseFolder()} disabled={busy}>
                <FolderIcon />
                {t('plugins.chooseFolder')}
              </Button>
            </div>
          </div>
        </Field>
      </FieldGroup>

      <SettingsSection title={t('settings.sections.pluginsInstalled')} />
      {isLoading ? <p className="text-muted-foreground">{t('common.loading')}</p> : null}
      {!isLoading && plugins.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('plugins.none')}</p>
      ) : null}
      {!isLoading && plugins.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('plugins.columnPlugin')}</TableHead>
              <TableHead>{t('plugins.columnStatus')}</TableHead>
              <TableHead className="text-right">{t('common.actions.label')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plugins.map((plugin) => {
              const { id } = plugin.manifest;
              return (
                <TableRow key={id}>
                  <TableCell>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium">{plugin.manifest.name}</span>
                        <span className="shrink-0 text-muted-foreground">
                          {plugin.manifest.version}
                        </span>
                      </div>
                      <span className="truncate text-muted-foreground">{id}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        plugin.connected ? 'text-muted-foreground' : 'text-destructive',
                      )}
                    >
                      {plugin.connected
                        ? t('plugins.connected')
                        : (plugin.health ?? t('plugins.disconnected'))}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <ButtonGroup className="ml-auto">
                      {plugin.manifest.settings.length > 0 && (
                        <Button
                          variant="outline"
                          size="icon-sm"
                          disabled={busy}
                          onClick={() => setMode({ mode: 'plugin-settings', pluginId: id })}
                          aria-label={t('plugins.settings')}
                          title={t('plugins.settings')}
                        >
                          <SettingsIcon />
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="icon-sm"
                        disabled={busy}
                        onClick={() => setRemoveTarget(id)}
                        aria-label={t('common.actions.remove')}
                        title={t('common.actions.remove')}
                        className="text-destructive hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive hover:ring-destructive/30"
                      >
                        <Trash2Icon />
                      </Button>
                    </ButtonGroup>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}

      <RemovePluginDialog
        plugin={removePluginDescriptor}
        pending={removePlugin.isPending}
        onClose={() => setRemoveTarget(null)}
        onConfirm={confirmRemove}
      />
    </div>
  );
};
