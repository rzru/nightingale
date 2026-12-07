import { RemoteSourceConnectDialog } from '@/features/sources/components/connect';
import { getSourceEntry } from '@/features/sources/lib/library-source';
import {
  useConnectNavidrome,
  useNavidromeLogin,
} from '@/features/sources/mutations/use-source-mutations';
import { t } from '@/i18n';
import { useConfig } from '@/shared/config/use-config';

export const NavidromeConnectDialog = () => {
  const { data: config } = useConfig();
  const loginMutation = useNavidromeLogin();
  const connectMutation = useConnectNavidrome();

  return (
    <RemoteSourceConnectDialog
      config={{
        mode: 'navidrome-connect',
        title: t('sources.navidromeConnect.connectToNavidrome'),
        description: t('sources.navidromeConnect.pointNightingaleAtANavidromeDescription'),
        loginMutation,
        connectMutation,
        currentSource: getSourceEntry(config, 'navidrome'),
      }}
    />
  );
};
