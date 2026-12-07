import type { AppConfig } from '@/types/AppConfig';
import type { LibrarySource } from '@/types/LibrarySource';
import type { LibrarySourceEntry } from '@/types/LibrarySourceEntry';

const isKind = <K extends LibrarySource['kind']>(
  src: LibrarySource | null | undefined,
  kind: K,
): src is Extract<LibrarySource, { kind: K }> => src?.kind === kind;

export type LibrarySourceEntryOf<K extends LibrarySource['kind']> = LibrarySourceEntry & {
  source: Extract<LibrarySource, { kind: K }>;
};

const isSourceEntryKind = <K extends LibrarySource['kind']>(
  entry: LibrarySourceEntry,
  kind: K,
): entry is LibrarySourceEntryOf<K> => entry.source.kind === kind;

export const getSourceEntry = <K extends LibrarySource['kind']>(
  config: AppConfig | null | undefined,
  kind: K,
): LibrarySourceEntryOf<K> | null => {
  const entry = config?.library_sources.find((candidate) => candidate.source.kind === kind);
  return entry && isSourceEntryKind(entry, kind) ? entry : null;
};

/**
 * Return the first configured source of a kind. Kept for the single-source
 * sidebar health affordances; per-song UI resolves sources by source id.
 */
export const getSource = <K extends LibrarySource['kind']>(
  config: AppConfig | null | undefined,
  kind: K,
): Extract<LibrarySource, { kind: K }> | null => {
  const sources = config?.library_sources.map((entry) => entry.source) ?? [];
  const src = sources.find((source) => source.kind === kind) ?? config?.library_source;

  return isKind(src, kind) ? src : null;
};
