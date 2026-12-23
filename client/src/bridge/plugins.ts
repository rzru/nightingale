import { open } from '@tauri-apps/plugin-dialog';
import { z } from 'zod';

import { t } from '@/i18n';
import type { PluginDescriptor } from '@/types/PluginDescriptor';
import type { PluginDownloadFinished } from '@/types/PluginDownloadFinished';
import type { PluginDownloadProgress } from '@/types/PluginDownloadProgress';
import type { PluginSettingSchema } from '@/types/PluginSettingSchema';
import type { PluginSettingType } from '@/types/PluginSettingType';
import type { RemoteSearchResult } from '@/types/RemoteSearchResult';
import type { Song } from '@/types/Song';

import { invoke, isTauri, listen } from './runtime';
import { songSchema } from './schemas';

const nullableString = z.string().nullable();

const pluginSettingTypeSchema = z.enum([
  'string',
  'secret',
  'number',
  'boolean',
  'select',
]) satisfies z.ZodType<PluginSettingType>;

const pluginSettingSchemaSchema = z.object({
  key: z.string(),
  type: pluginSettingTypeSchema,
  label: z.string(),
  required: z.boolean(),
  min: z.number().optional(),
  max: z.number().optional(),
  default: z.unknown().optional(),
  options: z.array(z.string()).optional(),
}) satisfies z.ZodType<PluginSettingSchema>;

const pluginManifestSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  executable: z.string(),
  args: z.array(z.string()),
  capabilities: z.array(z.string()),
  settings: z.array(pluginSettingSchemaSchema),
});

const pluginDescriptorSchema = z.object({
  manifest: pluginManifestSchema,
  connected: z.boolean(),
  health: nullableString,
}) satisfies z.ZodType<PluginDescriptor>;

const remoteSearchResultSchema = z.object({
  ref_id: z.string(),
  title: z.string(),
  artist: z.string(),
  album: nullableString,
  genre: nullableString,
  duration_secs: z.number(),
  is_video: z.boolean(),
  cover_url: nullableString,
  container: nullableString,
}) satisfies z.ZodType<RemoteSearchResult>;

const pluginConfigResponseSchema = z.object({
  config: z.record(z.string(), z.unknown()),
});

const pluginDownloadProgressSchema = z.object({
  plugin_id: z.string(),
  ref_id: z.string(),
  file_hash: z.string(),
  pct: z.number(),
}) satisfies z.ZodType<PluginDownloadProgress>;

const pluginDownloadFinishedSchema = z.object({
  plugin_id: z.string(),
  ref_id: z.string(),
  file_hash: z.string(),
  error: nullableString,
}) satisfies z.ZodType<PluginDownloadFinished>;

export const selectPluginFolderPath = async (): Promise<string | undefined> => {
  if (!isTauri) {
    const input = window.prompt(t('plugins.addPathPrompt'), '');
    if (typeof input !== 'string' || input === '') {
      return undefined;
    }
    const trimmed = input.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  const folder = await open({ directory: true, multiple: false });
  return typeof folder === 'string' && folder !== '' ? folder : undefined;
};

export const listPlugins = async (): Promise<PluginDescriptor[]> => {
  const value = await invoke<unknown>('list_plugins');
  return z.array(pluginDescriptorSchema).parse(value);
};

export const addPlugin = async (path: string): Promise<PluginDescriptor> => {
  const value = await invoke<unknown>('add_plugin', { path });
  return pluginDescriptorSchema.parse(value);
};

export const removePlugin = async (pluginId: string): Promise<void> => {
  await invoke<void>('remove_plugin', { pluginId });
};

export const getPluginConfig = async (pluginId: string): Promise<Record<string, unknown>> => {
  const value = await invoke<unknown>('get_plugin_config', { pluginId });
  return pluginConfigResponseSchema.parse(value).config;
};

export const setPluginConfig = async (
  pluginId: string,
  config: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  const value = await invoke<unknown>('set_plugin_config', { pluginId, config });
  return pluginConfigResponseSchema.parse(value).config;
};

export const pluginSearch = async (
  pluginId: string,
  query: string,
  limit = 25,
): Promise<RemoteSearchResult[]> => {
  const value = await invoke<unknown>('plugin_search', { pluginId, query, limit });
  const parsed = z.object({ results: z.array(remoteSearchResultSchema) }).parse(value);
  return parsed.results;
};

export const pluginResolve = async (pluginId: string, refId: string): Promise<Song> => {
  const value = await invoke<unknown>('plugin_resolve', { pluginId, refId });
  return songSchema.parse(value);
};

export const getPluginSong = async (pluginId: string, refId: string): Promise<Song | null> => {
  const value = await invoke<unknown>('plugin_song', { pluginId, refId });
  return value === null ? null : songSchema.parse(value);
};

export const pluginDownload = async (
  pluginId: string,
  refId: string,
): Promise<{ file_hash: string }> => {
  const value = await invoke<unknown>('plugin_download', { pluginId, refId });
  return z.object({ file_hash: z.string() }).parse(value);
};

export const onPluginsChanged = async (cb: () => void): Promise<() => void> => {
  return await listen<unknown>('plugins-changed', () => cb());
};

export const onPluginDownloadProgress = async (
  cb: (payload: PluginDownloadProgress) => void,
): Promise<() => void> => {
  return await listen<unknown>('plugin-download-progress', ({ payload }) =>
    cb(pluginDownloadProgressSchema.parse(payload)),
  );
};

export const onPluginDownloadDone = async (
  cb: (payload: PluginDownloadFinished) => void,
): Promise<() => void> => {
  return await listen<unknown>('plugin-download-done', ({ payload }) =>
    cb(pluginDownloadFinishedSchema.parse(payload)),
  );
};

export const onPluginDownloadFailed = async (
  cb: (payload: PluginDownloadFinished) => void,
): Promise<() => void> => {
  return await listen<unknown>('plugin-download-failed', ({ payload }) =>
    cb(pluginDownloadFinishedSchema.parse(payload)),
  );
};
