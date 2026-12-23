import { MusicIcon, VideoIcon } from 'lucide-react';

import { convertFileSrc } from '@/bridge/media';
import { cn } from '@/shared/utils/cn';
import type { Song } from '@/types/Song';

type AlbumArtProps = {
  song: Song;
  className?: string;
  fallbackIconClassName?: string;
  showVideoBadge?: boolean;
  lazy?: boolean;
};

const coverSource = (song: Song): string | null => {
  if (typeof song.album_art_path === 'string' && song.album_art_path !== '') {
    return convertFileSrc(song.album_art_path);
  }
  if (
    song.origin.kind === 'plugin' &&
    typeof song.origin.cover_tag === 'string' &&
    /^https?:\/\//.test(song.origin.cover_tag)
  ) {
    return song.origin.cover_tag;
  }
  return null;
};

export function AlbumArt({
  song,
  className,
  fallbackIconClassName,
  showVideoBadge,
  lazy = true,
}: AlbumArtProps) {
  const source = coverSource(song);
  return (
    <div
      className={cn('relative shrink-0 overflow-hidden bg-muted text-muted-foreground', className)}
    >
      {source !== null ? (
        <img
          src={source}
          alt=""
          loading={lazy ? 'lazy' : undefined}
          decoding={lazy ? 'async' : undefined}
          referrerPolicy="no-referrer"
          className="size-full object-cover"
        />
      ) : (
        <MusicIcon
          className={cn('absolute inset-0 m-auto', fallbackIconClassName)}
          aria-hidden="true"
        />
      )}
      {showVideoBadge === true && song.is_video ? (
        <VideoIcon className="absolute right-1 bottom-1 size-3 rounded-sm bg-background/85 p-0.5" />
      ) : null}
    </div>
  );
}
