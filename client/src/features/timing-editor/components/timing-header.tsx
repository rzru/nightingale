import { ArrowLeftIcon } from 'lucide-react';

import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { Spinner } from '@/shared/components/ui/spinner';

type TimingHeaderProps = {
  song: { title: string; artist: string };
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onBack: () => void;
};

export const TimingHeader = ({ song, dirty, saving, onSave, onBack }: TimingHeaderProps) => (
  <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-3">
    <Button variant="ghost" size="icon" onClick={onBack} aria-label={t('timingEditor.back')}>
      <ArrowLeftIcon className="size-4" aria-hidden />
    </Button>
    <div className="flex min-w-0 flex-col leading-tight">
      <span className="truncate text-sm font-semibold">{song.title}</span>
      <span className="truncate text-xs text-muted-foreground">{song.artist}</span>
    </div>
    <div className="ml-auto flex items-center gap-3">
      {dirty && (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="size-1.5 rounded-full bg-primary" aria-hidden />
          {t('timingEditor.unsavedChanges')}
        </span>
      )}
      <Button onClick={onSave} disabled={!dirty || saving}>
        {saving ? <Spinner className="size-4" /> : null}
        {saving ? t('timingEditor.saving') : t('timingEditor.save')}
      </Button>
    </div>
  </header>
);
