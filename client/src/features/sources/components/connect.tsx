import type { UseMutationResult } from '@tanstack/react-query';
import { CheckCircle2Icon, Loader2Icon, XCircleIcon } from 'lucide-react';
import { useState, type ChangeEvent, type ReactNode } from 'react';
import { toast } from 'sonner';

import { useDialog } from '@/features/menu/hooks/use-dialog';
import {
  SourceDialogFooter,
  SourceDisconnectWarning,
  type SourceFooterAction,
} from '@/features/sources/components/source-disconnect';
import { useSourceDisconnect } from '@/features/sources/hooks/use-source-disconnect';
import { t, type TranslationKey } from '@/i18n';
import { Checkbox } from '@/shared/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Field, FieldGroup } from '@/shared/components/ui/field';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Separator } from '@/shared/components/ui/separator';
import type { LibrarySourceEntry } from '@/types/LibrarySourceEntry';

// The desktop bridge rejects with the command's error string, not an `Error`.
const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const normaliseUrl = (raw: string) => raw.trim().replace(/\/+$/, '');

type RemoteSourceForm = {
  baseUrl: string;
  username: string;
  password: string;
};

const EMPTY_FORM: RemoteSourceForm = { baseUrl: '', username: '', password: '' };

const REMOTE_FIELDS = {
  'jellyfin-connect': {
    urlInputId: 'jelly-url',
    urlPlaceholder: 'https://jellyfin.example.com',
    usernameInputId: 'jelly-user',
    passwordInputId: 'jelly-pass',
  },
  'navidrome-connect': {
    urlInputId: 'navi-url',
    urlPlaceholder: 'https://navidrome.example.com',
    usernameInputId: 'navi-user',
    passwordInputId: 'navi-pass',
  },
} as const;

const formForSource = (entry: LibrarySourceEntry | null | undefined): RemoteSourceForm => {
  if (entry?.source.kind === 'jellyfin') {
    return {
      baseUrl: entry.source.base_url,
      username: entry.source.username,
      password: '',
    };
  }
  if (entry?.source.kind === 'navidrome') {
    return {
      baseUrl: entry.source.base_url,
      username: entry.source.username,
      password: entry.source.password,
    };
  }
  return EMPTY_FORM;
};

const librariesForSource = (entry: LibrarySourceEntry | null | undefined): string[] =>
  entry?.source.kind === 'jellyfin' ? entry.source.library_ids : [];

type RemoteLoginResult = {
  server_name?: string | null;
  server_url: string;
};

type SelectableItem = { id: string; label: string };

const reachedHostName = (login: RemoteLoginResult | undefined): string | null | undefined =>
  login?.server_name ?? login?.server_url;

type ConnectVariables = RemoteSourceForm & { selectedIds: string[] };

const formReady = (form: RemoteSourceForm): boolean =>
  [form.baseUrl.trim(), form.username.trim(), form.password].every((value) => value.length > 0);

const selectionIsReady = (required: boolean, selectedIds: readonly string[]): boolean =>
  !required || selectedIds.length > 0;

type RemoteTestState = {
  icon: ReactNode;
  tooltip: string;
};

const remoteTestState = (
  pending: boolean,
  error: string | null,
  success: boolean,
  reachedHost: string | null | undefined,
): RemoteTestState => {
  if (pending) {
    return {
      icon: <Loader2Icon className="size-4 animate-spin" />,
      tooltip: t('sources.connection.testing'),
    };
  }
  if (error !== null) {
    return {
      icon: <XCircleIcon className="size-4 text-destructive" />,
      tooltip: t('sources.connection.reachError', { error }),
    };
  }
  if (success && typeof reachedHost === 'string' && reachedHost !== '') {
    return {
      icon: <CheckCircle2Icon className="size-4 text-chart-3" />,
      tooltip: t('sources.connection.reached', { host: reachedHost }),
    };
  }
  return { icon: null, tooltip: t('sources.connection.test') };
};

const RemoteCurrentSource = ({
  currentSource,
  confirming,
}: {
  currentSource: LibrarySourceEntry | null | undefined;
  confirming: boolean;
}) => {
  if (!currentSource) {
    return null;
  }
  return (
    <>
      <Separator />
      <p className="text-xs text-muted-foreground">
        {t('sources.current.connectedTo', { source: currentSource.label })}
      </p>
      {confirming && <SourceDisconnectWarning entry={currentSource} />}
    </>
  );
};

