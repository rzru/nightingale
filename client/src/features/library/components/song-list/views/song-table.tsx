import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react';
import { Fragment } from 'react';

import { useBestScoresBySongForActiveProfile } from '@/features/profiles/hooks/use-best-scores-by-song';
import { t } from '@/i18n';
import { Separator } from '@/shared/components/ui/separator';
import { Spinner } from '@/shared/components/ui/spinner';
import { useConfig } from '@/shared/config/use-config';
import { cn } from '@/shared/utils/cn';
import type { Song } from '@/types/Song';
import type { SongSort } from '@/types/SongSort';
import type { SongSortColumn } from '@/types/SongSortColumn';

import { songKey } from '../../song/song-key';
import { SONG_COLUMNS, type SongColumn } from '../song-columns';
import type { SongItemProps, SongListActions } from '../types';
import { SongTableRow } from './song-table-row';

type SongTableProps = {
  songs: Song[];
  sort: readonly SongSort[];
  sortingDisabled: boolean;
  pluginStartIndex: number | null;
  pluginLoading: boolean;
  onSort: (column: SongSortColumn) => void;
  getItemProps: (song: Song, index: number) => SongItemProps;
  actions: SongListActions;
};

type SongTableHeaderProps = {
  column: SongColumn;
  sort: readonly SongSort[];
  sortingDisabled: boolean;
  onSort: (column: SongSortColumn) => void;
};

const SongTableHeader = ({ column, sort, sortingDisabled, onSort }: SongTableHeaderProps) => {
  const sortColumn = column.sortColumn;
  const header =
    column.headerClassName === undefined ? (
      t(column.header)
    ) : (
      <span className={column.headerClassName}>{t(column.header)}</span>
    );
  if (sortColumn === undefined) {
    return <th className={column.thClassName}>{header}</th>;
  }

  const sortIndex = sort.findIndex(({ column: sortedColumn }) => sortedColumn === sortColumn);
  const activeDirection = sortIndex === -1 ? undefined : sort[sortIndex].direction;
  const priority = sortIndex + 1;
  let icon = (
    <ArrowUpDownIcon className="size-3 shrink-0 translate-y-px opacity-40" aria-hidden="true" />
  );
  if (activeDirection === 'ascending') {
    icon = <ArrowUpIcon className="size-3 shrink-0 translate-y-px" aria-hidden="true" />;
  } else if (activeDirection === 'descending') {
    icon = <ArrowDownIcon className="size-3 shrink-0 translate-y-px" aria-hidden="true" />;
  }

  return (
    <th className={column.thClassName} aria-sort={sortIndex === 0 ? activeDirection : undefined}>
      <button
        type="button"
        disabled={sortingDisabled}
        className={cn(
          'flex w-full items-center gap-0.5 text-left outline-none hover:text-foreground focus-visible:text-foreground disabled:cursor-wait',
          column.id === 'status' && 'justify-end',
        )}
        onClick={() => onSort(sortColumn)}
      >
        {header}
        <span className="inline-flex items-start" aria-hidden="true">
          {icon}
          {activeDirection && (
            <sup className="-ml-0.5 text-[0.45rem] leading-none tabular-nums">{priority}</sup>
          )}
        </span>
        {activeDirection && (
          <span className="sr-only">
            {t('library.songList.songTable.sortedValue1PriorityValue2', {
              value1: activeDirection,
              value2: priority,
            })}
          </span>
        )}
      </button>
    </th>
  );
};

export const SongTable = ({
  songs,
  sort,
  sortingDisabled,
  pluginStartIndex,
  pluginLoading,
  onSort,
  getItemProps,
  actions,
}: SongTableProps) => {
  const bestScores = useBestScoresBySongForActiveProfile();
  const { data: config } = useConfig();
  const hasPluginSongs = songs.some((song) => song.origin.kind === 'plugin');
  const columns =
    (config?.library_sources.length ?? 0) > 1 || hasPluginSongs
      ? SONG_COLUMNS
      : SONG_COLUMNS.filter((column) => column.id !== 'source');

  return (
    <table className="w-full border-separate border-spacing-0 text-xs">
      <thead className="song-table-header">
        <tr className="text-left text-muted-foreground">
          {columns.map((column) => (
            <SongTableHeader
              key={column.id}
              column={column}
              sort={sort}
              sortingDisabled={sortingDisabled}
              onSort={onSort}
            />
          ))}
        </tr>
      </thead>
      <tbody>
        {songs.map((song, index) => (
          <Fragment key={songKey(song)}>
            {pluginStartIndex !== null && index === pluginStartIndex && index > 0 ? (
              <tr aria-hidden="true">
                <td colSpan={columns.length} className="px-2 py-2">
                  <Separator />
                </td>
              </tr>
            ) : null}
            <SongTableRow
              {...getItemProps(song, index)}
              actions={actions}
              columns={columns}
              bestScore={bestScores.get(song.file_hash)}
            />
          </Fragment>
        ))}
        {pluginLoading ? (
          <>
            {pluginStartIndex !== null && pluginStartIndex > 0 ? (
              <tr aria-hidden="true">
                <td colSpan={columns.length} className="px-2 py-2">
                  <Separator />
                </td>
              </tr>
            ) : null}
            <tr>
              <td colSpan={columns.length} className="px-2 py-3 text-muted-foreground">
                <span className="flex items-center gap-2 text-xs">
                  <Spinner className="size-3.5" />
                  {t('plugins.searching')}
                </span>
              </td>
            </tr>
          </>
        ) : null}
      </tbody>
    </table>
  );
};
