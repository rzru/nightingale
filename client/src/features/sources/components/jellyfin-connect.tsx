import { RemoteSourceConnectDialog } from '@/features/sources/components/connect';
import { getSourceEntry } from '@/features/sources/lib/library-source';
import {
  useConnectJellyfin,
  useJellyfinLogin,
} from '@/features/sources/mutations/use-source-mutations';
import { t } from '@/i18n';
import { useConfig } from '@/shared/config/use-config';

export const JellyfinConnectDialog = () => {
  const { data: config } = useConfig();
  const loginMutation = useJellyfinLogin();
  const connectMutation = useConnectJellyfin();

  return (
    <RemoteSourceConnectDialog
      config={{
        mode: 'jellyfin-connect',
        title: t('sources.jellyfinConnect.connectToJellyfin'),
        description: t('sources.jellyfinConnect.pointNightingaleAtAJellyfinDescription'),
        loginMutation,
        connectMutation,
        currentSource: getSourceEntry(config, 'jellyfin'),
        selection: {
          label: 'sources.jellyfinConnect.librariesToImport',
          emptyMessage: 'sources.jellyfinConnect.thisServerDidnTReportDescription',
          getItems: (login) =>
            login.libraries.map((library) => ({ id: library.id, label: library.name })),
        },
      }}
    />
  );
};
