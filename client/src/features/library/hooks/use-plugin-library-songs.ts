import { useMemo } from 'react';

import { useConfig } from '@/shared/config/use-config';
import type { Song } from '@/types/Song';

import { songKey } from '../components/song/song-key';
import { pluginSearchItemToSong } from '../lib/plugin-song';
import { usePluginSearch } from '../use-plugin-search';

const listLoading = (
  localLoading: boolean,
  searchActive: boolean,
  pluginLoading: boolean,
  songCount: number,
): boolean => localLoading || (searchActive && pluginLoading && songCount === 0);

export const usePluginLibrarySongs = (
  localSongs: readonly Song[],
  localLoading: boolean,
  searchActive: boolean,
) => {
  const { data: config } = useConfig();
  const pluginSearch = usePluginSearch();
  const pluginSourceIds = useMemo(() => {
    const ids = new Map<string, string>();
    for (const entry of config?.library_sources ?? []) {
      if (entry.source.kind === 'plugin') {
        ids.set(entry.source.plugin_id, entry.id);
      }
    }
    return ids;
  }, [config]);
  const songs = useMemo(() => {
    const localKeys = new Set(localSongs.map(songKey));
    const remote = pluginSearch.results
      .map((item) => pluginSearchItemToSong(item, pluginSourceIds.get(item.plugin_id) ?? null))
      .filter((song) => !localKeys.has(songKey(song)));
    return [...localSongs, ...remote];
  }, [localSongs, pluginSearch.results, pluginSourceIds]);
  const pluginLoading = searchActive && pluginSearch.searching && pluginSearch.results.length === 0;
  const pluginStartIndex =
    pluginLoading || pluginSearch.results.length > 0 ? localSongs.length : null;

  return {
    songs,
    loading: listLoading(localLoading, searchActive, pluginSearch.searching, songs.length),
    pluginStartIndex,
    pluginLoading,
  };
};
