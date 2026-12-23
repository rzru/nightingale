import type { Song } from '@/types/Song';

/**
 * A selection identity that survives the analyzer's file_hash rekey.
 *
 * Remote songs are scanned with a placeholder file_hash that flips to the real
 * Blake3 once analysis materialises the file, so tracking by file_hash loses the
 * row mid-analysis. `origin.item_id` is stable across that rekey; local paths are
 * unique even when duplicate files share a hash. The source id keeps identical
 * provider item ids from two servers as separate rows.
 */
export const songKey = (song: Song): string => {
  const source = song.source_id ?? 'legacy';
  if (song.origin.kind === 'plugin') {
    return `${source}:plugin:${song.origin.plugin_id}:${song.origin.ref_id}`;
  }
  return 'item_id' in song.origin
    ? `${source}:${song.origin.kind}:${song.origin.item_id}`
    : `${source}:${song.path}`;
};
