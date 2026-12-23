import { ChevronDownIcon, TrophyIcon } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';

import { exportSongNge } from '@/bridge/playback';
import { useAnalysis } from '@/features/library/hooks/use-analysis';
import { usePluginSongActions } from '@/features/library/hooks/use-plugin-song-actions';
import { isRemotePluginSong } from '@/features/library/lib/plugin-song';
import { useDialog } from '@/features/menu/hooks/use-dialog';
import { useProfiles } from '@/features/profiles/queries/use-profiles';
import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/shared/components/ui/collapsible';
import { Separator } from '@/shared/components/ui/separator';
import type { Song } from '@/types/Song';

import type { SongStatusInfo } from '../song/song-status';
import { ActionItem } from './action-item';
import { buildActionGroups } from './song-actions';

type ActionsSectionProps = {
  song: Song;
  status: SongStatusInfo;
  analysisBusy: boolean;
  supportsAnalysisActions: boolean;
};

const OPEN_CATEGORIES_STORAGE_KEY = 'nightingale.songActions.openCategories';
const openCategoriesSchema = z.record(z.string(), z.boolean());

const loadOpenCategories = (): Record<string, boolean> => {
  try {
    const raw = window.localStorage.getItem(OPEN_CATEGORIES_STORAGE_KEY);
    if (raw === null) {
      return {};
    }
    const parsed = openCategoriesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
};

const run =
  (
    message: string,
    action: () => void | boolean | undefined | Promise<void | boolean | undefined>,
    onFalse?: string,
  ) =>
  async (): Promise<void> => {
    const result = await action();
    toast.info(
      result === false && typeof onFalse === 'string' && onFalse !== '' ? onFalse : message,
    );
  };

export const ActionsSection = ({
  song,
  status,
  analysisBusy,
  supportsAnalysisActions,
}: ActionsSectionProps) => {
  const navigate = useNavigate();
  const { setMode } = useDialog();
  const analysis = useAnalysis();
  const { analyze: analyzePluginSong, openLyrics: openPluginLyrics } = usePluginSongActions();
  const remotePluginSong = isRemotePluginSong(song);
  const { data: profiles } = useProfiles();
  const hasScores = profiles?.scores.some((score) => score.song_hash === song.file_hash) ?? false;
  const [openCategories, setOpenCategories] = useState(loadOpenCategories);

  const setCategoryOpen = (id: string, open: boolean): void => {
    const next = { ...openCategories, [id]: open };
    setOpenCategories(next);
    try {
      window.localStorage.setItem(OPEN_CATEGORIES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* Persisting UI state is best-effort when storage is unavailable. */
    }
  };

  const onExport = async (): Promise<void> => {
    try {
      const result = await exportSongNge(song.file_hash);
      if (result?.delivery === 'filesystem') {
        toast.success(t('library.songActions.exported', { title: song.title }), {
          description: result.path,
        });
      } else if (result !== undefined) {
        toast.success(t('library.songActions.exported', { title: song.title }));
      }
    } catch (error) {
      toast.error(
        t('library.songActions.exportFailed', {
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  };

  const { primary, categories } = buildActionGroups({
    song,
    status,
    analysisBusy,
    supportsAnalysisActions,
    analysis: remotePluginSong
      ? { ...analysis, enqueueOne: () => analyzePluginSong(song) }
      : analysis,
    onEditTiming: () => {
      void navigate(`/timing/${song.file_hash}`, { state: { song } });
    },
    onEditLyrics: () => {
      if (remotePluginSong) {
        void openPluginLyrics(song);
      } else {
        setMode({ mode: 'edit-lyrics', song });
      }
    },
    onChangeLanguage: () => setMode({ mode: 'language', song }),
    onExport: () => {
      void onExport();
    },
    onViewLyrics: () => setMode({ mode: 'view-lyrics', song }),
    run,
  });

  const primaryItems = hasScores
    ? [
        {
          icon: TrophyIcon,
          title: 'library.songDetails.actionsSection.leaderboard' as const,
          description:
            'library.songDetails.actionsSection.viewTheBestScoreFromEachProfile' as const,
          onClick: () => setMode({ mode: 'song-leaderboard', song }),
        },
        ...primary,
      ]
    : primary;

  return (
    <section className="px-2 py-4" aria-label={t('common.actions.label')}>
      <div className="flex flex-col gap-1">
        {primaryItems.map((item) => (
          <ActionItem key={item.title} {...item} />
        ))}
        {primaryItems.length > 0 && categories.length > 0 ? <Separator className="my-1" /> : null}
        {categories.map((entry) => {
          const open = openCategories[entry.id] ?? entry.defaultOpen;
          return (
            <Collapsible
              key={`${song.file_hash}:${entry.id}`}
              open={open}
              onOpenChange={(next) => setCategoryOpen(entry.id, next)}
              className="group/collapsible"
            >
              <div className="flex items-center gap-2 px-2 py-1">
                <span className="text-[0.65rem] font-semibold tracking-wider text-muted-foreground uppercase">
                  {t(entry.title)}
                </span>
                <span className="h-px flex-1 bg-border" aria-hidden />
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="text-muted-foreground hover:text-foreground"
                    aria-label={t(
                      open
                        ? 'library.songDetails.actionsSection.collapseCategory'
                        : 'library.songDetails.actionsSection.expandCategory',
                      { value1: t(entry.title) },
                    )}
                    title={t(entry.title)}
                  >
                    <ChevronDownIcon
                      className="size-3.5 transition-transform group-data-[state=open]/collapsible:rotate-180"
                      aria-hidden
                    />
                  </Button>
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent className="mt-1 flex flex-col gap-1">
                {entry.items.map((item) => (
                  <ActionItem key={item.title} {...item} />
                ))}
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </div>
    </section>
  );
};
