import { Grid2X2Icon, ListIcon, ListMusicIcon, XIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { useSearch } from '@/features/menu/hooks/use-search';
import { useMenuFocus } from '@/features/menu/providers/menu-focus-context';
import { t, tp } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { SidebarTrigger } from '@/shared/components/ui/sidebar';
import { cn } from '@/shared/utils/cn';

import { BulkActionsMenu } from './bulk-actions-menu';
import { LibraryFilterSheet } from './library-filter-sheet';

const DEBOUNCE_MS = 500;
export type SongListView = 'table' | 'grid';

type LibraryToolbarProps = {
  view: SongListView;
  queueCount: number;
  onOpenQueue: () => void;
  onViewChange: (view: SongListView) => void;
  isSavingView?: boolean;
};

export const LibraryToolbar = ({
  view,
  queueCount,
  onOpenQueue,
  onViewChange,
  isSavingView,
}: LibraryToolbarProps) => {
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const { search, setSearch } = useSearch();
  const { focus } = useMenuFocus();
  const isActionFocused = (index: number) =>
    focus.active &&
    focus.panel === 'songList' &&
    focus.actionsFocused &&
    focus.actionsIndex === index;

  // The field is uncontrolled so typing never waits on the debounce, but a
  // reset of `search` from elsewhere (picking a new source) still has to clear it.
  useEffect(() => {
    if (search !== '' || inputRef.current === null) {
      return;
    }
    clearTimeout(timerRef.current);
    inputRef.current.value = '';
  }, [search]);

  const handleChange = (value: string) => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setSearch(value), DEBOUNCE_MS);
  };

  const handleClear = () => {
    clearTimeout(timerRef.current);
    if (inputRef.current !== null) {
      inputRef.current.value = '';
    }
    setSearch('');
    inputRef.current?.focus();
  };

  return (
    <div className="grid w-full grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex min-w-0 items-center gap-2">
        <SidebarTrigger variant="outline" size="icon" className="shrink-0 md:hidden" />
        <div className="relative min-w-0 flex-1">
          <Input
            ref={inputRef}
            defaultValue={search}
            onChange={({ target: { value } }) => handleChange(value)}
            className="peer pr-7"
            placeholder={t('library.libraryToolbar.searchSongs')}
            aria-label={t('library.libraryToolbar.searchSongs')}
          />
          <Button
            variant="ghost"
            size="icon-xs"
            className="absolute top-1/2 right-1 -translate-y-1/2 peer-placeholder-shown:invisible"
            onClick={handleClear}
            aria-label={t('remote.queue.clearSearch')}
            title={t('remote.queue.clearSearch')}
          >
            <XIcon />
          </Button>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2">
        <Button
          variant="outline"
          size="icon"
          className={cn('relative', isActionFocused(0) && 'ring-2 ring-primary')}
          data-actions-index="0"
          onClick={onOpenQueue}
          aria-label={tp('library.toolbar.openQueue', queueCount)}
          title={t('library.libraryToolbar.playbackQueue')}
        >
          <ListMusicIcon />
          {queueCount > 0 ? (
            <span className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
              {queueCount}
            </span>
          ) : null}
        </Button>
        <LibraryFilterSheet focused={isActionFocused(4)} />
        <BulkActionsMenu />
        <fieldset
          className="flex shrink-0 rounded-md border bg-input/20 p-0.5"
          aria-label={t('library.libraryToolbar.songListView')}
        >
          <Button
            variant={view === 'table' ? 'secondary' : 'ghost'}
            size="icon-sm"
            className={cn(isActionFocused(2) && 'ring-2 ring-primary')}
            data-actions-index="2"
            disabled={isSavingView}
            onClick={() => onViewChange('table')}
            aria-label={t('library.libraryToolbar.tableView')}
            aria-pressed={view === 'table'}
            title={t('library.libraryToolbar.tableView')}
          >
            <ListIcon />
          </Button>
          <Button
            variant={view === 'grid' ? 'secondary' : 'ghost'}
            size="icon-sm"
            className={cn(isActionFocused(3) && 'ring-2 ring-primary')}
            data-actions-index="3"
            disabled={isSavingView}
            onClick={() => onViewChange('grid')}
            aria-label={t('library.libraryToolbar.cardGridView')}
            aria-pressed={view === 'grid'}
            title={t('library.libraryToolbar.cardGridView')}
          >
            <Grid2X2Icon />
          </Button>
        </fieldset>
      </div>
    </div>
  );
};
