import { formatDate, t } from '@/i18n';
import type { Song } from '@/types/Song';

type AnalysisSectionProps = {
  song: Song;
};

export const AnalysisSection = ({ song }: AnalysisSectionProps) => {
  const analysis = song.analysis;
  if (analysis === null) {
    return null;
  }

  const date = formatDate(new Date(analysis.analyzed_at * 1000), { dateStyle: 'medium' });
  const model = [analysis.whisper_model, analysis.align_backend]
    .filter((value) => value !== null)
    .join(' · ');

  return (
    <section
      className="px-4 pt-4 pb-2"
      aria-labelledby="library.songDetails.analysisSection.analysisHeading"
    >
      <h3
        id="library.songDetails.analysisSection.analysisHeading"
        className="mb-2 text-xs font-semibold"
      >
        {t('library.songDetails.analysisSection.heading')}
      </h3>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {model === ''
          ? t('library.songDetails.analysisSection.analyzedOn', { date })
          : t('library.songDetails.analysisSection.analyzedWithModel', { date, model })}
      </p>
    </section>
  );
};
