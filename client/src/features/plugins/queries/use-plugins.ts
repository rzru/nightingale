import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { listPlugins, onPluginsChanged } from '@/bridge/plugins';
import { PLUGINS } from '@/shared/query-keys';

export const usePlugins = () => {
  const queryClient = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    void onPluginsChanged(() => {
      void queryClient.invalidateQueries({ queryKey: PLUGINS });
    }).then((cleanup) => {
      if (cancelled) {
        cleanup();
      } else {
        unlisten = cleanup;
      }
      return undefined;
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [queryClient]);

  return useQuery({
    queryKey: PLUGINS,
    queryFn: listPlugins,
  });
};
