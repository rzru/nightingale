import { useLibraryFilter } from '@/features/menu/hooks/use-library-filter';
import { usePlugins } from '@/features/plugins/queries/use-plugins';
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
  const { data: plugins = [] } = usePlugins();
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
          {sources.map((entry) => {
            let label = sourceKindLabel(entry.source.kind);
            if (entry.source.kind === 'plugin') {
              const pluginId = entry.source.plugin_id;
              label =
                plugins.find((plugin) => plugin.manifest.id === pluginId)?.manifest.name ??
                pluginId;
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
        </SelectGroup>
      </SelectContent>
    </Select>
  );
};
