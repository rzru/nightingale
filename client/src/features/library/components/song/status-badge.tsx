import { CheckIcon, ChevronDownIcon, CopyIcon, LoaderCircleIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { usePluginDownloadState } from '@/features/library/hooks/use-plugin-download-state';
import { ANALYSIS_STATUS_STYLES } from '@/features/library/lib/analysis-status-styles';
import { t } from '@/i18n';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/shared/components/ui/popover';
import { Separator } from '@/shared/components/ui/separator';
import { cn } from '@/shared/utils/cn';
import type { QueuedStatus } from '@/types/QueuedStatus';
import type { Song } from '@/types/Song';

import { formatTranscriptSource, getSongStatusInfo } from './song-status';

const COPY_FEEDBACK_MS = 1500;

function FailureLog({ message }: { message: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return undefined;
    }

    const id = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      toast.error(t('library.songStatus.copyFailureLogFailed'));
    }
  };

  return (
    <>
      <PopoverHeader className="flex-row items-center justify-between gap-2">
        <PopoverTitle>{t('library.songStatus.failureTitle')}</PopoverTitle>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => void copy()}
          aria-label={t('library.songStatus.copyFailureLog')}
          title={t('library.songStatus.copyFailureLog')}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </PopoverHeader>
      <Separator />
      <pre className="max-h-48 overflow-auto rounded-md bg-muted/60 p-2 font-mono text-[0.65rem] leading-relaxed whitespace-pre-wrap break-words select-text">
        {message}
      </pre>
    </>
  );
}

export function StatusBadge({ song, queueStatus }: { song: Song; queueStatus?: QueuedStatus }) {
  const pluginDownload = usePluginDownloadState(song);
  if (pluginDownload !== null) {
    return (
      <Badge
        variant="secondary"
        className={cn('border-foreground/15', ANALYSIS_STATUS_STYLES.analysing)}
      >
        <LoaderCircleIcon className="animate-spin" />
        {pluginDownload.pct === null
          ? t('plugins.downloading')
          : t('plugins.downloadingPct', { pct: Math.round(pluginDownload.pct) })}
      </Badge>
    );
  }
  const status = getSongStatusInfo(song.is_analyzed, queueStatus);
  const source =
    status.isReady === true && song.transcript_source !== null
      ? formatTranscriptSource(song.transcript_source)
      : null;
  const className = cn('border-foreground/15', status.className);
  const content = (
    <>
      {status.isAnalyzing === true ? <LoaderCircleIcon className="animate-spin" /> : null}
      {source ?? status.label}
    </>
  );

  if (status.failureMessage === undefined) {
    return (
      <Badge variant={status.variant} className={className}>
        {content}
      </Badge>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Badge
          asChild
          variant={status.variant}
          className={cn(
            className,
            'relative z-10 cursor-pointer hover:bg-destructive/25 hover:ring-[1.5px] hover:ring-destructive/30',
          )}
        >
          <button
            type="button"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            aria-label={t('library.songStatus.showFailureLog', { title: song.title })}
          >
            {content}
            <ChevronDownIcon className="opacity-60 transition-transform group-data-[state=open]/badge:rotate-180" />
          </button>
        </Badge>
      </PopoverTrigger>
      <PopoverContent
        className="w-80 gap-2"
        align="end"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <FailureLog message={status.failureMessage} />
      </PopoverContent>
    </Popover>
  );
}
