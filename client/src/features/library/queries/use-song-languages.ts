import { useQuery } from '@tanstack/react-query';

import { loadDistinctLanguages } from '@/bridge/songs';
import { SONG_LANGUAGES } from '@/shared/query-keys';

export const useSongLanguages = () => {
  return useQuery({
    queryKey: SONG_LANGUAGES,
    queryFn: loadDistinctLanguages,
  });
};
