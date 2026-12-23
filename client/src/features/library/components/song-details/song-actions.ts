import {
  AlignLeftIcon,
  AudioLinesIcon,
  ImageIcon,
  LanguagesIcon,
  MicIcon,
  PackageIcon,
  PencilLineIcon,
  RefreshCwIcon,
  ScrollTextIcon,
  TimerIcon,
  Trash2Icon,
  XCircleIcon,
} from 'lucide-react';

import { t, type TranslationKey } from '@/i18n';
import type { Song } from '@/types/Song';

import type { SongStatusInfo } from '../song/song-status';
import type { ActionItemProps } from './action-item';

export type ActionCategoryId = 'timing' | 'analysis' | 'library' | 'prepare' | 'lyrics' | 'danger';

export type ActionCategory = {
  id: ActionCategoryId;
  title: TranslationKey;
  defaultOpen: boolean;
  items: ActionItemProps[];
};

export type SongActionsModel = {
  primary: ActionItemProps[];
  categories: ActionCategory[];
};

function bundleActionCaps(
  song: Song,
  status: SongStatusInfo,
): { canExport: boolean; canViewLyrics: boolean } {
  const isNge = song.path.toLowerCase().endsWith('.nge');
  const ready = status.isReady === true;
  return {
    canExport: ready && !isNge,
    canViewLyrics: ready && isNge,
  };
}

type AnalysisHandler = (fileHash: string) => void | Promise<void>;

type AnalysisHandlers = {
  enqueueOne: AnalysisHandler;
  cancelAnalysisOne: AnalysisHandler;
  deleteSongCache: AnalysisHandler;
  reanalyzeFull: AnalysisHandler;
  reanalyzeTranscript: AnalysisHandler;
  realign: AnalysisHandler;
  reanalyzeForceTranscribe: AnalysisHandler;
  refreshMetadata: (fileHash: string) => Promise<boolean | undefined>;
};

type BuildActionGroupsParams = {
  song: Song;
  status: SongStatusInfo;
  analysisBusy: boolean;
  supportsAnalysisActions: boolean;
  analysis: AnalysisHandlers;
  onEditTiming: () => void;
  onEditLyrics: () => void;
  onChangeLanguage: () => void;
  onExport: () => void;
  onViewLyrics: () => void;
  run: (
    message: string,
    action: () => void | boolean | undefined | Promise<void | boolean | undefined>,
    onFalse?: string,
  ) => () => Promise<void>;
};

const timingAction = (onClick: () => void): ActionItemProps => ({
  icon: TimerIcon,
  title: 'library.songDetails.songActions.editTiming',
  description: 'library.songDetails.songActions.fineTuneLineAndWordTiming',
  badge: 'library.songDetails.songActions.newBadge',
  onClick,
});

const exportAction = (onClick: () => void): ActionItemProps => ({
  icon: PackageIcon,
  title: 'library.songDetails.songActions.exportNge',
  description: 'library.songDetails.songActions.createASingleFileBundleDescription',
  onClick,
});

const category = (
  id: ActionCategoryId,
  title: TranslationKey,
  defaultOpen: boolean,
  items: ActionItemProps[],
): ActionCategory => ({ id, title, defaultOpen, items });

