import { RotateCcwIcon, SlidersHorizontalIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { useSongLanguages } from '@/features/library/queries/use-song-languages';
import { getLanguageName } from '@/features/lyrics/lib/languages';
import { useLibraryFilter } from '@/features/menu/hooks/use-library-filter';
import { usePlugins } from '@/features/plugins/queries/use-plugins';
import { SourceIcon } from '@/features/sources/components/source-icon';
import { sourceKindLabel } from '@/features/sources/lib/source-kind';
import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { Field, FieldGroup } from '@/shared/components/ui/field';
import { Label } from '@/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/shared/components/ui/sheet';
import { useConfig } from '@/shared/config/use-config';
import { cn } from '@/shared/utils/cn';

type FilterFieldProps = {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
};

const FilterField = ({ id, label, value, onValueChange, children }: FilterFieldProps) => (
  <Field>
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" className="w-[var(--radix-select-trigger-width)]">
        <SelectGroup>
          <SelectLabel>{label}</SelectLabel>
          {children}
        </SelectGroup>
      </SelectContent>
    </Select>
  </Field>
);

const SourceFilterField = () => {
  const { data: config } = useConfig();
  const { data: plugins = [] } = usePlugins();
  const { source_id, setLibraryFilter } = useLibraryFilter();
  const sources = config?.library_sources ?? [];

  if (sources.length <= 1) {
    return null;
  }

  return (
    <FilterField
      id="library-filter-source"
      label={t('library.libraryToolbar.source')}
      value={source_id ?? 'all'}
      onValueChange={(value) =>
        setLibraryFilter((current) => ({
          ...current,
          source_id: value === 'all' ? null : value,
        }))
      }
    >
      <SelectItem value="all">{t('library.libraryToolbar.allSources')}</SelectItem>
      {sources.map((entry) => {
        let label = sourceKindLabel(entry.source.kind);
        if (entry.source.kind === 'plugin') {
          const pluginId = entry.source.plugin_id;
          label =
            plugins.find((plugin) => plugin.manifest.id === pluginId)?.manifest.name ?? pluginId;
        }
        return (
          <SelectItem key={entry.id} value={entry.id}>
            <span className="flex min-w-0 items-center gap-2">
              <SourceIcon kind={entry.source.kind} className="size-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </span>
          </SelectItem>
        );
      })}
    </FilterField>
  );
};

const LanguageFilterField = () => {
  const { data: languages = [] } = useSongLanguages();
  const { language, setLibraryFilter } = useLibraryFilter();

  return (
    <FilterField
      id="library-filter-language"
      label={t('library.libraryToolbar.language')}
      value={language ?? 'all'}
      onValueChange={(value) =>
        setLibraryFilter((current) => ({
          ...current,
          language: value === 'all' ? null : value,
        }))
      }
    >
      <SelectItem value="all">{t('library.libraryToolbar.allLanguages')}</SelectItem>
      {languages.map((code) => (
        <SelectItem key={code} value={code}>
          {getLanguageName(code)}
        </SelectItem>
      ))}
    </FilterField>
  );
};

export const LibraryFilterSheet = ({ focused }: { focused: boolean }) => {
  const { status, transcript_source, source_id, language, setLibraryFilter } = useLibraryFilter();
  const activeCount = [source_id, status, transcript_source, language].filter(Boolean).length;

  const setFilter = (field: 'status' | 'transcript_source') => (value: string) =>
    setLibraryFilter((current) => ({
      ...current,
      [field]: value === 'all' ? null : value,
    }));

  const clearAll = () =>
    setLibraryFilter((current) => ({
      ...current,
      source_id: null,
      status: null,
      transcript_source: null,
      language: null,
    }));

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className={cn('relative', focused && 'ring-2 ring-primary')}
          data-actions-index="4"
          aria-label={t('library.libraryToolbar.filters')}
          title={t('library.libraryToolbar.filters')}
        >
          <SlidersHorizontalIcon />
          {activeCount > 0 ? (
            <span className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
              {activeCount}
            </span>
          ) : null}
        </Button>
      </SheetTrigger>
      <SheetContent side="right">
        <SheetHeader className="border-b px-5 py-4">
          <div className="flex items-center justify-between gap-3 pr-8">
            <SheetTitle className="text-base">{t('library.filterSheet.title')}</SheetTitle>
            <Button variant="outline" size="sm" disabled={activeCount === 0} onClick={clearAll}>
              <RotateCcwIcon />
              {t('library.filterSheet.clearAll')}
            </Button>
          </div>
        </SheetHeader>
        <FieldGroup className="min-h-0 flex-1 gap-5 overflow-y-auto p-5">
          <SourceFilterField />
          <FilterField
            id="library-filter-status"
            label={t('library.libraryToolbar.status')}
            value={status ?? 'all'}
            onValueChange={setFilter('status')}
          >
            <SelectItem value="all">{t('library.libraryToolbar.allStatuses')}</SelectItem>
            <SelectItem value="not_analyzed">{t('library.libraryToolbar.notAnalyzed')}</SelectItem>
            <SelectItem value="queued">{t('library.libraryToolbar.queued')}</SelectItem>
            <SelectItem value="analyzing">{t('library.libraryToolbar.analyzing')}</SelectItem>
            <SelectItem value="analyzed">{t('library.libraryToolbar.analyzed')}</SelectItem>
            <SelectItem value="failed">{t('library.libraryToolbar.failed')}</SelectItem>
          </FilterField>
          <FilterField
            id="library-filter-type"
            label={t('library.libraryToolbar.type')}
            value={transcript_source ?? 'all'}
            onValueChange={setFilter('transcript_source')}
          >
            <SelectItem value="all">{t('library.libraryToolbar.allTypes')}</SelectItem>
            <SelectItem value="generated">{t('library.libraryToolbar.generated')}</SelectItem>
            <SelectItem value="lyrics">{t('library.libraryToolbar.aiAligned')}</SelectItem>
            <SelectItem value="lrc">LRC</SelectItem>
          </FilterField>
          <LanguageFilterField />
        </FieldGroup>
      </SheetContent>
    </Sheet>
  );
};