type RemoteFooterActionsInput = {
  currentSource: LibrarySourceEntry | null | undefined;
  isBusy: boolean;
  canSubmit: boolean;
  canConnect: boolean;
  testState: RemoteTestState;
  onClose: () => void;
  onTest: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
};

const remoteFooterActions = ({
  currentSource,
  isBusy,
  canSubmit,
  canConnect,
  testState,
  onClose,
  onTest,
  onConnect,
  onDisconnect,
}: RemoteFooterActionsInput): SourceFooterAction[] => {
  const actions: SourceFooterAction[] = [
    {
      key: 'cancel',
      label: t('common.actions.cancel'),
      onClick: onClose,
      variant: 'outline',
      disabled: isBusy,
    },
    {
      key: 'test',
      label: t('sources.connect.testConnection'),
      onClick: onTest,
      icon: testState.icon,
      variant: 'outline',
      disabled: !canSubmit || isBusy,
    },
    {
      key: 'connect',
      label: t('sources.connect.connect'),
      onClick: onConnect,
      disabled: !canConnect,
    },
  ];
  if (currentSource) {
    actions.push({
      key: 'disconnect',
      label: t('sources.disconnect.action'),
      onClick: onDisconnect,
      variant: 'destructive',
      disabled: isBusy,
    });
  }
  return actions;
};

const connectReady = (
  canSubmit: boolean,
  busy: boolean,
  tested: boolean,
  selectionReady: boolean,
): boolean => canSubmit && !busy && tested && selectionReady;

type SelectionListProps = {
  label: TranslationKey;
  emptyMessage: TranslationKey;
  items: SelectableItem[];
  selectedIds: string[];
  busy: boolean;
  onToggle: (id: string, checked: boolean) => void;
};

const SelectionList = ({
  label,
  emptyMessage,
  items,
  selectedIds,
  busy,
  onToggle,
}: SelectionListProps) => (
  <div className="space-y-2">
    <Label>{t(label)}</Label>
    {items.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t(emptyMessage)}</p>
    ) : (
      <div className="flex max-h-48 flex-wrap content-start gap-x-4 gap-y-2 overflow-y-auto overscroll-contain">
        {items.map((item) => (
          <label key={item.id} className="flex items-center gap-2 text-sm">
            <Checkbox
              className="after:inset-0"
              checked={selectedIds.includes(item.id)}
              onCheckedChange={(checked) => onToggle(item.id, checked === true)}
              disabled={busy}
            />
            {item.label}
          </label>
        ))}
      </div>
    )}
  </div>
);

type RemoteSourceConnectDialogProps<TLogin extends RemoteLoginResult> = {
  config: {
    mode: 'jellyfin-connect' | 'navidrome-connect';
    title: string;
    description: ReactNode;
    loginMutation: UseMutationResult<TLogin, Error, RemoteSourceForm>;
    connectMutation: UseMutationResult<{ login: TLogin }, Error, ConnectVariables>;
    currentSource?: LibrarySourceEntry | null;
    /**
     * Optional post-test selection step. When the test succeeds and this yields
     * items, the dialog shows a checkbox list and only enables Connect once at
     * least one item is picked. The chosen ids are forwarded to `useConnect`.
     */
    selection?: {
      label: TranslationKey;
      emptyMessage: TranslationKey;
      getItems: (login: TLogin) => SelectableItem[];
    };
  };
};

