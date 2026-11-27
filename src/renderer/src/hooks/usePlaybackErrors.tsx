import { lazy, useEffect } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import type PlaybackClient from '../other/playbackClient';

const ErrorPrompt = lazy(() => import('../components/ErrorPrompt'));

/**
 * Subscribes to Main-process PlaybackService error events and surfaces a prompt
 * when a fatal playback error occurs while the window is visible.
 */
export function usePlaybackErrors(
  player: PlaybackClient,
  changePromptMenuData: (isVisible?: boolean, prompt?: React.ReactNode | null) => void,
  skipSongRef?: React.MutableRefObject<(() => void) | undefined>
) {
  const { t } = useTranslation();

  useEffect(() => {
    return player.onErrorEvent((err) => {
      if (!err.fatal) return;

      const prompt = (
        <ErrorPrompt
          reason="ERROR_IN_PLAYER"
          message={
            <Trans
              i18nKey="player.errorMessage"
              components={{
                br: <br />,
                details: (
                  <details className="mt-4">
                    {`CODE ${err.code} : ${err.message || t('player.noErrorMessage')}`}
                  </details>
                )
              }}
            />
          }
          showSendFeedbackBtn
          onSkipSong={skipSongRef?.current ? () => skipSongRef.current?.() : undefined}
        />
      );

      changePromptMenuData(true, prompt);
    });
  }, [player, changePromptMenuData, skipSongRef, t]);
}
