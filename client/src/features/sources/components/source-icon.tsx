import { Disc3Icon, FolderIcon, PuzzleIcon } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';

import { JellyfinIcon } from '@/shared/components/icons/jellyfin';
import { PlexIcon } from '@/shared/components/icons/plex';
import type { LibrarySource } from '@/types/LibrarySource';

type IconProps = SVGProps<SVGSVGElement>;

const SOURCE_ICONS: Record<LibrarySource['kind'], ComponentType<IconProps>> = {
  folder: FolderIcon,
  jellyfin: JellyfinIcon,
  navidrome: Disc3Icon,
  plex: PlexIcon,
  plugin: PuzzleIcon,
};

export const SourceIcon = ({ kind, ...props }: IconProps & { kind: LibrarySource['kind'] }) => {
  const Icon = SOURCE_ICONS[kind];
  return <Icon {...props} />;
};
