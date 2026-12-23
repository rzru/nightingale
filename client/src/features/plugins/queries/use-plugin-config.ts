import { useQuery } from '@tanstack/react-query';

import { getPluginConfig } from '@/bridge/plugins';
import { PLUGIN_CONFIG } from '@/shared/query-keys';

export const usePluginConfig = (pluginId: string | null) =>
  useQuery({
    queryKey: [PLUGIN_CONFIG, pluginId],
    queryFn: async (): Promise<Record<string, unknown>> => {
      if (pluginId === null) {
        return {};
      }
      return await getPluginConfig(pluginId);
    },
    enabled: pluginId !== null,
  });
