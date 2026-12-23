import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { saveTranscriptTiming } from '@/bridge/lyrics';
import { t } from '@/i18n';
import { ANALYSIS_QUEUE, LYRICS, MENU, SONGS, SONGS_META } from '@/shared/query-keys';
import type { Segment } from '@/types/Transcript';

const LYRICS_QUERY_KEYS = [LYRICS, MENU, SONGS, SONGS_META, ANALYSIS_QUEUE];

export type SaveTranscriptTimingInput = {
  hash: string;
  segments: Segment[];
  title: string;
};

export const useSaveTranscriptTimingMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ hash, segments }: SaveTranscriptTimingInput) => {
      await saveTranscriptTiming(hash, segments);
    },
    onSuccess: () => {
      toast.success(t('timingEditor.saved'));
      for (const key of LYRICS_QUERY_KEYS) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
    onError: (error: Error) => {
      toast.error(t('timingEditor.saveError', { value1: error.message }));
    },
  });
};
