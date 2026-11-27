import { useCallback } from 'react';

export function usePlayerNavigation() {
  const changeQueueCurrentSongIndex = useCallback(
    (currentSongIndex: number, isPlaySong = true) => {
      void window.api.playback.jumpToQueueIndex(currentSongIndex, isPlaySong);
    },
    []
  );

  const handleSkipBackwardClick = useCallback(() => {
    void window.api.playback.skipPrevious();
  }, []);

  const handleSkipForwardClick = useCallback((reason: SongSkipReason = 'USER_SKIP') => {
    void window.api.playback.skipNext(reason);
  }, []);

  return {
    changeQueueCurrentSongIndex,
    handleSkipBackwardClick,
    handleSkipForwardClick
  };
}
