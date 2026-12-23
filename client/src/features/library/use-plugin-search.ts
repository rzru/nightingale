import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { pluginSearch } from '@/bridge/plugins';
import { useSearch } from '@/features/menu/hooks/use-search';
import { usePlugins } from '@/features/plugins/queries/use-plugins';
import { t } from '@/i18n';
import { PLUGIN_SEARCH } from '@/shared/query-keys';
import type { RemoteSearchResult } from '@/types/RemoteSearchResult';

export type PluginSearchItem = RemoteSearchResult & {
  plugin_id: string;
  plugin_name: string;
};

const DEBOUNCE_MS = 300;
const SEARCH_LIMIT = 10;

export const usePluginSearch = () => {
  const { search } = useSearch();
  const { data: plugins = [] } = usePlugins();
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const searchable = useMemo(
    () =>
      plugins.filter(
        (plugin) => plugin.connected && plugin.manifest.capabilities.includes('search'),
      ),
    [plugins],
  );
  const pluginKey = searchable.map((plugin) => plugin.manifest.id).join(',');

  const query = useQuery<PluginSearchItem[], Error>({
    queryKey: [PLUGIN_SEARCH, debounced, pluginKey],
    enabled: debounced !== '' && searchable.length > 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 60_000,
    queryFn: async (): Promise<PluginSearchItem[]> => {
      const settled = await Promise.allSettled(
        searchable.map(async (plugin) => {
          const results = await pluginSearch(plugin.manifest.id, debounced, SEARCH_LIMIT);
          return results.map((result) => ({
            ref_id: result.ref_id,
            title: result.title,
            artist: result.artist,
            album: result.album,
            genre: result.genre,
            duration_secs: result.duration_secs,
            is_video: result.is_video,
            cover_url: result.cover_url,
            container: result.container,
            plugin_id: plugin.manifest.id,
            plugin_name: plugin.manifest.name,
          }));
        }),
      );
      const results = settled.flatMap((outcome) =>
        outcome.status === 'fulfilled' ? outcome.value : [],
      );
      const failures = settled
        .filter((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected')
        .map((outcome): unknown => outcome.reason);
      if (results.length === 0 && failures.length > 0) {
        const reason = failures[0];
        throw reason instanceof Error ? reason : new Error(String(reason));
      }
      return results;
    },
  });

  const error = query.error ?? null;
  const trimmedSearch = search.trim();
  const searching =
    trimmedSearch !== '' &&
    searchable.length > 0 &&
    (trimmedSearch !== debounced || query.isFetching);

  useEffect(() => {
    if (error !== null) {
      toast.error(t('plugins.searchError', { value1: error.message }));
    }
  }, [error]);

  return {
    results: debounced === '' ? [] : (query.data ?? []),
    isLoading: query.isFetching,
    searching,
    error,
  };
};
