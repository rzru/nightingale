import { usePlugins } from '@/features/plugins/queries/use-plugins';
import { SourceIcon } from '@/features/sources/components/source-icon';
import { sourceKindLabel } from '@/features/sources/lib/source-kind';
import { useConfig } from '@/shared/config/use-config';
import { cn } from '@/shared/utils/cn';
import type { LibrarySource } from '@/types/LibrarySource';
import type { Song } from '@/types/Song';

const sourceKind = (
  song: Song,
  config: ReturnType<typeof useConfig>['data'],
): LibrarySource['kind'] => {
  const entry = config?.library_sources.find((candidate) => candidate.id === song.source_id);
  if (entry) {
    return entry.source.kind;
  }
  return song.origin.kind === 'local_file' ? 'folder' : song.origin.kind;
};

const pluginIdFor = (song: Song, config: ReturnType<typeof useConfig>['data']): string | null => {
  const entry = config?.library_sources.find((candidate) => candidate.id === song.source_id);
  if (entry?.source.kind === 'plugin') {
    return entry.source.plugin_id;
  }
  if (song.origin.kind === 'plugin') {
    return song.origin.plugin_id;
  }
  return null;
};

const hideSourceLabel = (
  config: ReturnType<typeof useConfig>['data'],
  pluginId: string | null,
): boolean => (config?.library_sources.length ?? 0) <= 1 && pluginId === null;

const pluginLabel = (
  plugins: ReturnType<typeof usePlugins>['data'],
  pluginId: string | null,
): string | null => {
  if (pluginId === null) {
    return null;
  }
  const match = plugins?.find((plugin) => plugin.manifest.id === pluginId);
  return match?.manifest.name ?? pluginId;
};

export const SourceLabel = ({ song, className }: { song: Song; className?: string }) => {
  const { data: config } = useConfig();
  const { data: plugins } = usePlugins();
  const pluginId = pluginIdFor(song, config);
  if (hideSourceLabel(config, pluginId)) {
    return null;
  }
  const kind = sourceKind(song, config);
  const label = pluginLabel(plugins, pluginId) ?? sourceKindLabel(kind);
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5', className)}>
      <SourceIcon kind={kind} className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">{label}</span>
    </span>
  );
};
