import { useAtomValue } from 'jotai';

import type { Song } from '@/types/Song';

import {
  pluginDownloadKey,
  pluginDownloadsAtom,
  type PluginDownloadStatus,
} from '../atoms/plugin-downloads';

export const pluginDownloadKeyForSong = (song: Song): string | null =>
  song.origin.kind === 'plugin'
    ? pluginDownloadKey(song.origin.plugin_id, song.origin.ref_id)
    : null;

export const usePluginDownloadState = (song: Song): PluginDownloadStatus | null => {
  const downloads = useAtomValue(pluginDownloadsAtom);
  const key = pluginDownloadKeyForSong(song);
  return key === null ? null : (downloads[key] ?? null);
};
