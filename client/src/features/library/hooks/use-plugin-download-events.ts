import { useQueryClient } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import { useEffect } from 'react';
import { toast } from 'sonner';

import {
  getPluginSong,
  onPluginDownloadDone,
  onPluginDownloadFailed,
  onPluginDownloadProgress,
} from '@/bridge/plugins';
import { useMenuFocus } from '@/features/menu/providers/menu-focus-context';
import { t } from '@/i18n';
import { useLatestRef } from '@/shared/hooks/use-latest-ref';
import type { PluginDownloadFinished } from '@/types/PluginDownloadFinished';
import type { Song } from '@/types/Song';

import { pluginDownloadKey, pluginDownloadsAtom } from '../atoms/plugin-downloads';
import { invalidatePluginSongQueries } from './use-plugin-song-actions';

const selectedMatches = (selected: Song | null, payload: PluginDownloadFinished): boolean =>
  selected !== null &&
  selected.origin.kind === 'plugin' &&
  selected.origin.plugin_id === payload.plugin_id &&
  selected.origin.ref_id === payload.ref_id;

const downloadError = (payload: PluginDownloadFinished): string =>
  payload.error ?? t('common.errors.unknown');

const withoutDownload = (
  current: Record<string, { pct: number | null }>,
  key: string,
): Record<string, { pct: number | null }> => {
  const next = { ...current };
  delete next[key];
  return next;
};

export const usePluginDownloadEvents = () => {
  const queryClient = useQueryClient();
  const { selectedSong, setSelectedSong } = useMenuFocus();
  const selectedSongRef = useLatestRef(selectedSong);
  const setPluginDownloads = useSetAtom(pluginDownloadsAtom);

  useEffect(() => {
    let cancelled = false;
    let unlisteners: (() => void)[] = [];

    const finish = async (payload: PluginDownloadFinished, failed: boolean) => {
      const key = pluginDownloadKey(payload.plugin_id, payload.ref_id);
      setPluginDownloads((current) => withoutDownload(current, key));
      invalidatePluginSongQueries(queryClient);
      if (failed) {
        toast.error(t('plugins.downloadFailed', { value1: downloadError(payload) }));
      }
      if (!selectedMatches(selectedSongRef.current, payload)) {
        return;
      }
      try {
        const stored = await getPluginSong(payload.plugin_id, payload.ref_id);
        if (!cancelled && stored !== null) {
          setSelectedSong(stored);
        }
      } catch (error: unknown) {
        toast.error(
          t('plugins.downloadFailed', {
            value1: error instanceof Error ? error.message : t('common.errors.unknown'),
          }),
        );
      }
    };

    const register = async () => {
      const cleanup = await Promise.all([
        onPluginDownloadProgress((payload) => {
          const key = pluginDownloadKey(payload.plugin_id, payload.ref_id);
          setPluginDownloads((current) => ({ ...current, [key]: { pct: payload.pct } }));
        }),
        onPluginDownloadDone((payload) => {
          void finish(payload, false);
        }),
        onPluginDownloadFailed((payload) => {
          void finish(payload, true);
        }),
      ]);
      if (cancelled) {
        cleanup.forEach((unlisten) => unlisten());
      } else {
        unlisteners = cleanup;
      }
    };

    void register();

    return () => {
      cancelled = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [queryClient, selectedSongRef, setPluginDownloads, setSelectedSong]);
};
