import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { readLog } from '@/bridge/logs';
import { t } from '@/i18n';
import { LOG } from '@/shared/query-keys';

import { Hint } from './settings-controls';

export const LogViewer = () => {
  const { data } = useQuery({
    queryKey: LOG,
    queryFn: readLog,
    refetchInterval: 2000,
  });
  const containerRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  });

  if (data === undefined || data === '') {
    return <Hint>{t('settings.log.empty')}</Hint>;
  }

  return (
    <pre
      ref={containerRef}
      className="max-h-[65vh] overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-[0.7rem] leading-relaxed whitespace-pre-wrap break-words select-text"
    >
      {data}
    </pre>
  );
};
