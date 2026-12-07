import { t } from '@/i18n';
import type { LibrarySource } from '@/types/LibrarySource';

const LABELS: Record<LibrarySource['kind'], () => string> = {
  folder: () => t('sources.kind.folder'),
  jellyfin: () => 'Jellyfin',
  navidrome: () => 'Navidrome',
  plex: () => 'Plex',
};

export const sourceKindLabel = (kind: LibrarySource['kind']): string => LABELS[kind]();
