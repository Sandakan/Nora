import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import { queryClient } from '@renderer/index';
import { settingsQuery } from '@renderer/queries/settings';
import { useQuery } from '@tanstack/react-query';
import { useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Button from '../../Button';

const HIGHLIGHT_DURATION_MS = 2500;

const getFileName = (filePath: string): string => {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
};

interface UnparsableSongsPromptProps {
  highlightPath?: string;
}

const UnparsableSongsPrompt = ({ highlightPath }: UnparsableSongsPromptProps) => {
  const { changePromptMenuData } = useContext(AppUpdateContext);
  const { t } = useTranslation();
  const { data: unparsableSongs = [] } = useQuery(settingsQuery.unparsableSongs);

  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [activeHighlightPath, setActiveHighlightPath] = useState<string | undefined>();
  const [busyPath, setBusyPath] = useState<string | undefined>();
  const [isRetryingAll, setIsRetryingAll] = useState(false);

  useEffect(() => {
    if (!highlightPath) return;

    const targetItem = itemRefs.current.get(highlightPath);
    targetItem?.scrollIntoView({ behavior: 'smooth', block: 'center' });

    setActiveHighlightPath(highlightPath);
    const timer = setTimeout(() => {
      setActiveHighlightPath((prev) => (prev === highlightPath ? undefined : prev));
    }, HIGHLIGHT_DURATION_MS);

    return () => clearTimeout(timer);
  }, [highlightPath, unparsableSongs.length]);

  const invalidateUnparsableSongs = () =>
    queryClient.invalidateQueries({ queryKey: settingsQuery.unparsableSongs.queryKey });

  const handleRetryAll = async () => {
    setIsRetryingAll(true);
    try {
      await window.api.audioLibraryControls.retryAllUnparsableSongs();
      await invalidateUnparsableSongs();
    } finally {
      setIsRetryingAll(false);
    }
  };

  const handleRetryOne = async (songPath: string) => {
    setBusyPath(songPath);
    try {
      await window.api.audioLibraryControls.retryUnparsableSong(songPath);
      await invalidateUnparsableSongs();
    } finally {
      setBusyPath(undefined);
    }
  };

  const handleDismiss = async (id: number, songPath: string) => {
    setBusyPath(songPath);
    try {
      await window.api.audioLibraryControls.dismissUnparsableSong(id);
      await invalidateUnparsableSongs();
    } finally {
      setBusyPath(undefined);
    }
  };

  const handleDelete = async (songPath: string) => {
    setBusyPath(songPath);
    try {
      await window.api.audioLibraryControls.deleteUnparsableSongFromSystem(songPath);
      await invalidateUnparsableSongs();
    } finally {
      setBusyPath(undefined);
    }
  };

  return (
    <div>
      <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight mb-4 flex items-center text-3xl font-medium">
        <span className="material-icons-round-outlined mr-2 text-4xl">broken_image</span>{' '}
        {t('settingsPage.unparsableSongs')}
      </div>

      <div className="mt-6">
        {unparsableSongs.length > 0 ? (
          <>
            <p className="mb-4 text-sm opacity-80">
              {t('settingsPage.unparsableSongsDescription')}
            </p>
            <div className="max-h-[50vh] overflow-y-auto pr-1">
              {unparsableSongs.map((song) => {
                const isHighlighted = activeHighlightPath === song.path;
                const isBusy = isRetryingAll || busyPath === song.path;

                return (
                  <div
                    key={song.id}
                    ref={(el) => {
                      if (el) itemRefs.current.set(song.path, el);
                      else itemRefs.current.delete(song.path);
                    }}
                    className={`group bg-background-color-2 dark:bg-dark-background-color-2/50 dark:text-font-color-white mb-2 flex items-center justify-between gap-3 rounded-md px-3 py-3 transition-all ${
                      isHighlighted
                        ? 'ring-font-color-highlight/70 dark:ring-dark-font-color-highlight/70 ring-1 ring-inset'
                        : ''
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center">
                      <span className="material-icons-round-outlined mr-3 shrink-0 text-2xl opacity-70">
                        music_note
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate">{getFileName(song.path)}</p>
                        <p className="truncate text-xs opacity-50" title={song.path}>
                          {song.path}
                          <span className="mx-1.5">&bull;</span>
                          {song.errorMessage}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        iconName="refresh"
                        tooltipLabel={t('settingsPage.retry')}
                        className="mr-0!"
                        isDisabled={isBusy}
                        clickHandler={() => void handleRetryOne(song.path)}
                      />
                      <Button
                        iconName="folder_open"
                        tooltipLabel={t('settingsPage.revealInExplorer')}
                        className="mr-0!"
                        isDisabled={isBusy}
                        clickHandler={() =>
                          window.api.audioLibraryControls.revealUnparsableSongInFileExplorer(
                            song.path
                          )
                        }
                      />
                      <Button
                        iconName="visibility_off"
                        tooltipLabel={t('settingsPage.dismiss')}
                        className="mr-0!"
                        isDisabled={isBusy}
                        clickHandler={() => void handleDismiss(song.id, song.path)}
                      />
                      <Button
                        iconName="delete"
                        tooltipLabel={t('settingsPage.moveToTrash')}
                        className="mr-0!"
                        isDisabled={isBusy}
                        clickHandler={() => void handleDelete(song.path)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center pt-8">
            <div className="flex w-4/5 flex-col items-center justify-center text-center text-sm opacity-80">
              <span className="material-icons-round-outlined mb-4 text-5xl">check_circle</span>
              <p>{t('settingsPage.noUnparsableSongs')}</p>
            </div>
            <Button
              label={t('common.close', 'Close')}
              iconName="close"
              className="mt-4 mr-0!"
              clickHandler={() => changePromptMenuData(false)}
            />
          </div>
        )}
      </div>

      {unparsableSongs.length > 0 && (
        <div className="mt-10 flex items-center justify-end">
          <div className="text-font-color-highlight dark:text-dark-font-color-highlight mr-8 text-sm">
            {t('common.songWithCount', { count: unparsableSongs.length })}
          </div>
          <div className="buttons-container flex">
            <Button
              label={t('common.close', 'Close')}
              iconName="close"
              className="mr-4"
              clickHandler={() => changePromptMenuData(false)}
            />
            <Button
              label={t('settingsPage.retryAll')}
              iconName="refresh"
              className="bg-background-color-3! text-font-color-black!"
              isDisabled={isRetryingAll || busyPath !== undefined}
              pendingAnimationOnDisabled
              clickHandler={() => void handleRetryAll()}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default UnparsableSongsPrompt;
