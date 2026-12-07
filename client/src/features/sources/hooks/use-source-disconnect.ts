import { useState } from 'react';

import { useRemoveSource } from '@/features/sources/mutations/use-source-mutations';
import type { LibrarySourceEntry } from '@/types/LibrarySourceEntry';

export const useSourceDisconnect = (
  entry: LibrarySourceEntry | null | undefined,
  onDisconnected: () => void,
) => {
  const [confirming, setConfirming] = useState(false);
  const remove = useRemoveSource();

  const begin = () => {
    if (entry) {
      setConfirming(true);
    }
  };
  const cancel = () => setConfirming(false);
  const confirm = () => {
    if (!entry) {
      return;
    }
    remove.mutate(entry.id, {
      onSuccess: () => {
        setConfirming(false);
        onDisconnected();
      },
    });
  };

  return { confirming, begin, cancel, confirm, pending: remove.isPending };
};
