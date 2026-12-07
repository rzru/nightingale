import { useLibraryFilter } from '@/features/menu/hooks/use-library-filter';
import { SourceIcon } from '@/features/sources/components/source-icon';
import { sourceKindLabel } from '@/features/sources/lib/source-kind';
import { t } from '@/i18n';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { useConfig } from '@/shared/config/use-config';
import { cn } from '@/shared/utils/cn';

export const SourceFilter = ({ focused }: { focused: boolean }) => {
  const { data: config } = useConfig();
  const sources = config?.library_sources ?? [];
  const { source_id, setLibraryFilter } = useLibraryFilter();

  if (sources.length <= 1) {
    return null;
  }

  return (
    <Select
      value={source_id ?? 'all'}
      onValueChange={(value) =>
        setLibraryFilter((current) => ({
          ...current,
          source_id: value === 'all' ? null : value,
        }))
      }
    >
      <SelectTrigger
        data-actions-index="4"
        aria-label={t('library.libraryToolbar.filterBySource')}
        className={cn('w-full min-w-0 2xl:w-44', focused && 'ring-2 ring-primary')}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>{t('library.libraryToolbar.source')}</SelectLabel>
          <SelectItem value="all">{t('library.libraryToolbar.allSources')}</SelectItem>
          {sources.map((entry) => (
            <SelectItem key={entry.id} value={entry.id}>
              <span className="flex min-w-0 items-center gap-2">
                <SourceIcon kind={entry.source.kind} className="size-3.5 shrink-0" />
                <span className="truncate">{sourceKindLabel(entry.source.kind)}</span>
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
};
