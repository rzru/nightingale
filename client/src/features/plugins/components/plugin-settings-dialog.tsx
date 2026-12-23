import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { useDialog, type DialogMode } from '@/features/menu/hooks/use-dialog';
import { useDialogNav } from '@/features/menu/hooks/use-dialog-nav';
import { useSavePluginConfig } from '@/features/plugins/mutations/use-plugin-mutations';
import { usePluginConfig } from '@/features/plugins/queries/use-plugin-config';
import { usePlugins } from '@/features/plugins/queries/use-plugins';
import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { cn } from '@/shared/utils/cn';
import type { PluginDescriptor } from '@/types/PluginDescriptor';
import type { PluginSettingSchema } from '@/types/PluginSettingSchema';

import { PluginSettingsForm } from './plugin-settings-form';

const defaultFor = (setting: PluginSettingSchema): unknown => {
  if (setting.default !== undefined) {
    return setting.default;
  }
  if (setting.type === 'boolean') {
    return false;
  }
  if (setting.type === 'number') {
    return setting.min ?? 0;
  }
  if (setting.type === 'select') {
    return setting.options?.[0] ?? '';
  }
  return '';
};

const mergeValues = (
  schema: readonly PluginSettingSchema[],
  stored: Record<string, unknown>,
): Record<string, unknown> => {
  const values: Record<string, unknown> = {};
  for (const setting of schema) {
    values[setting.key] = Object.hasOwn(stored, setting.key)
      ? stored[setting.key]
      : defaultFor(setting);
  }
  return values;
};

const pluginIdFromMode = (mode: DialogMode): string | null => {
  if (typeof mode === 'object' && mode !== null && mode.mode === 'plugin-settings') {
    return mode.pluginId;
  }
  return null;
};

const footerFocus = (focused: boolean): string =>
  cn('focus-visible:ring-0 focus-visible:border-transparent', focused && 'ring-2 ring-primary');

const PluginSettingsEditor = ({
  plugin,
  initialConfig,
  onClose,
}: {
  plugin: PluginDescriptor;
  initialConfig: Record<string, unknown>;
  onClose: () => void;
}) => {
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    mergeValues(plugin.manifest.settings, initialConfig),
  );
  const save = useSavePluginConfig();
  const footerRef = useRef<HTMLDivElement>(null);
  const { focusedIndex } = useDialogNav({
    open: true,
    itemCount: 2,
    onBack: onClose,
    containerRef: footerRef,
  });

  const handleSave = () => {
    save.mutate(
      { pluginId: plugin.manifest.id, config: values },
      {
        onSuccess: () => {
          toast.success(t('plugins.saved'));
          onClose();
        },
        onError: (error: unknown) => {
          toast.error(
            t('plugins.saveFailed', {
              value1: error instanceof Error ? error.message : t('common.errors.unknown'),
            }),
          );
        },
      },
    );
  };

  return (
    <>
      {plugin.manifest.settings.length === 0 ? (
        <p className="text-muted-foreground">{t('plugins.noSettings')}</p>
      ) : (
        <div className="max-h-[55vh] overflow-y-auto pr-1">
          <PluginSettingsForm
            schema={plugin.manifest.settings}
            values={values}
            disabled={save.isPending}
            onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))}
          />
        </div>
      )}
      <DialogFooter>
        <div ref={footerRef} className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} className={footerFocus(focusedIndex === 0)}>
            {t('common.actions.cancel')}
          </Button>
          <Button
            onClick={handleSave}
            disabled={save.isPending}
            className={footerFocus(focusedIndex === 1)}
          >
            {t('plugins.save')}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
};

export const PluginSettingsDialog = () => {
  const { mode, close } = useDialog();
  const pluginId = pluginIdFromMode(mode);
  const open = pluginId !== null;
  const { data: plugins = [] } = usePlugins();
  const plugin = plugins.find((candidate) => candidate.manifest.id === pluginId);
  const { data: config } = usePluginConfig(pluginId);
  const title = plugin
    ? t('plugins.settingsFor', { value1: plugin.manifest.name })
    : t('plugins.settings');

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t('plugins.settingsDescription')}</DialogDescription>
        </DialogHeader>
        {plugin && config ? (
          <PluginSettingsEditor
            key={plugin.manifest.id}
            plugin={plugin}
            initialConfig={config}
            onClose={close}
          />
        ) : (
          <p className="text-muted-foreground">{t('common.loading')}</p>
        )}
      </DialogContent>
    </Dialog>
  );
};
