import { atom } from 'jotai';

export type PluginDownloadStatus = {
  pct: number | null;
};

export const pluginDownloadsAtom = atom<Record<string, PluginDownloadStatus>>({});

export const pluginDownloadKey = (pluginId: string, refId: string): string =>
  `${pluginId}:${refId}`;
