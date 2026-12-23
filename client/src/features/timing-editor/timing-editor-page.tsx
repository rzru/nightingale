import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { z } from 'zod';

import { loadTranscript } from '@/bridge/playback';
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
import { Button } from '@/shared/components/ui/button';
import { Spinner } from '@/shared/components/ui/spinner';
import type { Transcript } from '@/types/Transcript';

import { TimingHeader } from './components/timing-header';
import { TimingPreview } from './components/timing-preview';
import { TimingTimeline } from './components/timing-timeline';
import { useTimingEditor } from './hooks/use-timing-editor';
import { toSegments } from './lib/timing-model';

const timingEditorLocationStateSchema = z.object({
  song: z.object({
    file_hash: z.string(),
    title: z.string(),
    artist: z.string(),
    duration_secs: z.number(),
  }),
});

type TimingEditorSong = {
  file_hash: string;
  title: string;
  artist: string;
  duration_secs: number;
};

type TimingEditorContentProps = {
  fileHash: string;
  transcript: Transcript;
  song: TimingEditorSong;
  onBack: () => void;
};

const TimingEditorContent = ({ fileHash, transcript, song, onBack }: TimingEditorContentProps) => {
  const {
    state,
    currentTime,
    player,
    isPlaying,
    dirty,
    saving,
    handleSave,
    seek,
    togglePlay,
    moveLine,
    resizeLine,
    deleteLine,
    deleteWord,
    updateWordText,
    addWord,
    moveWord,
    resizeWord,
    enterWordView,
    exitWordView,
  } = useTimingEditor(fileHash, transcript, song);

  const previewSegments = useMemo(() => toSegments(state), [state]);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);

  const handleSaveClick = (): void => {
    void handleSave();
  };

  const handleBackClick = (): void => {
    if (dirty) {
      setLeaveConfirmOpen(true);
      return;
    }
    onBack();
  };

  return (
    <div className="flex h-[calc(100svh-var(--titlebar-offset))] flex-col bg-background text-foreground">
      <TimingHeader
        song={song}
        dirty={dirty}
        saving={saving}
        onSave={handleSaveClick}
        onBack={handleBackClick}
      />
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <TimingPreview segments={previewSegments} player={player} />
      </main>
      <footer className="shrink-0 border-t border-border bg-card">
        <TimingTimeline
          state={state}
          currentTime={currentTime}
          isPlaying={isPlaying}
          onPlayPause={togglePlay}
          playbackRate={player.playbackRate}
          onPlaybackRateChange={player.setPlaybackRate}
          onExitWordView={exitWordView}
          onSeek={seek}
          onMoveLine={moveLine}
          onResizeLine={resizeLine}
          onEnterWordView={enterWordView}
          onDeleteLine={deleteLine}
          onDeleteWord={deleteWord}
          onUpdateWordText={updateWordText}
          onAddWord={addWord}
          onMoveWord={moveWord}
          onResizeWord={resizeWord}
        />
      </footer>
      <AlertDialog open={leaveConfirmOpen} onOpenChange={setLeaveConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('timingEditor.unsavedChangesTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('timingEditor.unsavedChangesDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.actions.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setLeaveConfirmOpen(false);
                onBack();
              }}
            >
              {t('timingEditor.discardChanges')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

const TimingEditorMessage = ({ message, onBack }: { message: string; onBack: () => void }) => (
  <div className="flex h-[calc(100svh-var(--titlebar-offset))] flex-col items-center justify-center gap-4 bg-background px-6 text-center text-foreground">
    <p className="text-sm text-muted-foreground">{message}</p>
    <Button variant="outline" onClick={onBack}>
      {t('timingEditor.back')}
    </Button>
  </div>
);

type TimingEditorLoaderProps = {
  fileHash: string;
  song: TimingEditorSong;
};

const TimingEditorLoader = ({ fileHash, song }: TimingEditorLoaderProps) => {
  const navigate = useNavigate();
  const [loadResult, setLoadResult] = useState<{
    fileHash: string;
    transcript: Transcript | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadTranscript(fileHash)
      .then((loaded) => {
        if (!cancelled) {
          setLoadResult({ fileHash, transcript: loaded, error: null });
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setLoadResult({
            fileHash,
            transcript: null,
            error: reason instanceof Error ? reason.message : String(reason),
          });
        }
        return undefined;
      });
    return () => {
      cancelled = true;
    };
  }, [fileHash]);

  const back = (): void => {
    void navigate('/');
  };

  if (loadResult === null || loadResult.fileHash !== fileHash) {
    return (
      <div className="flex h-[calc(100svh-var(--titlebar-offset))] items-center justify-center bg-background text-foreground">
        <Spinner className="size-6" />
      </div>
    );
  }

  if (loadResult.error !== null) {
    return (
      <TimingEditorMessage
        message={t('timingEditor.loadError', { value1: loadResult.error })}
        onBack={back}
      />
    );
  }

  if (loadResult.transcript === null || loadResult.transcript.segments.length === 0) {
    return <TimingEditorMessage message={t('timingEditor.empty')} onBack={back} />;
  }

  return (
    <TimingEditorContent
      fileHash={fileHash}
      transcript={loadResult.transcript}
      song={song}
      onBack={back}
    />
  );
};

export const TimingEditorPage = () => {
  const { fileHash } = useParams();
  const location = useLocation();
  const parsedState = timingEditorLocationStateSchema.safeParse(location.state);

  if (!parsedState.success || fileHash === undefined) {
    return <Navigate to="/" replace />;
  }

  return <TimingEditorLoader fileHash={fileHash} song={parsedState.data.song} />;
};
