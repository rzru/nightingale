import { t } from '@/i18n';

export function AlignBackendBadge({ alignBackend }: { alignBackend?: string | null }) {
  if (alignBackend === null || alignBackend === undefined || alignBackend === '') {
    return null;
  }

  return (
    <span
      className="inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-sm bg-foreground/8 px-1 text-center font-mono text-[0.5625rem] leading-none font-semibold tracking-tight text-muted-foreground ring-1 ring-foreground/10 ring-inset"
      title={alignBackend}
      aria-label={t('library.song.alignBackendLabel', { backend: alignBackend })}
    >
      {alignBackend}
    </span>
  );
}
