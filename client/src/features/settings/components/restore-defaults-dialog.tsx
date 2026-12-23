import { useDialog } from '@/features/menu/hooks/use-dialog';
import { useDialogNav } from '@/features/menu/hooks/use-dialog-nav';
import { DEFAULTS } from '@/features/settings/components/constants';
import { useSettingsResetVersion } from '@/features/settings/hooks/use-settings-reset';
import { t } from '@/i18n';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog';
import { useConfigMutation } from '@/shared/config/use-config-mutation';
import { cn } from '@/shared/utils/cn';

const RING = 'ring-2 ring-primary';
const NO_FOCUS_RING = 'focus-visible:ring-0 focus-visible:border-transparent';

const focusClass = (open: boolean, focusedIndex: number, index: number): string =>
  cn(NO_FOCUS_RING, open && focusedIndex === index && RING);

export const RestoreDefaultsDialog = () => {
  const { mode, close } = useDialog();
  const open = mode === 'restore-defaults';
  const { mutate, isPending } = useConfigMutation();
  const [, setResetVersion] = useSettingsResetVersion();

  const restoreDefaults = () => {
    if (isPending) {
      return;
    }
    mutate(DEFAULTS, {
      onSuccess: () => setResetVersion((version) => version + 1),
    });
  };

  const { focusedIndex } = useDialogNav({
    open,
    itemCount: 2,
    onBack: close,
    onConfirm: (index) => {
      if (index === 0) {
        close();
        return;
      }
      restoreDefaults();
      close();
    },
  });

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          close();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('settings.restoreDefaultsConfirm.title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('settings.restoreDefaultsConfirm.description')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={close} className={focusClass(open, focusedIndex, 0)}>
            {t('common.actions.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isPending}
            onClick={() => {
              restoreDefaults();
              close();
            }}
            className={focusClass(open, focusedIndex, 1)}
          >
            {t('settings.restoreDefaults')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
