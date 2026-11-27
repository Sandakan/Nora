import { lazy, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import type PlaybackClient from '../other/playbackClient';
import { dispatch, store } from '../store/store';

const ErrorPrompt = lazy(() => import('../components/ErrorPrompt'));
const SongUnplayableErrorPrompt = lazy(() => import('../components/SongUnplayableErrorPrompt'));

export function usePlayerControl(
  _playerInstance: PlaybackClient,
  changePromptMenuData: (
    isVisible?: boolean,
    prompt?: React.ReactNode | null,
    className?: string
  ) => void,
  addNewNotifications: (notifications: AppNotification[]) => void
) {
  const { t } = useTranslation();
  const refStartPlay = useRef(false);

  const toggleSongPlayback = useCallback(
    (startPlay?: boolean | unknown) => {
      if (store.state.currentSongData?.songId || store.state.localStorage.queue.songIds.length > 0) {
        const forcePlay = typeof startPlay === 'boolean' ? startPlay : undefined;
        return window.api.playback.togglePlayPause(forcePlay).catch((err) => {
          console.error('[usePlayerControl] togglePlayPause error:', err);
        });
      }

      addNewNotifications([
        {
          id: 'noSongToPlay',
          content: t('notifications.selectASongToPlay'),
          iconName: 'error',
          iconClassName: 'material-icons-round-outlined'
        }
      ]);
      return undefined;
    },
    [addNewNotifications, t]
  );

  const playSong = useCallback(
    (songId: number, isStartPlay = true, _playAsCurrentSongIndex = false) => {
      if (typeof songId === 'number') {
        refStartPlay.current = isStartPlay;
        return window.api.playback.playSong(songId, isStartPlay, true).catch((err) => {
          console.error('[usePlayerControl] playSong error:', err);
          changePromptMenuData(true, <SongUnplayableErrorPrompt err={err as Error} />);
        });
      }

      changePromptMenuData(
        true,
        <ErrorPrompt
          reason="SONG_ID_UNDEFINED"
          message={`${t('player.errorTitle')}\nERROR : SONG_ID_UNDEFINED`}
        />
      );
      return undefined;
    },
    [changePromptMenuData, t]
  );

  const playSongFromUnknownSource = useCallback(
    (audioPlayerData: AudioPlayerData, isStartPlay = true) => {
      if (!audioPlayerData) return;
      refStartPlay.current = isStartPlay;
      if (audioPlayerData.isKnownSource) {
        void playSong(audioPlayerData.songId, isStartPlay);
      } else {
        void window.api.playback
          .playUnknownSource(audioPlayerData.path, isStartPlay)
          .catch((err) => {
            console.error('[usePlayerControl] Failed to play unknown source song:', err);
            changePromptMenuData(true, <SongUnplayableErrorPrompt err={err as Error} />);
          });
      }
    },
    [changePromptMenuData, playSong]
  );

  const updateCurrentSongData = useCallback(
    (callback: (prevData: AudioPlayerData) => AudioPlayerData) => {
      const updatedData = callback(store.state.currentSongData);
      if (updatedData) {
        dispatch({ type: 'CURRENT_SONG_DATA_CHANGE', data: updatedData });
      }
    },
    []
  );

  const clearAudioPlayerData = useCallback(() => {
    void window.api.playback.clearQueue();
  }, []);

  const updateCurrentSongPlaybackState = useCallback((isPlaying: boolean) => {
    if (isPlaying !== store.state.player.isCurrentSongPlaying) {
      dispatch({ type: 'CURRENT_SONG_PLAYBACK_STATE', data: isPlaying });
    }
  }, []);

  return {
    toggleSongPlayback,
    playSong,
    playSongFromUnknownSource,
    updateCurrentSongData,
    clearAudioPlayerData,
    updateCurrentSongPlaybackState,
    refStartPlay
  };
}
