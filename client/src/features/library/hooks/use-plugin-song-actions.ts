import { useQueryClient } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import { toast } from 'sonner';

import {
  getPluginSong,
  onPluginDownloadDone,
  onPluginDownloadFailed,
  pluginDownload,
} from '@/bridge/plugins';
import { useDialog } from '@/features/menu/hooks/use-dialog';
import { t } from '@/i18n';
import { ANALYSIS_QUEUE, MENU, SONGS, SONGS_META } from '@/shared/query-keys';
import type { PluginDownloadFinished } from '@/types/PluginDownloadFinished';
import type { Song } from '@/types/Song';

import { pluginDownloadKey, pluginDownloadsAtom } from '../atoms/plugin-downloads';
import { isRemotePluginSong } from '../lib/plugin-song';

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : t('common.errors.unknown');

const pluginOrigin = (song: Song): { plugin_id: string; ref_id: string } | null => {
  if (!isRemotePluginSong(song) || song.origin.kind !== 'plugin') {
    return null;
  }
  return { plugin_id: song.origin.plugin_id, ref_id: song.origin.ref_id };
};

const matches = (payload: PluginDownloadFinished, pluginId: string, refId: string): boolean =>
  payload.plugin_id === pluginId && payload.ref_id === refId;

export const invalidatePluginSongQueries = (queryClient: ReturnType<typeof useQueryClient>) => {
  void queryClient.invalidateQueries({ queryKey: SONGS });
  void queryClient.invalidateQueries({ queryKey: SONGS_META });
  void queryClient.invalidateQueries({ queryKey: MENU });
  void queryClient.invalidateQueries({ queryKey: ANALYSIS_QUEUE });
};

export const usePluginSongActions = () => {
  const queryClient = useQueryClient();
  const { setMode } = useDialog();
  const setPluginDownloads = useSetAtom(pluginDownloadsAtom);

  const markDownloading = (pluginId: string, refId: string) => {
    const key = pluginDownloadKey(pluginId, refId);
    setPluginDownloads((current) => ({ ...current, [key]: { pct: null } }));
  };

  const clearDownloading = (pluginId: string, refId: string) => {
    const key = pluginDownloadKey(pluginId, refId);
    setPluginDownloads((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const waitForDownload = async (pluginId: string, refId: string): Promise<void> => {
    let resolveDone: (() => void) | undefined;
    let rejectDone: ((error: Error) => void) | undefined;
    const finished = new Promise<void>((resolve, reject) => {
      resolveDone = resolve;
      rejectDone = reject;
    });
    const unlisteners = await Promise.all([
      onPluginDownloadDone((payload) => {
        if (matches(payload, pluginId, refId)) {
          resolveDone?.();
        }
      }),
      onPluginDownloadFailed((payload) => {
        if (matches(payload, pluginId, refId)) {
          rejectDone?.(new Error(payload.error ?? t('common.errors.unknown')));
        }
      }),
    ]);
    markDownloading(pluginId, refId);
    try {
      await pluginDownload(pluginId, refId);
      await finished;
    } finally {
      unlisteners.forEach((unlisten) => unlisten());
    }
  };

  const analyze = async (song: Song) => {
    const origin = pluginOrigin(song);
    if (origin === null) {
      return;
    }
    markDownloading(origin.plugin_id, origin.ref_id);
    try {
      await pluginDownload(origin.plugin_id, origin.ref_id);
    } catch (error: unknown) {
      clearDownloading(origin.plugin_id, origin.ref_id);
      toast.error(t('plugins.downloadFailed', { value1: errorMessage(error) }));
    }
  };

  const openLyrics = async (song: Song) => {
    const origin = pluginOrigin(song);
    if (origin === null) {
      setMode({ mode: 'edit-lyrics', song });
      return;
    }
    try {
      await waitForDownload(origin.plugin_id, origin.ref_id);
      const stored = await getPluginSong(origin.plugin_id, origin.ref_id);
      invalidatePluginSongQueries(queryClient);
      if (stored !== null) {
        setMode({ mode: 'edit-lyrics', song: stored });
      }
    } catch (error: unknown) {
      clearDownloading(origin.plugin_id, origin.ref_id);
      toast.error(t('plugins.downloadFailed', { value1: errorMessage(error) }));
    }
  };

  return { analyze, openLyrics };
};