export const RemoteSourceConnectDialog = <TLogin extends RemoteLoginResult>({
  config,
}: RemoteSourceConnectDialogProps<TLogin>) => {
  const {
    mode: dialogMode,
    title,
    description,
    loginMutation: testMutation,
    connectMutation,
    currentSource,
    selection,
  } = config;
  const fields = REMOTE_FIELDS[dialogMode];
  const { mode, close } = useDialog();
  const open = mode === dialogMode;

  const [form, setForm] = useState<RemoteSourceForm>(() => formForSource(currentSource));
  const [selectedIds, setSelectedIds] = useState<string[]>(() => librariesForSource(currentSource));
  const resetTest = testMutation.reset;
  const disconnect = useSourceDisconnect(currentSource, close);

  // Editing any field resets the test pill back to idle so the user doesn't
  // get a stale green check on credentials that no longer match what they
  // typed — and clears any selection made against the old server.
  const updateField = (key: keyof RemoteSourceForm) => (e: ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
    if (testMutation.status !== 'idle') {
      resetTest();
      setSelectedIds([]);
    }
  };

  const selectableItems = testMutation.isSuccess
    ? (selection?.getItems(testMutation.data) ?? [])
    : [];
  // Only force a choice when there's actually something to choose. A server
  // that exposes no libraries (or a failed listing) falls back to importing
  // everything.
  const selectionRequired = Boolean(selection) && selectableItems.length > 0;

  const canSubmit = formReady(form);

  const isBusy = [testMutation.isPending, connectMutation.isPending].some(Boolean);

  const credentials = () => ({
    baseUrl: normaliseUrl(form.baseUrl),
    username: form.username.trim(),
    password: form.password,
  });

  const handleTest = () => {
    if (!canSubmit || isBusy) {
      return;
    }
    testMutation.mutate(credentials(), {
      onError: (e) =>
        toast.error(t('sources.connect.couldNotReachServer', { value1: describeError(e) })),
    });
  };

  const canConnect = connectReady(
    canSubmit,
    isBusy,
    testMutation.isSuccess,
    selectionIsReady(selectionRequired, selectedIds),
  );

  const handleConnect = () => {
    if (!canConnect) {
      return;
    }
    connectMutation.mutate(
      { ...credentials(), selectedIds },
      {
        onSuccess: ({ login }) => {
          toast.success(
            t('sources.connect.libraryNowReadsFrom', {
              value1: login.server_name ?? login.server_url,
            }),
          );
          close();
        },
        onError: (e) => toast.error(t('sources.connect.loginFailed', { value1: describeError(e) })),
      },
    );
  };

  const toggleSelected = (id: string, checked: boolean) =>
    setSelectedIds((current) =>
      checked ? [...current, id] : current.filter((existing) => existing !== id),
    );

  const reachedHost = reachedHostName(testMutation.data);

  const testState = remoteTestState(
    testMutation.isPending,
    testMutation.isError ? testMutation.error.message : null,
    testMutation.isSuccess,
    reachedHost,
  );

  const footerActions = remoteFooterActions({
    currentSource,
    isBusy,
    canSubmit,
    canConnect,
    testState,
    onClose: close,
    onTest: handleTest,
    onConnect: handleConnect,
    onDisconnect: disconnect.begin,
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <div className="contents">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <Label htmlFor={fields.urlInputId}>{t('sources.connect.serverUrl')}</Label>
              <Input
                id={fields.urlInputId}
                placeholder={fields.urlPlaceholder}
                value={form.baseUrl}
                onChange={updateField('baseUrl')}
                disabled={isBusy}
              />
            </Field>
            <Field>
              <Label htmlFor={fields.usernameInputId}>{t('sources.connect.username')}</Label>
              <Input
                id={fields.usernameInputId}
                autoComplete="username"
                value={form.username}
                onChange={updateField('username')}
                disabled={isBusy}
              />
            </Field>
            <Field>
              <Label htmlFor={fields.passwordInputId}>{t('sources.connect.password')}</Label>
              <Input
                id={fields.passwordInputId}
                type="password"
                autoComplete="current-password"
                value={form.password}
                onChange={updateField('password')}
                disabled={isBusy}
              />
            </Field>
          </FieldGroup>
          {selection && testMutation.isSuccess && (
            <SelectionList
              label={selection.label}
              emptyMessage={selection.emptyMessage}
              items={selectableItems}
              selectedIds={selectedIds}
              busy={isBusy}
              onToggle={toggleSelected}
            />
          )}
          <RemoteCurrentSource currentSource={currentSource} confirming={disconnect.confirming} />
          <SourceDialogFooter
            open={open}
            onBack={close}
            confirming={disconnect.confirming}
            pending={disconnect.pending}
            onCancelDisconnect={disconnect.cancel}
            onConfirmDisconnect={disconnect.confirm}
            actions={footerActions}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};
