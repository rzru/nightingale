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

export const SourceLabel = ({ song, className }: { song: Song; className?: string }) => {
  const { data: config } = useConfig();
  if ((config?.library_sources.length ?? 0) <= 1) {
    return null;
  }

  const kind = sourceKind(song, config);

  return (
    <span className={cn('flex min-w-0 items-center gap-1.5', className)}>
      <SourceIcon kind={kind} className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">{sourceKindLabel(kind)}</span>
    </span>
  );
};
