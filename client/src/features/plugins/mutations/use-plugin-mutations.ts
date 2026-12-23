import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { addPlugin, removePlugin, setPluginConfig } from '@/bridge/plugins';
import { t } from '@/i18n';
import {
  ANALYSIS_QUEUE,
  CONFIG,
  MENU,
  PLUGIN_CONFIG,
  PLUGINS,
  SONGS,
  SONGS_META,
} from '@/shared/query-keys';

const invalidateLibrary = (queryClient: ReturnType<typeof useQueryClient>) => {
  void queryClient.invalidateQueries({ queryKey: PLUGINS });
  void queryClient.invalidateQueries({ queryKey: CONFIG });
  void queryClient.invalidateQueries({ queryKey: SONGS });
  void queryClient.invalidateQueries({ queryKey: SONGS_META });
  void queryClient.invalidateQueries({ queryKey: MENU });
  void queryClient.invalidateQueries({ queryKey: ANALYSIS_QUEUE });
};

export const useAddPlugin = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: addPlugin,
    onSuccess: () => {
      invalidateLibrary(queryClient);
      toast.success(t('plugins.added'));
    },
    onError: (error: Error) => {
      toast.error(t('plugins.addFailed', { value1: error.message }));
    },
  });
};

export const useRemovePlugin = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: removePlugin,
    onSuccess: () => {
      invalidateLibrary(queryClient);
      toast.success(t('plugins.removed'));
    },
    onError: (error: Error) => {
      toast.error(t('plugins.removeFailed', { value1: error.message }));
    },
  });
};

export const useSavePluginConfig = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ pluginId, config }: { pluginId: string; config: Record<string, unknown> }) =>
      setPluginConfig(pluginId, config),
    onSuccess: (_saved, variables) => {
      void queryClient.invalidateQueries({ queryKey: [PLUGIN_CONFIG, variables.pluginId] });
    },
  });
};