export function buildActionGroups({
  song,
  status,
  analysisBusy,
  supportsAnalysisActions,
  analysis,
  onEditTiming,
  onEditLyrics,
  onChangeLanguage,
  onExport,
  onViewLyrics,
  run,
}: BuildActionGroupsParams): SongActionsModel {
  const primary: ActionItemProps[] = [];
  const categories: ActionCategory[] = [];

  const supportsProvideLyrics = song.transcript_source !== 'Usdx';
  const { canExport, canViewLyrics } = bundleActionCaps(song, status);

  if (status.isReady !== true) {
    const items: ActionItemProps[] = [];
    if (analysisBusy) {
      items.push({
        icon: XCircleIcon,
        title: 'library.songDetails.songActions.cancelAnalysis',
        description: 'library.songDetails.songActions.stopAnalysisAndRemoveThisDescription',
        destructive: true,
        onClick: run(t('library.songActions.analysisCancelled', { title: song.title }), () =>
          analysis.cancelAnalysisOne(song.file_hash),
        ),
      });
    } else {
      items.push({
        icon: AudioLinesIcon,
        title: 'library.songDetails.songActions.analyzeSong',
        description: 'library.songDetails.songActions.prepareLyricsTimingKeyTempoAndStems',
        onClick: () => analysis.enqueueOne(song.file_hash),
      });
    }
    if (supportsProvideLyrics) {
      items.push({
        icon: PencilLineIcon,
        title: 'library.songDetails.songActions.provideLyrics',
        description: 'library.songDetails.songActions.pasteTimedLrcOrLyricsToAlign',
        disabled: analysisBusy,
        onClick: onEditLyrics,
      });
    }
    categories.push(
      category('prepare', 'library.songDetails.actionsSection.categorySetup', true, items),
    );
  }

  if (canViewLyrics) {
    categories.push(
      category('lyrics', 'library.songDetails.actionsSection.categoryLyrics', true, [
        {
          icon: ScrollTextIcon,
          title: 'library.songDetails.songActions.viewLyrics',
          description: 'library.songDetails.songActions.showTheLyricsForThisDescription',
          onClick: onViewLyrics,
        },
      ]),
    );
  }

  if (supportsAnalysisActions) {
    const timingItems: ActionItemProps[] = [timingAction(onEditTiming)];
    const analysisItems: ActionItemProps[] = [];

    if (song.transcript_source === 'Lrc') {
      timingItems.push({
        icon: PencilLineIcon,
        title: 'library.songDetails.songActions.editLyrics',
        description: 'library.songDetails.songActions.replaceOrReTimeTheProvidedLrc',
        onClick: onEditLyrics,
      });
      analysisItems.push({
        icon: AudioLinesIcon,
        title: 'library.songDetails.songActions.analyzeWithAi',
        description: 'library.songDetails.songActions.replaceTheLrcWithAiDescription',
        onClick: run(t('library.songActions.analyzingWithAi', { title: song.title }), () =>
          analysis.reanalyzeFull(song.file_hash),
        ),
      });
    } else {
      timingItems.push({
        icon: PencilLineIcon,
        title: 'library.songDetails.songActions.editLyrics',
        description: 'library.songDetails.songActions.correctTheWordsAndRebuildTheirTiming',
        onClick: onEditLyrics,
      });
      analysisItems.push(
        {
          icon: AlignLeftIcon,
          title: 'library.songDetails.songActions.realign',
          description: 'library.songDetails.songActions.rebuildTimingFromTheCurrentLyrics',
          onClick: run(t('library.songActions.realigning', { title: song.title }), () =>
            analysis.realign(song.file_hash),
          ),
        },
        {
          icon: RefreshCwIcon,
          title: 'library.songDetails.songActions.refetchLyricsAlign',
          description: 'library.songDetails.songActions.fetchFreshLyricsThenRebuildTiming',
          onClick: run(t('library.songActions.refetchingLyrics', { title: song.title }), () =>
            analysis.reanalyzeTranscript(song.file_hash),
          ),
        },
        {
          icon: MicIcon,
          title: 'library.songDetails.songActions.forceTranscribe',
          description: 'library.songDetails.songActions.ignoreOnlineLyricsAndTranscribeTheVocals',
          onClick: run(t('library.songActions.forceTranscribing', { title: song.title }), () =>
            analysis.reanalyzeForceTranscribe(song.file_hash),
          ),
        },
        {
          icon: AudioLinesIcon,
          title: 'library.songDetails.songActions.fullReanalysis',
          description: 'library.songDetails.songActions.recreateStemsLyricsTimingKeyAndTempo',
          onClick: run(t('library.songActions.fullReanalysis', { title: song.title }), () =>
            analysis.reanalyzeFull(song.file_hash),
          ),
        },
      );
    }

    analysisItems.push({
      icon: LanguagesIcon,
      title: 'library.songDetails.songActions.changeLanguage',
      description: 'library.songDetails.songActions.setTheLanguageAndChooseDescription',
      onClick: onChangeLanguage,
    });

    categories.push(
      category('timing', 'library.songDetails.actionsSection.categoryTiming', true, timingItems),
      category(
        'analysis',
        'library.songDetails.actionsSection.categoryAnalysis',
        false,
        analysisItems,
      ),
    );

    const libraryItems: ActionItemProps[] = [];
    if (!song.usdx) {
      libraryItems.push({
        icon: ImageIcon,
        title: 'library.songDetails.songActions.refreshMetadata',
        description: 'library.songDetails.songActions.reloadTitleArtistAlbumDurationDescription',
        onClick: run(
          t('library.songActions.metadataRefreshed', { title: song.title }),
          () => analysis.refreshMetadata(song.file_hash),
          t('library.songActions.nothingToRefresh', { title: song.title }),
        ),
      });
    }
    if (canExport) {
      libraryItems.push(exportAction(onExport));
    }
    categories.push(
      category(
        'library',
        'library.songDetails.actionsSection.categoryLibrary',
        false,
        libraryItems,
      ),
      category('danger', 'library.songDetails.actionsSection.categoryDanger', false, [
        {
          icon: Trash2Icon,
          title: 'library.songDetails.songActions.deleteCache',
          description: 'library.songDetails.songActions.removeEveryGeneratedFileForThisSong',
          destructive: true,
          onClick: run(t('library.songActions.cacheDeleted', { title: song.title }), () =>
            analysis.deleteSongCache(song.file_hash),
          ),
        },
      ]),
    );
  } else if (canExport) {
    primary.push(exportAction(onExport));
  }

  return { primary, categories };
}
