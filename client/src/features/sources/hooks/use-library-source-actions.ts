import { getServerFlags } from '@/bridge/server-flags';
import { getSourceEntry } from '@/features/sources/lib/library-source';
import {
  useRescan,
  useSelectFolderSource,
} from '@/features/sources/mutations/use-source-mutations';
import { useJellyfinHealth } from '@/features/sources/queries/use-jellyfin-health';
import { useNavidromeHealth } from '@/features/sources/queries/use-navidrome-health';
import { usePlexHealth } from '@/features/sources/queries/use-plex-health';
import { useConfig } from '@/shared/config/use-config';
import type { LibrarySource } from '@/types/LibrarySource';

const sourceUnavailable = (
  kind: LibrarySource['kind'],
  reachability: Partial<Record<LibrarySource['kind'], boolean>>,
): boolean => reachability[kind] === false;

/**
 * Coordinated source actions used by the sidebar + empty-state. Wraps the
 * `bridge/source` mutations and exposes precomputed booleans for "what's the
 * active source" / "is rescan enabled".
 */
export const useLibrarySourceActions = () => {
  const { data: config } = useConfig();
  const { data: jellyfinHealth } = useJellyfinHealth();
  const { data: navidromeHealth } = useNavidromeHealth();
  const { data: plexHealth } = usePlexHealth();

  const folderMutation = useSelectFolderSource();
  const rescanMutation = useRescan();

  // When the operator pins the library folder (NIGHTINGALE_LIBRARY_PATH), the
  // source is configured server-side and picking one in-app is disabled.
  const { libraryPinned } = getServerFlags();

  const sources = config?.library_sources ?? [];
  const folderEntry = getSourceEntry(config, 'folder');
  const jellyfinEntry = getSourceEntry(config, 'jellyfin');
  const navidromeEntry = getSourceEntry(config, 'navidrome');
  const plexEntry = getSourceEntry(config, 'plex');
  const hasSource = sources.length > 0;

  const isPending = folderMutation.isPending || rescanMutation.isPending;

  // Rescan is safe to fire whenever there's an active source — start_scan()
  // bumps the cancellation generation, so kicking off a new one while one is
  // already running just supersedes the old. The only hard-blocks are: no
  // source at all, or a remote source whose server we know is offline.
  const reachability = {
    jellyfin: jellyfinHealth?.reachable,
    navidrome: navidromeHealth?.reachable,
    plex: plexHealth?.reachable,
  };
  const rescanDisabled =
    !hasSource ||
    rescanMutation.isPending ||
    sources.some((entry) => sourceUnavailable(entry.source.kind, reachability));

  return {
    config,
    sources,
    folderEntry,
    jellyfinEntry,
    navidromeEntry,
    plexEntry,
    jellyfinHealth,
    navidromeHealth,
    plexHealth,
    hasSource,
    libraryPinned,
    selectFolder: () => folderMutation.mutate(),
    rescan: () => rescanMutation.mutate(),
    isPending,
    rescanDisabled,
  };
};
