import type { Song } from '@/types/Song';

import type { PluginSearchItem } from '../use-plugin-search';

const remotePluginId = (song: Song): string | null =>
  song.origin.kind === 'plugin' && song.file_hash === '' ? song.origin.plugin_id : null;

export const isRemotePluginSong = (song: Song): boolean => remotePluginId(song) !== null;

export const pluginSearchItemToSong = (item: PluginSearchItem, sourceId: string | null): Song => ({
  path: '',
  file_hash: '',
  source_id: sourceId,
  title: item.title,
  artist: item.artist,
  album: item.album ?? '',
  genre: item.genre,
  duration_secs: item.duration_secs,
  album_art_path: null,
  is_analyzed: false,
  language: null,
  transcript_source: null,
  key: null,
  override_key: null,
  tempo: 1,
  key_offset: 0,
  is_video: item.is_video,
  usdx: null,
  origin: {
    kind: 'plugin',
    plugin_id: item.plugin_id,
    ref_id: item.ref_id,
    container: item.container,
    cover_tag: item.cover_url,
  },
  no_stems: false,
});
